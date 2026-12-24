"""Stage 0: research the idea on the web, write a short MRD with cited sources, then draft a one-page PRD."""

from __future__ import annotations

import asyncio
import json
import logging

from ..runner import run_json_agent
from ..schemas import MRD, PRDDraft, ResearchPlan
from ..specs import load_spec
from ..web import WebError
from . import Deps, StageInput, StageResult, data, product_block, requests_block

log = logging.getLogger(__name__)

MAX_SOURCES = 8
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


def _clean_citations(mrd: dict, ids: set[str]) -> int:
    """Drop citations to sources that don't exist; return how many claims are cited."""
    cited = 0
    for key in ("problem", "customers", "market", "differentiation", "risks", "competitors"):
        for c in mrd.get(key, []):
            c["sources"] = [s for s in c.get("sources", []) if s in ids]
            cited += bool(c["sources"])
    return cited


async def run_mrd(inp: StageInput, deps: Deps) -> StageResult:
    brief = str(inp.inputs.get("brief") or "")
    calls = []
    prev = inp.previous or {}
    req = requests_block(inp)
    product = product_block(inp)
    about = ("\n\n" + product) if product else ""

    planner = load_spec("research-planner")
    plan_input = data("brief", brief) + about + ("\n" + req if req else "")
    if prev.get("mrd"):
        plan_input += "\n" + data("previous_mrd_summary", str(prev["mrd"].get("summary", "")))
    plan = await run_json_agent(planner, ResearchPlan, plan_input, gateway=deps.gateway, run_id=inp.run_id)
    calls.append(plan)

    web_ok = await deps.web.healthy()
    sources = await _gather_sources(plan.output["queries"], deps, list(prev.get("sources") or [])) if web_ok else []

    writer = load_spec("research-agent")
    body = (
        data("brief", brief)
        + about
        + "\n\n"
        + (_sources_block(sources) if sources else "<sources>none: web research was unavailable</sources>")
    )
    if prev.get("mrd"):
        body += "\n\n" + data("previous_mrd", json.dumps(prev["mrd"])[:12000])
    if req:
        body += "\n\n" + req
    mrd = await run_json_agent(writer, MRD, body, gateway=deps.gateway, run_id=inp.run_id)
    calls.append(mrd)
    mrd_out = mrd.output
    cited = _clean_citations(mrd_out, {s["id"] for s in sources})

    prd_writer = load_spec("prd-writer")
    draft_in = (
        data("brief", brief)
        + about
        + "\n\n"
        + data("mrd", json.dumps(mrd_out)[:15000])
        + "\n\nWrite a first draft of the PRD from this brief and MRD."
    )
    if req:
        draft_in += "\n\n" + req
    draft = await run_json_agent(prd_writer, PRDDraft, draft_in, gateway=deps.gateway, run_id=inp.run_id)
    calls.append(draft)

    out = {
        "mrd": mrd_out,
        "sources": [
            {"id": s["id"], "title": s["title"], "url": s["url"], "excerpt": s["excerpt"][:600]} for s in sources
        ],
        "queries": plan.output["queries"],
        "prd_draft": draft.output["prd"],
        "prd_title": draft.output["title"],
        "assumptions": draft.output.get("assumptions", []),
        "web_research": web_ok,
    }
    summary = (
        f"MRD from {len(sources)} web source{'s' if len(sources) != 1 else ''}, "
        f"{len(mrd_out.get('competitors', []))} competitors, {cited} cited claims; PRD drafted"
    )
    if not web_ok:
        summary = "MRD without web sources (research unavailable); PRD drafted"
    return StageResult(out, summary, calls)
