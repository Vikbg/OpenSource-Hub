import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { githubRequest, parseRepoSlug, requiredEnv, validateBranchName, writeOutputs } from './lib/github-api.mjs';

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with status ${result.status}`);
}

function runShell(command, cwd) {
  run('bash', ['-euo', 'pipefail', '-c', command], { cwd });
}

function runAutoTests(projectDir) {
  const packagePath = join(projectDir, 'package.json');
  if (existsSync(packagePath)) {
    const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
    const scripts = pkg.scripts || {};
    const available = ['test', 'lint', 'build'].filter((name) => typeof scripts[name] === 'string');
    if (available.length === 0) throw new Error('package.json has no test, lint, or build script. Supply a test_command explicitly.');
    if (!existsSync(join(projectDir, 'package-lock.json'))) {
      throw new Error('Automatic Node validation requires package-lock.json. Supply a test_command for another package manager.');
    }
    run('npm', ['ci', '--ignore-scripts'], { cwd: projectDir });
    for (const script of available) run('npm', ['run', script, '--if-present'], { cwd: projectDir });
    return `Node.js: npm ci and scripts ${available.join(', ')} passed`;
  }

  if (existsSync(join(projectDir, 'go.mod'))) {
    run('go', ['test', './...'], { cwd: projectDir });
    return 'Go: go test ./... passed';
  }

  if (existsSync(join(projectDir, 'Cargo.toml'))) {
    run('cargo', ['test', '--all-targets'], { cwd: projectDir });
    return 'Rust: cargo test --all-targets passed';
  }

  if (existsSync(join(projectDir, 'tests')) || existsSync(join(projectDir, 'test'))) {
    if (existsSync(join(projectDir, 'requirements.txt'))) {
      run('python', ['-m', 'pip', 'install', '-r', 'requirements.txt'], { cwd: projectDir });
    }
    run('python', ['-m', 'unittest', 'discover'], { cwd: projectDir });
    return 'Python: unittest discovery passed';
  }

  throw new Error('No safe automatic test command was detected. Supply a test_command matching this project.');
}

async function main() {
  const upstream = parseRepoSlug(requiredEnv('UPSTREAM_REPO'));
  const branchName = validateBranchName(requiredEnv('BRANCH_NAME'));
  const forkOwner = requiredEnv('FORK_OWNER');
  const forkFullName = `${forkOwner}/${upstream.repo}`;
  const baseRequested = process.env.BASE_BRANCH?.trim();
  const testCommand = process.env.TEST_COMMAND?.trim();

  const [source, fork] = await Promise.all([
    githubRequest(`/repos/${upstream.fullName}`),
    githubRequest(`/repos/${forkFullName}`)
  ]);
  if (source.private || source.archived || source.disabled) throw new Error('Upstream must be an active public repository.');
  if (fork.parent?.full_name?.toLowerCase() !== upstream.fullName.toLowerCase()) {
    throw new Error(`${forkFullName} is not a verified fork of ${upstream.fullName}.`);
  }
  const baseBranch = baseRequested || source.default_branch;
  if (!baseBranch || baseBranch.startsWith('-')) throw new Error('Invalid base branch.');

  const workDir = mkdtempSync(join(tmpdir(), 'open-source-hub-'));
  const projectDir = join(workDir, 'project');
  try {
    run('git', ['clone', '--quiet', '--no-tags', '--branch', branchName, `https://github.com/${forkFullName}.git`, projectDir]);
    run('git', ['remote', 'add', 'upstream', `https://github.com/${upstream.fullName}.git`], { cwd: projectDir });
    run('git', ['fetch', '--quiet', '--no-tags', 'upstream', baseBranch], { cwd: projectDir });

    const aheadResult = spawnSync('git', ['rev-list', '--count', 'FETCH_HEAD..HEAD'], { cwd: projectDir, encoding: 'utf8' });
    if (aheadResult.status !== 0) throw new Error('Could not compare the contribution branch with the upstream base branch.');
    const aheadBy = Number(aheadResult.stdout.trim());
    if (!Number.isFinite(aheadBy) || aheadBy < 1) throw new Error('The contribution branch has no commits ahead of the upstream base branch.');

    const diffResult = spawnSync('git', ['diff', '--name-only', 'FETCH_HEAD...HEAD'], { cwd: projectDir, encoding: 'utf8' });
    if (diffResult.status !== 0) throw new Error('Could not inspect the contribution diff.');
    const changedFiles = diffResult.stdout.trim().split('\n').filter(Boolean);
    if (changedFiles.length === 0) throw new Error('The contribution branch contains no changed files.');

    console.log(`Validated ${forkFullName}:${branchName} against ${upstream.fullName}:${baseBranch}.`);
    console.log(`${aheadBy} commit(s), ${changedFiles.length} changed file(s).`);
    if (testCommand) {
      console.log('Running the explicitly supplied test command (no repository secret is available in this job).');
      runShell(testCommand, projectDir);
      console.log('Custom validation command passed.');
    } else {
      console.log(runAutoTests(projectDir));
    }

    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (summaryPath) {
      const fs = await import('node:fs');
      fs.appendFileSync(summaryPath, `## Contribution validation passed\n\n- Upstream: \`${upstream.fullName}\`\n- Fork: \`${forkFullName}\`\n- Branch: \`${branchName}\`\n- Base: \`${baseBranch}\`\n- Commits ahead: ${aheadBy}\n- Changed files: ${changedFiles.length}\n`);
    }
    writeOutputs({ base_branch: baseBranch, ahead_by: aheadBy, changed_files: changedFiles.length });
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`Validation failed: ${error.message}`);
  process.exitCode = 1;
});
