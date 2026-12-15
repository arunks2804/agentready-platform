# ADR 0004: Agents and skills as versioned Markdown specs

**Status:** Proposed

## Context
Agents must be reviewable, versioned and measurable. In the prototype the model version hashed a prompt the LangGraph gap agent no longer used, so prompt changes did not create new versions.

## Decision
Each agent is a Markdown file in `agents/`: YAML front matter (name, stage, tools, limits, output schema, model preferences) and the prompt as the body. Reusable instructions live in `skills/` and are included by name. An agent's **version is the hash of its spec, the skills it includes, and its run settings**. Every registry row and agent run records this version.

## Consequences
- Prompt changes are reviewed in pull requests like code, and every change creates a new version with its own track record.
- Evaluation sets run automatically when a spec changes; a worse-scoring version can be blocked.
- Prompts can't be edited live in production without a deploy, which is intended.

## Alternatives considered
- **Prompts in code:** hard to review and easy to drift from what is hashed.
- **Prompts in the database, edited in the UI:** fast to change, weak review and history.
