---
name: output-breakdown
description: What great output looks like for stage 3, Breakdown into stories. Load with design-principles.
---

## Stage 3 output: Breakdown into stories

**The job:** Each story is one pull request a reviewer can understand from its card.

**Do:**
- **One story = one PR in one repository**, sized S (< 1 day) or M (1–2 days). L means split it.
- **Title is the outcome**, starting with a verb: "Send the receipt email when a payment settles".
- **User story in one sentence:** As a…, I…, so that….
- **2–4 acceptance criteria**, Given / When / Then, each testable by the QA agent.
- **Order by dependency, then value.** The first story should deliver something visible.
- Link each story to PRD requirements (R1…) and the prototype screen it implements.

**Avoid:** stories that are tasks ('add model'); hidden dependencies; acceptance criteria nobody can test.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
