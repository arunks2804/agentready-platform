---
name: prd-quality
description: Checklist for judging whether a PRD is ready for design.
---

## PRD quality checklist

**Required sections** (report any that are missing or empty in `missing_sections`):
Problem, Users, Goals, Non-goals, Requirements, Success metrics.

**Recommended** (ask about them only if their absence affects design): Constraints (security, compliance, performance), Dependencies, Rollout, Open questions.

For each requirement, check:
1. **Clear** — one reading only; no "fast", "easy", "user-friendly", "etc." without a definition.
2. **Testable** — someone could write an acceptance test for it.
3. **Scoped** — it says who, what and when; edge cases (errors, limits, empty states) are covered or explicitly out of scope.
4. **Consistent** — it doesn't contradict another requirement, a non-goal or a metric.
5. **Measurable success** — every goal maps to at least one metric with a baseline, target and time frame.

Also check: data and privacy (personal or payment data named and protected), failure behaviour (what happens when a dependency is down), and who approves the release.
