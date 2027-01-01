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
    # Opens a story's sandbox by address; None uses the real tool API (tests pass a fake).
    box: object = None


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
        if r.get("parts"):
            line += "\n  change only: " + ", ".join(str(x) for x in r["parts"][:20]) + "; keep everything else as it is"
        if (d := r.get("deviation")) and isinstance(d, dict):
            line += "\n  approved deviation from the design system: " + str(d.get("what") or "")[:200]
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


def requested_parts(inp: StageInput) -> set[str] | None:
    """The parts the change requests name, or None if any request (or readiness answer) is for the whole stage."""
    if inp.resolutions:
        return None
    asks = [r for r in inp.requests if r.get("text") and not r.get("answers")]
    if not asks or any(not r.get("parts") for r in asks):
        return None
    return {str(p) for r in asks for p in r["parts"]}


def product_of(inp: StageInput) -> dict:
    """The run's product snapshot (who it's for and its combined design system), or {} for a run without one."""
    p = inp.inputs.get("product")
    if isinstance(p, str):
        try:
            p = json.loads(p)
        except ValueError:
            return {}
    return p if isinstance(p, dict) else {}


def scope_of(inp: StageInput) -> dict:
    """What the run is (kind), the company goal it serves (or the goals to pick from), its markets and its origin.
    {} for runs started before scope existed; they read as features."""
    sc = inp.inputs.get("scope")
    if isinstance(sc, str):
        try:
            sc = json.loads(sc)
        except ValueError:
            return {}
    return sc if isinstance(sc, dict) else {}


KIND_TEXT = {
    "product": "a new product",
    "initiative": "an initiative: a bigger push toward a company goal, made of several features",
    "feature": "a feature of an existing product",
    "change": "a change to a feature that's already built: revise its approved PRD (given as the pasted PRD) with the"
    " change in the brief, keep everything the change doesn't touch, and say what changed",
}

CATEGORY_TEXT = {
    "business": "Business growth",
    "customers": "Customers",
    "operations": "Operations",
    "trust": "Trust and compliance",
    "engineering": "Engineering quality",
}


def goal_titles(inp: StageInput) -> list[str]:
    """The company goal titles the PRD may name: the chosen one, or the options when none was chosen."""
    sc = scope_of(inp)
    if typed := [g for g in sc.get("goals") or [] if isinstance(g, dict) and g.get("text")]:
        # Goals people typed on New Run: the main one first; the PRD may name any of them.
        typed.sort(key=lambda g: not g.get("main"))
        return [str(g["text"]) for g in typed]
    if (g := sc.get("goal")) and g.get("title"):
        return [str(g["title"])]
    return [str(g["title"]) for g in sc.get("goal_options") or [] if isinstance(g, dict) and g.get("title")]


def principles_of(inp: StageInput) -> list[dict]:
    """The company's engineering principles: the bar every run's NFRs and tech decisions meet, not a goal to pick."""
    return [p for p in scope_of(inp).get("principles") or [] if isinstance(p, dict) and p.get("title")]


def scope_block(inp: StageInput) -> str:
    """What this run is, as data: its kind, the company goal, and the markets. Empty for older runs."""
    sc = scope_of(inp)
    if not sc:
        return ""
    lines = [f"this run is: {KIND_TEXT.get(sc.get('kind', ''), KIND_TEXT['feature'])}"]
    typed = [g for g in sc.get("goals") or [] if isinstance(g, dict) and g.get("text")]
    if typed:
        lines.append("goals the person gave, by category (the main one is marked):")
        for g in typed:
            cat = CATEGORY_TEXT.get(str(g.get("category")), str(g.get("category")))
            lines.append(f"- {cat}: {g['text']}" + (" (main goal)" if g.get("main") else ""))
    elif (g := sc.get("goal")) and g.get("title"):
        lines.append(f"company goal it serves (chosen): {g['title']}" + (f" ({g['why']})" if g.get("why") else ""))
    elif opts := goal_titles(inp):
        lines.append("company goals, most important first (pick the one it serves): " + "; ".join(opts))
    if sc.get("markets"):
        lines.append("target markets: " + ", ".join(str(m) for m in sc["markets"][:10]))
    if prin := principles_of(inp):
        lines.append("engineering principles (a bar to meet, not a goal; NFRs must be at least this strict):")
        for p in prin[:10]:
            bar = f" ({p['measure']}: {p['target']})" if p.get("measure") and p.get("target") else ""
            lines.append(f"- {p['title']}{bar}")
    return data("run_scope", "\n".join(lines)[:3000])


def product_block(inp: StageInput) -> str:
    """What the product is and what this run is, as data, so research, the PRD and design fit it. Empty for a run
    without a product or scope."""
    p = product_of(inp)
    scope = scope_block(inp)
    if not p.get("name"):
        return scope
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
    out = data("product", "\n".join(lines)[:3000])
    return out + ("\n\n" + scope if scope else "")


from .build import (  # noqa: E402
    run_ci,
    run_code,
    run_deploy,
    run_fix,
    run_qa,
    run_readiness,
    run_security,
    run_tests,
    run_verify,
)
from .design import run_design  # noqa: E402
from .design_steps import design_finish, design_prepare, design_section  # noqa: E402
from .lean_steps import (  # noqa: E402
    brief_finish,
    brief_prepare,
    brief_section,
    spec_finish,
    spec_prepare,
    spec_recheck,
    spec_section,
)
from .mrd import mrd_finish, mrd_prepare, mrd_section, run_mrd  # noqa: E402
from .plan import run_architecture, run_breakdown, run_discovery  # noqa: E402
from .plan_steps import (  # noqa: E402
    build_plan_finish,
    build_plan_prepare,
    build_plan_section,
    tech_stories_finish,
    tech_stories_prepare,
    tech_stories_section,
)
from .prd import prd_finish, prd_prepare, prd_recheck, prd_section, run_prd  # noqa: E402
from .story_steps import (  # noqa: E402
    code_finish,
    code_prepare,
    code_section,
    lean_readiness,
    lean_starting_point,
)


def by_flow(full, lean):
    """The lean flow's own handler for a stage both flows have; the full flow keeps its own."""

    async def handler(inp: StageInput, deps: Deps) -> StageResult:
        return await (lean if inp.inputs.get("flow") == "lean" else full)(inp, deps)

    return handler


HANDLERS = {
    "research-agent": run_mrd,
    "prd-reviewer": run_prd,
    "ux-designer": run_design,
    "architect": run_architecture,
    "planning-agent": run_breakdown,
    "catalog-agent": run_discovery,
    "gap-agent": by_flow(run_readiness, lean_readiness),
    "fix-agent": by_flow(run_fix, lean_starting_point),
    "coding-agent": run_code,
    "test-agent": run_tests,
    "qa-agent": run_qa,
    "security-agent": run_security,
    "devops-agent": run_ci,
    "deployer": run_deploy,
    "ops-agent": run_verify,
}


@dataclass(frozen=True)
class Steps:
    """A stage the workflow runs as separate steps: prepare, one step per template section, then finish."""

    prepare: object
    section: object
    finish: object
    recheck: object = None  # after a person's edit: the code checks again, no model call


# Templates whose stage runs step by step, keyed by template id (the worker's StageDef.Template).
STEPS = {
    "mrd": Steps(mrd_prepare, mrd_section, mrd_finish),
    "prd": Steps(prd_prepare, prd_section, prd_finish, prd_recheck),
    "design": Steps(design_prepare, design_section, design_finish),
    # The lean flow (docs/plans/lean-flow.md).
    "brief": Steps(brief_prepare, brief_section, brief_finish),
    "spec": Steps(spec_prepare, spec_section, spec_finish, spec_recheck),
    "build-plan": Steps(build_plan_prepare, build_plan_section, build_plan_finish),
    "tech-stories": Steps(tech_stories_prepare, tech_stories_section, tech_stories_finish),
    "code": Steps(code_prepare, code_section, code_finish),
}
