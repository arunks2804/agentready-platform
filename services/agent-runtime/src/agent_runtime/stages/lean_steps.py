"""The lean flow's first two stages, run as checked Temporal steps (docs/plans/lean-flow.md).

Idea: the person's few sentences become a one-page brief (readiness, brief, assemble).
Spec: the brief becomes a one-page PRD: users and goals with numbers, user stories with Given/When/Then criteria,
the NFRs as numbers, and the scope (readiness, four steps, assemble). Each step is checked in code; problems go back
to the step for another try, up to 3, then a person is asked.

The spec's output keeps the keys later stages read: `prd` (Markdown) and `requirements` (one per user story, with
P1 to P3 from must, should and could), so Design and Architecture work the same in both flows."""

from __future__ import annotations

import json
import re

from ..runner import AgentOutputError, run_json_agent
from ..schemas import LeanBrief, SpecGoals, SpecNfr, SpecScope, SpecStories
from ..specs import load_spec
from . import Deps, StageInput, StageResult, data, product_block, requested_parts, requests_block

MIN_IDEA = 10
NUMBER = re.compile(r"\d")
PRIORITY = {"must": "P1", "should": "P2", "could": "P3"}


def _call(r) -> dict | None:
    return {"model": r.model, "cost_usd": r.cost_usd, "latency_ms": r.latency_ms} if r else None


def _stage(inp: StageInput, n: int) -> dict:
    stages = inp.inputs.get("stages") or {}
    v = stages.get(str(n), stages.get(n)) or {}
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            v = {}
    return v if isinstance(v, dict) else {}


async def _ask(inp: StageInput, deps: Deps, key: str, agent: str, schema, body: str, problems: list[str], check):
    """Run one step's agent, then its code check. A step that fails the check goes back with the problems."""
    if problems:
        body += "\n\n" + data("problems", "\n".join(f"- {p}" for p in problems))
    try:
        r = await run_json_agent(load_spec(agent), schema, body, gateway=deps.gateway, run_id=inp.run_id)
    except AgentOutputError as e:
        return {"key": key, "ok": False, "output": None, "problems": [f"The answer wasn't usable JSON: {e}"[:400]],
                "call": None}  # fmt: skip
    probs = check(r.output)
    return {"key": key, "ok": not probs, "output": r.output, "problems": probs, "call": _call(r)}


# ---------- Idea ----------


def check_brief(b: dict) -> list[str]:
    problems = []
    if not NUMBER.search(b.get("success") or ""):
        problems.append("The success measure needs a number, e.g. '200 weekly active users in 3 months'.")
    if len({a.strip().lower() for a in b.get("alternatives") or []}) < len(b.get("alternatives") or []):
        problems.append("Alternatives repeat; list each once.")
    return problems


def brief_markdown(b: dict) -> str:
    g = set(b.get("guesses") or [])
    mark = lambda f: " _(guess)_" if f in g else ""  # noqa: E731
    alts = "\n".join(f"- {a}" for a in b.get("alternatives") or [])
    return (
        f"# {b['title']}\n\n"
        f"**Problem.**{mark('problem')} {b['problem']}\n\n"
        f"**Who has it.**{mark('who')} {b['who']}\n\n"
        f"**Why now.**{mark('why_now')} {b['why_now']}\n\n"
        f"**What they use today.**{mark('alternatives')}\n{alts}\n\n"
        f"**Success looks like.**{mark('success')} {b['success']}\n\n"
        f"**Riskiest assumption.**{mark('riskiest_assumption')} {b['riskiest_assumption']}\n"
    )


def brief_slides(b: dict) -> str:
    """The brief as slides: Markdown with --- between them, for any slide tool."""
    alts = "\n".join(f"- {a}" for a in b.get("alternatives") or [])
    return "\n\n---\n\n".join(
        [
            f"# {b['title']}\n\n{b['problem']}",
            f"## Who has it\n\n{b['who']}\n\n## Why now\n\n{b['why_now']}",
            f"## What they use today\n\n{alts}",
            f"## Success\n\n{b['success']}\n\n## Riskiest assumption\n\n{b['riskiest_assumption']}",
        ]
    )


async def brief_prepare(inp: StageInput, deps: Deps) -> dict:
    """Readiness, in code: there is an idea of at least a few words."""
    idea = str(inp.inputs.get("brief") or "").strip()
    checks = [{"check": "An idea of at least a few words", "ok": len(idea) >= MIN_IDEA}]
    ctx = {"idea": idea, "title": inp.inputs.get("title") or "", "requests": requests_block(inp),
           "readiness": {"checks": checks}}  # fmt: skip
    return {"context": ctx, "sections": [{"key": "brief", "title": "One-page brief"}], "call": None}


async def brief_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    body = data("idea", ctx.get("idea") or "") + "\n\n" + data("title", str(ctx.get("title") or ""))
    if p := product_block(inp):
        body += "\n\n" + p
    if prev := (inp.previous or {}).get("fields"):
        body += "\n\n" + data("previous_version", json.dumps(prev, ensure_ascii=False)[:4000])
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    return await _ask(inp, deps, key, "brief-writer", LeanBrief, body, problems, check_brief)


async def brief_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    b = done["brief"]
    out = {"title": b["title"], "fields": b, "brief": brief_markdown(b), "slides": brief_slides(b),
           "guesses": b.get("guesses") or [], "readiness": ctx.get("readiness")}  # fmt: skip
    g = len(b.get("guesses") or [])
    return StageResult(out, f"One-page brief: {b['title']}" + (f", {g} guessed field{'s' * (g != 1)}" if g else ""), [])


# ---------- Spec ----------

SPEC_STEPS = [
    {"key": "goals", "title": "Users and goals"},
    {"key": "stories", "title": "User stories and acceptance criteria"},
    {"key": "nfr", "title": "Non-functional requirements as numbers"},
    {"key": "scope", "title": "Scope, open questions and risks"},
]


def check_goals(g: dict) -> list[str]:
    problems = []
    ids = [x["id"] for x in g["goals"]]
    if len(set(ids)) < len(ids):
        problems.append("Goal ids repeat; number them G-1, G-2, ...")
    for x in g["goals"]:
        if not NUMBER.search(x["target"]):
            problems.append(f"{x['id']} needs a number in its target (e.g. '60% in 3 months'), not '{x['target']}'.")
    return problems


def check_stories(s: dict, goals: dict | None) -> list[str]:
    problems = []
    ids = [x["id"] for x in s["stories"]]
    if len(set(ids)) < len(ids):
        problems.append("User story ids repeat; number them US-1, US-2, ...")
    epics = {e["id"] for e in s.get("epics") or []}
    goal_ids = {g["id"] for g in (goals or {}).get("goals") or []}
    for x in s["stories"]:
        if x.get("epic") and x["epic"] not in epics:
            problems.append(f"{x['id']} names epic {x['epic']}, which isn't in the epics list.")
        if goal_ids and (bad := [g for g in x["goals"] if g not in goal_ids]):
            problems.append(
                f"{x['id']} serves {', '.join(bad)}, which aren't goals. Use: {', '.join(sorted(goal_ids))}."
            )
    served = {g for x in s["stories"] for g in x["goals"]}
    if missing := sorted(goal_ids - served):
        problems.append(f"No user story serves {', '.join(missing)}: add one, or drop the goal.")
    if not any(x["priority"] == "must" for x in s["stories"]):
        problems.append("At least one story must be a must-have: the first version needs something to ship.")
    if len(s["stories"]) > 8 and not epics:
        problems.append("More than 8 stories: group them in epics.")
    return problems


def check_nfr(n: dict) -> list[str]:
    problems = []
    if n["users_in_a_year"] < n["users_at_launch"]:
        problems.append("Users in a year is lower than users at launch; check the numbers.")
    if n["users_at_launch"] and n["peak_requests_per_second"] > n["users_at_launch"] * 10:
        problems.append("Peak requests per second is more than 10 per user at launch; check the number.")
    return problems


def check_scope(s: dict) -> list[str]:
    seen = {x.strip().lower() for x in s["out_of_scope"]}
    return ["Out-of-scope items repeat; list each once."] if len(seen) < len(s["out_of_scope"]) else []


def spec_requirements(stories: dict) -> list[dict]:
    """One requirement per user story, so Design and Architecture read the spec like a PRD's requirements."""
    return [
        {"id": x["id"], "priority": PRIORITY[x["priority"]], "text": f"As {x['as_a']}, I can {x['i_can']}"[:200]}
        for x in stories["stories"]
    ]


def spec_markdown(title: str, goals: dict, stories: dict, nfr: dict, scope: dict) -> str:
    g = set(nfr.get("guesses") or [])
    mark = lambda f: " _(default, change it if wrong)_" if f in g else ""  # noqa: E731
    out = [f"# {title}", "", "## Users"]
    out += [f"- **{u['name']}**: {u['need']}" for u in goals["users"]]
    out += ["", "## Goals"]
    out += [f"- **{x['id']}** {x['text']}: {x['measure']}, target {x['target']}" for x in goals["goals"]]
    out += ["", "## User stories"]
    epics = {e["id"]: e["title"] for e in stories.get("epics") or []}
    for x in stories["stories"]:
        epic = f" ({epics[x['epic']]})" if x.get("epic") in epics else ""
        out.append(
            f"- **{x['id']}** [{x['priority']}]{epic} As {x['as_a']}, I can {x['i_can']}, so that {x['so_that']}."
        )
        out += [f"  - Given {c['given']}, when {c['when']}, then {c['then']}." for c in x["criteria"]]
    out += [
        "",
        "## Non-functional requirements",
        f"- Users at launch: {nfr['users_at_launch']:,}{mark('users_at_launch')}",
        f"- Users in a year: {nfr['users_in_a_year']:,}{mark('users_in_a_year')}",
        f"- Peak load: {nfr['peak_requests_per_second']:g} requests per second{mark('peak_requests_per_second')}",
        f"- Data sensitivity: {nfr['data_sensitivity']}{mark('data_sensitivity')}",
        f"- Uptime: {nfr['uptime_percent']:g}%{mark('uptime_percent')}",
        f"- Regions: {', '.join(nfr['regions'])}{mark('regions')}",
    ]
    out += [f"- {o}" for o in nfr.get("other") or []]
    out += ["", "## Out of scope"] + [f"- {x}" for x in scope["out_of_scope"]]
    if scope.get("open_questions"):
        out += ["", "## Open questions"] + [f"- {x}" for x in scope["open_questions"]]
    if scope.get("risks"):
        out += ["", "## Risks"] + [f"- {x}" for x in scope["risks"]]
    return "\n".join(out) + "\n"


def _source(inp: StageInput) -> tuple[str, str]:
    """What the spec is written from: the approved brief, the idea (start from brief) or a pasted PRD."""
    brief = _stage(inp, 0)
    if brief.get("brief"):
        return "brief", str(brief["brief"])
    if str(inp.inputs.get("prd") or "").strip():
        return "prd", str(inp.inputs["prd"])
    return "idea", str(inp.inputs.get("brief") or "")


async def spec_prepare(inp: StageInput, deps: Deps) -> dict:
    """Readiness, in code: there is a brief, an idea or a PRD to write from. A change aimed at some steps keeps the
    rest."""
    kind, text = _source(inp)
    checks = [{"check": "A brief, idea or PRD to write the spec from", "ok": len(text.strip()) >= MIN_IDEA,
               "note": {"brief": "the approved brief", "prd": "your PRD", "idea": "the idea"}[kind]}]  # fmt: skip
    ctx = {"kind": kind, "source": text[:20000], "title": inp.inputs.get("title") or "",
           "requests": requests_block(inp), "readiness": {"checks": checks}}  # fmt: skip
    prev = (inp.previous or {}).get("steps") or {}
    parts = requested_parts(inp)
    if prev and parts:
        named = {p.strip().lower() for p in parts}
        redo = {s["key"] for s in SPEC_STEPS if s["key"] in named or s["title"].lower() in named}
        if redo:
            keep = {k: v for k, v in prev.items() if k not in redo and isinstance(v, dict)}
            return {"context": ctx, "sections": SPEC_STEPS, "keep": keep, "call": None}
    return {"context": ctx, "sections": SPEC_STEPS, "call": None}


async def spec_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    body = data(ctx.get("kind") or "brief", ctx.get("source") or "") + "\n\n" + data("title", str(ctx.get("title")))
    if p := product_block(inp):
        body += "\n\n" + p
    if done:
        body += "\n\n" + data("written", json.dumps(done, ensure_ascii=False)[:12000])
    if prev := ((inp.previous or {}).get("steps") or {}).get(key):
        body += "\n\n" + data("previous_version_of_this_step", json.dumps(prev, ensure_ascii=False)[:6000])
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    if key == "goals":
        return await _ask(inp, deps, key, "spec-goals", SpecGoals, body, problems, check_goals)
    if key == "stories":
        goals = done.get("goals")
        return await _ask(
            inp, deps, key, "spec-stories", SpecStories, body, problems, lambda s: check_stories(s, goals)
        )
    if key == "nfr":
        return await _ask(inp, deps, key, "spec-nfr", SpecNfr, body, problems, check_nfr)
    if key == "scope":
        return await _ask(inp, deps, key, "spec-scope", SpecScope, body, problems, check_scope)
    raise AgentOutputError(f"the spec has no step {key!r}")


async def spec_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    """Assemble, in code: the one-page spec, and the requirements later stages read."""
    if missing := [s["key"] for s in SPEC_STEPS if not isinstance(done.get(s["key"]), dict)]:
        raise AgentOutputError(f"the spec is missing steps: {', '.join(missing)}")
    goals, stories, nfr, scope = (done[k] for k in ("goals", "stories", "nfr", "scope"))
    title = str(_stage(inp, 0).get("title") or ctx.get("title") or "Untitled")
    md = spec_markdown(title, goals, stories, nfr, scope)
    out = {
        "flow": "lean",
        "title": title,
        "users": goals["users"],
        "goals": goals["goals"],
        "epics": stories.get("epics") or [],
        "stories": stories["stories"],
        "nfr": nfr,
        "scope": scope,
        "requirements": spec_requirements(stories),
        "prd": md,
        "words": len(md.split()),
        "from": ctx.get("kind"),
        "readiness": ctx.get("readiness"),
        "steps": {s["key"]: done[s["key"]] for s in SPEC_STEPS},
    }
    musts = sum(x["priority"] == "must" for x in stories["stories"])
    summary = f"One-page spec: {len(goals['goals'])} goals, {len(stories['stories'])} user stories ({musts} must)"
    if g := len(nfr.get("guesses") or []):
        summary += f", {g} NFR default{'s' * (g != 1)} to check"
    return StageResult(out, summary, [])
