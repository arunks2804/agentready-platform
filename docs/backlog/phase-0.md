# Phase 0 — Foundation: epics and stories

**Goal (PRD §11):** the skeleton of every platform part, running in local Kubernetes, with a "hello" pipeline run going from the UI through Temporal, an agent and a real model, to a human approval and back to the UI.

**Exit criteria:** `make up` stands the platform up on a 16 GB Mac; a user starts a run in the web app; the PRD Reviewer agent calls a real model (NVIDIA NIM or Groq) through the model gateway; the run waits in the inbox; the user approves; the run completes. CI is green on `main`.

**Not in phase 0:** the other 12 stages, sandboxes (`sandbox-controller` comes in phase 3), Jira and GitHub integrations, Keycloak roles beyond login.

## Definition of done (every story)

- Code reviewed (automated review plus human merge), unit tests written and passing in CI.
- Lint and security scans clean (or findings explicitly accepted).
- Docs updated where behaviour changed.
- Works in the local cluster, not only in unit tests, where the story touches a running service.

## E0.1 — Repository and development workflow

| ID | Story | Acceptance criteria |
|---|---|---|
| S0.1 | **Monorepo skeleton** | Layout matches [ARCHITECTURE §11](../design/ARCHITECTURE.md#11-repository-layout). `make help` lists every target. `CONTRIBUTING.md` explains setup, tests and the pull request flow. |
| S0.2 | **Development agents and skills** | `CLAUDE.md` / `AGENTS.md` describe the repo, rules and commands. `.claude/agents/` has role agents (backend-go, backend-python, frontend, test-writer, security-reviewer, code-reviewer, devops). `.claude/skills/` has repeatable procedures (new service, new agent spec, run tests, deploy locally). |

## E0.2 — Contracts and services (hello slice)

| ID | Story | Acceptance criteria |
|---|---|---|
| S0.3 | **API contracts** | OpenAPI files for platform-api (health, runs, inbox, approvals) and model-gateway (health, providers, chat). They lint cleanly in CI. |
| S0.4 | **model-gateway** (Python) | `POST /v1/chat` calls the provider for the chosen model through LiteLLM. A provider is enabled only if its key is present; `GET /v1/providers` shows which (never the key). The router picks a model version by Thompson sampling from registry stats; every call is recorded (tokens, cost, latency). Unit tests use a fake provider. |
| S0.5 | **agent-runtime** (Python) | A Temporal activity worker on the `agents` task queue. Loads agent specs from `agents/*.md`; an agent's version is the hash of its spec and settings. A `prd-reviewer` spec returns questions about a PRD as JSON validated against a schema. Unit tests cover spec loading, versioning and output validation. |
| S0.6 | **platform-api** (Go) | `GET /healthz`; `POST /runs` stores a run in PostgreSQL and starts `RunWorkflow`; `GET /runs`, `GET /runs/{id}`; `GET /inbox`; `POST /approvals/{id}` sends the decision to the workflow as a signal. Validates Keycloak tokens. Unit and handler tests. |
| S0.7 | **pipeline-worker** (Go) | `RunWorkflow` for phase 0: stage 1 (PRD Reviewer activity) → wait for the approval signal → completed or rejected. Stage results are written to PostgreSQL. Workflow tests use Temporal's test environment (approve, reject, timeout). |
| S0.8 | **web** (TypeScript, React) | Login through Keycloak. Screens: Runs list (S1), New run (S2), Run detail with the 13-stage strip (S3), Inbox (S5) with approve and reject. Component tests with vitest. |

## E0.3 — Local platform

| ID | Story | Acceptance criteria |
|---|---|---|
| S0.9 | **k3d cluster and shared infrastructure** | `make up` creates a k3d cluster and installs PostgreSQL, Temporal, Keycloak (with a dev realm and one test user per role), Prometheus and Grafana, within the memory budget. `make down` removes everything. NATS is deferred to phase 1, when the UI first streams events (until then the UI polls). |
| S0.10 | **Secrets from the Keychain** | `make secrets` reads `agentready-nvidia` and `agentready-groq` (and `agentready-anthropic`, `agentready-openai` if present) from the macOS Keychain into a Kubernetes secret mounted only into model-gateway. Keys never appear in files, logs or output. |
| S0.11 | **Helm charts for platform services** | A chart per service (web, platform-api, pipeline-worker, agent-runtime, model-gateway) plus an umbrella chart. Resource requests and limits set. `helm lint` passes. |

## E0.4 — CI and CD

| ID | Story | Acceptance criteria |
|---|---|---|
| S0.12 | **CI pipeline** | GitHub Actions on every pull request and on `main`: Go (vet, golangci-lint, test, govulncheck), Python (ruff, pytest, pip-audit), TypeScript (eslint, vitest, npm audit), OpenAPI lint, Helm lint, gitleaks, Trivy image scan. Jobs run only when their folders change. |
| S0.13 | **Images and local deploy** | On `main`, CI builds and publishes images to GitHub Container Registry. `make deploy` installs or upgrades the platform in the local cluster from those images (or from local builds with `make deploy LOCAL=1`). No self-hosted runner: a public repository must not run untrusted pull request code on this machine. |
| S0.14 | **Hello run end to end** | A Playwright test against the local cluster: log in, start a run with a sample PRD, see stage 1 finish with questions from a real model, approve in the inbox, see the run complete. |
