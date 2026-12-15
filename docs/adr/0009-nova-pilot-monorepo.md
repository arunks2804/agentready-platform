# ADR 0009: Nova pilot services in one separate monorepo

**Status:** Proposed

## Context
Pilots need an end-to-end journey visible in a browser (checkout UI, merchant dashboard, identity, payments, fraud, ledger, notifications), in more than one language. The platform works on repositories through pull requests.

## Decision
The pilots live in **one separate repository** (`nova-pilot`), one folder per service, each with its own `catalog-info.yaml`, CODEOWNERS entry, CI workflow and Helm chart. Services: checkout UI and merchant dashboard (React), identity, payments, fraud and notifications (Python), ledger (Go).

## Consequences
- The platform works on the pilots exactly as it would on a company's repositories: findings, fix pull requests, story pull requests, CI and deploys.
- One repository keeps setup simple on one machine; per-folder ownership mirrors separate teams.
- Splitting into one repository per service later is possible without changing the platform.

## Alternatives considered
- **Pilots inside the platform repository:** blurs the line between platform and the software it works on.
- **One repository per service:** most realistic, but seven repositories to set up and maintain now.
