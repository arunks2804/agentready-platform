# Plan: Design that works like a designer

Agreed in chat on 2026-12-31. Build it; review this later. Coding gets a plan like this next.

## What comes out
- **A functional prototype.** It opens on the Design page, uses its own SQLite database with sample data, and data stays after a reload. It uses the product's design system. No Figma for now.
- **A design document** on the Design page, which you can also download:
  - research;
  - personas;
  - journeys;
  - sitemap;
  - object model;
  - flows;
  - a design notes card for each screen;
  - the review report;
  - the decision log;
  - developer notes;
  - a usability test plan;
  - analytics events;
  - a traceability table (requirement → journey → screen).

## The steps (each one is a Temporal step, saved when done)
Every step's output is checked in code. A step that fails is redone with the problems listed, up to 3 tries; after that the run stops and asks a person. A change aimed at one part redoes only that part and the steps after it.

1. **Readiness** (code only, no model): checks for the PRD, requirements, design system, design brief, goals and open decisions.
2. **Understand** (`design-researcher`):
   - **Contents:**
     - jobs to be done;
     - context of use: device, place, how often, how expert the user is;
     - competitors and similar products;
     - assumptions and risks;
     - UX success measures with targets.
   - **Every claim says where it came from:** PRD, MRD, brief, evidence, or a guess.
3. **Define** (`design-strategist`):
   - **Contents:**
     - 2–3 personas: goals, pains, device, situation, accessibility needs;
     - the top 3 tasks (Pareto);
     - one journey per top task: steps, feelings, pain points, failure paths;
     - a problem statement;
     - design principles;
     - MoSCoW priority for each requirement;
     - 2–3 concepts, with the chosen one and why.
4. **Structure** (`design-planner`, extended):
   - **Contents:**
     - screens, each with its job and the requirements it covers;
     - the sitemap and navigation;
     - the object model: things, fields, relations and states;
     - flows: each journey step mapped to a screen;
     - interaction choices: forms, search and filter, undo, confirmations, notifications, roles.
   - **Code checks:**
     - every P1–P3 requirement is on a screen;
     - every journey step lands on a real screen;
     - every screen is reached by a journey or the navigation;
     - at most 7 items in the navigation.
   - Adds the Database step and one step per screen.
5. **Database** (as today): the SQL must run.
6. **One step per screen** (`screen-writer`, extended): the screen's code plus its **design notes card**:
   - its purpose, persona and journey steps;
   - for each rule, how it was applied or why it doesn't apply;
   - trade-offs.
   - **The rules every card covers:**
     - Pareto, Hick, Fitts, Miller, Jakob, Von Restorff, Tesler, Doherty and peak–end;
     - one primary action, hierarchy, every state;
     - accessibility, responsive, words, localization, and trust and privacy.
   - **Measured by code, and shown on the card next to the claim:**
     - number of primary buttons;
     - labels;
     - empty states;
     - back or cancel on detail screens;
     - destructive actions confirmed;
     - fields per form;
     - small text, when a persona needs large text;
     - contrast of the theme colours, light and dark (WCAG).
7. **Review** (`design-critic`):
   - **Scoring:**
     - Nielsen's 10 heuristics, 0–5 each;
     - the UX laws and accessibility;
     - a walkthrough of each journey.
   - High issues send **only those screens** back to be redone, with the fix (one round, at most 4 screens), and then the review runs again.
8. **Hand off** (`design-handoff`):
   - the decision log;
   - developer notes and component usage;
   - design system gaps;
   - a usability test plan (one task per journey);
   - analytics events (each tied to a UX measure).
9. **Assemble** (code only):
   - the prototype on the app shell;
   - the product's look applied, never the model's;
   - the full lint and score;
   - the traceability table, worked out in code;
   - the design document in Markdown.

## Quick mode
- Change runs (kind "change") skip Understand, Define and Hand off, and reuse the design brief. Small tweaks stay cheap.

## Keeping weaker models on track
- **Small steps:** each step does one job, with a short checklist and a good and a bad example in its prompt.
- **Code checks every claim it can:** a failed check means a redo with the reason.
- **A separate critic** reviews the result, and only its high issues send work back.

## Temporal
- The template steps engine runs these steps one by one.
- **New in the engine:**
  - a step can add steps after itself (Structure adds the Database and screen steps);
  - a step can send earlier steps back with problems (Review → screens), up to one round each;
  - both survive retries and continue-as-new.

## Design page
- **New tabs:** Prototype, Research, Personas and journeys, Structure, Screen notes, Review, and Hand off.
- **Download:** one button downloads the design document.

## Later (not in this build)
- **Optional checkpoint:** approve after Define, before any screens are built.
- **Real research inputs:** interviews, support tickets, analytics.
- **"Golden" reference designs** shown to the agents.
- **A stronger model for the critic**, set per step.
- **Later stages use the design:** QA tests the journeys, and Verify measures the analytics events.
- **Figma export.**
