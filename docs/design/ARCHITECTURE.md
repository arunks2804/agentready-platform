# AgentReady Platform — Architecture

| | |
|---|---|
| **Status** | Draft v0.1, for review |
| **Based on** | [PRD](../PRD.md), [UX design](UX.md) |
| **Decisions** | [Architecture decision records](../adr/) |

## 1. System context

```mermaid
flowchart LR
    PM[Product manager] & TL[Tech lead] & OW[Service owner] & SRE[SRE] & ADM[Platform admin] --> UI[AgentReady web app]
    UI --> P[AgentReady Platform]
    P <--> GH[GitHub<br/>repos, pull requests, Actions]
    P <--> JIRA[Jira<br/>project AG]
    P --> BS[Backstage catalog<br/>catalog-info.yaml]
    P --> LLM[LLM providers<br/>NVIDIA NIM, Groq<br/>later: Claude, OpenAI, …]
    P --> SL[Slack]
    P --> K8S[Kubernetes<br/>sandboxes, previews,<br/>staging, production]
```

## 2. Containers

```mermaid
flowchart TB
    subgraph browser[Browser]
        WEB[web<br/>TypeScript, React]
    end
    subgraph platform[namespace: platform]
        API[platform-api<br/>Go · REST/OpenAPI, auth, webhooks, SSE]
        PW[pipeline-worker<br/>Go · Temporal workflows,<br/>integration activities]
        AR[agent-runtime<br/>Python · Temporal activity worker,<br/>agents incl. LangGraph]
        MG[model-gateway<br/>Python · providers, router,<br/>registry, budgets]
        SC[sandbox-controller<br/>Go · sandbox and preview<br/>namespaces, cleanup]
    end
    subgraph infra[shared infrastructure]
        PG[(PostgreSQL)]
        NATS[[NATS]]
        TMP[Temporal server]
        KC[Keycloak]
    end
    subgraph obs[namespace: observability]
        OTEL[OpenTelemetry collector] --> PROM[Prometheus] --> GRAF[Grafana]
        OTEL --> JAE[Jaeger]
    end
    subgraph sbx[namespace: sandboxes]
        SB[sandbox pod per task<br/>no network egress, no secrets]
    end

    WEB -->|HTTPS, OIDC token| API
    WEB -->|login| KC
    API --> PG
    API -->|start runs, approval signals| TMP
    API --> NATS
    TMP <--> PW
    TMP <--> AR
    PW --> PG
    PW -->|GitHub, Jira, Backstage, Slack| EXT[(external services)]
    PW -->|create / delete| SC
    AR --> MG
    AR -->|tool calls: read, write, run tests| SB
    AR --> NATS
    MG -->|provider APIs| LLMS[(LLM providers)]
    MG --> PG
    SC -->|Kubernetes API| SB
    API & PW & AR & MG & SC -.-> OTEL
```

| Container | Language | Responsibility | Talks to |
|---|---|---|---|
| **web** | TypeScript, React (Vite) | All screens in the [UX design](UX.md); live updates over server-sent events | platform-api, Keycloak |
| **platform-api** | Go | Public REST API (OpenAPI), authentication and roles, GitHub and Jira webhooks, starts workflows, sends approval decisions as workflow signals, streams events to the UI | PostgreSQL, Temporal, NATS |
| **pipeline-worker** | Go | Temporal workflows for runs and stories; activities for GitHub, Jira, Backstage, Slack, CI and deployment | Temporal, PostgreSQL, sandbox-controller, external services |
| **agent-runtime** | Python | Temporal activity worker that runs the agents (loaded from Markdown specs); LangGraph inside agents; evaluation runner | Temporal, model-gateway, sandboxes, NATS |
| **model-gateway** | Python | One chat API for all providers (LiteLLM SDK adapters); Thompson-sampling router; model registry; budgets; quota tracking and fallback | Providers, PostgreSQL |
| **sandbox-controller** | Go | The only component allowed to create pods and namespaces: sandboxes per task and preview namespaces per pull request; network policies; cleanup | Kubernetes API |

## 3. How a run flows

```mermaid
sequenceDiagram
    actor PM
    participant API as platform-api
    participant T as Temporal
    participant PW as pipeline-worker (Go)
    participant AR as agent-runtime (Python)
    participant MG as model-gateway
    participant J as Jira / GitHub

    PM->>API: New run (PRD)
    API->>T: start RunWorkflow
    T->>AR: stage 1 · PRD Reviewer
    AR->>MG: chat (router picks model version)
    AR-->>T: questions + suggested edits
    T-->>API: waiting for approval (event)
    PM->>API: answers, approve
    API->>T: signal: approved
    Note over T: stages 2–3 the same way (design, backlog approvals)
    T->>PW: create epics and stories
    PW->>J: Jira issues
    loop for each story (child StoryWorkflow)
        T->>AR: 4 discovery · 5 readiness · 6 fixes
        AR->>PW: open fix pull requests
        Note over T: waits for owners to approve fixes
        T->>AR: 7 build · 8 unit tests · 9 QA · 10 security and review
        T->>PW: 11 CI · 12 deploy
        Note over T: waits for merge and production approval
        T->>AR: 13 verify, incidents become readiness findings
    end
```

**Workflow design**

- `RunWorkflow` (one per PRD) runs stages 1–3, then starts one `StoryWorkflow` per approved story. Stories run in parallel, limited by a concurrency setting (default 2 on a 16 GB machine).
- Human checkpoints are **Temporal signals** sent by platform-api. A workflow can wait for days without holding resources.
- **Send-back** is a signal that restarts an earlier stage with the reviewer's reason as extra input.
- Every activity has a timeout and retry policy. Provider rate limits are retried with back-off; budget overruns pause the workflow and create an inbox item.
- Workflows are written in Go (deterministic orchestration); agent activities are written in Python and run on the `agents` task queue. Temporal routes each activity to the right worker.

## 4. Agents

| Stage | Agent | Kind | Notes |
|---|---|---|---|
| 1 | PRD Reviewer | single call + checklist | |
| 2 | Architect Agent, UX Agent | tool-using | Reads catalog and API contracts |
| 3 | Planning Agent | single call + validation | Output validated against the story schema |
| 4 | Catalog Agent | tool-using | Backstage catalog |
| 5 | Gap Agent | **LangGraph** (21 checks) | Ported from the prototype; scoped per story |
| 6 | Fix Agent | tool-using | Opens pull requests instead of writing files |
| 7 | Coding Agent | tool-using, sandboxed | Engine is pluggable |
| 8 | Test Agent | tool-using, sandboxed | |
| 9 | QA Agent | tool-using | Runs Playwright against the preview deploy |
| 10 | Security Agent, Review Agent | tool-using | Plus scanners in CI |
| 11 | DevOps Agent | tool-using | Golden-path templates |
| 13 | Ops Agent | tool-using | Reads metrics; triggers rollback |

**Agent specs.** Each agent is a Markdown file in `agents/` with front matter (stage, tools, limits, output schema, model preferences) and the prompt as the body. Reusable instructions live in `skills/` and are included by agents. The **version** of an agent is the hash of its spec, the skills it includes and its run settings, so any change to a prompt or setting creates a new version in the registry. See [ADR 0004](../adr/0004-agent-specs-as-markdown.md).

**Tools.** Agents get only the tools their spec lists. Repository and issue content is always treated as data, never as instructions.

## 5. Model gateway, router and registry

- **One API** (`POST /v1/chat`) for every agent. Provider adapters come from the LiteLLM Python SDK (used as a library, not a separate proxy), covering NVIDIA NIM, Groq, Anthropic, OpenAI, Azure OpenAI, Vertex/Gemini, Bedrock and Ollama.
- **Providers switch on when a key exists.** Today: NVIDIA NIM and Groq.
- **Router:** Thompson sampling over model versions per agent (from the prototype): quality from the registry (success rate, F1 where evaluated), then cost and throughput.
- **Registry:** one row per (model family, agent, version) with runs, success, precision, recall, F1, hallucination rate, cost, latency.
- **Quotas and fallback:** free-tier usage tracked per provider; when one is exhausted the router excludes it until its reset.
- **Budgets:** checked before each call, per run, stage and team.

## 6. Sandboxes and previews

```mermaid
flowchart LR
    AR[agent-runtime<br/>LLM loop] -->|tool API: read, write, run| SB[sandbox pod]
    SB -->|egress denied| NET((internet: blocked))
    SC[sandbox-controller] -->|creates, deletes| SB
    PC[package cache] --> SB
```

- **The model loop never runs inside the sandbox.** The agent runs in agent-runtime; the sandbox only executes tool calls (read files, write files, run the allowed test command) through a small tool API.
- Sandboxes have **no network egress** except a package cache, **no secrets**, CPU and memory limits, and a time limit. A network policy allows inbound traffic only from agent-runtime.
- **Preview environments**: one namespace per pull request with only the services the story touches, deleted when the pull request closes.

## 7. Data

PostgreSQL, one database per concern:

| Database | Main tables |
|---|---|
| `platform` | runs, prd_versions, stage_executions, approvals, epics, stories, services, findings, pull_requests, test_results, deployments, artifacts, trace_links |
| `registry` | agent_specs, model_versions, agent_runs (traces), evaluations, budgets, provider_quotas |
| `temporal` | managed by Temporal |

- **Traceability** is a `trace_links` table (from, to, kind) connecting PRD sections, design decisions, stories, findings, commits, tests and deploys. The story trace screen (S8) reads it.
- **Artifacts** (PRD versions, designs, agent traces, test reports) are stored in PostgreSQL at first; object storage comes with the cloud move.
- **Events** (stage started, finished, waiting, trace step) are published on NATS and streamed to the UI.

## 8. Security

| Area | Design |
|---|---|
| **Users** | Keycloak OIDC login; roles: `pm`, `tech-lead`, `service-owner`, `sre`, `platform-admin`, `viewer`. Checkpoints check the role (for example only `sre` can promote to production). |
| **Service identities** | A Kubernetes service account per container with least-privilege RBAC. Only sandbox-controller may create pods and namespaces. |
| **GitHub and Jira** | A GitHub App with per-repository permissions; a Jira API token scoped to the project. Agents never get these tokens; integration activities in pipeline-worker use them. |
| **Provider keys** | Read from the macOS Keychain into a Kubernetes secret by the setup command; mounted only into model-gateway. Never logged, never shown in the UI (only "key present"). |
| **Agent-written code** | Runs only in sandboxes; scanned; reviewed; merged by a human; promoted to production by a human. |
| **Prompt injection** | Repository, issue and PRD text is passed as data; tools are allowlisted per agent; agent outputs are validated against schemas before use. |
| **Audit** | Every approval, rejection, send-back, merge and promotion is logged with user and time. |

## 9. Observability

- Every service exports OpenTelemetry traces and metrics.
- **Agent traces** (each step, model version, tokens, cost, latency) are stored in the registry database and shown in the UI; optionally also sent to LangSmith.
- Grafana dashboards: pipeline (per-stage pass rate, waiting time, send-backs), agents and models (success, cost, latency, router share), platform health.

## 10. Deployment (local k3d)

| Namespace | Contents |
|---|---|
| `platform` | web, platform-api, pipeline-worker, agent-runtime, model-gateway, sandbox-controller |
| `data` | PostgreSQL, NATS |
| `temporal` | Temporal server (and its UI, optional) |
| `identity` | Keycloak |
| `observability` | OpenTelemetry collector, Prometheus, Grafana, Jaeger |
| `sandboxes` | Short-lived sandbox pods |
| `preview-<pr>` | One per open pull request |
| `nova-staging` | The Nova pilot services after merge |

- **Helm** chart per container plus an umbrella chart; `make up` creates the k3d cluster, loads Keychain secrets, installs everything and prints the URLs.
- Memory budget as in [PRD §8.2](../PRD.md#82-local-kubernetes-budget-16-gb-machine). Argo CD is optional and off by default.
- **Cloud later:** the same images and charts on EKS, GKE or AKS, with Terraform, managed PostgreSQL and a secrets manager.

## 11. Repository layout

```
agentready-platform/
├── apps/web/                    TypeScript, React
├── services/
│   ├── platform-api/            Go
│   ├── pipeline-worker/         Go
│   ├── sandbox-controller/      Go
│   ├── agent-runtime/           Python
│   └── model-gateway/           Python
├── agents/                      agent specs (.md)
├── skills/                      reusable skills (.md)
├── contracts/
│   ├── openapi/                 platform-api and model-gateway APIs
│   └── proto/                   internal gRPC (sandbox tool API)
├── deploy/
│   ├── helm/                    chart per service + umbrella
│   └── k3d/                     cluster config, make targets
├── .claude/                     development agents and skills for building this repo
├── .github/workflows/           CI and CD
└── docs/                        PRD, design, ADRs
```

The Nova pilot services live in a separate repository (see [ADR 0009](../adr/0009-nova-pilot-monorepo.md)), because the platform works on repositories through pull requests, as it would in a real company.

## 12. Testing strategy

| Level | Go | Python | TypeScript |
|---|---|---|---|
| Unit | `go test` | `pytest` | `vitest` |
| Integration | Testcontainers (PostgreSQL, NATS, Temporal test server) | Same | — |
| Contract | OpenAPI schema tests against platform-api and model-gateway | Same | Generated client types |
| Workflow | Temporal test environment (replays, signals, timeouts) | — | — |
| End to end | — | — | Playwright against the local k3d deployment |
| Agents | — | Evaluation sets per agent, run on every spec change | — |
| Security | `gosec`, `govulncheck` | `bandit`, `pip-audit` | `npm audit` |
| Cross-cutting | Trivy (containers), gitleaks (secrets), Semgrep (code), Helm chart lint, accessibility checks (axe) on the web app | | |

## 13. What carries over from the prototype

| Prototype part | Platform home |
|---|---|
| 20 script checks (`checks.py`) | agent-runtime, behind language plugins |
| 21-check LangGraph Gap Agent (`gap_graph.py`) | agent-runtime, stage 5 |
| Fix Agent (`fix_agent.py`) | agent-runtime, stage 6, opening pull requests |
| Router, registry, model versions (`llm.py`, `model_config.py`, `store.py`) | model-gateway |
| Eval against ground truth (`eval.py`) | agent-runtime evaluation runner |
| Jira client (`jira_client.py`) | pipeline-worker integration activities (rewritten in Go) |
