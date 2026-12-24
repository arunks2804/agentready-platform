---
name: prd-quality
description: Checklist for judging whether a PRD is ready for design, and short enough to work from.
---

## PRD quality checklist

**Required sections** (report any that are missing or empty in `missing_sections`):
Problem, Users, Goals, Non-goals, Requirements.

**Optional sections** (ask about them only if their absence affects design): Services touched, Constraints, Open questions.

For each requirement, check:
1. **Clear**: one reading only; no "fast", "easy", "user-friendly", "etc." without a definition.
2. **Testable**: it has an acceptance criterion a test could check.
3. **Scoped**: errors, limits and empty states are covered or explicitly out of scope.
4. **Consistent**: it doesn't contradict another requirement, a non-goal or a goal.

For goals: each has a metric with a baseline, a target and a time frame.

Also check: personal or payment data is named and protected; failure behaviour when a dependency is down is stated.

**Length**: the PRD should fit on about one page. Suggest cutting background, repetition and anything an agent can't act on.
