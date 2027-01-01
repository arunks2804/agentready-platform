"""Runs a single-call agent: prompt, call the gateway, parse and validate JSON, retry once on bad output."""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field

from pydantic import BaseModel, ValidationError
from temporalio import activity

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


def _report(attempt: int, tries: int, note: str) -> None:
    """Tell Temporal which try this is and why the last one failed, so people see real progress (not inside tests)."""
    if activity.in_activity():
        activity.heartbeat({"try": attempt, "tries": tries, "note": note[:200]})


def _plain(error: str) -> str:
    """Why a try failed, in a few plain words."""
    e = error.lower()
    if "no json" in e or "unterminated" in e or "expecting" in e:
        return "the answer was cut off or not in the expected shape"
    if "validation" in e or "field required" in e:
        return "the answer was missing some parts"
    return "the answer couldn't be used"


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


_BLOCK = re.compile(r"^[ \t]*```[ \t]*([A-Za-z]*)[^\n]*\n(.*?)(?:^[ \t]*```|\Z)", re.DOTALL | re.M)
_CODE_LANGS = {"js", "javascript", "jsx", "ts", "tsx", "html", "mjs"}


def extract_with_code(text: str, code_field: str) -> dict:
    """The JSON object, with `code_field` taken from the code block (```js, or any other block that isn't the JSON);
    the JSON may leave the code out. With no code block, the JSON's own field is used, so the old shape still works.
    The code block ends at its last closing fence before the JSON, so code that shows a fenced sample stays whole."""
    for m in _BLOCK.finditer(text):
        lang, body = m.group(1).lower(), m.group(2)
        if lang == "json" or (not lang and body.lstrip().startswith("{")):
            continue
        if lang and lang not in _CODE_LANGS:
            continue
        start = m.start(2)
        json_at = re.compile(r"^[ \t]*```[ \t]*json\b|^\{", re.M).search(text, start)
        region_end = json_at.start() if json_at else len(text)
        closes = list(re.compile(r"^[ \t]*```[ \t]*$", re.M).finditer(text, start, region_end))
        end, after = (closes[-1].start(), closes[-1].end()) if closes else (region_end, region_end)
        code, rest = text[start:end].strip(), text[: m.start()] + text[after:]
        try:
            obj = extract_json(rest)
        except ValueError:
            obj = {}
        obj[code_field] = code
        return obj
    return extract_json(text)


async def run_json_agent(
    spec: Spec, schema: type[BaseModel], user_content: str, *, gateway: GatewayClient, run_id: str | None = None
) -> AgentResult:
    messages = [{"role": "system", "content": spec.prompt}, {"role": "user", "content": user_content}]
    cost = 0.0
    latency = 0
    call_ids: list[str] = []
    last_error = ""
    avoid: list[str] = []
    first = messages
    max_tokens = spec.max_tokens
    for attempt in (1, 2):
        _report(attempt, 2, _plain(last_error) if last_error else "")
        res = await gateway.chat(
            agent=spec.name,
            spec_hash=spec.spec_hash,
            messages=messages,
            temperature=spec.temperature,
            max_tokens=max_tokens,
            json_output=spec.json_output,
            run_id=run_id,
            timeout=spec.timeout_s,
            **({"avoid": avoid} if avoid else {}),
        )
        cost += res.cost_usd
        latency += res.latency_ms
        call_ids.append(res.call_id)
        try:
            raw = extract_with_code(res.content, spec.code_field) if spec.code_field else extract_json(res.content)
            parsed = schema.model_validate(raw)
        except (ValueError, ValidationError) as e:
            last_error = str(e)[:500]
            if spec.code_field:
                # Its shape only (which blocks, whether a JSON object), never its words: they come from the product.
                blocks = [m.group(1) or "-" for m in _BLOCK.finditer(res.content)]
                logging.getLogger(__name__).warning(
                    "%s: unreadable answer (%d chars, blocks %s, has {: %s)",
                    spec.name,
                    len(res.content),
                    ",".join(blocks[:6]) or "none",
                    "{" in res.content,
                )
            await gateway.feedback(res.call_id, success=False)
            if getattr(res, "cut_off", False):
                # It ran out of room: ask another model afresh rather than show this one its unfinished answer.
                last_error = f"the answer from {res.model} was cut off before the end"
                avoid.append(res.model)
                # Thinking models can spend the room on reasoning: give the retry twice as much.
                max_tokens = min(32768, max_tokens * 2)
                messages = first
                continue
            messages = [
                *messages,
                {"role": "assistant", "content": res.content[:8000]},
                {
                    "role": "user",
                    "content": f"That output was invalid: {last_error}\n"
                    + (
                        f"Return the whole answer again: the {spec.code_field} in a ```js block, then the rest as "
                        "a JSON object."
                        if spec.code_field
                        else "Return only the corrected JSON object."
                    ),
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


async def run_text_agent(
    spec: Spec, user_content: str, *, gateway: GatewayClient, run_id: str | None = None
) -> AgentResult:
    """A single call that returns plain text, e.g. answering a question about a stage."""
    messages = [{"role": "system", "content": spec.prompt}, {"role": "user", "content": user_content}]
    res = await gateway.chat(
        agent=spec.name,
        spec_hash=spec.spec_hash,
        messages=messages,
        temperature=spec.temperature,
        max_tokens=spec.max_tokens,
        json_output=False,
        run_id=run_id,
        timeout=spec.timeout_s,
    )
    text = res.content.strip()
    await gateway.feedback(res.call_id, success=bool(text))
    return AgentResult(
        {"text": text},
        res.model,
        res.version,
        res.provider,
        spec.spec_hash,
        res.cost_usd,
        res.latency_ms,
        1,
        [res.call_id],
    )


def plain_error(e: Exception | str) -> str:
    """What went wrong with an agent's answer, in a sentence a person can read on the run page (the technical detail
    stays in the logs). Also what the next try is told, so it says what to do differently."""
    text = str(e)
    logging.getLogger(__name__).warning("an agent's answer was unusable: %s", text[:500])
    if "cut off" in text:
        return "The answer was too long and got cut off before the end; keep it shorter."
    if "timed out" in text.lower() or "timeout" in text.lower():
        return "The model took too long to answer; trying again."
    # Say what to fix: the field and the rule, in words (at most 3), so the next try can do it differently.
    fixes = []
    for where, rule in re.findall(r"\n([A-Za-z_][\w.]*)\n\s+([^\n\[]+)", text)[:3]:
        name = re.sub(r"\.(\d+)", lambda m: f" #{int(m.group(1)) + 1}", where).replace("_", " ")
        if m := re.match(r"String should have at most (\d+) characters", rule):
            fixes.append(f"{name} was longer than {int(m.group(1)):,} characters: make it shorter")
        elif m := re.match(r"String should have at least (\d+) characters", rule):
            fixes.append(f"{name} was shorter than {m.group(1)} characters")
        elif m := re.match(r"List should have at most (\d+) items", rule):
            fixes.append(f"{name} had more than {m.group(1)} items")
        elif m := re.match(r"List should have at least (\d+) items?", rule):
            fixes.append(f"{name} needs at least {m.group(1)}")
        elif rule.startswith("Field required"):
            fixes.append(f"{name} was missing")
        elif rule.startswith("Input should be"):
            fixes.append(f"{name}: {rule.strip()[:80].lower()}")
    if fixes:
        return "The answer didn't fit the expected shape: " + "; ".join(fixes) + "."
    if re.search(r"Expecting|Unterminated|Invalid control character|JSON", text):
        return (
            "The answer wasn't valid JSON: inside strings, every quote and line break must be escaped (\\\" and "
            "\\n). Return only the JSON object."
        )
    return "The answer didn't come back in the expected shape; asking again."
