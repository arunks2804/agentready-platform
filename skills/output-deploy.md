---
name: output-deploy
description: What great output looks like for stage 12, Deploy. Load with design-principles.
---

## Stage 12 output: Deploy

**The job:** Where the release is, and what promoting it will do.

**Do:**
- **Staging → production as two cards** with status, version, URL, pods ready.
- **What's in the release** in 3–5 bullets.
- **The promote action states its consequence:** "Promote 1.9.41 to production (3 pods)".

**Avoid:** deploy logs instead of status; a promote button without saying what it ships.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
