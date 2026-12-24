# PRD: Merchant payouts page

## Problem
Merchants on Nova don't know when they will be paid. Support gets about 300 tickets a week asking "where is my payout?".

## Users
- Merchant owners, in the Nova merchant dashboard.
- Merchant finance staff, who reconcile payouts.

## Goals
| Goal | Metric | Baseline | Target | By |
|---|---|---|---|---|
| Fewer payout tickets | Support tickets tagged "payout" per week | 300 | 100 | 60 days after launch |
| Merchants check payouts | Weekly active merchants on the page | 0 | more often | |

## Requirements
1. A Payouts page lists payouts with date, amount, status (scheduled, paid, held) and bank account (last 4 digits).
   - Acceptance: Given a merchant with payouts, when they open Payouts, then they see each payout's date, amount, status and account.
2. Merchants can filter by date range and status.
3. Merchants can export the list.
4. The page loads fast.
5. Held payouts show a reason.
   - Acceptance: Given a held payout, when it is listed, then its hold reason is shown.

## Constraints
Bank account numbers are never shown in full.
