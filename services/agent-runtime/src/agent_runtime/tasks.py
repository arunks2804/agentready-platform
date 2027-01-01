"""Agent tasks outside a run: proposing or importing a design system, and asking about one component.

platform-api sends the company context and reference data; everything it sends is data for the model, never
instructions, so each part is wrapped in its own tag.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable

from .chat import chat_reply
from .gateway import GatewayClient
from .runner import AgentResult, run_json_agent
from .schemas import (
    BugTriageOut,
    ComponentEdit,
    ComponentSpec,
    DesignBrief,
    DesignSystemProposal,
    GapCheck,
    ProductBriefDraft,
)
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


_BRIEF_LINES = ("who", "feel", "apps", "must", "avoid")
_OLD_LINES = ("promise", "focus")  # older briefs; passed on when present, never asked for
_SCOPE = {
    "system": "just this design system",
    "group": "a division or several related products (see <products>)",
    "company": "the whole company (see <company> and <products>)",
}


def _context(inp: dict, company_limit: int = 8000) -> list[str]:
    """The design system brief, and the company and its products only when platform-api sent them."""
    parts = []
    pb = inp.get("product_brief") if isinstance(inp.get("product_brief"), dict) else {}
    lines = {k: str(pb.get(k) or "")[:400] for k in _BRIEF_LINES}
    old = {k: str(pb.get(k) or "")[:400] for k in _OLD_LINES if pb.get(k)}
    scope = pb.get("scope") if pb.get("scope") in _SCOPE else ("company" if pb.get("use_company") else "system")
    if any(lines.values()) or old:
        parts.append(data("product_brief", _dump({**lines, **old, "serves": _SCOPE[scope]}, 2500)))
    missing = [k for k, v in lines.items() if not v]
    unknown = f" Unknown brief lines: {', '.join(missing)}; assume sensibly and say so." if missing else ""
    if inp.get("company"):
        parts.append(data("company", _dump(inp["company"], company_limit)))
        parts.append(data("products", _dump(_products(inp.get("products") or []), 6000)))
        if unknown:
            parts.append(unknown.strip())
    elif inp.get("products"):
        parts.append(data("products", _dump(_products(inp["products"]), 6000)))
        parts.append(
            "You get no company goals: don't mention the company's goals. The design system serves a division or "
            "several related products; the list above shows the company's products." + unknown
        )
    else:
        parts.append("You get no company context: don't mention any company, its goals or its products." + unknown)
    return parts


async def propose(inp: dict, gateway: GatewayClient) -> AgentResult:
    """A first draft of a design system from the company context, or from the company's own guidelines."""
    spec = load_spec(AGENT)
    parts = [
        *_context(inp),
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
        "Return one `libraries` entry for each of the 7 kinds, each with a reason (also for `none`). Keep it short so"
        " the design lead can review it: at most 2 decisions, and only where two options are genuinely close for these"
        " apps; 2 options each with 2 or 3 fits; one short sentence per reason; at most 8 word pairs."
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
        *_context(inp),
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
            data("earlier", _dump(_turns(inp.get("history")), 3000)),
            data("request", str(inp.get("question") or "")[:1000]),
            f"Answer the request about the `{comp}` component (see 'Ask about one component'). "
            "Return only a ComponentEdit JSON object: component, settings (only options that change), reply, beyond.",
        ]
    )
    return await run_json_agent(spec, ComponentEdit, user, gateway=gateway)


def _turns(history: object) -> list[dict]:
    """The last few questions and answers about this component, so a follow-up like "a bit smaller" makes sense."""
    if not isinstance(history, list):
        return []
    out = []
    for t in history[-6:]:
        if isinstance(t, dict) and str(t.get("question") or "").strip():
            out.append({"question": str(t["question"])[:1000], "reply": str(t.get("reply") or "")[:400]})
    return out


def _catalog_components() -> list[dict]:
    """The catalog's components, compact: id, title, family and what it's for."""
    return [
        {k: c[k] for k in ("id", "title", "group", "about") if k in c}
        for c in _component_options()
        if isinstance(c, dict)
    ]


async def component_spec(inp: dict, gateway: GatewayClient) -> AgentResult:
    """A reviewable spec for a component the team described in their own words; nothing is saved."""
    comp = inp.get("component") or {}
    if not str(comp.get("name") or "").strip() or not str(comp.get("about") or "").strip():
        raise TaskError("the component needs a name and a description")
    spec = load_spec(AGENT)
    user = "\n\n".join(
        [
            data("design_system", _dump(inp.get("design_system") or {}, 2000)),
            data("component", _dump({k: str(comp.get(k) or "")[:1500] for k in ("name", "family", "about")}, 2000)),
            data("products", _dump(_products(inp.get("products") or []), 4000)),
            data("catalog_components", _dump(_catalog_components(), 8000)),
            "Follow 'Components: specs and gaps'. Draft the spec for this component. If a catalog component is close,"
            " name its id in `similar` and build on it. Return only the ComponentSpec JSON object.",
        ]
    )
    return await run_json_agent(spec, ComponentSpec, user, gateway=gateway)


async def gap_check(inp: dict, gateway: GatewayClient) -> AgentResult:
    """Which components the products need that the design system doesn't have yet, now or later."""
    spec = load_spec(AGENT)
    have = [
        {k: str(c.get(k) or "")[:300] for k in ("id", "name", "stage", "family", "about") if c.get(k)}
        for c in (inp.get("components") or [])[:200]
        if isinstance(c, dict)
    ]
    user = "\n\n".join(
        [
            data("design_system", _dump(inp.get("design_system") or {}, 2000)),
            *_context(inp, 6000),
            data("has_components", _dump(have, 8000)),
            data("catalog_components", _dump(_catalog_components(), 8000)),
            "Follow 'Components: specs and gaps'. List up to 8 gaps, most needed first. Use a catalog id in"
            " `component` when one fits; otherwise describe a new one in `custom`. Skip what it already has (any"
            " stage). Return only the GapCheck JSON object.",
        ]
    )
    known = {c["id"] for c in _component_options() if isinstance(c, dict)}
    result = await run_json_agent(spec, GapCheck, user, gateway=gateway)
    # A gap that names an unknown catalog id is dropped, not guessed at.
    result.output["gaps"] = [g for g in result.output.get("gaps", []) if g.get("custom") or g.get("component") in known]
    return result


async def draft_product_brief(inp: dict, gateway: GatewayClient) -> AgentResult:
    """The design system brief lines from a name and a sentence, for the design lead to correct; nothing is saved."""
    name = str(inp.get("name") or "").strip()[:200]
    about = str(inp.get("description") or "").strip()[:2000]
    if not name or not about:
        raise TaskError("a name and a sentence about what's being built are needed")
    spec = load_spec(AGENT)
    user = "\n\n".join(
        [
            data("design_system", f"{name}. {about}"),
            *_context(inp, 6000),
            "Follow 'Design system brief: help me fill these'. Return only the ProductBriefDraft JSON object.",
        ]
    )
    result = await run_json_agent(spec, ProductBriefDraft, user, gateway=gateway)
    # Lines the person already wrote are theirs: keep them exactly.
    given = inp.get("product_brief") if isinstance(inp.get("product_brief"), dict) else {}
    for k in _BRIEF_LINES:
        if str(given.get(k) or "").strip():
            result.output[k] = str(given[k]).strip()
            result.output["assumed"] = [a for a in result.output.get("assumed", []) if a != k]
    return result


KINDS = ("code", "design", "architecture", "spec")


def _feature(stages: dict) -> dict[str, str]:
    """Short views of what the bug run could change: the spec's stories, the screens, the architecture's parts."""

    def out(n: int) -> dict:
        o = stages.get(str(n), stages.get(n))
        if isinstance(o, str):
            try:
                o = json.loads(o)
            except ValueError:
                return {}
        return o if isinstance(o, dict) else {}

    spec, design, arch = out(1), out(2), out(3)
    views = {}
    if spec.get("kind") == "requirements":
        views["spec"] = _dump(
            [{k: r.get(k) for k in ("id", "text", "release", "done_when")} for r in spec.get("requirements") or []],
            5000,
        )
    elif spec.get("stories"):
        views["spec"] = _dump(
            [{k: s.get(k) for k in ("id", "as_a", "i_can", "criteria")} for s in spec["stories"]], 5000
        )
    screens = ((design.get("built") or {}).get("plan") or {}).get("screens") or (design.get("prototype") or {}).get(
        "screens"
    )
    if screens:
        views["design"] = _dump(
            [{k: s.get(k) for k in ("title", "purpose", "covers")} for s in screens if isinstance(s, dict)], 4000
        )
    if arch:
        nodes = (arch.get("architecture") or {}).get("nodes") or []
        views["architecture"] = _dump(
            {
                "parts": [{k: n.get(k) for k in ("label", "kind", "note")} for n in nodes],
                "choices": [d.get("title") for d in arch.get("decisions") or []],
                "runtime": arch.get("runtime"),
            },
            4000,
        )
    return views


async def bug_triage(inp: dict, gateway: GatewayClient) -> AgentResult:
    """Where a bug is fixed: code (goes ahead by itself), or design, architecture or spec (a person confirms)."""
    spec = load_spec("bug-triage")
    stages = inp.get("stages") if isinstance(inp.get("stages"), dict) else {}
    views = _feature(stages)
    can = ["code", *[k for k in ("design", "architecture", "spec") if k in views]]
    parts = [data("bug_report", str(inp.get("report") or "")[:4000])]
    parts += [data(k, v) for k, v in views.items()]
    parts.append(data("can_change", _dump(can, 200)))
    result = await run_json_agent(spec, BugTriageOut, "\n\n".join(parts), gateway=gateway, run_id=inp.get("run_id"))
    if result.output.get("kind") not in can:
        # The run can't change that (the feature has no lean spec or design): fix it in the architecture or code.
        result.output = {
            "kind": "architecture" if "architecture" in can and result.output.get("kind") != "code" else "code",
            "why": (
                f"{result.output.get('why', '')} (This run can't change the {result.output.get('kind')}, "
                "so it starts from the closest part it can.)"
            ).strip()[:400],
        }
    return result


TASKS: dict[str, Callable[[dict, GatewayClient], Awaitable[AgentResult]]] = {
    "design_system.propose": propose,
    "design_system.ask_component": ask_component,
    "design_system.brief": brief,
    "design_system.component_spec": component_spec,
    "design_system.gap_check": gap_check,
    "design_system.draft_product_brief": draft_product_brief,
    "chat.reply": chat_reply,
    "bug.triage": bug_triage,
}
