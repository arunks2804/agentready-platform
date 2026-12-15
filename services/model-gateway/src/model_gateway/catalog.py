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


@dataclass
class Provider:
    name: str
    label: str
    key_env: str
    models: list[Model] = field(default_factory=list)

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
            )
            for m in (p.get("models") or [])
        ]
        providers[pname] = Provider(pname, p["label"], p["key_env"], models)
    return Catalog(providers)


def estimate_cost(model: Model, prompt_tokens: int, completion_tokens: int) -> float:
    return round((prompt_tokens * model.price_in + completion_tokens * model.price_out) / 1_000_000, 8)
