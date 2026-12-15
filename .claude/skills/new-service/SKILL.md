---
name: new-service
description: Create a new platform service with the standard layout, health endpoint, Dockerfile, Helm chart, CI job and tests.
---

# new-service

1. Pick the language by role (ADR 0001): Go for platform services, Python for agents and models.
2. Create `services/<name>/` with the standard layout for that language (see an existing service).
3. Add `GET /healthz` and a test for it.
4. Add the OpenAPI contract in `contracts/openapi/<name>.yaml` if it has an HTTP API.
5. Add a multi-stage `Dockerfile` (non-root, slim or distroless).
6. Add `deploy/helm/<name>/` with requests and limits; add it to the umbrella chart; update the memory budget in the PRD.
7. Add a CI job filtered to `services/<name>/**`.
8. Run `make lint test`, then `make deploy LOCAL=1` and check the pod is ready.
