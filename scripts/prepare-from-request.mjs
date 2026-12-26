import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, sep } from 'node:path';

function fail(message) {
  throw new Error(message);
}

async function main() {
  const relativePath = process.env.REQUEST_PATH;
  if (!relativePath || !/^\.hub\/requests\/[A-Za-z0-9._-]+\.json$/.test(relativePath)) {
    fail('REQUEST_PATH must point to a single JSON file inside .hub/requests/.');
  }

  const root = process.cwd();
  const filePath = resolve(root, relativePath);
  if (!filePath.startsWith(resolve(root, '.hub', 'requests') + sep)) {
    fail('Request path escaped the requests directory.');
  }

  const request = JSON.parse(readFileSync(filePath, 'utf8'));
  const allowed = new Set(['upstream_repo', 'issue_number', 'branch_name', 'base_branch']);
  for (const key of Object.keys(request)) {
    if (!allowed.has(key)) fail(`Unsupported request property: ${key}`);
  }
  for (const key of ['upstream_repo', 'branch_name']) {
    if (typeof request[key] !== 'string' || !request[key].trim()) fail(`Missing required request property: ${key}`);
  }
  for (const key of ['issue_number', 'base_branch']) {
    if (request[key] !== undefined && typeof request[key] !== 'string' && typeof request[key] !== 'number') {
      fail(`Invalid request property: ${key}`);
    }
  }

  const result = spawnSync(process.execPath, [resolve(root, 'scripts/prepare-contribution.mjs')], {
    stdio: 'inherit',
    env: {
      ...process.env,
      UPSTREAM_REPO: String(request.upstream_repo),
      ISSUE_NUMBER: String(request.issue_number ?? ''),
      BRANCH_NAME: String(request.branch_name),
      BASE_BRANCH: String(request.base_branch ?? '')
    }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}

main().catch((error) => {
  console.error(`Request preparation failed: ${error.message}`);
  process.exitCode = 1;
});
