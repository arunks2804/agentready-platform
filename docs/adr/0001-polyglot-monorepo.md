# ADR 0001: Polyglot monorepo

**Status:** Proposed

## Context
The platform needs a rich web UI, Kubernetes-native platform services, and AI agents built on the Python ecosystem (LangGraph, provider SDKs). It must grow beyond Python.

## Decision
One repository containing all platform services, with a language per role:
- **TypeScript and React** for the web app.
- **Go** for platform-api, pipeline-worker and sandbox-controller (Kubernetes clients, concurrency, small images).
- **Python** for agent-runtime and model-gateway (LangGraph, LiteLLM, the prototype's code).

Services talk through contracts defined first: OpenAPI for HTTP, Protobuf for gRPC, and Temporal task queues.

## Consequences
- One place for contracts, CI and Helm charts; changes across services land in one pull request.
- Three toolchains in CI. Each language has its own lint, test and scan jobs, run only when its folders change.
- New services in other languages (for example Java plugins) fit the same contracts.

## Alternatives considered
- **Python only:** fastest start, but weaker for Kubernetes controllers and long-term platform services.
- **Repository per service:** cleaner ownership, but heavy for a small team and slower to change contracts.
