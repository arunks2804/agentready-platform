"""Stage 1: write the PRD one template section at a time from the MRD (or map a pasted PRD into the template), each
checked in code, then review it and score product readiness.

The run workflow calls these as separate Temporal steps (prepare, one step per section, finish), like the MRD. A
revision that only answers review questions rewrites just the sections those questions are about; a change request
rewrites every section, each told to keep what the request doesn't touch."""

from __future__ import annotations

import json
import re

from ..prd_sections import assumptions as all_assumptions
from ..prd_sections import (
    check_section,
    load_prd_template,
    missing_sections,
    mrd_of,
    prd_markdown,
    prd_write_order,
    readiness,
    render_markdown,
)
from ..runner import AgentOutputError, run_json_agent
from ..runner import plain_error as _plain
from ..schemas import PRDReview, PRDSection
from ..specs import SpecError, load_spec
from . import Deps, StageInput, StageResult, data, goal_titles, product_block, requested_parts, requests_block
from .mrd import _call

MAX_PRD_CHARS = 200_000
MAX_ATTEMPTS = 3


def _norm(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", str(s).lower()))


def section_key(title: str) -> str | None:
    """The template section a reviewer's question names ("Goals", "Requirements", ...), or None."""
    n = _norm(title)
    if not n:
        return None
    for s in load_prd_template()["sections"]:
        t, k = _norm(s["title"]), _norm(s["key"].replace("_", " "))
        if n in (t, k) or n in t or t in n or k in n:
            return s["key"]
    return None


def part_section(part: str) -> str | None:
    """The PRD section a pointed-at part is in: a section key or title, or an id such as FR-04 or C2."""
    p = str(part).strip()
    if re.fullmatch(r"NFR-?\d+", p, re.I):
        return "nfr"
    if re.fullmatch(r"FR-?\d+", p, re.I):
        return "requirements"
    if re.fullmatch(r"C\d+", p, re.I):
        return "solution"
    keys = {s["key"] for s in load_prd_template()["sections"]}
    return p if p in keys else section_key(p)


def _answers(inp: StageInput) -> list[dict]:
    out = []
    for r in inp.requests:
        for a in r.get("answers") or []:
            if isinstance(a, dict) and a.get("answer"):
                out.append({"question": a.get("question", ""), "answer": a["answer"], "user": r.get("user", "")})
    return out


def _redo(inp: StageInput, prev: dict) -> set[str] | None:
    """Sections a revision must rewrite, or None for all of them. Answers to review questions touch only their sections;
    a change request, a readiness answer or anything we can't place touches everything."""
    asks = [r for r in inp.requests if r.get("text") and not r.get("answers")]
    if inp.resolutions:
        return None
    keys: set[str] = set()
    if asks:
        # A chat change that points at parts rewrites only those sections; any other change rewrites everything.
        parts = requested_parts(inp)
        if parts is None:
            return None
        for p in parts:
            k = part_section(p)
            if k is None:
                return None
            keys.add(k)
    by_q = {_norm(q.get("question", "")): q.get("section", "") for q in (prev.get("review") or {}).get("questions", [])}
    for a in _answers(inp):
        k = section_key(by_q.get(_norm(a["question"]), ""))
        if k is None:
            return None
        keys.add(k)
    return (keys | {"summary"}) if keys else None


# ---------- the steps the workflow runs ----------


async def prd_prepare(inp: StageInput, deps: Deps) -> dict:
    """Step 1: gather what the sections are written from (MRD, sources, product, or a pasted PRD), and for a revision
    decide which sections to rewrite. No model call."""
    stages = inp.inputs.get("stages") or {}
    mrd_out = stages.get("0") or stages.get(0) or {}
    if isinstance(mrd_out, str):
        try:
            mrd_out = json.loads(mrd_out)
        except ValueError:
            mrd_out = {}
    mrd = mrd_of(mrd_out)
    prev = inp.previous or {}
    prev_secs = prev.get("sections") if isinstance(prev.get("sections"), dict) else {}
    pasted = "" if mrd else str(inp.inputs.get("prd") or "")[:MAX_PRD_CHARS]
    brief = str(inp.inputs.get("brief") or "")
    # "Straight to the PRD": no MRD and no supplied PRD, so it's written from the idea, the product and the goal.
    from_idea = not mrd and not pasted and bool(brief.strip())
    if not mrd and not pasted and not from_idea and not prev_secs:
        raise AgentOutputError("there's no MRD, PRD or idea to write the PRD from")

    keep: dict = {}
    if prev_secs:
        redo = _redo(inp, prev) if inp.requests or inp.resolutions else None
        if redo is not None:
            keep = {k: v for k, v in prev_secs.items() if k not in redo}

    answered = list(prev.get("answered") or []) + _answers(inp)
    ctx = {
        "title": str(inp.inputs.get("title") or prev.get("title") or "Untitled"),
        "brief": brief,
        "product": product_block(inp),
        "from_idea": from_idea,
        "goals": goal_titles(inp),
        "mrd": mrd,
        "sources": [
            {"id": s.get("id"), "title": s.get("title", ""), "url": s.get("url", "")}
            for s in (mrd_out.get("sources") or [])
            if isinstance(s, dict)
        ],
        "pasted_prd": pasted,
        "requests": requests_block(inp),
        "review_questions": (prev.get("review") or {}).get("questions", []) if inp.requests else [],
        "answered": answered,
        "kept": sorted(keep),
    }
    return {
        "context": ctx,
        "sections": [{"key": x["key"], "title": x["title"]} for x in prd_write_order()],
        "keep": keep,
        "call": None,
    }


def _context_text(ctx: dict) -> str:
    body = data("brief", ctx.get("brief", ""))
    if ctx.get("product"):
        body += "\n\n" + ctx["product"]
    if ctx.get("mrd"):
        body += "\n\n" + data("mrd", json.dumps(ctx["mrd"], ensure_ascii=False)[:16000])
        if ctx.get("sources"):
            body += "\n\n" + data("sources", "\n".join(f"{s['id']}: {s['title']} ({s['url']})" for s in ctx["sources"]))
    if ctx.get("pasted_prd"):
        body += "\n\n" + data("pasted_prd", ctx["pasted_prd"][:30000])
    if ctx.get("from_idea"):
        body += (
            "\n\nThere is no MRD: write from the idea, the product and the company goal. Don't invent market numbers."
            " Anything you infer that research would normally settle (personas, baselines, rules) goes in assumptions."
        )
    return body


async def prd_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    """One section step: write it, then check it in code. ok=False sends the problems back for another attempt."""
    sec = next((x for x in load_prd_template()["sections"] if x["key"] == key), None)
    if sec is None:
        raise SpecError(f"template prd has no section {key!r}")
    spec = {"key": key, "title": sec["title"], "must": sec["must"], "example": sec["example"]}
    body = (
        data("section", json.dumps(spec, ensure_ascii=False))
        + "\n\n"
        + _context_text(ctx)
        + "\n\n"
        + data("written", json.dumps(done, ensure_ascii=False)[:16000])
    )
    prev = ((inp.previous or {}).get("sections") or {}).get(key)
    if prev:
        body += "\n\n" + data("previous_version_of_this_section", json.dumps(prev, ensure_ascii=False)[:8000])
    qs = [q for q in ctx.get("review_questions") or [] if section_key(q.get("section", "")) == key]
    if qs:
        body += "\n\n" + data("review_questions", json.dumps(qs, ensure_ascii=False)[:4000])
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    if problems:
        body += "\n\n" + data("problems", "\n".join(f"- {p}" for p in problems))
    writer = load_spec("prd-section-writer")
    try:
        r = await run_json_agent(writer, PRDSection, body, gateway=deps.gateway, run_id=inp.run_id)
    except AgentOutputError as e:
        return {
            "key": key,
            "ok": False,
            "output": None,
            "problems": [_plain(e)],
            "call": None,
        }
    ids = {s["id"] for s in ctx.get("sources") or [] if s.get("id")}
    out, probs = check_section(
        key, r.output, done, ctx.get("mrd") or {}, ids, goals=ctx.get("goals"), from_idea=bool(ctx.get("from_idea"))
    )
    return {"key": key, "ok": not probs, "output": out, "problems": probs, "call": _call(r)}


async def prd_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    """Last step: put the PRD together, review it, and score product readiness."""
    t = load_prd_template()
    if missing := missing_sections(done):
        raise AgentOutputError(f"the PRD is missing sections: {', '.join(missing)}")
    sections = {s["key"]: done[s["key"]] for s in t["sections"]}
    title = ctx.get("title") or "Untitled"
    md = render_markdown(title, sections)

    reviewer = load_spec("prd-reviewer")
    user = data("prd", md)
    if ctx.get("product"):
        user += (
            "\n\n" + ctx["product"] + "\nCheck the PRD fits this product: its users, and whether it's new or existing."
        )
    if ctx.get("answered"):
        user += "\n\n" + data("already_answered", json.dumps(ctx["answered"])[:6000]) + "\nDon't ask these again."
    user += (
        "\n\nThis PRD follows the team's template; stories, epics, screens and technical design come later, so don't"
        " ask for them. Name each question's section by its heading."
    )
    review = await run_json_agent(reviewer, PRDReview, user, gateway=deps.gateway, run_id=inp.run_id)
    ready = readiness(sections, ctx.get("mrd") or {}, review.output)

    reqs = sections["requirements"]["items"]
    p1 = sum(r["priority"] == "P1" for r in reqs)
    kept = ctx.get("kept") or []
    out = {
        "template": {"id": t["id"], "version": t["version"]},
        "title": title,
        "sections": sections,
        "prd": md,
        "review": review.output,
        "readiness": ready,
        "answered": ctx.get("answered") or [],
        "assumptions": all_assumptions(sections),
        "words": len(md.split()),
        "from": "mrd" if ctx.get("mrd") else ("idea" if ctx.get("from_idea") else "pasted_prd"),
    }
    qs = review.output.get("questions", [])
    blocking = sum(1 for q in qs if q.get("blocking"))
    verdict = {"ready": "ready for design", "proceed_with_gaps": "proceed with gaps", "gaps_first": "gaps first"}
    summary = (
        f"PRD: {'revised ' + str(len(t['sections']) - len(kept)) + ' of ' if kept else 'all '}{len(t['sections'])} "
        f"sections, {len(reqs)} requirements ({p1} P1), {len(sections['solution']['capabilities'])} capabilities; "
        f"readiness {ready['score']}%, {verdict[ready['verdict']]}; {len(qs)} question{'s' if len(qs) != 1 else ''} "
        f"({blocking} blocking)"
    )
    return StageResult(out, summary, [review])


async def run_prd(inp: StageInput, deps: Deps) -> StageResult:
    """The same steps in one go, for callers without the workflow (tests, the older run_stage path)."""
    prep = await prd_prepare(inp, deps)
    ctx, done = prep["context"], dict(prep["keep"])
    cost = 0.0
    for sec in prep["sections"]:
        if sec["key"] in done:
            continue
        problems: list[str] = []
        for _ in range(MAX_ATTEMPTS):
            r = await prd_section(inp, deps, sec["key"], ctx, done, problems)
            cost += (r["call"] or {}).get("cost_usd", 0)
            if r["ok"]:
                done[sec["key"]] = r["output"]
                break
            problems = r["problems"]
        else:
            raise AgentOutputError(f"PRD section {sec['title']} still fails its checks: {'; '.join(problems)[:500]}")
    res = await prd_finish(inp, deps, ctx, done)
    res.cost_usd = cost
    return res


def source_prd(inp: StageInput) -> str:
    """The PRD text a later stage works from (kept for callers that want the Markdown)."""
    stages = inp.inputs.get("stages") or {}
    return prd_markdown(stages.get("1") or stages.get(1)) or str(inp.inputs.get("prd") or "")


def prd_recheck(inp: StageInput) -> dict:
    """A person edited the PRD: work out product readiness again from what they wrote. No model call; the reviewer's
    questions stay as they were until the next agent revision."""
    out = dict(inp.previous or {})
    sections = out.get("sections")
    if not isinstance(sections, dict) or not sections:
        return out
    stages = inp.inputs.get("stages") or {}
    mrd_out = stages.get("0") or stages.get(0) or {}
    if isinstance(mrd_out, str):
        try:
            mrd_out = json.loads(mrd_out)
        except ValueError:
            mrd_out = {}
    try:
        out["readiness"] = readiness(sections, mrd_of(mrd_out), out.get("review"))
        out["assumptions"] = all_assumptions(sections)
    except (KeyError, TypeError, ValueError):
        return dict(inp.previous or {})  # an edit the checks can't read: keep it as written
    return out
