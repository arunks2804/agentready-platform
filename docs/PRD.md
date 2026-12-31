# Shipyard — Product Requirements Document

| | |
|---|---|
| **Status** | Draft v0.3: decisions recorded, no open questions |
| **Owner** | Arun Srinivas |
| **Builds on** | [AgentReady prototype](https://github.com/arunks2804/agentready) (readiness checks, Gap Agent, Fix Agent, model registry) |
| **Deployment target** | Local Kubernetes (k3d on Docker Desktop, 16 GB machine) first; cloud later |

> **One line:** Give Shipyard a PRD, and a team of specialised AI agents turns it into tested, reviewed, deployed software, after first making sure the services it touches are ready for agents to work on.

**Contents:** [1 Problem](#1-problem) · [2 Vision](#2-vision-and-positioning) · [3 Goals](#3-goals-and-non-goals) · [4 Users](#4-users) · [5 The 13-stage pipeline](#5-the-13-stage-pipeline) · [6 Stage requirements](#6-stage-requirements) · [7 Platform capabilities](#7-shared-platform-capabilities) · [8 Architecture](#8-architecture-and-technology) · [9 Building the platform](#9-how-the-platform-itself-is-built-tested-and-shipped) · [10 Metrics](#10-success-metrics) · [11 Phases](#11-release-phases) · [12 Risks](#12-risks-and-mitigations) · [13 Decisions](#13-decisions) · [14 Open questions](#14-open-questions)

---

## 1. Problem

AI coding agents (Claude Code, Codex, GitHub Copilot's agent, Replit Agent and others) can write code. In an enterprise they still struggle, for three reasons:

1. **They start from a prompt, not a plan.** Someone has to turn a requirement into a careful prompt full of tribal knowledge. The quality of the result depends on that prompt.
2. **The services they work on aren't ready for them.** Documentation is missing or wrong, API contracts drift from the code, setup and test commands are undocumented, CI is invisible. The agent fails, and nobody records why.
3. **Nobody measures what works.** Which agent and which model succeeds on which kind of task, at what cost, is unknown. Failures are not routed to the team that could prevent them.

The AgentReady prototype addressed the second problem for one service at a time. This platform addresses all three, end to end.

## 2. Vision and positioning

**Vision:** an agentic software delivery platform. A product manager provides a PRD. The platform reviews it, designs the solution, breaks it into stories, finds the services involved, makes those services ready for agents, then builds, tests, secures, deploys and verifies the change, with humans approving at the points that matter.

**How it differs from existing tools.** Coding agents such as Replit Agent, Lovable and GitHub Copilot's coding agent start at the build step, from a prompt or an issue, with whatever context the repository happens to have. This platform:

| | Coding agents (Replit, Lovable, Copilot agent) | Shipyard |
|---|---|---|
| Starts from | A prompt or an issue | A PRD |
| Planning | Done by the human | PRD review, design and story breakdown by agents, approved by humans |
| Service context | Whatever is in the repo | Checked and fixed before building (readiness stages) |
| Who builds | The agent | A coding agent, which can be the platform's own or an external one such as Claude Code |
| Verification | Tests the agent writes or the user runs | Separate test, QA, security and review agents, then CI, deploy and post-deploy checks |
| Learning | None across tasks | Every stage is measured per agent and model, and failures feed back into readiness |

The platform complements coding agents rather than replacing them: it supplies the plan, the ready context and the verification around them.

> **Note:** competitor capabilities change quickly. Section 2 must be checked against their current products before this PRD is shared externally.

## 3. Goals and non-goals

**Goals**

- G1. Turn an approved PRD into merged, deployed, verified changes through 13 defined stages.
- G2. Make every service a story touches ready for agents before code is written.
- G3. Keep humans in control at five checkpoints: PRD, design, backlog, merge, production promotion.
- G4. Measure every stage, agent and model, and route work to what performs best.
- G5. Support any major LLM provider through one gateway.
- G6. Run fully on a 16 GB laptop in local Kubernetes, and move to the cloud without redesign.

**Non-goals (for now)**

- Deciding *what* the business should build. The PRD comes from a human.
- Instant app generation with live preview while chatting (the Lovable or Replit experience). Changes go through stories, pull requests and review, which takes hours, not minutes.
- Replacing the company's source control, CI or issue tracker. The platform integrates with GitHub, GitHub Actions and Jira.
- Fully autonomous production releases. Promotion to production always needs a human.

## 4. Users

| Persona | Needs | Main touchpoints |
|---|---|---|
| **Product manager** | Turn a PRD into delivered software without writing prompts | Stage 1 (PRD review), stage 3 (backlog approval), progress view |
| **Tech lead / architect** | Sound designs that fit existing services | Stage 2 (design approval), stage 4 (services involved) |
| **Service-owning team** | Accurate docs and contracts; reviewed changes to their services | Stage 6 (approve readiness fixes), stage 11 (merge) |
| **Platform team** | Run the platform, choose agents and models, control cost | Model registry, agent specs, metrics, settings |
| **Engineering manager** | Know whether agents are actually delivering | Success rate per stage, cost per story, readiness trends |
| **SRE / on-call** | Safe deploys and fast rollback | Stages 12–13 |

## 5. The 13-stage pipeline

```
PRD ─▶ 1 PRD review ─✋─▶ 2 Design ─✋─▶ 3 Breakdown ─✋─▶ 4 Service discovery ─▶ 5 Readiness ─▶ 6 Fix gaps ─✋
                                                                                                         │
   ┌─────────────────────────────────────────────────────────────────────────────────────────────────────┘
   ▼
 7 Build ─▶ 8 Unit tests ─▶ 9 QA ─▶ 10 Security & review ─▶ 11 CI ─✋ merge ─▶ 12 Deploy ─✋ prod ─▶ 13 Verify & operate
                                                                                                          │
                     failures and incidents become readiness findings ◀───────────────────────────────────┘
```

✋ = human checkpoint.

| # | Stage | Agent | Input | Output | Human checkpoint |
|---|---|---|---|---|---|
| 1 | PRD review | PRD Reviewer | PRD | Gaps, ambiguities, questions; reviewed PRD | ✋ PM answers questions and approves |
| 2 | Design | Architect Agent, UX Agent | Approved PRD, service catalog | Architecture, decision records, API drafts (OpenAPI), UX flows and wireframes | ✋ Tech lead approves |
| 3 | Breakdown | Planning Agent | PRD + design | Epics and stories with testable acceptance criteria, in Jira | ✋ PM and tech lead approve backlog |
| 4 | Service discovery | Catalog Agent | Stories, Backstage catalog | Services each story touches; new services needed | Automatic |
| 5 | Readiness | Gap Agent | Stories + their services | Readiness findings scoped to each story | Automatic |
| 6 | Fix gaps | Fix Agent | Findings | Pull requests that fix the gaps | ✋ Service owners approve |
| 7 | Build | Coding Agent | Story + ready repo | Code changes on a branch | Automatic |
| 8 | Unit tests | Test Agent | Code changes | Unit and integration tests, coverage report | Automatic |
| 9 | QA | QA Agent | Story acceptance criteria, preview deploy | End-to-end acceptance tests and results | Automatic |
| 10 | Security and review | Security Agent, Review Agent | Pull request | Findings fixed or flagged; review summary | Automatic (high severity blocks) |
| 11 | CI | DevOps Agent, GitHub Actions | Pull request | Build, tests, scans, image | ✋ Owner merges |
| 12 | Deploy | CD (Helm / Argo CD) | Merged change | Preview → staging → production | ✋ Approval to promote to production |
| 13 | Verify and operate | Ops Agent, monitoring | Deployed change | Smoke tests, health and error watch, automatic rollback; incidents become findings | ✋ On-call for anything beyond rollback |

## 6. Stage requirements

### 6.1 Requirements that apply to every stage

| ID | Requirement |
|---|---|
| S-1 | **Defined contract.** Each stage has a versioned input and output schema. The next stage rejects output that does not match. |
| S-2 | **Agent spec as a file.** Each agent is defined in a versioned Markdown spec (prompt, tools, limits, model preferences) in the repository. The hash of the spec and its settings is the agent's version in the registry. |
| S-3 | **Quality gate.** Each stage has an automatic check before its output moves on (for example, every story has testable acceptance criteria; generated tests run and pass). |
| S-4 | **Evaluation set.** Each agent has a set of examples with known-good outcomes, used to score agent versions and models before and after changes. |
| S-5 | **Failure handling.** On failure a stage can retry, send work back to an earlier stage with a reason, or pause and ask a human. No stage fails silently. |
| S-6 | **Traceability.** Every output links to what produced it: PRD section → design decision → story → finding → commit → test → deploy. |
| S-7 | **Cost and time limits.** Each run has a token, cost and time budget per stage. Exceeding it pauses the run. |
| S-8 | **Full trace.** Every agent step (model, prompt version, tool calls, tokens, cost, latency) is recorded and viewable. |

### 6.2 Stage-specific requirements

**Stage 1 — PRD review**
- Accept a PRD as Markdown or a document upload, written against a provided template.
- Check: problem, users, goals, non-goals, scope, success metrics, constraints, open questions.
- Output a list of questions and suggested edits; the PM answers in the UI; the reviewed PRD is versioned.
- Gate: no unanswered blocking questions.

**Stage 2 — Design** *(UX; the design lead approves)*
- Design a working prototype from the approved PRD in the product's design system, following its design brief and decisions.
- Output: screens, flows and a short design note; each screen lists the requirements it covers.
- Gate: every P1 requirement is covered by a screen.

**Stage 3 — Architecture** *(the tech lead approves; coming soon)*
- Read the service catalog and existing API contracts to reuse capabilities instead of inventing new ones.
- Output: architecture overview, decision records, API drafts (OpenAPI) and data model changes for the approved design.
- Gate: every PRD goal maps to at least one design element.
- This is the least reliable stage; it always needs human approval.

**Stage 4 — Breakdown**
- Produce epics and stories sized for one pull request each, with acceptance criteria written so a test can check them.
- Create them in Jira (or GitHub Issues), linked to the PRD and design.
- Gate: every story has acceptance criteria and at least one target service or a "new service" flag.

**Stage 5 — Service discovery**
- Map each story to existing services using the Backstage catalog (owners, APIs, dependencies).
- Flag new services; a new service is created from a golden-path template (stage 12 requirements apply).
- Gate: every story has an owning team.

**Stage 6 — Readiness** *(evolves the prototype)*
- Run the prototype's 20 script checks and 21 semantic checks, scoped to what each story touches.
- Language support beyond Python: Java, Go, Node/TypeScript, .NET, through language plugins.
- Gate: findings recorded with evidence and owner.

**Stage 7 — Fix gaps** *(evolves the prototype)*
- The Fix Agent proposes fixes as pull requests, never direct writes.
- Owners approve, edit or decline each fix; a finding closes only when reassessment confirms it.
- Gate: no blocking findings open for the story's services, or an owner explicitly accepts the risk.

**Stage 8 — Code**
- Each story runs in an isolated Kubernetes sandbox with only the repositories it needs, no network by default, and step and time limits.
- The coding engine is pluggable: the platform's own Coding Agent, or an external agent such as Claude Code or Codex.
- Gate: the code builds, and the agent's claim of success is never trusted on its own.

**Stage 9 — Unit tests**
- Write unit and integration tests for the change; run the service's own test command.
- Gate: tests pass; coverage of changed lines meets the service's threshold.

**Stage 10 — QA**
- Turn each acceptance criterion into an end-to-end test; run it against a preview deploy of the change.
- Gate: every acceptance criterion has a passing test.

**Stage 11 — Security and review**
- Static analysis, dependency and container scanning, secret scanning, plus an agent review for logic and security issues (OWASP Top 10, injection, auth, prompt injection for LLM code).
- Gate: no high-severity findings; medium findings fixed or explicitly accepted.

**Stage 12 — CI build and merge**
- A GitHub Actions pipeline on every pull request: build, unit, integration, QA and security, image build and push.
- For a service without CI or deployment files, the DevOps Agent creates them from golden-path templates (Dockerfile, workflow, Helm chart, catalog entry, AGENTS.md).
- Gate: pipeline green; the owner merges.

**Stage 13 — Deploy**
- Preview environment (a namespace) per pull request; staging after merge; production on approved promotion.
- Database migrations and configuration applied as part of the release.
- Gate: deployment healthy; production promotion only by a human.

**Stage 14 — Verify and operate**
- Smoke tests after every deploy; watch error rate and latency; roll back automatically when thresholds break.
- A failed deploy or incident becomes a readiness finding (for example "no health check", "no runbook"), closing the loop to stage 6.
- Gate: change stable for a defined period, then the story is marked delivered.

## 7. Shared platform capabilities

| Capability | Requirements |
|---|---|
| **Workflow orchestrator** | Runs the 13 stages as durable workflows; pauses for human approval for days; resumes after failures; supports retries and send-back. |
| **Approval inbox** | One place for every human checkpoint: see the output, approve, edit, or reject with a reason. |
| **Model gateway** | One interface to Anthropic Claude, OpenAI, Azure OpenAI, Google Vertex/Gemini, AWS Bedrock, NVIDIA NIM, Groq and Ollama. Keys stored as Kubernetes secrets. Rate-limit and outage handling with fallback. |
| **Model router and registry** | A model is a model family plus a version (hash of the agent spec and settings). Each version keeps precision, recall, F1, hallucination rate, success rate, cost and latency per agent. A Thompson-sampling router picks the version per agent and task, with quality first, then cost and speed. |
| **Agent and skill specs** | Agents and reusable skills defined as Markdown files in the repository, versioned and reviewed like code. |
| **Evaluation service** | Runs evaluation sets per agent; compares versions and models; blocks a new version that scores worse. |
| **Sandbox runner** | Isolated Kubernetes jobs per task with network policies, resource limits and time limits. |
| **Traceability store** | The graph linking PRD, design, stories, findings, commits, tests and deploys. |
| **Integrations** | GitHub (repositories, pull requests, Actions), Jira, Backstage catalog, Slack notifications. |
| **Observability** | Traces of every agent step (OpenTelemetry, optionally LangSmith); Prometheus metrics; Grafana dashboards per stage. |
| **Security** | SSO login with roles (PM, tech lead, owner, platform admin); least-privilege tokens per agent; audit log of every action; secrets never in code or logs. |
| **Cost control** | Budgets per run, per stage and per team; cost dashboard. |

## 8. Architecture and technology

### 8.1 Components

| Component | Language | Responsibility |
|---|---|---|
| Web app | TypeScript, React | Pipeline view, approval inbox, findings, registry, settings |
| API gateway and core services | Go | Auth, projects, pipeline runs, integrations, traceability |
| Sandbox runner / Kubernetes controller | Go | Creates and cleans up sandbox jobs and preview namespaces |
| Agent services | Python | The agents (LangGraph), evaluation service |
| Model gateway and router | Python | Provider adapters, routing, registry updates |
| Orchestrator | Temporal | Durable 13-stage workflows with human waits; agents use LangGraph internally |
| Messaging | NATS | Events between services |
| Database | PostgreSQL | All platform data |
| Identity | Keycloak | SSO and roles locally |
| Observability | OpenTelemetry, Prometheus, Grafana | Traces, metrics, dashboards |

Contracts between services are defined first (OpenAPI for HTTP, Protobuf for gRPC), so services can be added later in other languages.

### 8.2 Local Kubernetes budget (16 GB machine)

| Item | Memory (approx.) |
|---|---|
| Docker Desktop limit | 10 GB |
| k3d single node, ingress | 1 GB |
| PostgreSQL, NATS | 0.7 GB |
| Temporal | 1 GB |
| Keycloak | 0.7 GB |
| Prometheus, Grafana | 0.8 GB |
| Platform services | 2 GB |
| Sandbox jobs and preview namespaces | 3 GB (one or two at a time; sandbox-controller and its package proxy 0.13 GB) |

No local LLMs by default: models are called through provider APIs. Argo CD is optional and off by default to save memory.

### 8.3 Cloud later

The same container images and Helm charts deploy to a managed Kubernetes service (EKS, GKE or AKS). Infrastructure in Terraform; managed PostgreSQL; a secrets manager (Vault or the cloud's own).

## 9. How the platform itself is built, tested and shipped

The platform is built with the same discipline it enforces.

| Area | Approach |
|---|---|
| **Process** | PRD → UX flows → architecture and decision records → epics and stories → build in vertical slices (UI + API + tests per story) |
| **Development agents** | The repository includes `CLAUDE.md`/`AGENTS.md` and agent and skill specs for each role: PRD and story writer, UX, frontend, backend (Go, Python), test writer, security reviewer, code reviewer, DevOps |
| **Unit tests** | Go `testing`, Python `pytest`, TypeScript `vitest`, on every pull request |
| **Integration and contract tests** | Services tested against real PostgreSQL and NATS; API contract tests from the OpenAPI specs |
| **End-to-end tests** | Playwright against the deployed local stack |
| **Other testing** | Accessibility checks on the UI; load tests on key paths; agent evaluations on every agent spec change |
| **Security** | Dependency, container, code and secret scanning in CI; a threat model; security review on every pull request |
| **Code review** | Automated review on every pull request; a human approves the merge |
| **CI** | GitHub Actions: lint, tests, scans, image build, Helm chart lint |
| **CD** | Merge to `main` → images to a registry → Helm upgrade into the local k3d cluster; one command (`make up`) stands the platform up |
| **Environments** | `dev` (local k3d) now; `staging` and `prod` in the cloud later, from the same charts |

## 10. Success metrics

**Primary:** the share of stories that reach "delivered" (stage 13 stable) without human rework of code.

| Metric | What it shows |
|---|---|
| Stories delivered without code rework | Primary outcome |
| Pass rate per stage on first attempt | Where the pipeline breaks |
| Send-backs per stage | Quality of each stage's output |
| Readiness findings fixed before build, and build success with and without them | Whether readiness actually helps agents |
| Time from approved PRD to deployed change | Speed |
| Cost per story, per stage, per model | Efficiency |
| Production rollbacks and incidents from agent changes | Safety |
| Human time at checkpoints | How much work the platform takes off people |

No results exist yet; the prototype's measurements are on planted gaps only.

## 11. Release phases

Each phase ends with something running in the local cluster that can be clicked through.

| Phase | Scope | Exit criteria |
|---|---|---|
| **0. Foundation** | Monorepo, CI pipeline, k3d cluster (PostgreSQL, NATS, Temporal, Keycloak, Prometheus, Grafana), Helm charts, `make up`, model gateway with all providers, approval inbox shell | A "hello" pipeline run deploys through CI and is visible in the UI |
| **1. Readiness on the platform** | Stages 5–6 ported from the prototype; fixes as pull requests; story-scoped checks | A service assessed and fixed end to end in the cluster |
| **2. Plan** | Stages 1 and 3: PRD review and breakdown into Jira stories | A sample PRD becomes an approved backlog |
| **3. Build and verify** | Stages 7–9 for one service type (Python/FastAPI first) in sandboxes | A story becomes a pull request with passing unit and QA tests |
| **4. Ship** | Stages 10–13: security, review, CI, deploy, verify, rollback | A story deploys to a preview namespace and is verified |
| **5. Design and discovery** | Stages 2 and 4 | A PRD runs through all 13 stages |
| **6. Breadth** | More languages (Go, Java, Node), more coding engines, cloud deployment | Same pipeline on a second language and in the cloud |

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Coding Agent unreliable** (the prototype's is not reliable yet, and free-tier open models are weaker at coding) | Pluggable engine, so stronger external agents can be used; small stories; readiness first; measure and route |
| **Errors compound across 13 stages** | Contracts and quality gates per stage; send-back; human checkpoints after PRD, design and backlog |
| **Design stage quality** | Always human-approved; design reuses catalog capabilities |
| **Cost of many agents per PRD** | Budgets per run and stage; router weighs cost; cheaper models for simpler stages |
| **16 GB machine limits** | Lean component choices; one or two sandboxes at a time; optional components off by default |
| **Provider outages, rate limits and free-tier quotas** | Gateway fallback across providers; budgets per run; cheaper models for simpler stages |
| **Security of agent-written code** | Sandboxes, no network by default, scanning, review, human merge, human production promotion |
| **Prompt injection through repository content** | Treat repository and issue text as data; tool allowlists per agent; output validation |

## 13. Decisions

| # | Question | Decision | Why |
|---|---|---|---|
| 1 | Orchestrator | **Temporal** for the 13 stages; **LangGraph** inside each agent | Temporal runs durable, multi-day workflows: it waits for human approvals, survives restarts, retries failed stages and supports send-back without losing or repeating work. LangGraph handles an agent's own steps, as the prototype's 21-check Gap Agent already does. Cost: about 1 GB of memory locally. |
| 2 | Models and coding engine | **The platform's own agents, on NVIDIA NIM and Groq** (free tiers). Thompson-sampling routing across their models per agent. Claude, OpenAI and other providers are supported by the gateway and switch on when a key is added | No paid provider budget for now. Free tiers have daily and credit limits, so the gateway falls back across providers. Coding (stage 7) is the riskiest stage on free open models: mitigated by small stories, readiness first, and a pluggable engine. |
| 3 | Issue tracker and code hosting | **Jira** for epics and stories, using the same Jira site and project (`AG`) as the prototype; **GitHub** for repositories, pull requests and Actions | Matches the prototype's integrations. |
| 4 | Pilot services | **An end-to-end Nova payments journey that works from a browser** (see below) | People judge whether software works from the UI. Pilots need front ends and more than one language to exercise the UX, QA and language-plugin stages. Only the services a story touches run at once, to fit 16 GB. |
| 5 | Repository visibility | **Public** on GitHub | Decided; repository created. |

**API keys.** Provider keys are never written in code, configuration files, logs or chat. Locally, the setup command reads them from the macOS Keychain (the entries already used by the prototype, such as `agentready-nvidia` and `agentready-groq`) into a Kubernetes secret. To add Claude or OpenAI later, store their keys in the Keychain the same way (for example `agentready-anthropic`, `agentready-openai`) and rerun setup; the router then includes those models.

**Nova pilot journey.** One flow a person can try in the browser:

| Part | Type | Role in the journey |
|---|---|---|
| Checkout UI | React | A customer pays for an order |
| Merchant dashboard | React | A merchant sees payments, issues refunds and checks balances |
| identity-service | Python | Login for customers and merchants |
| payments-service | Python | Creates payments and refunds |
| fraud-service | Python | Scores each payment; holds risky ones for review |
| ledger-service | Go | Records every money movement and balance |
| notifications-service | Python | Sends receipts and refund confirmations |

Pilot stories are tested end to end through these UIs, so a story is visibly working, not just passing unit tests.

## 14. Open questions

None at present. The detailed scope of each Nova service and screen is defined in stage 2 (design) for the pilot PRD.
