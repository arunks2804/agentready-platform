# model-gateway

One chat API for every agent: provider adapters (LiteLLM SDK), Thompson-sampling router over model versions, registry, rate-limit fallback. Contract: `contracts/openapi/model-gateway.yaml`.

```bash
uv run pytest
uv run uvicorn model_gateway.main:app_factory --factory --port 8000
```
