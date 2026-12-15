# ADR 0005: Sandboxes: no-egress Kubernetes pods; the model loop stays outside

**Status:** Proposed

## Context
Agent-written code and commands must run isolated, without access to secrets or the network, on Kubernetes rather than the prototype's macOS sandbox.

## Decision
- **sandbox-controller** (the only component allowed to create pods) creates one pod per task in the `sandboxes` namespace, with CPU, memory and time limits, **no network egress** except a package cache, and **no secrets**.
- The **agent's model loop runs in agent-runtime**, not in the sandbox. The sandbox exposes a small tool API (read, write, run the allowed command) reachable only from agent-runtime.
- Preview environments are namespaces per pull request, deleted when it closes.

## Consequences
- A compromised or misled agent can't reach the internet, other services or keys from the sandbox.
- Dependencies must come from pre-built images or the package cache.
- Stronger isolation (gVisor or Kata) can be added in the cloud without changing the design.

## Alternatives considered
- **Docker on the host:** simpler, but no Kubernetes policy and not portable to the cloud.
- **Agent loop inside the sandbox:** would need model keys and network in the sandbox.
