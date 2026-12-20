---
name: output-security
description: What great output looks like for stage 10, Security and review. Load with design-principles.
---

## Stage 10 output: Security and review

**The job:** One sentence says whether anything blocks the merge.

**Do:**
- **Blocking verdict first,** then findings per scanner (semgrep, gitleaks, Trivy).
- **Each finding:** severity, file:line, rule, one-line explanation, how to fix.
- **Code review:** a verdict, a 2-sentence summary, then comments by severity (blocker → suggestion → nit).

**Avoid:** listing every low-severity finding first; review comments without a file and line.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
