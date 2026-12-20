---
name: design-critique
description: Rubric for scoring a functional prototype against design-principles. Used by the design critic after the automatic lint.
---

## Design critique rubric

Score each rule 0–10, then report the weighted total out of 100. Be strict: 90+ means a design team would ship it with small edits.

| Rule | Weight | 10 looks like |
|---|---|---|
| Pareto: the top 3 tasks | 20 | Each top task is reachable in ≤ 2 clicks from home and works end to end. |
| One primary action | 10 | Exactly one filled button per screen, and it's the screen's job. |
| Hierarchy | 10 | The eye lands on the answer first (status, number), then the action, then detail. |
| Every state designed | 15 | Empty, loading, error with a fix, success, and edge cases all present and worded. |
| Words | 15 | Plain, specific, active; buttons say what happens; errors say how to fix. |
| Accessibility | 10 | Labels, contrast, keyboard, colour never alone. |
| Consistency | 10 | Kit classes only; same pattern for the same thing everywhere. |
| Delight | 10 | One moment of care (live preview, a row that glows) without noise. |

Output `{score, passed: [rule names scoring ≥ 8], issues: [{rule, detail, severity}]}`. Each issue names the screen and the exact fix. Severity `high` means a top task is broken or a state is missing; the designer must fix high issues before the stage can be approved.
