---
name: prd-template
description: The one-page PRD template. Enough for agents to design, plan and test from; nothing more.
---

## The PRD template (about one page, under 1,000 words)

```markdown
# PRD: <feature name>

## Problem
Who has the problem, what it costs them today, and the evidence (numbers, tickets, quotes).

## Users
The people who will use this, by role. One line each.

## Goals
| Goal | Metric | Baseline | Target | By |
|---|---|---|---|---|
| <outcome> | <how it is measured> | <today> | <target> | <date or days after launch> |

## Non-goals
What this will not do, so nobody builds it.

## Requirements
1. <one behaviour, one reading>
   - Acceptance: Given <context>, when <action>, then <observable result>.
2. ...

## Services touched (optional)
The services or repositories you expect to change. Discovery fills this in if you don't know.

## Constraints
Security, privacy, compliance, performance and compatibility limits that apply.

## Open questions
What isn't decided yet, and who decides it.
```

Rules for every PRD:
- Every requirement has at least one acceptance criterion a test could check.
- Every goal has a metric with a baseline and a target.
- No padding: no background essays, no restating the template, no "the system shall be user-friendly".
