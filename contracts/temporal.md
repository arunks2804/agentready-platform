# Temporal contract

Names and payloads shared between `pipeline-worker` (Go), `agent-runtime` (Python) and `platform-api` (Go). Changing any of these is a breaking change: update every side and its tests in one pull request.

## Task queues

| Queue | Worker | Runs |
|---|---|---|
| `pipeline` | pipeline-worker | Workflows and Go activities |
| `agents` | agent-runtime | Agent activities (Python) |

## Workflows

### `RunWorkflow` (queue `pipeline`, workflow ID `run-<run_id>`)

Input:

```json
{ "run_id": "uuid", "prd": "markdown" }
```

Phase 0: stage 1 (PRD review) → wait for approval → completed or rejected.

**Signal `approval`**

```json
{ "approval_id": "uuid", "decision": "approve | reject", "reason": "text", "user": "username" }
```

**Query `state`** returns `{ "stage": 1, "status": "running | waiting | completed | rejected | failed" }`.

## Activities

| Name | Queue | Input | Output |
|---|---|---|---|
| `review_prd` | `agents` | `{ "run_id", "prd" }` | `{ "agent", "output", "model", "version", "provider", "spec_hash", "cost_usd", "latency_ms", "attempts", "call_ids" }` |
| `StageStarted`, `StageFinished`, `CreateApproval`, `RecordDecision`, `FinishRun` | `pipeline` | Go structs in `services/pipeline-worker/internal/activities` | |

Errors from `review_prd` use `ApplicationError` types `InvalidInput`, `SpecError` (not retryable), `GatewayError`, `InvalidAgentOutput` (retryable).
