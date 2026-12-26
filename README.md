# OpenSource-Hub

A guarded GitHub Actions toolkit for preparing and publishing open-source contributions from `Vikbg`.

## What it automates

1. **Prepare contribution** creates (or reuses) a fork of a public upstream repository and creates a `contrib/...` branch at the selected upstream base commit.
2. ChatGPT or a coding agent makes source changes directly in the fork branch.
3. **Validate contribution and open pull request** checks the branch, runs project tests, then opens a draft pull request after validation succeeds.

## Required repository secret

Create a repository secret named `OPEN_SOURCE_TOKEN`.

For a fine-grained personal access token, grant the smallest required permissions:
- **Contents: Read and write** for creating a branch in your fork.
- **Repository creation: Read and write** (or GitHub's documented alternative permission combination) for creating a fork.
- **Pull requests: Read and write** for opening a pull request.

The exact token access/resource-owner selection matters. GitHub may reject a token that cannot access the destination or requested endpoint. The secret value is never readable by these scripts or by ChatGPT; GitHub injects it at workflow runtime.

## How ChatGPT triggers a fork

ChatGPT commits a single JSON request file to `.hub/requests/` on `main`. That trusted push starts **Prepare contribution**, which uses `OPEN_SOURCE_TOKEN` to create or reuse the fork and create the contribution branch. The workflow accepts only request files committed to the protected/default branch; it is not triggered by pull requests from forks.

Request format:

```json
{
  "upstream_repo": "owner/repository",
  "issue_number": "42",
  "branch_name": "contrib/issue-42-fix-parser",
  "base_branch": ""
}
```

The `issue_number` and `base_branch` fields are optional. ChatGPT can create this request file using the connected GitHub integration; no token needs to be shared in chat.

## Workflow 1: Prepare contribution

A request-file commit to `.hub/requests/*.json` triggers the workflow automatically. Manual **Actions → Prepare contribution → Run workflow** is also available.

The workflow creates the fork if necessary and creates the branch without overwriting an existing branch. It does not modify source files or open a pull request.

## Workflow 2: Validate and open a pull request

After the contribution changes have been pushed to the fork branch, run **Actions → Validate contribution and open pull request → Run workflow**.

Provide the upstream repository, branch, title, and optional description. Leave `test_command` blank for limited automatic detection (Node.js with `package-lock.json`, Go, Rust, or Python `unittest`). For other projects, specify the exact test command, for example `python -m pytest -q` or `pnpm test`.

The validation job clones and executes the public project without receiving `OPEN_SOURCE_TOKEN`. Only after it succeeds does a separate job receive the token and create the pull request. Pull requests are drafts by default. No workflow merges them.

## Important limitation: code execution

GitHub Actions provides a temporary runner, not a live terminal connected to this ChatGPT conversation. ChatGPT can work with repository files through the GitHub integration after the fork exists. For builds and tests that need a real runner, the validation workflow runs them in an isolated job. Fully autonomous code generation inside Actions would require a separately configured model API key and agent, which may be billed separately from a ChatGPT subscription.

## Development

Requires Node.js 22 or newer. The helper scripts use only Node.js built-ins.

```bash
npm test
```

See [SECURITY.md](SECURITY.md) before changing workflows or adding credentials.
