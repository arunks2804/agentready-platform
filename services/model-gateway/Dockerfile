FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY src ./src
COPY README.md ./
RUN uv sync --frozen --no-dev

FROM python:3.12-slim
# Install Debian security updates; the Trivy gate in CI fails on fixable HIGH/CRITICAL issues.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
RUN useradd --uid 10001 --create-home app
WORKDIR /app
COPY --from=build --chown=app /app /app
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 LITELLM_LOCAL_MODEL_COST_MAP=True
USER 10001
EXPOSE 8000
CMD ["uvicorn", "model_gateway.main:app_factory", "--factory", "--host", "0.0.0.0", "--port", "8000"]
