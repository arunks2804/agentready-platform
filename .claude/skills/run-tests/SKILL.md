---
name: run-tests
description: Run the right lint and test commands for what changed.
---

# run-tests

1. `git diff --name-only origin/main` to see what changed.
2. For each area changed, run its commands (see `AGENTS.md`): Go `go vet ./... && go test ./...`; Python `uv run ruff check . && uv run pytest`; web `npm run lint && npm test`; charts `helm lint`; contracts `make lint-contracts`.
3. Or run everything with `make lint test`.
4. Report the real output, including failures, and don't claim success without it.
