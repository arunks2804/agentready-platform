---
name: output-design
description: "What great output looks like for stage 2, Design: document, architecture, prototype. Load with design-principles."
---

## Stage 2 output: Design: document, architecture, prototype

**The job:** A reviewer understands the approach in two minutes and can **use** the product before a line of production code exists.

**Do:**
- **The functional prototype is the hero.** It sits first, works with real (in-browser SQLite) data, and follows `design-principles` and `prototype-kit`.
- **Prototype covers the top 3 tasks end to end**, including empty, loading, error and success states, plus a "Try this" script of 3–5 steps.
- **Design doc ≤ 1 page:** approach, scope per service, risks. Link decisions, don't repeat them.
- **Architecture:** only boxes that matter; new and changed parts marked; every arrow labelled with what flows.
- **Decisions (ADRs):** context, decision, consequences, 1 short paragraph each. Mark proposed vs accepted.
- **API changes as a table:** method, path, purpose, change type.

**Avoid:** a prototype that only looks right (buttons that do nothing); lorem ipsum; more than one primary action per screen; diagrams with unlabelled arrows.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
