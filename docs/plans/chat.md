# Plan: one chat, everywhere

Status: built (not yet committed). The checklist below shows what is done and the one piece left.

## Why

Today each run stage has a box with two modes, **Ask** (questions, changes nothing) and **Change** (reruns that stage as
a new version). That has these problems:
- people have to pick a mode;
- a change typed on Design never reaches the PRD, even when it should;
- you can't point at a part, so a small fix reruns the whole stage;
- there's no undo;
- there's no chat outside a run;
- Enter sends, with no way to type a new line.

The two modes were a first-version safety choice: they stopped a question from rewriting a stage. Confirming before
any change gives the same safety, and is what people expect from Cursor, Claude and ChatGPT.

## What people see

### One box, three modes (like Cursor)

| Mode | What it does |
|---|---|
| **Auto** (default) | Answers questions. For a change, shows what will change and waits for **Make the change**. Works out where the change belongs. |
| **Ask** | Questions only, never changes anything. The only mode for viewers. |
| **Plan** | For big changes: a change plan across stages (MRD → PRD → Design) to approve before anything changes. Auto switches to this on its own when a change touches more than one stage. |

- **Enter** sends, **Shift+Enter** adds a new line, and the box grows as you type.
- You can type the next message while the agent works; it queues.
- **Approve** and **Reject** stay as buttons, because they're decisions, not chat.

Modes are only these three. Everything else in this plan (pointing at a part, Keep and Undo, Restore, queued messages)
works in all three modes. Those are features of the same chat, not more modes.

### About the page by default

| Page | The chat is about |
|---|---|
| A run stage (MRD, PRD, Design) | That stage's output |
| A product page | The product and its features |
| New Run | The run being started: it can fill the form from what you type |
| A design system | Its components (replaces today's component "Ask") |

### Point at a part

- **MRD and PRD:** click a section, a requirement, a persona or a goal, or type `@FR-04`.
- **Design:** click a screen, form or element in the prototype, or type `@Receipt settings`.
- What you point at shows as a chip in the box, and only that part changes.

### When the change belongs somewhere else

The agent explains why and suggests where. It **never forces**, and both choices are always there:

| What you typed | What it suggests |
|---|---|
| A question | Just answers |
| A small change to this page | Shows the change, then **Make the change** |
| A change that also touches an earlier stage | "This adds a requirement, so it starts at the PRD (FR-10); Design then redoes 2 screens." **[Approve plan] [Only change Design]** |
| A new feature | "Better as its own run: its own requirements, checks and release." **[Start a new run]** (pre-filled) **[Change this run anyway]** |
| New segments or markets | "This opens 2 new markets, so it needs market research." **[Start an initiative]** (pre-filled) **[Change this run anyway]** |
| A change to a shipped feature | "It's live, so it needs its own run, starting from its PRD." **[Start a change run]** (pre-filled) |

- Pre-filled means New Run opens with these filled in, for you to check and start:
  - the product, kind and how to start;
  - a title and your words as the idea;
  - any markets or goals you mentioned;
  - a link back to the chat.
- **It takes you there:** when a change belongs on another screen (for example the PRD), the chat opens that screen
  and points at the part, and says why it's better made there. You can still make it from the chat instead.
- Once you pick "change this run anyway", it doesn't ask again for that change.
- **Each stage's owner approves their stage's part.** A developer can propose a PRD change, but the PM approves it.

### Design changes and the design system

The design system is the default, not a cage. Code (not the model) compares a requested design change with the
design system's settings (brand colours, fonts, corner radius, each component's options) and picks the reply:

| What the change touches | Reply |
|---|---|
| Nothing in the design system (a label, a layout, removing a column) | Shows the change, then waits for approval |
| One component on a few screens (round buttons on this form) | Shows the change marked "deviates from Nova Merchant", then waits for approval; just this run |
| A brand setting, or a component everywhere (brand colour, font, round buttons on every screen) | Suggests the design system and offers: **[Redo the design this way, just this run]** **[Open Nova Merchant to change it]** **[Create a new design system]** (pre-filled) |

- "Just this run" is always offered. The prototype records the deviation and your reason, and the design checks show
  it as an approved deviation, not an error.
- Changing the design system publishes a new version; products move to it when they choose. A new design system is
  for a really different look (a sub-brand, a large-text version for older people).
- Product-level adjustments stay on the product page; the chat doesn't offer them, to keep its choices simple.
- A change to a field the PRD lists (removing a table column) goes to the PRD first, then Design.

### Keep, undo and restore

1. **Before a change:** a preview, with **Show before** to flip between old and new (as the design system does today).
2. **After a change:** the chat entry lists what changed, grouped by stage (for example "PRD: FR-04 edited, FR-10 added ·
   Design: 2 screens"), and each item has **Undo**.
3. **Undo all** reverts the whole change, across stages.
4. **Restore v1** on any version makes a new version that copies it. History is never deleted.
5. Undo can also be typed, for example "undo the market changes but keep the personas". That gets proposed like any
   change.
6. **Later stages follow:** an undo in the PRD makes Design redo only the affected screens.

### How you know something is happening

Every approved change runs through the run's Temporal workflow, the same way agents work today. It shows in four places:

1. **The chat:** the change becomes a progress card, for example:
   - "PRD: rewriting FR-04, adding FR-10 · 12 sections kept"
   - "Design: waiting for the PRD"

   Each line links to its stage, and the card turns into the result ("PRD v3, Design v2") with Undo.
2. **The stage rail at the top of the run:** each affected stage changes status as it goes:
   - "Agent working";
   - "Stale" for later stages waiting their turn;
   - "Awaiting approval" when it needs a person.
3. **Each stage's screen:** the live step list we already have:
   - sections or screens being rewritten;
   - redos with the problem found;
   - "Kept from the last version" for untouched parts.
4. **Inbox and a toast:** anything that needs your approval goes to your Inbox (and the owner's), and a short toast
   says when the change is done or if it failed.

If a step fails, the card says which stage, what went wrong, and offers **Retry**. Nothing half-applied is left:
finished stages keep their new versions, and the rest stay as they were.

## Behind it (short)

- **A conversation store.** Each run, and each product, gets one thread of messages: who said it, what was pointed at,
  the agent's reply, and any change plan with its result. It replaces today's per-stage Ask and Change history, and
  existing history is shown in it.
- **A chat agent (new).** It reads the message, the page and what's pointed at, and returns one of:
  - an answer;
  - a change for this page (the parts to change);
  - a change plan (stages and parts, in order);
  - a suggestion to start a new run (with the pre-filled fields).

  It runs on the gateway models, not a fixed Claude model. It has no tools that change anything.
- **Every change runs through the Temporal workflow,** never straight to the database. The chat sends the approved
  change plan to the run's workflow, which runs each stage in order, with the existing checks, versions and approvals.
- **Changes reuse what exists:**
  - an approved change becomes the existing stage change request, scoped to the parts named;
  - the MRD and PRD already redo only some sections;
  - Design gets the same, screen by screen, when Design becomes step-by-step.
- **Code checks, not the model, decide what's affected later:**
  - which PRD sections an MRD change touches;
  - which screens a PRD change touches (from the requirement-to-screen map).
- **Undo per item.** Each change records the parts it touched, with before and after. Undoing an item writes the
  "before" back as a new version and marks later stages stale.
- **Roles:**
  - Ask works for everyone;
  - proposing a change needs edit rights on the page;
  - applying a change needs the owner of each affected stage.

## Checklist (all priority 1, built in this order, ticked as done)

- [x] **One chat on every run stage** (MRD, PRD, Design), replacing the Ask and Change box:
  - Auto, Ask and Plan modes; Enter sends, Shift+Enter adds a new line;
  - questions answered; every change shown first and applied only after **Make the change**;
  - the stage's earlier questions and changes shown in the same conversation;
  - a progress card while the change runs through the workflow, then the result.
- [x] **Point at a part:** click or type `@` for a section, requirement, persona or screen; only that part is redone.
- [x] **Changes go where they belong:**
  - a change that touches an earlier stage becomes a plan (for example PRD, then Design), approved first;
  - each stage's owner approves their part;
  - **[Start a new run]** (pre-filled) for a new feature, or new segments and markets;
  - the design system rule above: just this run, change the design system, or create a new one (pre-filled).
- [x] **Change log, undo and restore:** each change listed by stage with Undo per item, Undo all, and Restore any version.
- [x] **Chat on more pages:** the product page, New Run (fills the form from what you type) and the design system.
- [x] **Chat on every page:** a Chat button at the bottom right opens a side panel. Products and design systems use their
  own chat there; any other page (Home, Inbox, the lists) uses a general chat that answers about what exists and can
  start a run. Run stages and New Run keep the chat box on the page.
- [x] **Ask about one component:** one box with no modes. It answers a question or suggests a change shown next to the
  current one (Apply or Not now); the conversation stays listed so follow-ups work; a request that goes beyond the
  component links to the design system chat with the words filled in.

"Start a change run" (for a shipped feature) uses the "change an existing feature" kind of run from
[next.md](next.md): the chat matches the feature's name to its run and opens New Run with it picked.

## Checks

- **Tests for:**
  - the chat agent's replies (answer, change, plan, suggestion) with a fake gateway;
  - routing rules (a new requirement starts at the PRD; a new market suggests an initiative);
  - undo and restore writing new versions;
  - roles;
  - Enter and Shift+Enter.
- **Demo mode:** simulated replies for each case, so every flow can be tried.
- **Browser check of each part before it's shown.**

## Not in this plan

- Chat on stages after Design (stories, code and so on) waits until those stages are connected.
- Talking to the chat by voice.
