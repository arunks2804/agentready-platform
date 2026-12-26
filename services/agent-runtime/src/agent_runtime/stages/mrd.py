"""Stage 0: research the idea, write the MRD one template section at a time (each checked), then draft the PRD.

The run workflow calls these as separate Temporal steps (prepare, one step per section, finish), so no section can be
skipped and a restart continues from the last finished section."""

from __future__ import annotations

import asyncio
import json
import logging

from ..mrd_sections import check_section, clean_sources, load_template, missing_sections, write_order
from ..runner import AgentOutputError, run_json_agent
from ..schemas import MRDSection, PRDDraft, ResearchPlan
from ..specs import SpecError, load_spec
from ..web import WebError
from . import Deps, StageInput, StageResult, data, product_block, requests_block

log = logging.getLogger(__name__)

MAX_SOURCES = 14
PAGE_CHARS = 3500


async def _gather_sources(queries: list[str], deps: Deps, known: list[dict]) -> list[dict]:
    """Search, de-duplicate and fetch pages. Failures are skipped: research is best effort."""
    seen = {s["url"] for s in known}
    candidates = []
    for q in queries:
        try:
            for r in await deps.web.search(q, n=5):
                if r.url not in seen:
                    seen.add(r.url)
                    candidates.append(r)
        except WebError as e:
            log.warning("search failed: %s", e)
    sources = list(known)
    budget = MAX_SOURCES - len(sources)

    async def fetch(r):
        try:
            page = await deps.web.fetch(r.url)
            return {"title": page.title or r.title, "url": page.url, "excerpt": page.text[:PAGE_CHARS]}
        except WebError:
            # A page we can't fetch can still contribute its search snippet.
            return {"title": r.title, "url": r.url, "excerpt": r.snippet[:PAGE_CHARS]} if r.snippet else None

    fetched = await asyncio.gather(*(fetch(r) for r in candidates[: max(budget, 0) + 3]))
    for f in fetched:
        if f and len(sources) < MAX_SOURCES:
            sources.append(f)
    for i, s in enumerate(sources, 1):
        s["id"] = f"S{i}"
    return sources


def _sources_block(sources: list[dict]) -> str:
    return "\n\n".join(
        data("source", f"id: {s['id']}\ntitle: {s['title']}\nurl: {s['url']}\n\n{s['excerpt']}") for s in sources
    )


def _call(r) -> dict:
    """What a step reports about its model calls, so the workflow can add up cost and time."""
    return {
        "model": r.model,
        "version": r.version,
        "provider": r.provider,
        "spec_hash": r.spec_hash,
        "cost_usd": r.cost_usd,
        "latency_ms": r.latency_ms,
        "attempts": r.attempts,
    }


def _context_text(ctx: dict) -> str:
    about = ("\n\n" + ctx["product"]) if ctx.get("product") else ""
    srcs = ctx.get("sources") or []
    body = data("brief", ctx.get("brief", "")) + about + "\n\n"
    body += _sources_block(srcs) if srcs else "<sources>none: web research was unavailable</sources>"
    return body


# ---------- the steps the workflow runs ----------


async def mrd_prepare(inp: StageInput, deps: Deps) -> dict:
    """Step 1: plan searches for every section and gather sources. Returns the context the section steps share."""
    t = load_template("mrd")
    brief = str(inp.inputs.get("brief") or "")
    prev = inp.previous or {}
    req = requests_block(inp)
    product = product_block(inp)
    about = ("\n\n" + product) if product else ""
    planner = load_spec("research-planner")
    plan_input = (
        data("brief", brief) + about + "\n\n" + data("research_scope", t["research"]) + ("\n" + req if req else "")
    )
    if prev.get("mrd"):
        plan_input += "\n" + data("previous_mrd_summary", str(prev["mrd"].get("summary", "")))
    plan = await run_json_agent(planner, ResearchPlan, plan_input, gateway=deps.gateway, run_id=inp.run_id)
    web_ok = await deps.web.healthy()
    sources = await _gather_sources(plan.output["queries"], deps, list(prev.get("sources") or [])) if web_ok else []
    ctx = {
        "brief": brief,
        "product": product,
        "requests": req,
        "sources": sources,
        "queries": plan.output["queries"],
        "web_research": web_ok,
    }
    return {
        "context": ctx,
        "sections": [{"key": x["key"], "title": x["title"]} for x in write_order(t)],
        "call": _call(plan),
    }


async def mrd_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    """One section step: write it, then check it in code. ok=False sends the problems back for another attempt."""
    t = load_template("mrd")
    sec = next((x for x in t["sections"] if x["key"] == key), None)
    if sec is None:
        raise SpecError(f"template mrd has no section {key!r}")
    prev = (inp.previous or {}).get("mrd") or {}
    body = (
        data(
            "section",
            json.dumps(
                {"key": key, "title": sec["title"], "must": sec["must"], "example": sec["example"]}, ensure_ascii=False
            ),
        )
        + "\n\n"
        + _context_text(ctx)
        + "\n\n"
        + data("written", json.dumps(done, ensure_ascii=False)[:14000])
    )
    if prev.get(key):
        body += "\n\n" + data("previous_version_of_this_section", json.dumps(prev[key], ensure_ascii=False)[:6000])
    if problems:
        body += "\n\n" + data("problems", "\n".join(f"- {p}" for p in problems))
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    writer = load_spec("mrd-section-writer")
    try:
        r = await run_json_agent(writer, MRDSection, body, gateway=deps.gateway, run_id=inp.run_id)
    except AgentOutputError as e:
        return {
            "key": key,
            "ok": False,
            "output": None,
            "problems": [f"The answer wasn't usable JSON: {e}"[:400]],
            "call": None,
        }
    ids = {s["id"] for s in ctx.get("sources") or []}
    out, probs = check_section(key, r.output, done, ids)
    return {"key": key, "ok": not probs, "output": out, "problems": probs, "call": _call(r)}


async def mrd_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    """Last step: put the MRD together, check nothing is missing, and draft the PRD from it."""
    t = load_template("mrd")
    missing = missing_sections(t, done)
    if missing:
        raise AgentOutputError(f"the MRD is missing sections: {', '.join(missing)}")
    mrd_out = {s["key"]: done[s["key"]] for s in t["sections"]}
    mrd_out["summary"] = done["summary"]["text"]
    sources = ctx.get("sources") or []
    prd_writer = load_spec("prd-writer")
    draft_in = (
        data("brief", ctx.get("brief", ""))
        + (("\n\n" + ctx["product"]) if ctx.get("product") else "")
        + "\n\n"
        + data("mrd", json.dumps(mrd_out, ensure_ascii=False)[:20000])
        + "\n\nWrite a first draft of the PRD from this brief and MRD. Write the user stories for the MRD's personas."
    )
    if ctx.get("requests"):
        draft_in += "\n\n" + ctx["requests"]
    draft = await run_json_agent(prd_writer, PRDDraft, draft_in, gateway=deps.gateway, run_id=inp.run_id)
    cited = clean_sources(mrd_out, {s["id"] for s in sources})
    out = {
        "template": {"id": t["id"], "version": t["version"]},
        "mrd": mrd_out,
        "sources": [
            {"id": s["id"], "title": s["title"], "url": s["url"], "excerpt": s["excerpt"][:600]} for s in sources
        ],
        "queries": ctx.get("queries", []),
        "prd_draft": draft.output["prd"],
        "prd_title": draft.output["title"],
        "assumptions": draft.output.get("assumptions", []),
        "web_research": bool(ctx.get("web_research")),
    }
    segs = len(done["segments"]["segments"])
    summary = (
        f"MRD: all {len(t['sections'])} sections from {len(sources)} web source{'s' if len(sources) != 1 else ''}, "
        f"{segs} segments, {len(done['personas']['personas'])} personas, "
        f"{len(done['competitors']['competitors'])} competitors, "
        f"{cited} cited points; PRD drafted"
    )
    if not ctx.get("web_research"):
        summary = f"MRD: all {len(t['sections'])} sections without web sources (research unavailable); PRD drafted"
    return StageResult(out, summary, [draft])


MAX_ATTEMPTS = 3  # per section: the first try and two redos with the problems found


async def run_mrd(inp: StageInput, deps: Deps) -> StageResult:
    """The same steps in one go, for callers without the workflow (tests, the older run_stage path)."""
    prep = await mrd_prepare(inp, deps)
    ctx, done = prep["context"], {}
    cost = prep["call"]["cost_usd"]
    for sec in prep["sections"]:
        problems: list[str] = []
        for _ in range(MAX_ATTEMPTS):
            r = await mrd_section(inp, deps, sec["key"], ctx, done, problems)
            cost += (r["call"] or {}).get("cost_usd", 0)
            if r["ok"]:
                done[sec["key"]] = r["output"]
                break
            problems = r["problems"]
        else:
            raise AgentOutputError(f"MRD section {sec['title']} still fails its checks: {'; '.join(problems)[:500]}")
    res = await mrd_finish(inp, deps, ctx, done)
    res.calls[-1].cost_usd += cost
    return res
