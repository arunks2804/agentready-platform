# AgentReady Platform

Give it a PRD, and a team of specialised AI agents turns it into tested, reviewed, deployed software, after first making sure the services it touches are ready for agents to work on.

**Status:** design, for review. Nothing is built yet.

- [PRD](docs/PRD.md)
- [UX design](docs/design/UX.md) and [wireframes](docs/design/wireframes/)
- [Architecture](docs/design/ARCHITECTURE.md)
- [Architecture decision records](docs/adr/)

It evolves the [AgentReady prototype](https://github.com/arunks2804/agentready), which assesses whether a service is ready for AI coding agents and fixes the gaps.

## The 13 stages

1. PRD review → 2. Design → 3. Breakdown into epics and stories → 4. Service discovery → 5. Readiness → 6. Fix gaps → 7. Build → 8. Unit tests → 9. QA → 10. Security and review → 11. CI → 12. Deploy → 13. Verify and operate

Humans approve the PRD, the design, the backlog, readiness fixes, the merge, and promotion to production.

## Planned stack

TypeScript and React (web app), Go (core services and Kubernetes controller), Python (agents, evaluation, model gateway), PostgreSQL, NATS, Temporal, Keycloak, Prometheus and Grafana, deployed with Helm to local Kubernetes (k3d) first and the cloud later.
