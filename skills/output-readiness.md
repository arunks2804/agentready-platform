---
name: output-readiness
description: What great output looks like for stage 5, Repository readiness. Load with design-principles.
---

## Stage 5 output: Repository readiness

**The job:** The owner sees in five seconds whether agents can work in this repository, and what to fix first.

**Do:**
- **The score and the verdict first** (ready / nearly / not ready), then counts of pass / warn / fail.
- **Group checks by category** (docs, tests, API, CI, security, structure). Failing checks first inside each group.
- **Evidence for every check**: the file or command that proves it.
- **Mark what the Fix Agent can fix**, and what blocks coding agents.

**Avoid:** a flat list of 40 checks with no order; a score without evidence.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
