import { githubRequest, parseOptionalIssue, parseRepoSlug, requiredEnv, validateBranchName, writeOutputs } from './lib/github-api.mjs';

async function main() {
  const token = requiredEnv('OPEN_SOURCE_TOKEN');
  const upstream = parseRepoSlug(requiredEnv('UPSTREAM_REPO'));
  const branchName = validateBranchName(requiredEnv('BRANCH_NAME'));
  const requestedBase = process.env.BASE_BRANCH?.trim();
  const issueNumber = parseOptionalIssue(process.env.ISSUE_NUMBER);
  const title = requiredEnv('PR_TITLE');
  const draft = (process.env.DRAFT || 'true').toLowerCase() === 'true';

  const me = await githubRequest('/user', { token });
  const forkOwner = me.login;
  if (!forkOwner) throw new Error('Could not identify the authenticated GitHub account.');
  const forkFullName = `${forkOwner}/${upstream.repo}`;
  const [source, fork] = await Promise.all([
    githubRequest(`/repos/${upstream.fullName}`, { token }),
    githubRequest(`/repos/${forkFullName}`, { token })
  ]);
  if (fork.parent?.full_name?.toLowerCase() !== upstream.fullName.toLowerCase()) {
    throw new Error(`${forkFullName} is not a verified fork of ${upstream.fullName}.`);
  }
  const baseBranch = requestedBase || source.default_branch;
  if (!baseBranch || baseBranch.startsWith('-')) throw new Error('Invalid base branch.');

  const comparePath = `/repos/${upstream.fullName}/compare/${encodeURIComponent(baseBranch)}...${encodeURIComponent(`${forkOwner}:${branchName}`)}`;
  const comparison = await githubRequest(comparePath, { token });
  if ((comparison.ahead_by ?? 0) < 1 || (comparison.total_commits ?? 0) < 1 || (comparison.files?.length ?? comparison.changed_files ?? 0) < 1) {
    throw new Error('GitHub reports no changes ahead of the upstream base branch; refusing to open an empty pull request.');
  }

  const query = new URLSearchParams({ state: 'open', head: `${forkOwner}:${branchName}`, base: baseBranch });
  const existing = await githubRequest(`/repos/${upstream.fullName}/pulls?${query}`, { token });
  if (Array.isArray(existing) && existing.length > 0) {
    const url = existing[0].html_url;
    writeOutputs({ pull_request_url: url, pull_request_number: existing[0].number, already_exists: true });
    console.log(`An open pull request already exists: ${url}`);
    return;
  }

  const suppliedBody = process.env.PR_BODY?.trim() || '## Summary\n\nDescribe the change and its motivation.\n\n## Validation\n\nAutomated validation passed in OpenSource-Hub.';
  const issueNote = issueNumber ? `\n\nRelated issue: ${upstream.fullName}#${issueNumber}` : '';
  const pull = await githubRequest(`/repos/${upstream.fullName}/pulls`, {
    token,
    method: 'POST',
    body: {
      title,
      head: `${forkOwner}:${branchName}`,
      base: baseBranch,
      body: `${suppliedBody}${issueNote}`,
      draft,
      maintainer_can_modify: true
    }
  });

  writeOutputs({ pull_request_url: pull.html_url, pull_request_number: pull.number, already_exists: false });
  console.log(`Pull request created: ${pull.html_url}`);
  console.log(`State: ${pull.state}; draft: ${Boolean(pull.draft)}. It was not merged.`);
}

main().catch((error) => {
  console.error(`Pull request creation failed: ${error.message}`);
  process.exitCode = 1;
});
