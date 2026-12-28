# Plan: everything else we agreed (after the chat)

Status: built (not yet committed), with the differences noted under "What was built differently" at the end.

## 1. New Run: title optional
- The title isn't required. If it's empty, the agent names the run from the idea.
- Today a missing title blocks **Start run**.

## 2. Goals by category (not a fixed list)
- On New Run, goals are **categories you type into**, never a dropdown that restricts you:
  - Business growth (revenue, new customers, markets);
  - Customers (stickiness, a better journey, satisfaction);
  - Operations (cost, speed, less manual work);
  - Trust and compliance;
  - Engineering quality.
- Every category is optional. You can mark one goal as the **main goal**, but you don't have to.
- The fixed goal dropdown is removed.
- **The Goals page** is grouped by the same categories. Each goal has a measure and a target, for example
  "Repeat purchases · +15% in 6 months".
- **Engineering principles** (cloud-agnostic, low running cost, small team) are a separate list. They're a bar every
  run must meet, not a goal to pick. Tech decisions still use them.
- **NFRs aren't goals; they set the bar.** The PRD check makes sure NFRs are at least as strict as the engineering
  principles.
- The demo data (which still reads like a payments company) is replaced with goals that fit each product.

## 3. A 4th kind of run: change an existing feature
- On New Run, next to A new product, An initiative and A feature: **A change to an existing feature**.
- You pick the feature. The run starts from its approved PRD and **revises** it, rather than writing a new one.
- The product page gets a **Change this feature** button on each feature, which opens New Run pre-filled.
- The chat's "Start a change run" uses it.

## 4. MRD that fits the run
- **A short intake first.** It asks only what it can't work out:
  - the audience: existing customers, new ones, or both;
  - the markets (for example North America now, India next);
  - the goal and the limits.
- **Sections adapt to the run:**
  - new segments or personas (for example a fitness app adding sports enthusiasts): reach of the new segment, new
    personas next to the ones reused;
  - a new region with the same customers: market entry per region, covering localisation, payments, pricing, local
    rules, devices, local competitors, and differences within the region;
  - a whole new product: the full market size (TAM, SAM, SOM).
- **Per-market checks in code:** every market listed has its entry section filled in.
- The product page stores its current markets and earlier personas, so the next MRD starts from them.
- The MRD's markets are carried into the PRD, and code checks they match.

## 5. Design stage, step by step
- Steps you can watch, like the PRD: plan, database, then **one screen per step**, then a review.
- **Requirement-to-screen map:** each screen lists the requirements it covers; code checks every P1 to P3
  requirement has a screen.
- **Design readiness** before it starts, like the PRD's.
- More inputs: company goals, the design brief, and product decisions.
- Redo only the screens a change touches (the chat needs this).

## 6. Architecture stage (stage 3)
- Its own stage after Design, approved by the tech lead; Design is now approved by the design lead.
- The Architect agent reads the approved PRD, the prototype and the service catalog, and writes the architecture,
  decision records (ADRs), API changes and data model.
- Until it's built, it and every later stage show greyed out as "Coming soon", and a run finishes when Design is
  approved (on the platform and in the demo).

## Known gaps to fix along the way
- Readiness isn't worked out again after a PRD is edited by hand.
- The Runs page list doesn't show the kind of run.
- The old `prd-writer` agent spec is no longer used; remove it.

## What was built differently

- **MRD intake:** the run's situation is worked out in code from the run and its product: a whole new product or not,
  markets the product already serves, new markets, and earlier personas. Nothing new is asked: the Research agent's
  existing readiness check still asks when the idea is unclear.
- **Product markets and personas:** stored on the product and editable there by a PM. After an MRD, an "Add to
  <product>" button copies its new markets and personas across; it isn't automatic.
- **Design inputs:** the company goals and principles reach the Design steps through the run's scope. The design
  system's brief and the product's decisions are kept in the run's product snapshot and sent to every Design step;
  readiness shows a missing brief and any decision not made yet.
- **NFRs meet the engineering principles:** the agents are told to; code doesn't check it, because principle names
  can't be matched to NFR rows reliably.
