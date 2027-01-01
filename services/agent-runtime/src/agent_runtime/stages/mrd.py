"""Stage 0: research the idea, then write the MRD one template section at a time, each checked. The PRD stage writes
the PRD from it.

The run workflow calls these as separate Temporal steps (prepare, one step per section, finish), so no section can be
skipped and a restart continues from the last finished section."""

from __future__ import annotations

import asyncio
import json
import logging
from urllib.parse import urlparse

from ..mrd_sections import applicable, check_section, clean_sources, load_template, missing_sections, write_order
from ..runner import AgentOutputError, run_json_agent
from ..runner import plain_error as _plain
from ..schemas import MRDSection, ResearchPlan
from ..specs import SpecError, load_spec
from ..web import WebError
from . import (
    Deps,
    StageInput,
    StageResult,
    data,
    product_block,
    product_of,
    requested_parts,
    requests_block,
    scope_of,
)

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
                # Only web pages: a result's URL is shown as a link, so never a javascript: or data: one.
                if r.url not in seen and urlparse(r.url).scheme in ("http", "https"):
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
        if f and urlparse(f["url"]).scheme in ("http", "https") and len(sources) < MAX_SOURCES:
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


def mrd_situation(inp: StageInput) -> dict:
    """What kind of research this run needs, worked out in code from the run and its product (the intake):
    a whole new product, or new markets or segments for one that exists, and what the product already knows."""
    p, sc = product_of(inp), scope_of(inp)
    whole = sc.get("kind") == "product" or p.get("kind") == "new" or not p.get("name")
    known = [str(m) for m in p.get("markets") or []][:20]
    wanted = [str(m) for m in sc.get("markets") or []][:10]
    new = [m for m in wanted if m.strip().lower() not in {k.strip().lower() for k in known}]
    personas = [
        {"name": str(x.get("name", "")), "segment": str(x.get("segment", ""))}
        for x in p.get("personas") or []
        if isinstance(x, dict) and x.get("name")
    ][:12]
    return {"whole_product": whole, "known_markets": known, "markets": new, "known_personas": personas}


def situation_text(sit: dict) -> str:
    lines = []
    if sit.get("whole_product"):
        lines.append("this is a whole new product: size the full market (TAM, SAM and SOM).")
    else:
        lines.append(
            "this isn't a new product: size the reach of what's new (the new segment or market). TAM can be the "
            "product's current market; SAM and SOM are what this run adds."
        )
    if sit.get("known_markets"):
        lines.append("markets the product already serves: " + ", ".join(sit["known_markets"]))
    if sit.get("markets"):
        lines.append(
            "new markets to enter (write a market entry for each, by exact name): " + ", ".join(sit["markets"])
        )
    if sit.get("known_personas"):
        lines.append(
            "the product's earlier personas: reuse those that still fit (same name, reused: true) and add new ones "
            "only for new segments: " + "; ".join(f"{x['name']} ({x['segment']})" for x in sit["known_personas"])
        )
    return data("run_situation", "\n".join(lines))


def _context_text(ctx: dict) -> str:
    about = ("\n\n" + ctx["product"]) if ctx.get("product") else ""
    if ctx.get("situation"):
        about += "\n\n" + situation_text(ctx["situation"])
    srcs = ctx.get("sources") or []
    body = data("brief", ctx.get("brief", "")) + about + "\n\n"
    body += _sources_block(srcs) if srcs else "<sources>none: web research was unavailable</sources>"
    return body


# ---------- the steps the workflow runs ----------


def mrd_part_section(t: dict, part: str) -> str | None:
    """The MRD section a pointed-at part is in: a section key or title, or None if it can't be placed."""
    p = " ".join(str(part).lower().replace("_", " ").split())
    for sec in t["sections"]:
        if p in (sec["key"].replace("_", " "), sec["title"].lower()):
            return sec["key"]
    return None


def _kept(t: dict, inp: StageInput, prev: dict) -> dict | None:
    """The previous sections a pointed-at change keeps, or None to rewrite the whole MRD."""
    parts = requested_parts(inp)
    old = prev.get("mrd") if isinstance(prev.get("mrd"), dict) else {}
    if parts is None or not old:
        return None
    redo = {"summary"}
    for p in parts:
        k = mrd_part_section(t, p)
        if k is None:
            return None
        redo.add(k)
    return {s["key"]: old[s["key"]] for s in t["sections"] if s["key"] not in redo and s["key"] in old}


async def mrd_prepare(inp: StageInput, deps: Deps) -> dict:
    """Step 1: plan searches for every section and gather sources. Returns the context the section steps share."""
    t = load_template("mrd")
    brief = str(inp.inputs.get("brief") or "")
    prev = inp.previous or {}
    req = requests_block(inp)
    product = product_block(inp)
    keep = _kept(t, inp, prev)
    sit = mrd_situation(inp)
    if keep is not None:
        # A change pointed at some sections: rewrite only those (and the summary), from the same sources.
        ctx = {
            "brief": brief,
            "product": product,
            "requests": req,
            "sources": list(prev.get("sources") or []),
            "queries": list(prev.get("queries") or []),
            "web_research": bool(prev.get("web_research")),
            "situation": sit,
        }
        return {
            "context": ctx,
            "sections": [{"key": x["key"], "title": x["title"]} for x in write_order(t, sit)],
            "keep": keep,
            "call": None,
        }
    about = ("\n\n" + product) if product else ""
    planner = load_spec("research-planner")
    scope_text = t["research"]
    if sit["markets"]:
        scope_text += " For each new market: local payments, prices, rules, devices and competitors."
    plan_input = (
        data("brief", brief)
        + about
        + "\n\n"
        + situation_text(sit)
        + "\n\n"
        + data("research_scope", scope_text)
        + ("\n" + req if req else "")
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
        "situation": sit,
    }
    return {
        "context": ctx,
        "sections": [{"key": x["key"], "title": x["title"]} for x in write_order(t, sit)],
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
            "problems": [_plain(e)],
            "call": None,
        }
    ids = {s["id"] for s in ctx.get("sources") or []}
    out, probs = check_section(key, r.output, done, ids, ctx.get("situation"))
    return {"key": key, "ok": not probs, "output": out, "problems": probs, "call": _call(r)}


async def mrd_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    """Last step: put the MRD together and check nothing is missing. No model call."""
    t = load_template("mrd")
    sit = ctx.get("situation") or {}
    missing = missing_sections(t, done, sit)
    if missing:
        raise AgentOutputError(f"the MRD is missing sections: {', '.join(missing)}")
    secs = applicable(t, sit)
    mrd_out = {s["key"]: done[s["key"]] for s in secs}
    mrd_out["summary"] = done["summary"]["text"]
    sources = ctx.get("sources") or []
    cited = clean_sources(mrd_out, {s["id"] for s in sources})
    out = {
        "template": {"id": t["id"], "version": t["version"]},
        "mrd": mrd_out,
        "sources": [
            {"id": s["id"], "title": s["title"], "url": s["url"], "excerpt": s["excerpt"][:600]} for s in sources
        ],
        "queries": ctx.get("queries", []),
        "web_research": bool(ctx.get("web_research")),
    }
    segs = len(done["segments"]["segments"])
    n = len(secs)
    summary = (
        f"MRD: all {n} sections from {len(sources)} web source{'s' if len(sources) != 1 else ''}, "
        f"{segs} segments, {len(done['personas']['personas'])} personas, "
        f"{len(done['competitors']['competitors'])} competitors, "
        f"{cited} cited points"
    )
    if not ctx.get("web_research"):
        summary = f"MRD: all {n} sections without web sources (research unavailable)"
    if sit.get("markets"):
        summary += f"; entry plans for {', '.join(sit['markets'])}"
    return StageResult(out, summary, [])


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
    res.cost_usd = cost
    return res
