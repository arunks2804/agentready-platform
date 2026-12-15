# ADR 0007: Keycloak login with roles; provider keys from the Keychain into Kubernetes secrets

**Status:** Proposed

## Context
Checkpoints must be decided by the right people, and provider keys must never appear in code, logs or chat.

## Decision
- **Keycloak** (OIDC) for login; roles `pm`, `tech-lead`, `service-owner`, `sre`, `platform-admin`, `viewer`, checked by platform-api at every checkpoint.
- Provider keys are read by `make up` from the macOS Keychain (`agentready-nvidia`, `agentready-groq`, and later `agentready-anthropic`, `agentready-openai`) into a Kubernetes secret mounted only into model-gateway. The UI shows only whether a key is present.
- GitHub access through a GitHub App with per-repository permissions; Jira through a project-scoped token. Only pipeline-worker holds them; agents never do.

## Consequences
- Real roles locally, close to an enterprise setup; Keycloak costs about 0.7 GB.
- A Vault or cloud secrets manager replaces the Keychain step in the cloud.

## Alternatives considered
- **No login locally:** simpler, but checkpoints couldn't be tied to roles.
- **Keys in `.env` files:** easy to leak.
