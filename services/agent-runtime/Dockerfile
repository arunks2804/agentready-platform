# Build from the repository root: docker build -f services/agent-runtime/Dockerfile .
FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY services/agent-runtime/pyproject.toml services/agent-runtime/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY services/agent-runtime/src ./src
COPY services/agent-runtime/README.md ./
RUN uv sync --frozen --no-dev

FROM python:3.12-slim
# Install Debian security updates; the Trivy gate in CI fails on fixable HIGH/CRITICAL issues.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
RUN useradd --uid 10001 --create-home app
WORKDIR /app
COPY --from=build --chown=app /app /app
# Agent specs and skills ship with the image, so the image version pins the agent versions.
COPY --chown=app agents /specs/agents
COPY --chown=app skills /specs/skills
COPY --chown=app templates /specs/templates
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 SPECS_ROOT=/specs
USER 10001
CMD ["agent-runtime"]
