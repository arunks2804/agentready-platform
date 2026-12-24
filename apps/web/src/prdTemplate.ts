// The one-page PRD template. Keep in step with templates/prd.md (the agents use skills/prd-template.md).
export const PRD_TEMPLATE = `# PRD: <feature name>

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

## Services touched (optional)
The services or repositories you expect to change. Discovery fills this in if you don't know.

## Constraints
Security, privacy, compliance, performance and compatibility limits that apply.

## Open questions
What isn't decided yet, and who decides it.
`;
