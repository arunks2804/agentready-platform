# ADR 0005: Sandboxes: no-egress Kubernetes pods; the model loop stays outside

**Status:** Accepted (built: `services/sandbox-controller`)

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

## As built
- **One image, four commands:** `serve` (the controller), `proxy` (the package proxy), `tools` (the tool API inside a
  sandbox) and `install-tools` (the sandbox's init container copies the tools into the runtime's image).
- **Runtimes by name:** callers pick `node`, `python` or `go`, never an image.
- **Package proxy, not a cache:** sandboxes reach only an HTTPS proxy that allows a fixed list of package registries
  (npm, PyPI, Go modules), on 443, at public addresses it checked itself. A cache can come later behind the same proxy.
- **Limits:** 1 CPU, 1 GiB memory and 2 GiB disk per sandbox; at most two at once; 60 minutes by default and 120 at
  most (the pod's own deadline), then the controller removes it. The namespace enforces the `restricted` pod
  security level and a quota (4 pods, 3 GiB, no secrets).
- **Who can call what:** only pipeline-worker may call the controller; only agent-runtime and pipeline-worker may call a
  sandbox; a sandbox may call only DNS and the proxy. The tool API is HTTP + JSON
  (`contracts/openapi/sandbox-tools.yaml`) rather than gRPC, like the other internal APIs.
- **Never the Docker socket:** builds and tests that need Docker run in CI on the code host's machines.
- **One box per story, kept across its stages:** stages 6 to 14 share the story's sandbox. Its files are saved in the
  database (`story_boxes`) after each stage that changes code, so a box that times out while a stage waits for a
  person is replaced with the same files. The pull request is opened by pipeline-worker's git broker from the box's
  files at stage 12, never by the agent or the sandbox.

## Alternatives considered
- **Docker on the host:** simpler, but no Kubernetes policy and not portable to the cloud.
- **Agent loop inside the sandbox:** would need model keys and network in the sandbox.
