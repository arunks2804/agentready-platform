"""Agent tasks outside a run: proposing or importing a design system, and asking about one component.

platform-api sends the company context and reference data; everything it sends is data for the model, never
instructions, so each part is wrapped in its own tag.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable

from .gateway import GatewayClient
from .runner import AgentResult, run_json_agent
from .schemas import ComponentEdit, DesignBrief, DesignSystemProposal
from .specs import default_dirs, load_spec
from .stages import data

AGENT = "design-system-agent"


class TaskError(ValueError):
    """The task's input is unusable (not retryable)."""


def _component_options() -> list[dict]:
    path = default_dirs()[1] / "component-options.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _dump(v: object, limit: int) -> str:
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))[:limit]


# Compact views of the reference data: enough to choose from, small enough that free models answer in time.
def _catalog(items: list) -> list:
    keys = ("id", "name", "kind", "styling", "license", "support", "frameworks")
    return [{k: i[k] for k in keys if k in i} for i in items if isinstance(i, dict)]


def _domains(packs: list) -> list:
    out = []
    for p in packs:
        if not isinstance(p, dict):
            continue
        adds = {
            area: [x.get("name") or x.get("label") or x.get("id") for x in p.get(area) or [] if isinstance(x, dict)]
            for area in ("tables", "forms", "statuses", "charts", "components")
        }
        out.append({"id": p.get("id"), "name": p.get("name"), "summary": p.get("summary"), "adds": adds})
    return out


def _options(components: list) -> list:
    return [{"id": c["id"], "options": {k: o["values"] for k, o in c["options"].items()}} for c in components]


def _products(items: list) -> list:
    keys = ("id", "name", "description", "kind", "stack")
    return [{k: i[k] for k in keys if k in i} for i in items if isinstance(i, dict)]


async def propose(inp: dict, gateway: GatewayClient) -> AgentResult:
    """A first draft of a design system from the company context, or from the company's own guidelines."""
    spec = load_spec(AGENT)
    parts = [
        data("company", _dump(inp.get("company") or {}, 8000)),
        data("products", _dump(_products(inp.get("products") or []), 6000)),
        data("catalog", _dump(_catalog(inp.get("catalog") or []), 8000)),
        data("domains", _dump(_domains(inp.get("domains") or []), 8000)),
        data("component_options", _dump(_options(_component_options()), 12000)),
    ]
    name = str(inp.get("name") or "")[:200]
    about = f"Design system: {name}." + (f" {str(inp.get('description'))[:2000]}" if inp.get("description") else "")
    parts.insert(0, data("design_system", about))
    if g := str(inp.get("guidelines") or "").strip():
        parts.append(data("guidelines", g[:20000]))
    if prefs := {k: v for k, v in (inp.get("preferences") or {}).items() if v and v != "agent"}:
        parts.append(data("preferences", _dump(prefs, 1000)))
    if brief := inp.get("brief"):
        parts.append(data("brief", _dump(_brief_view(brief), 8000)))
        parts.append(
            "The design lead agreed this brief with you: follow its answers and chosen options (a `custom` text is"
            " their own words and wins over your suggestion). Explain in `notes` anything you couldn't follow."
        )
    if chosen := inp.get("chosen_domains"):
        parts.append(f"The design lead already chose these domain packs: {_dump(chosen, 200)}. Use exactly these.")
    parts.append(
        "Keep it short so the design lead can review it: at most 2 decisions (the primary library, and one more only if"
        " it really matters), 2 options each with 2 or 3 fits, one short sentence per reason, at most 8 word pairs."
        " Return only the DesignSystemProposal JSON object."
    )
    return await run_json_agent(spec, DesignSystemProposal, "\n\n".join(parts), gateway=gateway)


def _brief_view(brief: dict) -> dict:
    """What the design lead agreed in the brief: answers, the choice per area, and what they said in the chat."""
    out = {
        "understanding": str(brief.get("understanding") or "")[:800],
        "answers": [
            {"question": str(a.get("question") or "")[:200], "answer": str(a.get("answer") or "")[:400]}
            for a in (brief.get("answers") or [])[:12]
            if isinstance(a, dict)
        ],
        "choices": {
            str(k)[:20]: {kk: str(vv)[:400] for kk, vv in v.items() if kk in ("label", "custom", "why")}
            for k, v in (brief.get("choices") or {}).items()
            if isinstance(v, dict)
        },
    }
    said = [
        str(m.get("text") or "")[:500]
        for m in (brief.get("chat") or [])
        if isinstance(m, dict) and m.get("role") == "user"
    ]
    if said:
        out["design_lead_said"] = said[-8:]
    return out


async def brief(inp: dict, gateway: GatewayClient) -> AgentResult:
    """Before creating: say what you understood against the north star, ask a designer's questions, then suggest."""
    spec = load_spec(AGENT)
    name = str(inp.get("name") or "")[:200]
    about = f"Design system: {name}." + (
        f" What it's for: {str(inp.get('description'))[:2000]}" if inp.get("description") else ""
    )
    answers = [a for a in (inp.get("answers") or [])[:12] if isinstance(a, dict) and str(a.get("answer") or "").strip()]
    chat = [m for m in (inp.get("chat") or [])[-12:] if isinstance(m, dict)]
    parts = [
        data("design_system", about),
        data("company", _dump(inp.get("company") or {}, 8000)),
        data("products", _dump(_products(inp.get("products") or []), 6000)),
        data("catalog", _dump(_catalog(inp.get("catalog") or []), 8000)),
        data("domains", _dump(_domains(inp.get("domains") or []), 6000)),
    ]
    if answers:
        parts.append(
            data("answers", _dump([{"question": a.get("question"), "answer": a.get("answer")} for a in answers], 4000))
        )
    if choices := inp.get("choices"):
        parts.append(data("choices", _dump(choices, 3000)))
    if chat:
        parts.append(
            data("chat", _dump([{"role": m.get("role"), "text": str(m.get("text") or "")[:1000]} for m in chat], 8000))
        )
    if not answers and not chat:
        step = (
            "This is the first turn: fill `understanding` and `fit`, and ask 6 to 8 `questions`. Leave `suggestions`"
            " empty."
        )
    else:
        step = (
            "The design lead has answered. Fill `understanding`, `fit` and all 7 `suggestions` (one per area). Ask"
            " at most 2 more `questions`, only for what you still can't work out. If the latest chat message asks"
            " for a change, apply it to the suggestions and answer in `reply`."
        )
    parts.append(f"Follow 'Brief: before creating'. {step} Return only the DesignBrief JSON object.")
    return await run_json_agent(spec, DesignBrief, "\n\n".join(parts), gateway=gateway)


async def ask_component(inp: dict, gateway: GatewayClient) -> AgentResult:
    """New settings for one component from a designer's words; previewed before anything is saved."""
    comp = str(inp.get("component") or "")
    options = {c["id"]: c for c in _component_options()}
    if comp not in options:
        raise TaskError(f"unknown component {comp!r}")
    spec = load_spec(AGENT)
    others = [{"id": c["id"], "title": c["title"]} for c in options.values() if c["id"] != comp]
    user = "\n\n".join(
        [
            data("component", _dump(options[comp], 4000)),
            data("current_settings", _dump(inp.get("settings") or {}, 1000)),
            data("other_components", _dump(others, 3000)),
            data("request", str(inp.get("question") or "")[:1000]),
            f"Answer the request about the `{comp}` component (see 'Ask about one component'). "
            "Return only a ComponentEdit JSON object: component, settings (only options that change), reply.",
        ]
    )
    return await run_json_agent(spec, ComponentEdit, user, gateway=gateway)


TASKS: dict[str, Callable[[dict, GatewayClient], Awaitable[AgentResult]]] = {
    "design_system.propose": propose,
    "design_system.ask_component": ask_component,
    "design_system.brief": brief,
}
