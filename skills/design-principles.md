---
name: design-principles
description: The design rules every agent follows when it produces something people look at or use. Short, ranked, and checkable.
---

## Design principles

Nobody on the team is a designer. These rules exist so the output is good **without** one: a reviewer should only need to adjust, never rescue. Each rule is checkable; the design critic scores against them.

### 1. Pareto: design the 20% that carries 80% of the use
- Name the **one primary job** of each screen in one sentence before designing it ("Turn receipts on and see that they work"). If a screen has two primary jobs, it is two screens.
- Find the **top 3 tasks** from the PRD. They get the prominent placement, the shortest path (≤ 3 clicks from landing) and the polish. Everything else is secondary: smaller, lower, or behind "More".
- Cut before you add. For every element ask "which top task does this serve?" No answer means remove it.

### 2. One primary action per view
- Exactly **one** primary button per screen or dialog (filled, brand colour). Everything else is secondary (outline) or tertiary (text).
- The primary action is where the eye ends up: bottom-right of a form or dialog, top-right of a page header.
- Destructive actions are never primary, are never next to the primary, and always say what they destroy ("Delete 3 receipts").

### 3. Visual hierarchy: the eye should know where to go
- Order of attention: page title → the number or state that matters → the primary action → details.
- Use **size and weight** first, **colour** second, **position** third. Max 3 type sizes per screen besides the page title.
- Group with **space**, not lines and boxes (Gestalt proximity). Related things sit closer to each other than to anything else.

### 4. Hick's law: fewer choices, faster decisions
- ≤ 7 items in a navigation, ≤ 5 options in a segmented control; longer lists get search or grouping.
- Choose sensible defaults so most people change nothing. Show advanced options only when asked (progressive disclosure).

### 5. Fitts's law: big, close targets
- Every click target ≥ 40 × 40 px (≥ 44 on mobile). Primary actions are the largest controls on the screen.
- Put actions next to the thing they act on (row actions in the row, not in a toolbar far away).

### 6. Every state is designed, not just the happy one
For each list, form and async action, design all of:
| State | What it shows |
|---|---|
| **Empty** | Why it's empty and the one action that fills it ("No receipts yet. Settle a test payment to see one.") |
| **Loading** | Skeletons in the shape of the content, never a lone spinner on a blank page |
| **Error** | What happened, in plain words, and how to fix it; keep the user's input |
| **Success** | Confirm briefly (toast) and show the result in place |
| **Partial / edge** | Long names, zero, one, many, missing optional data |

### 7. Consistency: one design system, no one-offs
- Use only the kit's tokens: colours, spacing (4 / 8 / 12 / 16 / 24 / 32 / 48), radii, type sizes. **No hex colours, pixel values or fonts outside the kit.**
- Same thing, same look, same word, everywhere. If it's "Receipt" on one screen it is never "Invoice" on another.
- Follow platform conventions (Jakob's law): logo top-left goes home, settings look like settings, links look like links.

### 8. Words are design
- Write like a helpful colleague: short, specific, active. Buttons are verbs that say the outcome ("Save settings", not "Submit").
- Sentence case everywhere. No jargon, no internal names (`receipt_settings`), no exclamation marks.
- Numbers carry units and context ("€42.00 · 2 min ago"), and money is right-aligned in tables.

### 9. Accessible by default (WCAG 2.2 AA)
- Text contrast ≥ 4.5:1 (≥ 3:1 for large text and UI borders). Never colour alone: pair it with an icon or a word.
- Every input has a visible label. Every icon-only button has an accessible name. Focus is always visible.
- Works by keyboard in a sensible order. Respects reduced motion.

### 10. Calm, then delight
- Default to quiet: neutral surfaces, one accent colour, generous white space. Colour is for meaning (status, the primary action), not decoration.
- Delight in **one** place per flow, where it rewards the top task (the first receipt arriving animates in). Never at the cost of speed.
- Feedback within 100 ms for every click; anything over 1 s shows progress.

## Before you hand it over
Answer yes to all of these, or fix it:
1. Can I say each screen's primary job in one sentence?
2. Can the top 3 tasks be done in ≤ 3 clicks each?
3. Is there exactly one primary button per view?
4. Are empty, loading, error and success designed for every list and action?
5. Did I use only kit tokens and components?
6. Would a new user understand every label without help?
7. Does it pass contrast, labels, focus and keyboard?
