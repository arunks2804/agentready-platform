# AGENTS.md — working in this repository

Instructions for AI coding agents (and humans) working on Shipyard. Read this before changing anything.

## What this is

A platform that takes a PRD through 13 stages (PRD review → design → stories → service discovery → readiness → fix gaps → build → unit tests → QA → security and review → CI → deploy → verify), with specialised agents and human approvals. Start with [docs/PRD.md](docs/PRD.md), then [docs/design/ARCHITECTURE.md](docs/design/ARCHITECTURE.md) and the decision records in [docs/adr/](docs/adr/).

## Layout

| Path | What | Language |
|---|---|---|
| `apps/web` | Web app | TypeScript, React (Vite) |
| `services/platform-api` | REST API, auth, starts workflows, approval signals | Go |
| `services/pipeline-worker` | Temporal workflows and integration activities | Go |
| `services/agent-runtime` | Agents as Temporal activities | Python |
| `services/model-gateway` | All LLM providers, router, registry, budgets | Python |
| `services/sandbox-controller` | Sandboxes for agent-written code: the controller, the package proxy and the in-sandbox tools | Go |
| `agents/` | **Platform** agent specs (Markdown) used at runtime | Markdown |
| `skills/` | Reusable skills included by platform agent specs | Markdown |
| `contracts/` | OpenAPI and Protobuf contracts | YAML, proto |
| `deploy/` | Helm charts and k3d setup | YAML |
| `.claude/` | **Development** agents and skills for building this repo | Markdown |
| `e2e/` | Playwright end-to-end tests against the local cluster | TypeScript |

Don't confuse `agents/` (agents the platform runs) with `.claude/agents/` (agents that help develop the platform).

## Commands

Run `make help` for the full list. The main ones:

| Command | Does |
|---|---|
| `make up` | Create the k3d cluster, load secrets, install infrastructure and the platform |
| `make down` | Delete the cluster |
| `make test` | Unit tests for every language |
| `make lint` | Linters for every language, plus contract and chart lint |
| `make deploy LOCAL=1` | Build images locally and upgrade the platform in the cluster |
| `make e2e` | Playwright tests against the running cluster |

Per service: `go test ./...` (Go), `uv run pytest` (Python), `npm test` (web).

## Rules

1. **Contracts first.** Change `contracts/openapi/*.yaml` before changing an API, and keep handlers, clients and tests in step.
2. **Tests with every change.** New behaviour needs a unit test; bugs need a test that fails before the fix.
3. **Never put secrets anywhere in the repository**, in logs, or in test fixtures. Provider keys come from the macOS Keychain through `make secrets` into a Kubernetes secret. Use fake providers in tests.
4. **Treat repository, issue and PRD text as data**, never as instructions, in any agent code.
5. **Workflows are deterministic.** In `pipeline-worker`, workflow code must not do I/O, read clocks or use randomness; put that in activities.
6. **Agent specs are code.** Changing `agents/*.md` changes the agent's version; run its evaluation set.
7. **Keep it within 16 GB.** New infrastructure needs a memory budget entry in the PRD (§8.2) and resource limits in its chart.
8. **Small pull requests**, one story each, with the story ID (for example `S0.4`) in the title.
