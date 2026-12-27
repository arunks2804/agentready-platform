"""The chat on every page: answers, proposes changes for a person to approve, and suggests where bigger changes go.

The model reads the page and returns a ChatReply; code then decides what it may do: which stages and parts a change
can touch, whether a design change goes past the design system, and what "ask" mode allows. Nothing changes here:
platform-api sends an approved change to the run's workflow.
"""

from __future__ import annotations

import json
import re

from .gateway import GatewayClient
from .mrd_sections import load_template
from .prd_sections import prd_markdown
from .runner import AgentResult, run_json_agent
from .schemas import ChatReply, component_catalog
from .specs import load_spec
from .stages import data
from .stages.mrd import mrd_part_section
from .stages.prd import part_section

STAGE_NAMES = {0: "MRD", 1: "PRD", 2: "Design"}
MODES = ("auto", "ask", "plan")


def _dump(v: object, limit: int) -> str:
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))[:limit]


def _out(stages: dict, n: int) -> dict:
    o = stages.get(str(n), stages.get(n))
    if isinstance(o, str):
        try:
            o = json.loads(o)
        except ValueError:
            return {}
    return o if isinstance(o, dict) else {}


def stage_parts(n: int, out: dict) -> list[str]:
    """The parts of a stage's output a person can point at: sections, requirement ids, screens."""
    if not out:
        return []
    if n == 0:
        return [s["key"] for s in load_template("mrd")["sections"]] if isinstance(out.get("mrd"), dict) else []
    if n == 1:
        secs = out.get("sections") if isinstance(out.get("sections"), dict) else {}
        reqs = (secs.get("requirements") or {}).get("items") or []
        return list(secs) + [str(r.get("id")) for r in reqs if isinstance(r, dict) and r.get("id")]
    if n == 2:
        return [str(s.get("title")) for s in (out.get("prototype") or {}).get("screens") or [] if s.get("title")]
    return []


def _stage_text(n: int, out: dict) -> str:
    if n == 0:
        return _dump(out.get("mrd") or {}, 12000)
    if n == 1:
        return (prd_markdown(out) or "")[:14000]
    if n == 2:
        p = out.get("prototype") or {}
        screens = [{"title": s.get("title"), "job": s.get("job")} for s in p.get("screens") or []]
        return _dump(
            {
                "title": p.get("title"),
                "screens": screens,
                "deviations": [d.get("what") for d in out.get("deviations") or []],
            },
            6000,
        )
    return ""


def place_part(n: int, part: str, out: dict) -> str | None:
    """The part as the stage understands it, or None if it isn't in that stage."""
    p = str(part).strip()
    if not p:
        return None
    if n == 0:
        return mrd_part_section(load_template("mrd"), p)
    if n == 1:
        if re.fullmatch(r"N?FR-?\d+", p, re.I):
            return p.upper()
        return part_section(p)
    if n == 2:
        titles = {t.lower(): t for t in stage_parts(2, out)}
        return titles.get(p.lower())
    return None


def _look_view(look: dict) -> dict:
    if not look:
        return {}
    ds = look.get("design_system") or {}
    return {
        "name": ds.get("name"),
        "version": ds.get("version"),
        "brand": look.get("brand"),
        "components": [c.get("id") for c in look.get("components") or []],
        "component_styles": look.get("styles"),
    }


def design_route(ds: dict, look: dict) -> dict:
    """Decides in code what a design change does to the design system, from the concrete settings it changes.

    none: nothing in the design system; deviation: one component on some screens, just this run; design_system: a brand
    setting, or a component everywhere, so the design system is suggested (just this run is still offered).
    """
    if not look:  # a run without a product has no design system to deviate from
        return {
            "touches": "none",
            "route": "none",
            "what": "",
            "components": [],
            "styles": {},
            "brand": {},
            "everywhere": False,
        }
    cat = component_catalog()
    have = look.get("styles") or {}
    styles: dict[str, dict[str, str]] = {}
    for comp, opts in (ds.get("styles") or {}).items():
        if comp in cat and isinstance(opts, dict):
            diff = {
                k: v
                for k, v in opts.items()
                if k in cat[comp] and v in cat[comp][k] and (have.get(comp) or {}).get(k) != v
            }
            if diff:
                styles[comp] = diff
    brand_now = look.get("brand") or {}
    brand = {
        k: str(v)[:100]
        for k, v in (ds.get("brand") or {}).items()
        if k in brand_now and isinstance(v, str) and v.strip() and v != brand_now.get(k)
    }
    comps = sorted(set(styles) | {c for c in ds.get("components") or [] if c in cat})
    if brand:
        touches = "brand"
    elif styles or (ds.get("touches") == "component" and comps):
        touches = "component"
    else:
        touches = "none"
    everywhere = bool(ds.get("everywhere")) or len(comps) > 2
    route = (
        "design_system"
        if touches == "brand" or (touches == "component" and everywhere)
        else ("deviation" if touches == "component" else "none")
    )
    what = str(ds.get("what") or "").strip()[:200] or ", ".join(comps) or ", ".join(brand)
    return {
        "touches": touches,
        "route": route,
        "what": what,
        "components": comps,
        "styles": styles,
        "brand": brand,
        "everywhere": everywhere,
    }


def feature_run(name: str, features: list) -> str:
    """The id of the product's run the feature name points at (by id, exact title, or a title containing it)."""
    name = (name or "").strip().lower()
    if not name:
        return ""
    runs = [f for f in features if isinstance(f, dict) and f.get("id")]
    for test in (
        lambda f: str(f["id"]).lower() == name,
        lambda f: str(f.get("title", "")).lower() == name,
        lambda f: name in str(f.get("title", "")).lower() or str(f.get("title", "")).lower() in name,
    ):
        hits = [f for f in runs if test(f)]
        if len(hits) == 1:
            return str(hits[0]["id"])
    return ""


def tidy(reply: dict, inp: dict) -> dict:
    """What code allows the reply to do on this page, in this mode."""
    page = inp.get("page") or {}
    mode = inp.get("mode") if inp.get("mode") in MODES else "auto"
    stages = inp.get("stages") or {}
    look = inp.get("look") or {}
    pointed = [str(p) for p in inp.get("pointed_at") or []][:20]
    here = page.get("stage") if page.get("kind") == "stage" else None

    changes: dict[int, dict] = {}
    for c in reply.get("changes") or []:
        n = c.get("stage")
        out = _out(stages, n) if isinstance(n, int) else {}
        if not out:
            continue  # a stage that hasn't produced anything can't be changed; it'll be written with the change
        parts = [p for p in (place_part(n, x, out) for x in c.get("parts") or []) if p]
        if n == here and not parts and pointed:
            parts = [p for p in (place_part(n, x, out) for x in pointed) if p]
        if n in changes:  # one entry per stage
            changes[n]["parts"] = sorted(set(changes[n]["parts"]) | set(parts)) if changes[n]["parts"] and parts else []
            changes[n]["summary"] += "; " + c["summary"]
            changes[n]["request"] += "\n" + c["request"]
        else:
            changes[n] = {
                "stage": n,
                "name": STAGE_NAMES.get(n, str(n)),
                "parts": parts,
                "summary": c["summary"],
                "request": c["request"],
            }
    ordered = [changes[k] for k in sorted(changes)]

    out = {
        "kind": reply.get("kind", "answer"),
        "answer": reply.get("answer", ""),
        "why": reply.get("why", ""),
        "changes": ordered,
        "new_run": reply.get("new_run"),
        "design": None,
        "plan": False,
        "goto": None,
    }

    if any(c["stage"] == 2 for c in ordered):
        out["design"] = design_route(reply.get("design_system") or {}, look)

    if out["kind"] == "new_run":
        nr = dict(out["new_run"] or {})
        nr["title"] = (nr.get("title") or "").strip() or inp.get("message", "")[:60]
        nr["idea"] = (nr.get("idea") or "").strip() or inp.get("message", "")
        if nr.get("kind") == "change":
            # A change needs a built feature to revise: match the name the agent gave to one of the product's runs.
            nr["feature_run"] = feature_run(nr.get("feature", ""), inp.get("features") or [])
            if not nr["feature_run"]:
                nr["kind"] = "feature"
        out["new_run"] = nr
        out["changes"] = ordered if page.get("kind") == "stage" else []  # "change this run anyway"
    else:
        out["new_run"] = None

    if out["kind"] == "change" and not out["changes"]:
        out["kind"] = "answer"
        if page.get("kind") != "stage":
            out["answer"] += " Changes are made in a run: open one, or start a new run."
    if mode == "ask" and out["kind"] != "answer":
        would = "; ".join(c["summary"] for c in out["changes"])
        out.update(kind="answer", changes=[], new_run=None, design=None)
        if would:
            out["answer"] = (out["answer"] + f" This would change: {would}. Switch to Auto to make it.").strip()
    if out["changes"]:
        out["plan"] = len(out["changes"]) > 1 or mode == "plan"
        first = out["changes"][0]["stage"]
        if here is not None and first != here:
            out["goto"] = first
    return out


async def chat_reply(inp: dict, gateway: GatewayClient) -> AgentResult:
    message = str(inp.get("message") or "").strip()
    if not message:
        from .tasks import TaskError

        raise TaskError("the message is empty")
    spec = load_spec("stage-chat")
    page = inp.get("page") or {}
    stages = inp.get("stages") or {}
    mode = inp.get("mode") if inp.get("mode") in MODES else "auto"
    parts = {STAGE_NAMES[n]: stage_parts(n, _out(stages, n)) for n in STAGE_NAMES if _out(stages, n)}
    body = [
        data("page", _dump(page, 600)),
        data("mode", mode),
    ]
    if inp.get("run"):
        body.append(data("run", _dump(inp["run"], 4000)))
    for n, name in STAGE_NAMES.items():
        if o := _out(stages, n):
            body.append(data(f"stage_{n}_{name.lower()}", _stage_text(n, o)))
    if parts:
        body.append(data("parts", _dump(parts, 3000)))
    if inp.get("look"):
        body.append(data("design_system", _dump(_look_view(inp["look"]), 5000)))
    elif inp.get("design_system"):  # on a design system's own page
        body.append(data("design_system", _dump(inp["design_system"], 2000)))
    keys = (("product", 3000), ("features", 4000), ("company_goals", 3000), ("products", 3000), ("runs", 4000))
    for key, limit in (*keys, ("design_systems", 3000)):
        if inp.get(key):
            body.append(data(key, _dump(inp[key], limit)))
    body.append(data("history", _dump((inp.get("history") or [])[-8:], 6000)))
    if pointed := inp.get("pointed_at"):
        body.append(data("pointed_at", _dump(pointed[:20], 1000)))
    body.append(data("message", message[:5000]))
    body.append("Reply as the chat (see 'How to decide'). Return only a ChatReply JSON object.")
    res = await run_json_agent(spec, ChatReply, "\n\n".join(body), gateway=gateway)
    res.output = tidy(res.output, inp)
    return res
