# Temporal contract

Names and payloads shared between `pipeline-worker` (Go), `agent-runtime` (Python) and `platform-api` (Go). Changing any of these is a breaking change: update every side and its tests in one pull request.

## Task queues

| Queue | Worker | Runs |
|---|---|---|
| `pipeline` | pipeline-worker | Workflows and Go activities |
| `agents` | agent-runtime | Agent activities (Python) |

## Workflows

### `RunWorkflow` (queue `pipeline`, workflow ID `run-<run_id>`)

A generic stage engine. For each stage, in order:

1. **Readiness check** (`preflight`). If a blocking item fails, the stage is `needs_input` and a `needs_input` inbox item goes to the item's owner role. The workflow waits for a `resolve` event, then checks again.
2. **Agent** (`run_stage`). The result is saved as the stage's next version. If the agent fails after retries, a `failed` inbox item offers retry, change or reject.
   A stage with a **template** (the MRD, `templates/mrd.json`, the PRD, `templates/prd.json`, and the lean brief and spec) runs as separate steps instead: `stage_prepare` (the MRD plans and researches; the PRD reads the MRD or a pasted PRD and, for a revision, returns the sections it keeps unchanged as `keep`), then `stage_section` once per template section in order (the section is written, checked in code, and redone with the problems found, up to 3 attempts), then `stage_finish` (assemble, check nothing is missing; the PRD also runs its review and scores product readiness, shown as a last "finish" step). Each step's progress is saved with `SetStageSteps` for the run page. A section that still fails after 3 attempts raises the `failed` inbox item naming it; a retry keeps the sections already finished, while a change request writes them all again. A section's answer may also carry `more` (steps to run right after it: the Design's Structure step adds the database and one step per screen) and `redo` (finished earlier steps to run again with these problems: the Design's Review sends screens with high issues back). `redo` is honoured once per section; the section then runs again after those steps, and its second answer stands. The Design runs Readiness (prepare, code only), Understand, Define, Structure, Database, the screens, Review and Hand off, then Assemble (finish); change runs skip Understand, Define and Hand off (docs/plans/design-process.md).
3. **Checkpoint.** Set by the run mode: `review` pauses after every stage a person checks (all but the automatic ones: 5, 6, 8, 9, 10, 11 and 14), `autopilot` never pauses, and `custom` pauses after the stages in `pause_after`. Autopilot still stops for blocking readiness items, and at any stage whose output has a `stop` reason (tests fail, a security blocker, it doesn't start): the inbox item's summary is that reason.

**Stages.** Run-level: 0 MRD, 1 PRD, 2 Design, 3 Architecture, 4 Breakdown (stories, with a build `order`), 5 Service discovery (the repository and runtime). Runs that finished Design before stages 3 to 5 existed still end after Design (`GetVersion("stages-after-design")`). Then the **story phase**: each story in `order`, one at a time, runs `StoryWorkflow` (below). A rejected story ends the run as rejected; the run completes when every story has.

**Flows** (`flow`, docs/plans/lean-flow.md). `full` is the list above. `lean` (the default for new runs; runs from before flows existed are `full`) uses the same engine and stage numbers, shown to people as 6 stages: Research (0), Requirements (1), Design (2), Tech plan (3 to 5), Build (6 to 11) and Ship (12 to 14). Stage 0 is **Research** (template `brief`, agent `brief-writer`, `Gate: auto`: it moves on by itself): the problem, then the market (industry, regions, TAM/SAM/SOM with sources, or who uses it for an internal tool) and competitors, with best-effort web research. Stage 1 is the **Requirements doc** (template `spec`, approved by the `pm`): readiness, then goals and personas, feature areas (one-line requirements `R-n` with priority, release and done-when checks), key journeys (up to 4: one per persona with a first-release must-have; a must-have left out of them is in `not_in_journey` with `kind` `setup`, `admin` or `background`), NFRs (users in a year at least any user number in the goals; `other` holds qualities, not goals) and scope, each checked in code, then assemble into up to three pages (Why, What, How well). The NFRs start from the run's product (`product.nfrs`, set on the product page by the pm or tech-lead): the agent fills only what the product lacks, marked in `nfr_sources` as `default`, and may change a product number only with a reason (`nfr_changes`). platform-api refuses to approve stage 1 (409) while any NFR is still `default` or `problems.blocking` is not empty. The output has no `sections` or user stories: it carries `kind: "requirements"`, `prd` (Markdown), `requirements` (first-release items as P1 to P3, later ones P4), `personas`, `journeys` and `nfr`, so later stages read it as they read a PRD. A person's `edit` of stage 1 while it waits for approval runs `stage_recheck` (code only, `GetVersion("recheck-waiting-requirements")`): the doc is rebuilt, confirmed numbers lose their `default` mark, and `problems` is recomputed. In lean every stage but 1, 2, 4, 12 and 13 moves on by itself (5 approvals), and custom mode's default pauses are `[1, 2, 4, 12, 13]`; runs started before keep theirs through `pause_after`, and in review mode `GetVersion("lean-gates-research-and-tech-plan")` keeps their old gates (the brief at 0 asked, stage 4 moved on). Lean Design (2) takes the Requirements' personas and journeys as given, checks each journey reaches the job in at most 3 steps, and adds `pack.fast_path` and `pack.meets_nfrs` (plain statements of how the design meets the NFRs that show on screen). Lean stage 3 is template `build-plan` (shape, then contracts: `lean-architect` and `contract-writer`, checked in code: one service and one store unless an NFR number needs more, SQL and OpenAPI files that parse and match). Its output keeps the full architecture's fields and adds `flow`, `contracts`, `additions`, `flows`, `cost`, `nfr_plan` (one row per NFR the run sets: target, how, tested at `build`, `security`, `preview` or `after_production`; checked in code, with the cost at or under `monthly_cost_limit_usd`) and `diagrams` (drawn in code from the plan: architecture, a system flow per key journey, the data model from schema.sql, deployment, and a sensitive-data flow when the data is personal or more). Lean stage 4 is the **Tech plan** (template `tech-stories`, role `tech-lead`): the one approval before coding. It groups up to 40 stories into 1 to 8 milestones (each story in exactly one; the build `order` follows the milestones), checked in code: every acceptance criterion, endpoint and table owned, no dependency cycles. Its output adds `milestones`, `risks`, `coverage` and `plan` (the parts, key choices, stack, APIs, tables, cost, `nfr_plan` and `diagrams`, written in code from stage 3) for the approval screen; it changes through the chat only; the stories are details nobody approves one by one. Lean stage 8 runs in the story's box as template `code`: `lld`, `generate` (handler stubs from the contract, in code) and `logic` (the coding agent, then build, lint and tests in that order), with `reproduce` first for a bug story (`B-n`: a test that fails because of the bug). The NFRs are tested in the story's box, in code: stage 9 times the story's endpoints against `response_ms_p95` (20 calls each; an endpoint it can't call safely is `not_measured`), stage 11 checks sign-in on every endpoint and no personal fields in log calls when `data_sensitivity` is personal or more, and stage 13 runs a 30-second load test at `peak_requests_per_second` (capped at 20 in the sandbox); uptime and hosting regions are `after_production`. Each adds `nfr_checks`; a `missed` one sets `stop`. In lean, stage 6 runs the starting code's tests and stage 7 writes the stack's starting point (no AI) and proposes a CI file a person adds. `inputs.flow` tells the agents which flow the run is. A run with `start_from` `bug` (started by `POST /v1/runs/{id}/bugs`, or by the chat for a story already merged) has stages 0 to 5 copied from the feature by platform-api (0 to 2 only when the feature is lean) and input `bug_kind` (`code`, `design`, `architecture`, `spec`, or empty) and `seeded` (the copied stages, done as version 1). **Triage** runs first: with no kind, the `bug.triage` agent task picks one (`BugTriageOut`; only stages the run has); `code` goes straight to `B-1`, and any other kind waits for a person to confirm it (an approval on stage 4: approve, reject to close the run, or answer item `triage.kind` with another kind). The triage is kept in stage 4's `plan.triage` `{ kind, why, by: reporter | agent | person, confirmed }`. A kind other than code re-runs from its stage (1 spec, 2 design, 3 architecture) with the report as the request; the later run stages are redone and the tech plan keeps to at most 3 `B-n` stories for the fix.

At any time, a `change`, `answer` or `edit` for an earlier stage rewinds the run to that stage. A stage whose inputs changed since it last ran is marked `stale` and re-runs with an `inputs_changed` request. The workflow continues as new when Temporal suggests it, passing `state`.

Input:

```json
{ "run_id": "uuid", "title": "text", "flow": "lean | full", "start_from": "idea | prd", "brief": "text", "prd": "markdown",
  "mode": "review | autopilot | custom", "pause_after": [0, 1, 2], "state": null }
```

**Signal `event`**: everything people do to a run.

```json
{ "type": "approve | reject | change | answer | edit | resolve | retry | pause | resume | mode",
  "stage": 1, "story_id": "", "approval_id": "uuid", "text": "free text",
  "answers": [{ "question": "...", "answer": "..." }, { "item_id": "readiness item", "answer": "..." }],
  "accepted_risks": [{ "item_id": "...", "reason": "..." }],
  "output": { }, "mode": "autopilot", "pause_after": [1], "user": "username" }
```

`approve` and `reject` must carry the open approval's `approval_id`; others are ignored. `edit` saves `output` as a human version.

**A change to the run while stories are built.** A `change`, `answer` or `edit` for stages 0 to 5 (no `story_id`) during the story phase re-plans: the parent signals the running story `hold` (it waits where it is), re-runs from the changed stage through the Tech plan (with its approval), then adds the new plan's stories and signals the running story `replanned` (its code, stage 8, is redone against the new plan unless its pull request is already merged) and `release`. Stories already merged keep their code; stories not started are built from the new plan. `hold`, `release` and `replanned` are internal events between the two workflows.

**Query `state`** returns `{ "stage": 1, "status": "...", "mode": "...", "paused": false, "stages": { "1": { "status", "version", "approved", ... } } }`.

### `StoryWorkflow` (queue `pipeline`, child of the run, workflow ID `run-<run_id>-story-<story_id>`)

The same engine over the per-story stages 6 Readiness, 7 Fix gaps, 8 Code, 9 Unit tests, 10 QA, 11 Security and review, 12 CI build and merge, 13 Deploy, 14 Verify; every activity carries the `story_id`. Input `{ run, story_id, title, repo, new_repo, runtime, mode, pause_after, paused, state }`; result `completed` or `rejected` (the run finishes in its parent). The parent passes on `pause`, `resume` and `mode` events, and events whose `story_id` is this story (a chat change to a story's code is a `change` for stage 8 with its `story_id`); changes to run-level stages re-plan (above).

Each story has a **box** (a sandbox, ADR 0005). Before each stage the worker makes sure it's ready (`PrepareBox`): the running box, or a new one with the story's saved files, or the first time the repository from GitHub (created if `new_repo`) or an empty project without GitHub. The agent gets the box as `inputs.box` (`{ id, address, runtime, repo, github, note, … }`, never a token) and works through its tool API. After stages 7 to 11 the files are saved (`SaveBox`, table `story_boxes`). Before stage 12, `FinishCode` works out the change: with GitHub, a pull request on branch `shipyard/<story>-<run8>-v<n>` (never merged by Shipyard; a retry of the same try keeps the pull request already opened instead of opening another). When the story's pull request is still open, a later try adds a commit to that branch and updates its description instead (`box.head` is the branch's commit the change is worked out from; the branch only moves forward). If a person pushed since, Shipyard's commit goes on top of theirs when they changed other files; when they changed the same files it fails as `SameFiles` (not retried) and the story's next code stage starts from their commit; without, the changed text files go into `inputs.box.change_files` and stage 12's output, where lines that look like a key or password are hidden (`hidden_lines`). Saved files over 50 MB packed fail as `BoxTooBig` (not retried) with a plain message. In lean, the pull request's description is written from the stages' results (`PRDescription`: what and why, what changed, how it was tested, what the reviews found, what to check by hand, the base commit and the approvals), and the merge checkpoint asks GitHub every 3 minutes (`PRState`): merged approves it as `github`, closed without merging rejects it, and a new head commit (a person's push) sends the story back to stage 9 with a request: the next `PrepareBox` has `sync` and loads the branch's newest commit into the box, the tests and checks (9 to 11) run again, and stage 12 keeps the same pull request. A person can still approve or reject in Shipyard. Lean stage 13 is a preview in the box; production says "not connected" until a cluster is. The box is removed when the story ends (`StopBox`). Box stages run up to 60 minutes; a box that went away fails as `SandboxError` and is restored on retry.

### `AskWorkflow` (queue `pipeline`, workflow ID `ask-<uuid>`)

Answers a question about a stage's output without changing it. Input `{ run_id, story_id, stage, agent, question, output, history }`; result `{ answer, model, cost_usd }`. platform-api waits for it (up to 3 minutes).

### `AgentTaskWorkflow` (queue `pipeline`, workflow ID `task-<uuid>`)

Runs one agent task outside a run and returns its result. Input `{ task, input }`; result `{ output, model, cost_usd }`. platform-api waits for it (up to 12 minutes). Tasks:

| Task | Input | Output |
|---|---|---|
| `design_system.propose` | `{ name, description, start: agent \| import, guidelines, preferences, chosen_domains, company, products, catalog, domains, brief? }` | `DesignSystemProposal` |
| `design_system.ask_component` | `{ design_system, component, settings, question }` | `ComponentEdit` |
| `design_system.brief` | `{ name, description, answers, choices, chat, company, products, catalog, domains }` | `DesignBrief` |
| `design_system.component_spec` | `{ design_system, component{name, family, about}, products, catalog }` | `ComponentSpec` |
| `design_system.gap_check` | `{ design_system, components, products, company, catalog }` | `GapCheck` (unknown catalog ids dropped) |
| `bug.triage` | `{ run_id, report, stages }` (the bug run's copied stages) | `BugTriageOut` (a kind not in `can_change` falls back to architecture, then code) |
| `chat.reply` | `{ page{ kind, run_id, stage, story? }, mode, message, pointed_at, run{ flow, … }, stages (0 to 5), stories [{ id, title, state }], story{ id, stages (6 to 14) }?, look?, history }` | `ChatReply` (changes for stages 0 to 4, or 6 to 14 with a `story`; the repository is never changed) |

## Agent activities (queue `agents`, Python)

| Name | Input | Output |
|---|---|---|
| `preflight` | `{ run_id, story_id, stage, agent, inputs, resolutions }` | `{ ready, items: [{ id, kind, title, status, blocking, owner_role, evidence, question, resolutions, answer }], summary, owner_role, cost_usd }` |
| `run_stage` | `{ run_id, story_id, stage, agent, inputs, previous, requests, resolutions }` | `{ agent, output, summary, model, version, provider, spec_hash, cost_usd, latency_ms, attempts }` |
| `stage_prepare` | `{ run_id, story_id, stage, agent, template, inputs, previous, requests, resolutions }` | `{ context, sections: [{ key, title }], keep?: { key: section }, call: { model, cost_usd, latency_ms } \| null }` |
| `stage_section` | the same, plus `{ key, context, done: { key: section }, problems: [string] }` | `{ key, ok, output, problems: [string], call, more?: [{ key, title }], redo?: { key: [string] } }` |
| `stage_finish` | the same, plus `{ context, done }` | as `run_stage` |
| `ask_stage` | `{ run_id, story_id, stage, agent, question, output, history }` | `{ answer, model, cost_usd }` |
| `agent_task` | `{ task, input }` | `{ output, model, cost_usd }` |

`inputs` is `{ title, start_from, brief, prd, flow, product, stages: { "<n>": <approved output of stage n> }, box? }`. For a story's stages, `stages` holds the run-level stages it depends on and the story's own. `product` is the snapshot taken when the run started (`{ id, name, description, kind, repos, look }`, where `look` is the product's combined design system), without uploaded map files; it's absent for a run with no product. Stage 2 (`ux-designer`) copies `look.brand`, `look.styles` and `look.maps` onto the prototype. `requests` are the change requests and answers since the last version; `resolutions` are the `resolve` events for the current readiness check.

Readiness item status is `pass`, `fail`, `warn` (non-blocking failure), `resolved` (answered) or `accepted` (risk accepted with a reason).

Errors use `ApplicationError` types `InvalidInput`, `SpecError` (not retryable), `GatewayError` (retryable unless the gateway returned a 4xx other than 429), `InvalidAgentOutput` and `WebError` (retryable), and `SandboxError` (the box went away or refused a call; not retried blind). `RepoTaken` (not retried): a new product's repository name is taken by a repository Shipyard didn't make; Shipyard never writes to it. Shipyard knows its own repositories by GitHub's id, recorded when it creates them (table `made_repos`), never by their description. Text from people and models goes into the pull request as plain text (no links, HTML, headings or @mentions).

Stage outputs are in `apps/web/src/api/outputs.ts`. Any output may carry `stop` (text): the reason the stage waits for a person even in autopilot.

## Go activities (queue `pipeline`)

`SetStageStatus`, `LoadInputs`, `LoadVersion`, `SaveReadiness`, `SaveVersion`, `ApproveVersion`, `CreateApproval`, `CloseApproval`, `SetApprovalVersion`, `SetRunControl`, `FinishRun`, `AgentTask` (an agent task inside a run, such as `bug.triage`); for stories' boxes `PrepareBox`, `SaveBox`, `FinishCode`, `PRState`, `StopBox` (the only holders of the GitHub token and the sandbox service's key). Their structs are in `services/pipeline-worker/internal/activities`. All are idempotent: IDs come from the workflow (`SideEffect`), and inserts ignore duplicates.
