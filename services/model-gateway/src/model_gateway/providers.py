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


class ProviderTimeout(ProviderError):
    """The model gave no answer in time. The gateway rests it for a while instead of trying it again at once."""


class TooLarge(ProviderError):
    """The request is too big for this model (its context or per-request limit). Only this model is skipped."""


_TOO_LARGE = re.compile(r"request too large|context[_ ]length|maximum context|too many tokens|prompt is too long", re.I)


@dataclass
class Completion:
    content: str
    prompt_tokens: int
    completion_tokens: int


class ChatBackend(Protocol):
    async def complete(
        self,
        model: Model,
        api_key: str,
        messages: list[dict],
        temperature: float,
        max_tokens: int,
        json_output: bool,
        timeout_s: float | None = None,
    ) -> Completion: ...


class LiteLLMBackend:
    def __init__(self, timeout_s: float = 120.0):
        self.timeout_s = timeout_s

    async def complete(self, model, api_key, messages, temperature, max_tokens, json_output, timeout_s=None):
        timeout = timeout_s or self.timeout_s
        kwargs: dict = dict(
            model=model.litellm,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            api_key=api_key,
            timeout=timeout,
            num_retries=0,
            max_retries=0,  # the OpenAI client retries twice by default, tripling the wait
        )
        if json_output and model.json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        if json_output and model.think_off:
            kwargs["extra_body"] = {"chat_template_kwargs": {"enable_thinking": False}}
        try:
            # Hard cap per model, so a slow provider can't use up the caller's whole budget.
            r = await asyncio.wait_for(litellm.acompletion(**kwargs), timeout + 5)
        except TimeoutError:
            raise ProviderTimeout(f"Timeout: no answer within {timeout:.0f}s") from None
        except Exception as e:  # noqa: BLE001 — normalise every provider failure
            msg = _safe(e)
            # Groq reports "request too large" as a rate limit, but waiting won't help: only this model can't take it.
            if _TOO_LARGE.search(msg):
                raise TooLarge(msg) from None
            if isinstance(e, litellm.RateLimitError):
                raise RateLimited(msg) from None
            raise ProviderError(msg) from None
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
