"""Stage 2: design a working prototype from the approved PRD, with the product's combined design system.

The look (brand, component styles, map sources) is copied from the run's product snapshot, never from the model, so
a prototype can't drift from the brand. The prototype is linted; a serious issue sends it back to the agent once.
"""

from __future__ import annotations

import json

from pydantic import Field

from ..design_lint import lint_against_look, lint_prototype
from ..prd_sections import prd_markdown
from ..runner import run_json_agent
from ..schemas import Prototype, component_catalog
from ..specs import load_spec
from . import Deps, StageInput, StageResult, data, product_block, product_of, requests_block

MAX_PRD_CHARS = 40_000


class DesignDraft(Prototype):
    """What the UX Designer returns: the prototype and a one-page design note."""

    doc: str = Field(default="", max_length=8000, description="Approach, scope and risks in Markdown, one page")


def approved_prd(inp: StageInput) -> str:
    stages = inp.inputs.get("stages") or {}
    prd = stages.get("1") or stages.get(1) or {}
    if isinstance(prd, str):
        try:
            prd = json.loads(prd)
        except ValueError:
            prd = {}
    return (prd_markdown(prd) or str(inp.inputs.get("prd") or ""))[:MAX_PRD_CHARS]


def _from(c: dict) -> str | None:
    return (c.get("source") or {}).get("name")


def look_for_agent(look: dict) -> str:
    """The parts of the look the agent designs with, trimmed: no uploaded files, no internal ids it doesn't need."""
    if not look:
        return ""
    comps = [
        {"id": c.get("id"), "name": c.get("name"), "family": c.get("family"), "from": _from(c)}
        for c in look.get("components") or []
    ]
    maps = [
        {"id": m.get("id"), "name": m.get("name"), "use": m.get("use"), "kind": m.get("kind")}
        for m in look.get("maps") or []
    ]
    rules = [r.get("text") for r in look.get("rules") or [] if r.get("text")]
    ds = look.get("design_system") or {}
    body = {
        "design_system": f"{ds.get('name')} v{ds.get('version')}",
        "brand": look.get("brand"),
        "words": look.get("voice"),
        "rules": rules[:30],
        "components": comps,
        "component_styles": look.get("styles"),
        "maps": maps,
    }
    return json.dumps(body, indent=1)[:16000]


def _styles(look: dict) -> dict[str, dict[str, str]] | None:
    """The look's component styles, keeping only what the catalog can draw."""
    cat = component_catalog()
    out: dict[str, dict[str, str]] = {}
    for comp, opts in (look.get("styles") or {}).items():
        if comp in cat:
            kept = {k: v for k, v in (opts or {}).items() if k in cat[comp] and v in cat[comp][k]}
            if kept:
                out[comp] = kept
    return out or None


def apply_look(proto: dict, look: dict, deviations: list[dict] | None = None) -> dict:
    """Put the product's look on the prototype: brand, component styles and map sources (never the model's), then
    any deviations a person approved for this run."""
    if not look:
        return proto
    brand = dict(look.get("brand") or {})
    styles = _styles(look) or {}
    cat = component_catalog()
    for d in deviations or []:
        for k, v in (d.get("brand") or {}).items():
            if k in brand and isinstance(v, str) and v.strip():
                brand[k] = v.strip()[:100]
        for comp, opts in (d.get("styles") or {}).items():
            if comp in cat and isinstance(opts, dict):
                ok = {k: v for k, v in opts.items() if k in cat[comp] and v in cat[comp][k]}
                if ok:
                    styles[comp] = {**styles.get(comp, {}), **ok}
    proto["theme"] = brand or look.get("brand")
    proto["component_styles"] = styles or None
    proto["map_sources"] = [{k: v for k, v in m.items() if k != "source"} for m in look.get("maps") or []] or None
    return proto


def deviations_of(inp: StageInput) -> list[dict]:
    """Deviations from the design system approved for this run: the previous version's, plus new ones in requests."""
    out = [d for d in (inp.previous or {}).get("deviations") or [] if isinstance(d, dict)]
    for r in inp.requests:
        d = r.get("deviation")
        if isinstance(d, dict) and str(d.get("what") or "").strip():
            out.append(
                {
                    "what": str(d["what"])[:200],
                    "reason": str(d.get("reason") or r.get("text") or "")[:400],
                    "styles": d.get("styles") if isinstance(d.get("styles"), dict) else {},
                    "brand": d.get("brand") if isinstance(d.get("brand"), dict) else {},
                    "by": r.get("user", ""),
                }
            )
    return out[-20:]


def _score(issues: list[dict]) -> int:
    weight = {"high": 15, "medium": 7, "low": 3}
    return max(0, 100 - sum(weight.get(i["severity"], 3) for i in issues))


async def run_design(inp: StageInput, deps: Deps) -> StageResult:
    prd = approved_prd(inp)
    look = product_of(inp).get("look") or {}
    devs = deviations_of(inp)
    spec = load_spec("ux-designer")
    body = data("prd", prd)
    if product := product_block(inp):
        body += "\n\n" + product
    if look:
        body += "\n\n" + data("design_system", look_for_agent(look))
        body += (
            '\n\nUse "foundation": "shadcn". Use only components in the design system\'s list; maps, charts, live and'
            " media only if they are listed. Use its words."
        )
    prev = inp.previous or {}
    if prev.get("prototype"):
        screens = [s.get("title") for s in prev["prototype"].get("screens") or []]
        body += "\n\n" + data("previous_screens", json.dumps(screens))
    if devs:
        body += "\n\n" + data("approved_deviations", json.dumps([d["what"] for d in devs]))
        body += "\n\nThese deviations from the design system are approved for this run: follow them."
    if req := requests_block(inp):
        body += "\n\n" + req + "\n\nApply every change request. Keep what still works."

    calls = []
    draft = await run_json_agent(spec, DesignDraft, body, gateway=deps.gateway, run_id=inp.run_id)
    calls.append(draft)
    out, lint = _check(draft.output, look, devs)
    retried = False
    if not lint["ok"]:
        # One more try with the reasons, as the agent's spec promises.
        reasons = "\n".join(f"- [{i['severity']}] {i['rule']}: {i['detail']}" for i in lint["issues"])
        again = body + "\n\n" + data("lint_failures", reasons) + "\n\nYour prototype failed these checks. Fix them."
        redo = await run_json_agent(spec, DesignDraft, again, gateway=deps.gateway, run_id=inp.run_id)
        calls.append(redo)
        out, lint = _check(redo.output, look, devs)
        retried = True

    doc = str(out.pop("doc", "") or "").strip()
    if not doc:
        doc = (
            "# Design: "
            + str(out.get("title", ""))
            + "\n\n## Screens\n"
            + "\n".join(f"- **{s['title']}**: {s['job']}" for s in out.get("screens", []))
        )
    output = {
        "prototype": out,
        "doc": doc,
        "architecture": {"nodes": [], "edges": []},
        "decisions": [],
        "api_changes": [],
        "ux": {"screens": [], "flow": []},
        "design_system": (look.get("design_system") if look else None),
        "lint": lint,
        "deviations": devs,
    }
    summary = f"{len(out.get('screens', []))} screens, design score {out['critique']['score']}"
    if look:
        ds = look.get("design_system") or {}
        summary += f", with {ds.get('name')} v{ds.get('version')}"
    if devs:
        summary += f", {len(devs)} approved deviation{'s' if len(devs) != 1 else ''}"
    if retried:
        summary += "; fixed after one round of checks" if lint["ok"] else "; checks still failing, see the critic"
    return StageResult(output, summary, calls)


def _check(proto: dict, look: dict, devs: list[dict] | None = None) -> tuple[dict, dict]:
    proto = apply_look(dict(proto), look, devs)
    r = lint_prototype(proto)
    if look:
        lint_against_look(proto, look, r)
    for d in devs or []:
        r.passed.append(f"Approved deviation: {d['what']}" + (f" ({d['reason']})" if d.get("reason") else ""))
    lint = r.as_dict()
    proto["critique"] = {"score": _score(lint["issues"]), "passed": lint["passed"], "issues": lint["issues"]}
    return proto, lint
