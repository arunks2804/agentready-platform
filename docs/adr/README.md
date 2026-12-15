# Architecture decision records

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-polyglot-monorepo.md) | Polyglot monorepo | Proposed |
| [0002](0002-temporal-orchestration-langgraph-in-agents.md) | Temporal orchestrates the 13 stages; LangGraph runs inside agents | Proposed |
| [0003](0003-model-gateway.md) | Own model gateway with LiteLLM adapters, Thompson router and registry | Proposed |
| [0004](0004-agent-specs-as-markdown.md) | Agents and skills as versioned Markdown specs | Proposed |
| [0005](0005-sandboxes.md) | Sandboxes: no-egress Kubernetes pods; the model loop stays outside | Proposed |
| [0006](0006-local-kubernetes.md) | Local platform on k3d with Helm, within 16 GB | Proposed |
| [0007](0007-identity-and-secrets.md) | Keycloak login with roles; provider keys from the Keychain into Kubernetes secrets | Proposed |
| [0008](0008-data-and-events.md) | PostgreSQL for data and artifacts; NATS for events | Proposed |
| [0009](0009-nova-pilot-monorepo.md) | Nova pilot services in one separate monorepo | Proposed |
