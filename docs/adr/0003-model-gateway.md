# ADR 0003: Own model gateway with LiteLLM adapters, Thompson router and registry

**Status:** Proposed

## Context
Every agent needs models from many providers (NVIDIA NIM and Groq today; Claude, OpenAI and others later), with routing by measured quality, cost and speed, budgets, and quota fallback on free tiers.

## Decision
A **model-gateway** service (Python) exposes one chat API. Provider adapters come from the **LiteLLM Python SDK, used as a library**. On top sit the prototype's **Thompson-sampling router**, the **model registry** (model family + version per agent), budgets and quota tracking. A provider is enabled when its key exists.

## Consequences
- Broad provider coverage without writing adapters; routing logic stays ours and is tested.
- One place to enforce budgets and record every call's cost and latency.
- The gateway is on the path of every model call, so it needs health checks and must fail fast.

## Alternatives considered
- **LiteLLM proxy as a separate server:** more memory and less control over routing and registry.
- **Adapters per provider written by hand (as in the prototype):** full control, but slow to extend.
