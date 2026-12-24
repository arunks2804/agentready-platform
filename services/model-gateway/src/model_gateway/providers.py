"""Calls providers through the LiteLLM SDK. Never logs keys or message content."""

from __future__ import annotations

import asyncio
import os
import re
import time
from dataclasses import dataclass
from typing import Protocol

# Use LiteLLM's bundled model map; the gateway keeps its own prices (catalog.yaml).
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")

import litellm  # noqa: E402

from .catalog import Model

litellm.telemetry = False
litellm.suppress_debug_info = True

_THINK = re.compile(r"<think>.*?</think>", re.DOTALL)


class RateLimited(Exception):
    """Provider quota or rate limit reached."""


class ProviderError(Exception):
    """Any other provider failure."""


@dataclass
class Completion:
    content: str
    prompt_tokens: int
    completion_tokens: int


class ChatBackend(Protocol):
    async def complete(
        self, model: Model, api_key: str, messages: list[dict], temperature: float, max_tokens: int, json_output: bool
    ) -> Completion: ...


class LiteLLMBackend:
    def __init__(self, timeout_s: float = 120.0):
        self.timeout_s = timeout_s

    async def complete(self, model, api_key, messages, temperature, max_tokens, json_output):
        kwargs: dict = dict(
            model=model.litellm,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            api_key=api_key,
            timeout=self.timeout_s,
            num_retries=0,
            max_retries=0,  # the OpenAI client retries twice by default, tripling the wait
        )
        if json_output and model.json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        try:
            # Hard cap per model, so a slow provider can't use up the caller's whole budget.
            r = await asyncio.wait_for(litellm.acompletion(**kwargs), self.timeout_s + 5)
        except TimeoutError:
            raise ProviderError(f"Timeout: no answer within {self.timeout_s:.0f}s") from None
        except litellm.RateLimitError as e:
            raise RateLimited(_safe(e)) from None
        except Exception as e:  # noqa: BLE001 — normalise every provider failure
            raise ProviderError(_safe(e)) from None
        content = r.choices[0].message.content or ""
        usage = getattr(r, "usage", None)
        return Completion(
            content=content,
            prompt_tokens=int(getattr(usage, "prompt_tokens", 0) or 0),
            completion_tokens=int(getattr(usage, "completion_tokens", 0) or 0),
        )


def strip_thinking(text: str) -> str:
    """Remove reasoning blocks some models emit before the answer."""
    return _THINK.sub("", text).strip()


def _safe(e: Exception) -> str:
    # Exception text can echo request details; keep the type and a short message only.
    return f"{type(e).__name__}: {str(e)[:200]}"


class Cooldowns:
    """Providers temporarily excluded after hitting a rate or quota limit."""

    def __init__(self, seconds: float = 60.0, clock=time.monotonic):
        self.seconds = seconds
        self.clock = clock
        self._until: dict[str, float] = {}

    def block(self, provider: str) -> None:
        self._until[provider] = self.clock() + self.seconds

    def blocked(self, provider: str) -> bool:
        return self._until.get(provider, 0.0) > self.clock()
