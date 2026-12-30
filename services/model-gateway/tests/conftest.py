import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from model_gateway.catalog import load_catalog
from model_gateway.main import create_app
from model_gateway.providers import Completion, Cooldowns, ProviderError, ProviderTimeout, RateLimited, TooLarge
from model_gateway.registry import Registry


class FakeBackend:
    """Records calls; behaviour per model name: 'ok' (default), 'rate', 'error'."""

    def __init__(self):
        self.behaviour: dict[str, str] = {}
        self.calls: list[tuple[str, str]] = []
        self.timeouts: list[float | None] = []

    async def complete(self, model, api_key, messages, temperature, max_tokens, json_output, timeout_s=None):
        self.calls.append((model.name, api_key))
        self.timeouts.append(timeout_s)
        b = self.behaviour.get(model.name, "ok")
        if b == "rate":
            raise RateLimited("RateLimitError: 429")
        if b == "large":
            raise TooLarge("RateLimitError: Request too large for model")
        if b == "error":
            raise ProviderError("APIError: 500")
        if b == "crash":
            raise RuntimeError("something nobody expected")
        if b == "slow":
            raise ProviderTimeout("Timeout: no answer within 120s")
        return Completion(
            content=f"<think>hidden</think>reply from {model.name}", prompt_tokens=100, completion_tokens=50
        )


@pytest.fixture
def registry():
    eng = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    return Registry(eng)


@pytest.fixture
def backend():
    return FakeBackend()


@pytest.fixture
def keys(monkeypatch):
    for v in ("NVIDIA_NIM_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.delenv(v, raising=False)
    monkeypatch.setenv("NVIDIA_NIM_API_KEY", "test-nvidia")
    monkeypatch.setenv("GROQ_API_KEY", "test-groq")


@pytest.fixture
def client(registry, backend, keys):
    return TestClient(create_app(catalog=load_catalog(), registry=registry, backend=backend, cooldowns=Cooldowns()))


CHAT = {"agent": "prd-reviewer", "spec_hash": "abc123", "messages": [{"role": "user", "content": "review"}]}
