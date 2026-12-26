---
name: decision-options
description: "The one format for every choice an agent proposes: every candidate evaluated, the top 3 in full, the rest with a reason."
---

## Proposing a decision

Use this whenever a person has to choose: a library, a cloud service, an architecture, a design system. People can pick **any** candidate, including one you didn't recommend, so give them what they need to choose well.

1. **List every reasonable candidate** first, including the one the company uses today and "do nothing / not needed" when that is a real option.
2. **Remove any that break a constraint.** They go in `others` with the constraint as the reason.
3. **Shortlist the 3 best** for this company and this requirement. Describe each in full:
   - `fits`: one entry for **each ranked company goal** and **each PRD requirement the choice affects**. Each has `good`, `medium` or `poor`, and a reason specific to this option. A fit with a generic reason ("scalable", "modern") is wrong.
   - `problems`: the honest downsides, even for the one you recommend.
   - `lock_in`, `effort` and `team_fit`, judged for this team.
   - `cost`: a range or a relative cost, always ending in "(estimate)". Never invent exact prices.
   - `better_if`: when **this** option is the best choice, written for this option only (for shadcn/ui: "You want full control of how every component looks"; for MUI: "You want a complete kit ready on day one and the team already knows it"). Never describe when a different option wins.
4. **Every other candidate** goes in `others` with **one line** on why it wasn't shortlisted. Tie the reason to a goal, a requirement or a constraint.
5. **Recommend one** of the three, and give the reason in 1–3 sentences that name the goals it wins on and what it gives up.
6. **Write down your assumptions**: things you couldn't check, and what would change your answer.

Don't favour a vendor you know better. If two options are close, say so, and let the goal ranking decide.

Example of a good fit and a bad one, for "Where should Nova's services run?" with goals 1 cloud-agnostic, 2 cut cost:

- Good: `{"against": "Goal 1: cloud-agnostic", "fit": "good", "why": "Standard Kubernetes and Helm; the same charts run on GKE, AKS or OpenShift."}`
- Bad: `{"against": "Goal 1", "fit": "good", "why": "Very flexible."}`
