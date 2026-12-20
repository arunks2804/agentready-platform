---
name: output-verify
description: What great output looks like for stage 13, Verify and operate. Load with design-principles.
---

## Stage 13 output: Verify and operate

**The job:** Healthy or not, in one word, with the evidence.

**Do:**
- **The verdict first:** healthy, degraded or rolled back, with the watch window.
- **3 small charts:** error rate, latency, traffic, each with the pre-release baseline and the rollback threshold.
- **Smoke tests** as a checklist. **Findings** go back to readiness, listed here.

**Avoid:** charts without baselines; a verdict without the data behind it.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
