# Plan: the lean flow

Status: built (see "Where it stands"). The Requirements doc and product NFRs replaced the Idea brief and Spec on 2027-01-01.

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

## What people see: 6 stages, 5 approvals

Lean is not "small features only": a whole app can be built with it. It cuts the process people go through (fewer,
shorter documents to approve), while the agents keep as much detail inside as they need.

| Stage | What it produces | Who approves |
|---|---|---|
| **1. Research** | The problem, who has it, why now, the riskiest assumption; the market (industry, regions, TAM/SAM/SOM with sources) and competitors. An internal tool gets "who uses it" instead of a market size | Nobody: it moves on by itself and becomes page 1 of the Requirements |
| **2. Requirements** | One doc of up to 3 pages. **Why:** problem, market, goals. **What:** personas, feature areas with one-line requirements (`R-n`) and the key journeys. **How well:** the NFRs, scope and risks. No user stories | **PM approves**, once every guessed NFR number is confirmed |
| **3. Design** | The functional prototype built from the personas and journeys, how fast each journey gets to the answer, and how the design meets the NFRs | **Design lead approves** |
| **4. Tech plan** | How each NFR is met, the diagrams, the parts, key choices, stack, APIs, milestones in build order and risks. The pieces of work sit under "Show details" | **Tech lead approves** (one approval before any code) |
| **5. Build** | Each piece of work built and checked in its sandbox, milestone by milestone, with its endpoints timed against the NFR | Moves on by itself unless a check says stop |
| **6. Ship** | One pull request per piece of work, merged on GitHub, a preview with a short load test, then production | **Merge** (on GitHub) and **production** |

## NFRs belong to the product

- A product's NFRs are set on its page by the PM or tech lead: response time (p95), time to an answer, people at
  once, peak load, users at launch and in a year, data sensitivity, uptime, hosting regions, a monthly cost limit,
  and up to 5 others. Each number shows what it means in plain words and what it costs.
- Every run starts from them. The Requirements agent fills only what the product lacks (marked "default: confirm
  it") and may change a product number for this run only with a reason. The PM can't approve until every default is
  confirmed; "make this the product default" is on the product page.
- Every later stage uses them: Design (fast to the answer, how the design meets them), the Tech plan (a row per
  NFR: how, tested at; the cost within the limit), Build (endpoint timings), Security (data protection) and the
  preview (a load test). Uptime and regions say "checked after production".

## Changing things

- **Requirements:** a form editor (goals, personas, requirements, journeys, NFR numbers, scope) or the chat. Saving
  makes a new version; the checks run again in code.
- **Everything else goes through the chat:** point at a part (a screen, a section, a piece of work), then type. The
  product's NFRs are edited on the product page.

## Each stage as Temporal steps

Every stage starts with **Readiness** (code only: are the inputs enough? If not, list the gaps and ask before any
work) and ends with **Assemble** (code only: build the output, the page people see and the data agents use).

### 1. Research
1. Readiness: there is an idea of at least a few sentences. The research planner's queries run on the web, best
   effort; with no web access the figures say "estimate, no sources".
2. Problem: who has it, why now, the riskiest assumption. Check: every field filled; guesses marked.
3. Market: industry, regions, TAM/SAM/SOM each with how it was worked out and its sources, competitors. Check:
   figures cite real sources or are marked estimates; an internal tool names its teams and how many people.
4. Assemble: the research page and slides. No approval.

### 2. Requirements
1. Readiness: the research (or a pasted brief or PRD) names a user and a problem.
2. Goals and personas: up to 3 goals with a number each; 2 to 4 personas with job, pain and device.
3. Feature areas: up to 8 areas, each with one-line requirements `R-n`: priority, release (first or later),
   persona, and 1 to 3 done-when checks for the first release. Check: every goal is served; a first-release
   must-have exists; personas are real.
4. Key journeys: 1 to 4, each a persona, a job, the steps and the requirements it uses, going all the way to the job
   done. Checks: every persona with a first-release must-have gets a journey; every first-release must-have is in a
   journey, or left out only as setup, admin or background work (never "a separate flow" or "not core").
5. NFRs: from the product, the rest guessed and marked. Checks: users and peak load fit together; users in a year
   reaches any user number in the goals; "other" holds qualities, not goals; a cost limit below the smallest shape
   is flagged; the data sensitivity matches what the requirements handle.
6. Scope: out of scope, open questions, risks.
7. Assemble: the three pages, and `requirements` so later stages read it as a PRD.

### 3. Design
- The design steps already built (docs/plans/design-process.md). In lean, Define keeps the Requirements' personas
  and journeys and adds the concept and principles.
- Fast to the answer: each journey reaches the job in at most 3 steps; an answer shows on the first screen, not a
  list to go and find; answers stream in rather than behind a spinner. The critic says how fast each journey is.
- The hand-off says how the design meets the NFRs in plain statements ("card numbers masked except the last 4").
- Lean shows the prototype and short screen notes; the full design document is a download.

### 4. Build (run part: plan once)
1. Readiness: every user story has a screen or a reason; NFRs are numbers; the design's actions and data are clear.
2. Architecture (light): parts, 2 or 3 decisions in plain words, rough monthly cost, and a row for every NFR (how
   it's met, where it's tested). Starts from the simplest shape (one service plus Postgres) and adds a queue, cache
   or more services **only when an NFR number needs it**, saying which number. Check: every requirement has a flow;
   every part is used; every addition names the NFR that needs it; every NFR has a row; the cost is within the
   limit. Code then draws the diagrams: architecture, a system flow per key journey, the data model from
   schema.sql, deployment, and a sensitive-data flow when the data is personal or more.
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
- A bug reported in the app (by a person, by QA, or later by monitoring) becomes a **bug run** with a **bug story**
  that runs the story part of Build and Ship, with one extra first step: **write a test that reproduces it**. No
  reproduction, no fix: a person is asked. A person always merges the fix.
- **Where is the fix?** The bug form asks: unsure, code, design, architecture or spec. When the reporter is unsure, a
  triage agent decides. A code fix goes ahead by itself; any other kind waits for a person to confirm it or pick
  another kind with one click. The bug run starts at that stage: the stages before it are copied from the feature,
  the later ones are redone for the fix (at most 3 stories).
- Optionally mirrored to GitHub Issues. No separate bug system.

### The chat on every stage
- Every stage has the run's chat: Research, Requirements and Design (changes to their parts), the Tech plan ("use NATS instead
  of Kafka" redoes the architecture, the contracts and the stories), each story's code ("change this code" sends
  that story back to its code; the same pull request is updated), and Preview and Ship (answers, and fixes proposed
  as changes).
- The chat only proposes; a person with the stage's role makes the change (PM for Idea and Spec, design lead for
  Design, tech lead for the Tech plan and code; a PM can make any). Changes to the run's stages can be undone; a
  story's code is changed again by asking.
- A new Tech plan while stories are built: the story being built waits, and once the new plan is approved its code
  is brought up to date. Merged stories keep their code: a change to one becomes a fix run of its own. A story that
  hasn't started can't be changed yet (change the Tech plan instead).

### People's own pushes
- Anyone can push to a story's branch. While its pull request waits, Shipyard notices a new commit within about 3
  minutes, syncs the box to it, runs the tests and checks again and keeps the same pull request (it adds commits to
  the branch instead of opening a new one).
- Shipyard never overwrites a person's commits: its own commit goes on top of theirs, and if they changed the same
  files it stops and says which, instead of committing.

## Coding tools (decided)
- Rule-based tools do everything they can: stack templates, generators from `openapi.yaml` and `schema.sql`,
  formatters, linters, test runners, secret scans. They cost nothing and give the same result every time.
- Shipyard's own agent writes only what's left (the logic, following the LLD) and fixes failures, using models from
  the gateway. No outside coding agent (Aider, OpenHands) for now.

## When a person is asked
After 3 failed tries, or when a check says stop. The inbox item shows the failing check and its exact error, the
change so far, and what each try did. The person can: give a hint and retry, take over (push to the story's branch;
Shipyard syncs and rechecks), split the story, or stop it (the run continues without it).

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
- **Pipeline worker:** the stage list per flow; Research, Requirements, Build (plan) and Build (story) as template-steps
  stages; Ship as steps with a GitHub signal or timer; PR description from the run's results.
- **Agent runtime:** new step functions and agents for the brief, the lean PRD steps, the light architecture,
  contracts and technical stories, the LLD, and the reproduce-first bug step; code checks for each; stack templates.
- **Web:** the 6 stages and their steps on the run page; one-page views for the brief, spec and architecture; the
  bug report button; the flow choice.
- **Contracts:** temporal.md and the OpenAPI spec for the new inputs and outputs.

## Order of work
1. The flow setting, the stages on the run page, and Idea and Spec as steps (user stories, NFR numbers).
2. Build (plan): light architecture, contract files and technical stories, as steps.
3. Build (story): readiness that runs the build, stack templates, LLD, generate, the check order, catch-up with
   main, as steps.
4. Ship: the PR description, waiting for the merge, preview deploy, the production gate.
5. Bugs reported in the app, fixed reproduce-first.
6. Later: stories side by side, stacked branches, links between runs, the fair queue, Full-flow extras.

Each part ships with tests, runs the code-reviewer and security-reviewer agents, and is shown in the demo before
the next starts.

## Where it stands (2027-01-01)
- Built since: the Requirements doc (research, three pages, form editor, confirm the guessed NFRs), product NFRs,
  Design's fast-path checks and NFR statements, the Tech plan's NFR table and diagrams, and the NFR checks in
  Build, Security and the preview. Real endpoint timings and load tests need the sandbox, so they have only run
  against a fake box in tests.
- Parts 1 to 5 are built, with tests, in the engine, agents, API, web app and demo. Part 6 is later.
- Also built: the Tech plan approval (milestones, no 12-story cap), bug triage, the chat on every stage and
  noticing people's own pushes.
- Checked by tests and in the demo only. A real run (sandbox, GitHub, models) hasn't been tried yet.
- Catching up with main before the merge is left to GitHub's own "Update branch" for now; a light retest after
  it is not built.
- The merge and people's pushes are noticed by asking GitHub every 3 minutes, and only while the pull request waits
  at the merge; a webhook can replace it once Shipyard has an address GitHub can reach.
- During a re-plan, a story the new plan drops still finishes, and stage 5 (the repository) may run again.

## Decided
- Research moves on by itself; the PM approves the Requirements, where wrong guesses are caught (5 approvals).
  Runs started before keep the brief approval.
- Until a production cluster is connected, each story ends at the preview in its sandbox on the local cluster, and
  Production says "not connected". Connecting a cloud cluster later turns Production on, behind a person's approval.
