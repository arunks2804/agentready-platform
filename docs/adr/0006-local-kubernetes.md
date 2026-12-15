# ADR 0006: Local platform on k3d with Helm, within 16 GB

**Status:** Proposed

## Context
The platform must run fully on a 16 GB laptop with Docker Desktop, and move to the cloud without redesign.

## Decision
- **k3d** (k3s in Docker), one node; Docker Desktop memory capped at 10 GB.
- **Helm** chart per service plus an umbrella chart; `make up` creates the cluster, loads secrets from the Keychain, installs everything and prints URLs.
- **CD:** on merge to `main`, CI builds images and upgrades the Helm release in the local cluster. **Argo CD** is optional and off by default.
- No local LLMs by default.
- **Temporal runs locally as the single-process dev server** (Temporal CLI, SQLite on a volume, web UI included), about 150 MB instead of about 1 GB for the four-service server. The workflows and SDKs are identical; the cloud uses the full Temporal chart with PostgreSQL.

## Consequences
- Everything fits the memory budget in PRD §8.2, with one or two sandboxes or previews at a time.
- The same charts deploy to EKS, GKE or AKS later.

## Alternatives considered
- **kind:** similar, slightly heavier and fewer conveniences for local registries and ingress.
- **Docker Compose:** lighter, but nothing like the production target.
