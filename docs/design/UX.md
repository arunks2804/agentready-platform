# Shipyard — UX design

| | |
|---|---|
| **Status** | Draft v0.1, for review |
| **Based on** | [PRD](../PRD.md) |
| **Wireframes** | [wireframes/](wireframes/) (low fidelity: layout and content, not visual style; names, numbers and models in them are illustrative) |

## 1. Design principles

1. **The pipeline is the product.** Every screen answers "where is this work in the 13 stages, and what's blocking it?"
2. **Humans decide, agents propose.** Every checkpoint shows the agent's output, its evidence, and three actions: approve, edit, reject with a reason.
3. **Show the evidence.** Any claim an agent makes (a finding, a test result, a review comment) links to the file, line, test or trace behind it.
4. **Trace everything back to the PRD.** From any line of code, test or deploy you can walk back to the PRD section it came from.
5. **No prompting.** Users give documents and decisions, never prompts.
6. **Honest status.** Failed, blocked and waiting states are as visible as success. A stage never shows green because an agent said so.

## 2. Navigation

| Area | Screens | Main users |
|---|---|---|
| **Runs** | Runs list · New run · Run detail · Stage detail | PM, tech lead |
| **Home** | Needs you (every approval and agent question, For me / Everyone) · In flight | Everyone with a checkpoint |
| **Backlog** | Epics and stories · Story trace | PM, tech lead, owners |
| **Services** | Services list · Service readiness · Findings | Owners, platform team |
| **Agents** | Agents and versions · Model registry · Evaluations | Platform team |
| **Insights** | Metrics dashboard | Engineering manager |
| **Settings** | Providers · Integrations · Budgets · Users and roles | Platform admin |

Global elements: a "waiting for you" bell with a count (opens a short list to approve or answer), search and the user menu; a left navigation rail with the seven areas.

## 3. User journeys

### J1 — Product manager: PRD to delivered software

1. **Runs → New run.** Upload or paste the PRD, pick the target product (for example "Nova payments"), set a budget. Start.
2. The run opens on **Run detail** at stage 1. The PRD Reviewer works for a few minutes.
3. **Inbox** shows "PRD review: 6 questions". In **Approval detail**, the PM answers each question inline or edits the PRD, then approves.
4. After design approval by the tech lead, **Inbox** shows "Backlog: 3 epics, 14 stories". The PM reviews the stories in **Backlog**, edits two, rejects one with a reason, and approves the rest. Stories appear in Jira.
5. The PM follows progress on **Run detail**: each story moves through stages 4–13.
6. Done when every story shows **Delivered** (stage 13 stable).

### J2 — Tech lead: design and service mapping

1. **Inbox → Design approval.** Sees the architecture summary, decision records, API drafts and UX flows, each linked to the PRD goals it covers.
2. Comments on one API draft and sends the design back to the Architect Agent with the reason. Approves the revised version.
3. On **Run detail → stage 4**, checks which services each story touches, and corrects one mapping.

### J3 — Service owner: readiness fixes and merges

1. Gets a Jira ticket and a Slack message: "3 readiness fixes for payments-service, needed by story AG-2104".
2. **Inbox → Readiness fixes.** Each fix shows the finding, the evidence and the pull request diff. Approves two, edits one.
3. Later gets the story's pull request in GitHub with test, QA and security results attached, and merges it.

### J4 — Platform admin: agents, models and cost

1. **Settings → Providers** shows which providers have keys (NVIDIA NIM, Groq) and their quota status.
2. **Agents** lists each agent's spec version, its evaluation score and which model versions the router prefers.
3. **Model registry** shows each model version's track record per agent; budgets are set in **Settings → Budgets**.

### J5 — SRE: production promotion and rollback

1. **Inbox → Promote to production** shows the staging results, smoke tests and the change list.
2. Approves. **Run detail → stage 13** shows health after deploy; an automatic rollback, if one happens, appears with its reason and becomes a readiness finding.

### J6 — Engineering manager: is it working?

1. **Insights** shows stories delivered without rework, first-pass rate per stage, send-backs, time from PRD to deploy and cost per story, filterable by team and period.

## 4. Screen inventory

| ID | Screen | Purpose | Key content | Wireframe |
|---|---|---|---|---|
| S1 | Runs list | See all PRD runs | Name, product, owner, stage progress bar, waiting-on, cost so far | ✓ |
| S2 | New run | Start a run from a PRD | PRD upload or paste, template check, target product, budget, start | ✓ |
| S3 | Run detail | Follow one run | 13-stage pipeline, per-story progress, current blockers, cost | ✓ |
| S4 | Stage detail | Inspect one stage | Input, output, quality gate result, agent trace, retries | (panel in S3) |
| S5 | Approval inbox | Everything waiting on me | Checkpoint type, run, age, due by | ✓ |
| S6 | Approval detail | Decide at a checkpoint | Agent output, evidence, inline edit, approve / reject with reason | ✓ (PRD review) |
| S7 | Backlog | Review epics and stories | Epics, stories, acceptance criteria, target services, Jira keys | ✓ |
| S8 | Story trace | Where a story came from and where it is | PRD section → design → story → findings → PR → tests → deploy | ✓ |
| S9 | Services | Readiness across services | Readiness score, open findings, owner, last assessed | — |
| S10 | Service readiness and findings | Detail for one service | Script and semantic checks, findings with evidence (as in the prototype) | ✓ |
| S11 | Agents | Agent specs and versions | Spec version, evaluation score, preferred models | — |
| S12 | Model registry | Model versions per agent | Precision, recall, F1, success rate, cost, latency, router share | ✓ |
| S13 | Insights | Delivery metrics | Primary outcome, per-stage pass rate, cost, time | — |
| S14 | Settings | Providers, integrations, budgets, users | Key status (never the key), Jira and GitHub connection, budgets, roles | — |

## 5. States every screen must handle

| State | How it shows |
|---|---|
| Running | Animated stage marker, elapsed time, live trace link |
| Waiting on a human | Amber marker with who it's waiting on and since when |
| Sent back | Arrow to the earlier stage with the reason |
| Failed | Red marker, the gate that failed, retry or send-back actions |
| Over budget | Paused, with the budget used and an "increase budget" action for admins |
| Provider limit | Paused or falling back, with the provider and when the quota resets |
| Empty | What the screen is for and the one action to start |

## 6. Accessibility and responsiveness

- WCAG 2.2 AA: keyboard navigation, focus states, colour never the only signal (icons and text accompany status colours).
- Desktop first (1280px and up); the inbox and approval detail also work on a tablet.
