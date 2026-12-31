"""Client for model-gateway. Agents never call providers directly."""

from __future__ import annotations

import os
from dataclasses import dataclass

import httpx


class GatewayError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(f"model-gateway {status}: {detail}")
        self.status = status
        self.retryable = status in (429, 502, 503)


class BudgetReached(GatewayError):
    """The gateway refused because a spending limit is reached (402). A person must act: no retry helps."""


@dataclass
class ChatResult:
    call_id: str
    model: str
    version: str
    provider: str
    content: str
    cost_usd: float
    latency_ms: int
    cut_off: bool = False  # the answer used every token allowed, so it probably stops before the end


class GatewayClient:
    def __init__(self, base_url: str | None = None, transport: httpx.AsyncBaseTransport | None = None):
        self.base_url = base_url or os.environ.get("MODEL_GATEWAY_URL", "http://localhost:8000")
        self._transport = transport

    def _client(self, timeout: float) -> httpx.AsyncClient:
        return httpx.AsyncClient(base_url=self.base_url, timeout=timeout, transport=self._transport)

    async def chat(
        self,
        *,
        agent: str,
        spec_hash: str,
        messages: list[dict],
        temperature: float,
        max_tokens: int,
        json_output: bool,
        run_id: str | None,
        timeout: float,
        avoid: list[str] | None = None,
    ) -> ChatResult:
        body = {
            "agent": agent,
            "spec_hash": spec_hash,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "json_output": json_output,
            "run_id": run_id,
            # The gateway won't start a model call it can't finish within this budget.
            "timeout_s": max(10.0, min(900.0, timeout)),
        }
        if avoid:
            body["avoid"] = avoid[:10]
        async with self._client(timeout) as c:
            r = await c.post("/v1/chat", json=body)
        if r.status_code == 402:
            raise BudgetReached(402, _detail(r))
        if r.status_code != 200:
            raise GatewayError(r.status_code, _detail(r))
        d = r.json()
        return ChatResult(
            d["call_id"],
            d["model"],
            d["version"],
            d["provider"],
            d["content"],
            d["cost_usd"],
            d["latency_ms"],
            bool(d.get("cut_off")),
        )

    async def feedback(self, call_id: str, success: bool, f1: float | None = None) -> None:
        async with self._client(10) as c:
            r = await c.post("/v1/feedback", json={"call_id": call_id, "success": success, "f1": f1})
        if r.status_code not in (204, 404):
            raise GatewayError(r.status_code, _detail(r))


def _detail(r: httpx.Response) -> str:
    try:
        return str(r.json().get("detail", ""))[:300]
    except ValueError:
        return r.text[:300]
