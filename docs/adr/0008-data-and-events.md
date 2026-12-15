# ADR 0008: PostgreSQL for data and artifacts; NATS for events

**Status:** Proposed

## Context
The platform stores runs, stories, findings, traceability, registry data and artifacts, and the UI needs live updates.

## Decision
- **PostgreSQL** with separate databases: `platform`, `registry`, `temporal`. Traceability is a `trace_links` table. Artifacts (PRD versions, designs, traces, reports) are stored in PostgreSQL at first.
- **NATS** carries events (stage started, finished, waiting, trace steps); platform-api streams them to the browser over server-sent events.

## Consequences
- One database engine to run locally and back up.
- Artifacts in PostgreSQL won't scale forever; object storage (S3 or compatible) comes with the cloud move.

## Alternatives considered
- **Kafka:** far heavier than needed locally.
- **MinIO now:** extra memory for little benefit at this stage.
