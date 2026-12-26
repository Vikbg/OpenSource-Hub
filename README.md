# OpenSource-Hub

A guarded GitHub Actions toolkit for preparing and publishing open-source contributions from `Vikbg`.

## What it automates

1. **Prepare contribution** creates (or reuses) a fork of a public upstream repository and creates a `contrib/...` branch at the selected upstream base commit.
2. You or a coding agent make and push the actual source changes to that branch.
3. **Validate contribution and open pull request** checks that the branch has commits and changed files, runs a project test command, then opens a pull request only after validation succeeds.

The workflows are manual. They do not automatically select issues, generate source-code changes, merge pull requests, or claim that a contribution is complete.

## Required repository secret

Create a repository secret named `OPEN_SOURCE_TOKEN`.

For a fine-grained personal access token, grant the smallest required permissions:
- **Contents: Read and write** for creating a branch in your fork.
- **Repository creation: Read and write** (or GitHub's documented alternative permission combination) for creating a fork.
- **Pull requests: Read and write** for opening a pull request.

The exact token access/resource-owner selection matters. GitHub may reject a token that cannot access the destination or requested endpoint. The secret value is never readable by these scripts or by ChatGPT; GitHub injects it at workflow runtime.

## Workflow 1: Prepare contribution

Open **Actions → Prepare contribution → Run workflow** and provide:
- `upstream_repo`: `owner/repository` of a public upstream project.
- `issue_number`: optional related issue number.
- `branch_name`: a unique branch beginning with `contrib/`, for example `contrib/issue-42-fix-parser`.
- `base_branch`: optional; blank uses the upstream default branch.

The workflow creates the fork if necessary and creates the branch without overwriting an existing branch. It does not modify source files or open a pull request.

## Workflow 2: Validate and open a pull request

First push your finished changes to the fork branch. Then open **Actions → Validate contribution and open pull request → Run workflow**.

Provide the upstream repository, branch, title, and optional description. Leave `test_command` blank for limited automatic detection (Node.js with `package-lock.json`, Go, Rust, or Python `unittest`). For other projects, specify the exact test command, for example `python -m pytest -q` or `pnpm test`.

The validation job clones and executes the public project without receiving `OPEN_SOURCE_TOKEN`. Only after it succeeds does a separate job receive the token and create the pull request. Pull requests are drafts by default. No workflow merges them.

## Important limitation: code generation

GitHub Actions provides a temporary runner, not a live connection to this ChatGPT conversation. This repository does not yet contain an AI coding agent. A model API key and a deliberately scoped agent would be needed for autonomous code edits, and model API usage may be billed separately from a ChatGPT subscription. Until that is configured, source-code changes must be prepared and pushed to the fork branch before the validation workflow can publish them.

## Development

Requires Node.js 22 or newer. The helper scripts use only Node.js built-ins.

```bash
npm test
```

See [SECURITY.md](SECURITY.md) before changing workflows or adding credentials.
