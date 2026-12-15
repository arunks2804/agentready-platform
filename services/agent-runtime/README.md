# agent-runtime

Runs platform agents (specs in `agents/`, skills in `skills/`) as Temporal activities on the `agents` task queue. Agents call models only through model-gateway.

Activities: `review_prd` (stage 1).

```bash
uv run pytest
TEMPORAL_ADDRESS=localhost:7233 MODEL_GATEWAY_URL=http://localhost:8000 uv run agent-runtime
```
