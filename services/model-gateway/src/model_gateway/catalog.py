"""Provider and model catalog. Keys are read from the environment and never exposed."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from importlib import resources

import yaml


@dataclass(frozen=True)
class Model:
    name: str
    provider: str
    litellm: str
    price_in: float
    price_out: float
    prior: int = 2
    tps: float = 50.0
    json_mode: bool = False
    # Tokens per minute the provider allows for one request (prompt + max_tokens), on its free tier. None: no limit.
    tpm: int | None = None
    # A reasoning model that can skip its hidden thinking (NVIDIA NIM's chat_template_kwargs). Skipped for JSON answers:
    # left on, the thinking uses up the answer's room and the JSON gets cut off.
    think_off: bool = False

    def call_timeout(self, max_tokens: int) -> float:
        """How long one call may take: time to write a long answer at this model's speed, within 2 to 7 minutes."""
        return min(420.0, max(120.0, 30.0 + min(max_tokens, 6000) / max(self.tps, 1.0)))

    def fits(self, prompt_tokens: int, max_tokens: int) -> bool:
        return self.tpm is None or prompt_tokens + max_tokens <= self.tpm


@dataclass
class Provider:
    name: str
    label: str
    key_env: str
    models: list[Model] = field(default_factory=list)
    # A free tier bills nothing: its calls don't count toward the budget.
    free: bool = False

    @property
    def enabled(self) -> bool:
        return bool(os.environ.get(self.key_env, "").strip())

    def api_key(self) -> str | None:
        return os.environ.get(self.key_env, "").strip() or None


@dataclass
class Catalog:
    providers: dict[str, Provider]

    def enabled_models(self) -> list[Model]:
        return [m for p in self.providers.values() if p.enabled for m in p.models]

    def model(self, name: str) -> Model | None:
        return next((m for p in self.providers.values() for m in p.models if m.name == name), None)

    def provider_of(self, model: Model) -> Provider:
        return self.providers[model.provider]

    def paid(self, model: Model) -> bool:
        return not self.providers[model.provider].free

    def paid_providers(self) -> list[str]:
        return [p.name for p in self.providers.values() if not p.free]


def load_catalog(text: str | None = None) -> Catalog:
    if text is None:
        text = resources.files("model_gateway").joinpath("catalog.yaml").read_text()
    data = yaml.safe_load(text)
    providers: dict[str, Provider] = {}
    for pname, p in data["providers"].items():
        models = [
            Model(
                name=m["name"],
                provider=pname,
                litellm=m["litellm"],
                price_in=m["price"]["input"],
                price_out=m["price"]["output"],
                prior=m.get("prior", 2),
                tps=m.get("tps", 50.0),
                json_mode=m.get("json_mode", False),
                tpm=m.get("tpm"),
                think_off=bool(m.get("think_off", False)),
            )
            for m in (p.get("models") or [])
        ]
        providers[pname] = Provider(pname, p["label"], p["key_env"], models, free=bool(p.get("free", False)))
    return Catalog(providers)


def estimate_cost(model: Model, prompt_tokens: int, completion_tokens: int) -> float:
    return round((prompt_tokens * model.price_in + completion_tokens * model.price_out) / 1_000_000, 8)
