"""Runs a single-call agent: prompt, call the gateway, parse and validate JSON, retry once on bad output."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

from pydantic import BaseModel, ValidationError

from .gateway import GatewayClient
from .specs import Spec

_FENCE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL)


class AgentOutputError(Exception):
    pass


@dataclass
class AgentResult:
    output: dict
    model: str
    version: str
    provider: str
    spec_hash: str
    cost_usd: float
    latency_ms: int
    attempts: int
    call_ids: list[str] = field(default_factory=list)


def extract_json(text: str) -> dict:
    m = _FENCE.search(text)
    candidate = m.group(1) if m else text
    start, end = candidate.find("{"), candidate.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no JSON object in output")
    obj = json.loads(candidate[start : end + 1])
    if not isinstance(obj, dict):
        raise ValueError("output is not a JSON object")
    return obj


async def run_json_agent(
    spec: Spec, schema: type[BaseModel], user_content: str, *, gateway: GatewayClient, run_id: str | None = None
) -> AgentResult:
    messages = [{"role": "system", "content": spec.prompt}, {"role": "user", "content": user_content}]
    cost = 0.0
    latency = 0
    call_ids: list[str] = []
    last_error = ""
    for attempt in (1, 2):
        res = await gateway.chat(
            agent=spec.name,
            spec_hash=spec.spec_hash,
            messages=messages,
            temperature=spec.temperature,
            max_tokens=spec.max_tokens,
            json_output=spec.json_output,
            run_id=run_id,
            timeout=spec.timeout_s,
        )
        cost += res.cost_usd
        latency += res.latency_ms
        call_ids.append(res.call_id)
        try:
            parsed = schema.model_validate(extract_json(res.content))
        except (ValueError, ValidationError) as e:
            last_error = str(e)[:500]
            await gateway.feedback(res.call_id, success=False)
            messages = [
                *messages,
                {"role": "assistant", "content": res.content[:8000]},
                {
                    "role": "user",
                    "content": f"That output was invalid: {last_error}\nReturn only the corrected JSON object.",
                },
            ]
            continue
        await gateway.feedback(res.call_id, success=True)
        return AgentResult(
            parsed.model_dump(),
            res.model,
            res.version,
            res.provider,
            spec.spec_hash,
            round(cost, 8),
            latency,
            attempt,
            call_ids,
        )
    raise AgentOutputError(f"{spec.name}: invalid output after 2 attempts: {last_error}")
