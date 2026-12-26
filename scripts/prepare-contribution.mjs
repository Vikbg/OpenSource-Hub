import {
  githubRequest,
  parseOptionalIssue,
  parseRepoSlug,
  requiredEnv,
  sleep,
  validateBranchName,
  writeOutputs
} from './lib/github-api.mjs';

async function main() {
  const token = requiredEnv('OPEN_SOURCE_TOKEN');
  const upstreamInput = requiredEnv('UPSTREAM_REPO');
  const branchName = validateBranchName(requiredEnv('BRANCH_NAME'));
  const issueNumber = parseOptionalIssue(process.env.ISSUE_NUMBER);
  const requestedBase = process.env.BASE_BRANCH?.trim();
  const upstream = parseRepoSlug(upstreamInput);

  const me = await githubRequest('/user', { token });
  const forkOwner = me.login;
  if (!forkOwner) throw new Error('GitHub did not return the authenticated account login.');
  if (forkOwner.toLowerCase() === upstream.owner.toLowerCase()) {
    throw new Error('The upstream repository belongs to the authenticated account; choose an external upstream repository.');
  }

  const source = await githubRequest(`/repos/${upstream.fullName}`, { token });
  if (source.private || source.archived || source.disabled) {
    throw new Error('Only active public upstream repositories are supported by this workflow.');
  }
  const baseBranch = requestedBase || source.default_branch;
  if (!baseBranch || baseBranch.startsWith('-')) throw new Error('Invalid base branch.');
  const base = await githubRequest(`/repos/${upstream.fullName}/branches/${encodeURIComponent(baseBranch)}`, { token });
  const baseSha = base.commit?.sha;
  if (!baseSha) throw new Error('Could not resolve the upstream base branch commit.');

  const forkFullName = `${forkOwner}/${upstream.repo}`;
  let fork;
  try {
    fork = await githubRequest(`/repos/${forkFullName}`, { token });
    if (fork.parent?.full_name?.toLowerCase() !== upstream.fullName.toLowerCase()) {
      throw new Error(`A repository named ${forkFullName} already exists but is not a fork of ${upstream.fullName}.`);
    }
  } catch (error) {
    if (!String(error.message).includes('(404)')) throw error;
    try {
      await githubRequest(`/repos/${upstream.fullName}/forks`, {
        token,
        method: 'POST',
        body: { default_branch_only: true }
      });
    } catch (createError) {
      if (!String(createError.message).includes('(422)')) throw createError;
    }

    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        fork = await githubRequest(`/repos/${forkFullName}`, { token });
        if (fork.parent?.full_name?.toLowerCase() === upstream.fullName.toLowerCase()) break;
      } catch (pollError) {
        if (!String(pollError.message).includes('(404)')) throw pollError;
      }
      await sleep(5000);
    }
  }

  if (!fork || fork.parent?.full_name?.toLowerCase() !== upstream.fullName.toLowerCase()) {
    throw new Error('GitHub did not make the fork available within five minutes.');
  }

  const refPath = `/repos/${forkFullName}/git/ref/heads/${encodeURIComponent(branchName)}`;
  let existingRef = null;
  try {
    existingRef = await githubRequest(refPath, { token });
  } catch (error) {
    if (!String(error.message).includes('(404)')) throw error;
  }

  if (existingRef) {
    if (existingRef.object?.sha !== baseSha) {
      throw new Error(`Branch ${branchName} already exists at a different commit. It was left unchanged.`);
    }
  } else {
    let branchReady = false;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        await githubRequest(`/repos/${forkFullName}/git/refs`, {
          token,
          method: 'POST',
          body: { ref: `refs/heads/${branchName}`, sha: baseSha }
        });
        branchReady = true;
        break;
      } catch (createError) {
        if (!String(createError.message).includes('(422)')) throw createError;
        try {
          const racedRef = await githubRequest(refPath, { token });
          if (racedRef.object?.sha === baseSha) {
            branchReady = true;
            break;
          }
          if (racedRef.object?.sha) {
            throw new Error(`Branch ${branchName} was created at a different commit. It was left unchanged.`);
          }
        } catch (readError) {
          if (!String(readError.message).includes('(404)')) throw readError;
        }
        if (attempt === 59) throw createError;
        await sleep(5000);
      }
    }
    if (!branchReady) throw new Error('The fork did not expose the upstream commit in time to create the branch.');
  }

  const issueUrl = issueNumber ? `https://github.com/${upstream.fullName}/issues/${issueNumber}` : '';
  const forkUrl = `https://github.com/${forkFullName}`;
  writeOutputs({ fork_repo: forkFullName, fork_url: forkUrl, branch_name: branchName, base_branch: baseBranch, issue_url: issueUrl });

  console.log('Fork and contribution branch are ready.');
  console.log(`Upstream: ${upstream.fullName}`);
  console.log(`Fork: ${forkUrl}`);
  console.log(`Branch: ${branchName}`);
  console.log(`Base: ${baseBranch}`);
  if (issueUrl) console.log(`Related issue: ${issueUrl}`);
  console.log('No source files were changed and no pull request was opened.');
}

main().catch((error) => {
  console.error(`Preparation failed: ${error.message}`);
  process.exitCode = 1;
});
