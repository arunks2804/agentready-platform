# Plan: the lean flow

Status: draft for review. Nothing here is built yet.

## Why
- Startups need to ship fast, and big companies are moving the same way. Lean is the **default**; the current
  15-stage flow stays as **Full** for teams that want every document and gate.
- People see short pages and make the decisions. Agents get exact, checkable inputs (user stories, NFR numbers,
  contract files), not long prose. One source of data, shown two ways.
- Every stage still runs on Temporal, **as steps**: readiness first, each step checked in code, redone up to 3 times
  with the problems, then it stops for a person; finished steps survive a crash or a retry. Lean means fewer
  documents and approvals, not less structure.
- No Jira. GitHub (branches, pull requests, CI, merge queue) is required for Ship. Jira or Linear sync can come later
  as an optional connector.

## What people see: 5 stages, 5 approvals

| Stage | What it produces | Who approves |
|---|---|---|
| **1. Idea** | A one-page brief: problem, who has it, why now, alternatives, success measure, riskiest assumption | **The person who gave the idea approves** (skipped when starting from a brief or PRD) |
| **2. Spec** | A one-page PRD: goals with numbers, scope in and out, user stories with acceptance criteria, NFR numbers | **PM approves** |
| **3. Design** | The functional prototype and screen notes; the full design document is a download | **Design lead approves** |
| **4. Build** | A light architecture, contract files, technical stories, then each story built and checked in its sandbox | Moves on by itself unless a check says stop |
| **5. Ship** | One pull request per story with a full description, merged on GitHub, a preview deploy, then production | **Merge** (on GitHub) and **production** |

## Each stage as Temporal steps

Every stage starts with **Readiness** (code only: are the inputs enough? If not, list the gaps and ask before any
work) and ends with **Assemble** (code only: build the output, the page people see and the data agents use).

### 1. Idea
1. Readiness: there is an idea of at least a few sentences.
2. Brief: the one-page lean brief. Check: every field filled; guesses marked as guesses.
3. Assemble: the page, and slides as an export.

### 2. Spec
1. Readiness: the brief (or a pasted brief or PRD) names a user and a problem.
2. Users and goals: who, and goals with a number each. Check: every goal has a number and a way to measure it.
3. User stories: "As a … I can … so that …" with Given/When/Then criteria, grouped in epics when there are many.
   Check: every goal has a story; every story has criteria; ids are stable (US-1 …).
4. NFR numbers: users, peak load, data sensitivity, uptime, regions. The agent proposes defaults from the brief and
   marks them; a person changes any of them on the page. Check: every NFR is a number or an explicit "not needed".
5. Scope: what's out, and the open questions.
6. Assemble: the one-page PRD. Extra sections (analytics, compliance, integrations) appear only when they apply.

### 3. Design
- The design steps already built (docs/plans/design-process.md), checked against the **user stories** instead of
  only the requirements: every story has a screen and a journey, or a reason it needs none.
- Lean shows the prototype and short screen notes; the full design document is a download.

### 4. Build (run part: plan once)
1. Readiness: every user story has a screen or a reason; NFRs are numbers; the design's actions and data are clear.
2. Architecture (light): parts, the diagram, 2 or 3 decisions in plain words, rough monthly cost. Starts from the
   simplest shape (one service plus Postgres) and adds a queue, cache or more services **only when an NFR number
   needs it**, saying which number. Check: every user story has a flow; every part is used; every addition names the
   NFR that needs it.
3. Contracts as files: `schema.sql` (tables and migrations, named by time) and `openapi.yaml`. Check: the SQL runs;
   the OpenAPI file is valid; every screen action has an endpoint; every endpoint uses tables that exist.
4. Technical stories: each user story split into pieces small enough for one pull request (database, API, screens,
   tests), each with `depends_on`. Check: every acceptance criterion is covered; every endpoint and table belongs to
   a story; no cycles.
5. Repository: the product's repository, or a new private one Shipyard creates (only one run per product may create
   it; a name taken by a repository Shipyard didn't make stops for a person).
6. Assemble: the architecture page (diagram, decisions, cost), the contract files, the story list.
- Fine details (topics, partitions, indexes, libraries) are decided in each story's LLD and code, shown only on
  request.

### 4. Build (story part: one child workflow per story, in its sandbox)
1. Readiness: the build and tests **actually run** on the starting code. If main is already broken, stop and say so.
2. Starting point (new repository only): a fixed template for the stack, written by code, not AI: build file, test
   and lint commands, one passing test, AGENTS.md, .gitignore and a standard CI workflow. A person approves the CI
   file once per repository.
3. LLD: the files and modules that change, the main functions, the flow including failures, and the tests that prove
   it. Check: it stays inside the story and names its tests.
4. Generate (code, no AI): API handlers and types from `openapi.yaml`, migrations from `schema.sql`.
5. Write the logic: the AI fills in what's left, following the LLD.
6. Quick checks (code): build, lint, unit tests and regression (all existing tests). Failures go back to step 5 with
   the exact error.
7. QA in the sandbox: the story's acceptance criteria and the design's journeys, plus integration with a real
   database.
8. Code review and security review, last, on the final code. Their fixes go back to step 5.
9. Light retest after fixes: the automated tests always; QA again only if the fix changed behaviour; the reviews
   again only on the changed lines. A second failure asks a person.
10. Catch up with main (rebase) and rerun the quick checks. If tests fail, run them on main alone: if main fails too,
    the story waits and says main is broken; if only the story fails, it's fixed in step 5. A conflict the AI can't
    resolve asks a person, showing the files.

### 5. Ship (per story)
1. Pull request, opened once, at the end, with a description written by code from the run's results: what and why
   (user story, requirement ids, link to the run), what changed (files by area, new endpoints, migrations), how it
   was tested (counts, QA journeys), what the reviews found and how it was fixed, the main commit it's based on,
   what to check by hand, and who approved what.
2. Merge: a person merges on GitHub (through the merge queue when the repository uses one). Shipyard waits for
   GitHub's event: a webhook when Shipyard can be reached; otherwise a Temporal timer that checks the pull request
   every few minutes (local clusters can't receive webhooks).
3. Preview deploy of main with the story, and a check that the user story's journeys work there.
4. Production: needs a person's approval and a connected cluster; until then it says "not connected".

### Bugs
- A bug reported in the app (by a person, by QA, or later by monitoring) becomes a **bug story** and runs the story
  part of Build and Ship, with one extra first step: **write a test that reproduces it**. No reproduction, no fix: a
  person is asked. A person always merges the fix.
- Optionally mirrored to GitHub Issues. No separate bug system.

## Coding tools (decided)
- Rule-based tools do everything they can: stack templates, generators from `openapi.yaml` and `schema.sql`,
  formatters, linters, test runners, secret scans. They cost nothing and give the same result every time.
- Shipyard's own agent writes only what's left (the logic, following the LLD) and fixes failures, using models from
  the gateway. No outside coding agent (Aider, OpenHands) for now.

## When a person is asked
After 3 failed tries, or when a check says stop. The inbox item shows the failing check and its exact error, the
change so far, and what each try did. The person can: give a hint and retry, take over (push to the story's branch;
Shipyard rechecks), split the story, or stop it (the run continues without it).

## Several stories and several people
- First version: stories run one at a time, each starting from main after the previous story merged.
- Later: independent stories run side by side; a dependent story starts from the branch it needs (stacked) and
  GitHub retargets it when that merges; Breakdown shows other open runs' stories on the same service so they can be
  linked; Architecture warns when two runs change the same endpoint; a fair queue shares sandboxes, models and budget
  per person.

## Full flow
- Keeps the current stages and adds what Lean doesn't show: the full MRD, the full PRD, the design document as a
  page, HLD and ADR approval, backlog approval, a QA environment and staging, and Jira sync later.
- Built from the same steps: Full turns on more steps and more approvals; it isn't a second engine.
- Runs started before Lean keep their flow (Temporal versioning).

## What changes in the code
- **Run input:** `flow: "lean" | "full"`, lean by default; the New run page and product settings choose it.
- **Pipeline worker:** the stage list per flow; Idea, Spec, Build (plan) and Build (story) as template-steps
  stages; Ship as steps with a GitHub signal or timer; PR description from the run's results.
- **Agent runtime:** new step functions and agents for the brief, the lean PRD steps, the light architecture,
  contracts and technical stories, the LLD, and the reproduce-first bug step; code checks for each; stack templates.
- **Web:** the 5 stages and their steps on the run page; one-page views for the brief, spec and architecture; the
  bug report button; the flow choice.
- **Contracts:** temporal.md and the OpenAPI spec for the new inputs and outputs.

## Order of work
1. The flow setting, the 5 stages on the run page, and Idea and Spec as steps (user stories, NFR numbers).
2. Build (plan): light architecture, contract files and technical stories, as steps.
3. Build (story): readiness that runs the build, stack templates, LLD, generate, the check order, catch-up with
   main, as steps.
4. Ship: the PR description, waiting for the merge, preview deploy, the production gate.
5. Bugs reported in the app, fixed reproduce-first.
6. Later: stories side by side, stacked branches, links between runs, the fair queue, Full-flow extras.

Each part ships with tests, runs the code-reviewer and security-reviewer agents, and is shown in the demo before
the next starts.

## Where it stands (2026-12-31)
- Parts 1 to 5 are built, with tests, in the engine, agents, API, web app and demo. Part 6 is later.
- Checked by tests and in the demo only. A real run (sandbox, GitHub, models) hasn't been tried yet.
- Catching up with main before the merge is left to GitHub's own "Update branch" for now; a light retest after
  it is not built.
- The merge is noticed by asking GitHub every 3 minutes; a webhook can replace it once Shipyard has an address
  GitHub can reach.

## Decided
- The person who gives the idea approves the agent's brief before Spec starts (wrong guesses are caught early).
- Until a production cluster is connected, each story ends at the preview in its sandbox on the local cluster, and
  Production says "not connected". Connecting a cloud cluster later turns Production on, behind a person's approval.
