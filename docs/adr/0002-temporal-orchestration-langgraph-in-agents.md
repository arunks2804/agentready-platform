# ADR 0002: Temporal orchestrates the 13 stages; LangGraph runs inside agents

**Status:** Proposed

## Context
A run lasts days: it waits for human approvals, survives restarts, retries failed stages and sends work back. Agents themselves need step-by-step reasoning graphs.

## Decision
- **Temporal** runs `RunWorkflow` (stages 1–3) and one `StoryWorkflow` per story (stages 4–13). Human checkpoints are signals. Workflows are written in Go; agent activities in Python on the `agents` task queue.
- **LangGraph** is used inside an agent when it needs a graph of steps, as the prototype's 21-check Gap Agent does.

## Consequences
- No lost or duplicated stages after crashes; long waits cost nothing; retries and timeouts are declared, not hand-written.
- About 1 GB of memory locally, and a new component to learn and operate.
- Workflow code must be deterministic (Temporal's rule); all I/O happens in activities.

## Alternatives considered
- **LangGraph only (with a PostgreSQL checkpointer):** lighter, but durable multi-day waits, retries and send-back would have to be built and tested by hand.
- **Argo Workflows:** Kubernetes-native, but weak for long human waits and signals.
