---
name: output-build
description: What great output looks like for stage 7, Build. Load with design-principles.
---

## Stage 7 output: Build

**The job:** A reviewer understands the change from the plan and one key diff, without opening every file.

**Do:**
- **The PR card first:** title, repo, branch, +/−, checks.
- **The agent's plan in 3–6 steps,** in the order it did them.
- **Files changed, newest-first by importance;** added vs modified marked.
- **One key diff:** the change that matters most, not the whole PR.
- **The UI matches the approved prototype** screen for screen: same components, labels and states.

**Avoid:** a 2,000-line diff dump; a plan that doesn't match the diff; UI that drifts from the prototype.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
