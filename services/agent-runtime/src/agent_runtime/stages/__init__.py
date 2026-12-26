"""Stage handlers: what each stage's agent does when it runs. Keyed by the stage's agent name."""

from __future__ import annotations

import json
from dataclasses import dataclass, field

from ..gateway import GatewayClient
from ..runner import AgentResult
from ..web import WebClient


@dataclass
class StageInput:
    run_id: str
    stage: int
    agent: str
    inputs: dict
    previous: dict | None = None
    requests: list[dict] = field(default_factory=list)
    resolutions: list[dict] = field(default_factory=list)
    story_id: str = ""


@dataclass
class Deps:
    gateway: GatewayClient
    web: WebClient


@dataclass
class StageResult:
    output: dict
    summary: str
    calls: list[AgentResult]
    # Cost of model calls made outside `calls` (earlier steps when the stage runs in one go).
    cost_usd: float = 0.0

    def to_dict(self, agent: str) -> dict:
        last = self.calls[-1] if self.calls else None
        return {
            "agent": agent,
            "output": self.output,
            "summary": self.summary,
            "model": last.model if last else "",
            "version": last.version if last else "",
            "provider": last.provider if last else "",
            "spec_hash": last.spec_hash if last else "",
            "cost_usd": round(self.cost_usd + sum(c.cost_usd for c in self.calls), 8),
            "latency_ms": sum(c.latency_ms for c in self.calls),
            "attempts": sum(c.attempts for c in self.calls),
        }


def data(tag: str, text: str) -> str:
    """Wrap untrusted text so a model treats it as data. Closing tags inside it are escaped."""
    return f"<{tag}>\n{text.replace(f'</{tag}>', f'&lt;/{tag}&gt;')}\n</{tag}>"


def requests_block(inp: StageInput) -> str:
    """Change requests, answers and readiness resolutions the agent must apply, as data."""
    parts = []
    for r in inp.requests:
        line = f"- [{r.get('type')}] from {r.get('user', 'someone')}: {r.get('text', '')}".rstrip(": ")
        answers = r.get("answers")
        if answers:
            line += "\n  answers: " + json.dumps(answers)[:4000]
        parts.append(line)
    for r in inp.resolutions:
        if r.get("text") or r.get("answers"):
            who = r.get("user", "someone")
            answers = json.dumps(r.get("answers") or "")
            parts.append(f"- [readiness answer] from {who}: {r.get('text', '')} {answers}")
    return data("requests", "\n".join(parts)) if parts else ""


def product_of(inp: StageInput) -> dict:
    """The run's product snapshot (who it's for and its combined design system), or {} for a run without one."""
    p = inp.inputs.get("product")
    if isinstance(p, str):
        try:
            p = json.loads(p)
        except ValueError:
            return {}
    return p if isinstance(p, dict) else {}


def product_block(inp: StageInput) -> str:
    """What the product is, as data, so research and the PRD fit it. Empty for a run without a product."""
    p = product_of(inp)
    if not p.get("name"):
        return ""
    look = p.get("look") or {}
    lines = [
        f"name: {p.get('name')}",
        f"what it is: {p.get('description', '')}",
        f"kind: {'new, no code yet' if p.get('kind') == 'new' else 'existing'}",
    ]
    if p.get("repos"):
        lines.append("repositories: " + ", ".join(p["repos"][:10]))
    if look.get("design_system"):
        ds = look["design_system"]
        lines.append(f"design system: {ds.get('name')} v{ds.get('version')}")
    return data("product", "\n".join(lines)[:3000])


from .design import run_design  # noqa: E402
from .mrd import mrd_finish, mrd_prepare, mrd_section, run_mrd  # noqa: E402
from .prd import prd_finish, prd_prepare, prd_section, run_prd  # noqa: E402

HANDLERS = {"research-agent": run_mrd, "prd-reviewer": run_prd, "ux-designer": run_design}


@dataclass(frozen=True)
class Steps:
    """A stage the workflow runs as separate steps: prepare, one step per template section, then finish."""

    prepare: object
    section: object
    finish: object


# Templates whose stage runs step by step, keyed by template id (the worker's StageDef.Template).
STEPS = {"mrd": Steps(mrd_prepare, mrd_section, mrd_finish), "prd": Steps(prd_prepare, prd_section, prd_finish)}
