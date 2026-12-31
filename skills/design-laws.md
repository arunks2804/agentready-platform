---
name: design-laws
description: The rules every screen is designed and documented against, each with how to apply it and a good and a bad example. Screen notes and the critic use these rule names exactly.
---

## The screen rules

Each screen's notes say, for **every** rule below, how it was applied (`applied: true`) or why it doesn't apply on that screen (`applied: false`). Use the rule name exactly as written. Code checks what it can; a claim that fails a check sends the screen back.

| Rule | Apply it like this | Good | Bad |
|---|---|---|---|
| `pareto` | The screen's top task is the biggest, highest thing; everything else is smaller or behind "More". | "Log workout" button first, history below. | Six equal tiles. |
| `one-primary-action` | Exactly one filled (primary) button, for the screen's job. Others are outline or text. | One "Save plan"; "Cancel" is text. | "Save", "Publish" and "Share" all filled. |
| `hierarchy` | Title → the number or state that matters → the main action → details. Size and weight first, colour second. | Big "3 workouts this week", then the button. | Everything the same size. |
| `every-state` | Empty (why + the one action), loading (skeleton), error (what + how to fix, input kept), success (toast), edge cases. | "No workouts yet. Log your first one." | A blank table. |
| `hick` | ≤ 7 nav items, ≤ 5 options in a choice; sensible defaults; advanced options behind a toggle. | 3 plan types, the usual one preselected. | 12 radio buttons. |
| `fitts` | Targets ≥ 44 px; the main action large and near where the eye and thumb end; row actions in the row. | Full-width "Start" at the bottom on mobile. | A tiny link far from the form. |
| `miller` | Don't make people remember: show what they chose, chunk long forms into ≤ 7 fields per group. | Form in 2 short sections with headings. | 15 fields in one block. |
| `jakob` | Use patterns people know: logo goes home, search top, settings look like settings. | Standard back arrow top-left. | A custom gesture to go back. |
| `von-restorff` | The one thing that matters stands out (colour, size or a badge), and only that thing. | A "Due today" badge on one row. | Every row highlighted. |
| `tesler` | The app absorbs complexity: smart defaults, prefilled values, units worked out. | Date defaults to today. | "Enter date in YYYY-MM-DD". |
| `doherty` | Respond within 400 ms: instant feedback, optimistic updates, skeletons for anything slower. | Row appears at once, toast confirms. | Frozen button with no feedback. |
| `peak-end` | Make finishing the top task feel good: a clear, warm success moment. | "Workout saved: 3 this week." | Silent return to the list. |
| `accessibility` | Labels on every input, contrast ≥ 4.5:1, never colour alone, visible focus, keyboard order, text resizable to 200%. For personas over 40 or with low vision: body text ≥ 16 px, no tiny text. | Error = icon + words + red. | Red border only. |
| `responsive` | Works from 360 px phones to desktops: one column on phones, no side-scrolling, touch-sized targets. | Table becomes cards on a phone. | A 7-column table on a phone. |
| `words` | Plain, specific, active; buttons say the outcome; the design system's words list. | "Save workout". | "Submit". |
| `localization` | Room for 30% longer text, dates, numbers and money formatted for the locale, no text in images, works right-to-left. | `fmt.date`, `fmt.money`. | "12/03" typed by hand. |
| `trust` | Ask only for data you need and say why; no dark patterns; confirm destructive actions; say what happens to data. | "We use your weight to work out calories." | A pre-ticked "share my data". |

## Before you hand a screen over
1. Every rule above has a line in your notes.
2. One filled button, and it's the screen's job.
3. Every list has an empty state; every form has an error state.
4. A screen that isn't in the navigation has a way back.
5. Deleting asks first (`kit.confirm` or a Dialog), and says what goes.
