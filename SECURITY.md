# Security policy

- Keep `OPEN_SOURCE_TOKEN` as a repository secret. Never commit it, print it, or send it in chat.
- Keep repository write access limited to the account owner. Anyone with repository write access can change workflows that may use repository secrets.
- Workflows are manual (`workflow_dispatch`) only. Do not add `pull_request_target`, `workflow_run`, or other fork-triggered workflows that expose secrets.
- The validation job executes third-party project code with no repository secret and no write permission. The separate publication job receives the personal token and does not clone or execute the upstream project.
- Never enable automatic merging. Review every diff and pull request before marking it ready or merging it.
- Use a fine-grained personal access token with the smallest available resource scope and permissions needed for the selected workflow. Revoke it immediately if it may have been exposed.
