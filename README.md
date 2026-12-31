# Shipyard

Give it a PRD, and a team of specialised AI agents turns it into tested, reviewed, deployed software, after first making sure the services it touches are ready for agents to work on.

**Status:** design, for review. Nothing is built yet.

- [PRD](docs/PRD.md)
- [UX design](docs/design/UX.md) and [wireframes](docs/design/wireframes/)
- [Architecture](docs/design/ARCHITECTURE.md)
- [Architecture decision records](docs/adr/)

It evolves the [AgentReady prototype](https://github.com/arunks2804/agentready), which assesses whether a service is ready for AI coding agents and fixes the gaps.

## The 15 stages

0. MRD → 1. PRD → 2. Design → 3. Architecture → 4. Breakdown into stories → 5. Service discovery → 6. Readiness → 7. Fix gaps → 8. Code → 9. Unit tests → 10. QA → 11. Security and review → 12. CI build and merge → 13. Deploy → 14. Verify and operate

Every stage is connected to a real agent. Limits today:
- Without a GitHub key (Settings → Connections) there are no pull requests: the code stays with the run and stage 12 shows the changed files.
- Deploy (13) builds and starts the change in the story's sandbox, a preview; production stays "not started" until a cluster to deploy to is connected.
- Test coverage isn't measured yet; the tests themselves run in the sandbox.

Humans approve the MRD, the PRD, the design, the architecture, the backlog, readiness fixes, the merge, and promotion to production.

## Planned stack

TypeScript and React (web app), Go (core services and Kubernetes controller), Python (agents, evaluation, model gateway), PostgreSQL, NATS, Temporal, Keycloak, Prometheus and Grafana, deployed with Helm to local Kubernetes (k3d) first and the cloud later.
