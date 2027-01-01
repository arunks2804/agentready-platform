"""The lean flow's first two stages, run as checked Temporal steps (docs/plans/lean-flow.md).

Research (stage 0, moves on by itself): the idea becomes the problem (who has it, why now, the riskiest assumption)
and the market: industry, regions, TAM/SAM/SOM with sources, competitors. An internal tool gets "who uses it"
instead of a market size. Web research is best effort: without it the figures say they're estimates with no sources.

Requirements (stage 1, the PM approves): one document of up to three pages. Why (problem, market, goals), What
(personas, feature areas with one-line requirements, key journeys) and How well (the NFRs, scope, risks). Each step
is checked in code; problems go back to the step, up to 3 times, then a person is asked. The NFRs start from the
product's: the agent fills only what the product lacks (marked defaults the PM must confirm), and a run changes a
product number only with a reason.

The output keeps `requirements` (id, P1 to P3, text) so Design reads it like a PRD's requirements in both flows;
later-release requirements are P4, which Design doesn't have to put on a screen."""

from __future__ import annotations

import json
import re

from pydantic import ValidationError

from ..runner import AgentOutputError, run_json_agent
from ..runner import plain_error as _plain
from ..schemas import LeanBrief, LeanMarket, ReqAreas, ReqGoalsPersonas, ReqJourneys, ResearchPlan, SpecNfr, SpecScope
from ..specs import load_spec
from . import Deps, StageInput, StageResult, data, product_block, product_of, requested_parts, requests_block

MIN_IDEA = 10
NUMBER = re.compile(r"\d")
PRIORITY = {"must": "P1", "should": "P2", "could": "P3"}
INTERNAL = re.compile(r"\b(internal|our (team|staff|employees)|back[- ]office|ops console|for staff)\b", re.I)
MONEY = re.compile(r"\b(pay|payment|card|checkout|bank|payout|invoice|refund|wallet)s?\b", re.I)
HEALTH = re.compile(r"\b(health|medical|patient|symptom|diagnos\w*|prescription|therapy|period|pregnan\w*)\b", re.I)
PERSONAL = re.compile(r"\b(profile|account|sign[- ]?up|log ?in|email|phone number|address|location|photo)s?\b", re.I)
RANK = {"none": 0, "personal": 1, "financial": 2, "health": 3}
_SENSITIVE = {"health": HEALTH, "financial": MONEY, "personal": PERSONAL}
# The cheapest shape (one small service and one small database) costs about this much a month.
MIN_MONTHLY_USD = 20
NFR_KEYS = (
    "response_ms_p95",
    "answer_seconds",
    "concurrent_users",
    "peak_requests_per_second",
    "users_at_launch",
    "users_in_a_year",
    "data_sensitivity",
    "uptime_percent",
    "hosting_regions",
    "monthly_cost_limit_usd",
)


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
        return {"key": key, "ok": False, "output": None, "problems": [_plain(e)],
                "call": None}  # fmt: skip
    probs = check(r.output)
    return {"key": key, "ok": not probs, "output": r.output, "problems": probs, "call": _call(r)}


def _kept(inp: StageInput, steps: list[dict]) -> dict | None:
    """A change aimed at some steps keeps the rest: the kept steps, or None to redo everything."""
    prev = (inp.previous or {}).get("steps") or {}
    parts = requested_parts(inp)
    if not (prev and parts):
        return None
    named = {p.strip().lower() for p in parts}
    redo = {s["key"] for s in steps if s["key"] in named or s["title"].lower() in named}
    if not redo:
        return None
    return {k: v for k, v in prev.items() if k not in redo and isinstance(v, dict)}


# ---------- Research (stage 0) ----------

RESEARCH_STEPS = [
    {"key": "brief", "title": "Problem, who has it and why now"},
    {"key": "market", "title": "Market, regions and competitors"},
]
RESEARCH_SCOPE = (
    "The problem and who has it; the industry; market size (TAM, SAM, SOM) in the launch regions with real figures; "
    "the main competitors and alternatives, what they do well and where they fall short."
)


def check_brief(b: dict) -> list[str]:
    problems = []
    if not NUMBER.search(b.get("success") or ""):
        problems.append("The success measure needs a number, e.g. '200 weekly active users in 3 months'.")
    if len({a.strip().lower() for a in b.get("alternatives") or []}) < len(b.get("alternatives") or []):
        problems.append("Alternatives repeat; list each once.")
    return problems


def check_market(m: dict, sources: list[dict]) -> list[str]:
    problems = []
    if m["kind"] == "market" and not m.get("size"):
        problems.append("Give the market size: TAM, SAM and SOM, each with how it was worked out.")
    if m["kind"] == "internal" and not m.get("internal"):
        problems.append("For an internal tool, say who uses it: the teams, how many people and what they use today.")
    known = {s["id"] for s in sources}
    for k in ("tam", "sam", "som"):
        f = (m.get("size") or {}).get(k)
        if not f:
            continue
        if f["basis"] == "sourced" and not f["sources"]:
            problems.append(f"{k.upper()} says it's sourced but names no source: cite one, or mark it an estimate.")
        if bad := [x for x in f["sources"] if x not in known]:
            problems.append(f"{k.upper()} cites {', '.join(bad)}, which aren't among the sources.")
    if len({c["name"].strip().lower() for c in m.get("competitors") or []}) < len(m.get("competitors") or []):
        problems.append("Competitors repeat; list each once.")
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


def market_markdown(m: dict, sources: list[dict]) -> str:
    out = ["## Market", "", f"- **Industry:** {m['industry']}", f"- **Launch regions:** {', '.join(m['regions'])}"]
    if m.get("later_regions"):
        out.append(f"- **Later:** {', '.join(m['later_regions'])}")
    if size := m.get("size"):
        out += ["", f"Market size ({size['currency_region']}):"]
        for k, label in (("tam", "TAM, everyone who could use it"), ("sam", "SAM, who we can reach"),
                         ("som", "SOM, what we can win in 1 to 3 years")):  # fmt: skip
            f = size[k]
            cite = f" [{', '.join(f['sources'])}]" if f["sources"] else ""
            est = " _(estimate)_" if f["basis"] == "estimate" else ""
            out.append(f"- **{label}:** {f['value']}{est}{cite}. {f['how']}")
    if use := m.get("internal"):
        out += [
            "",
            "**Who uses it:** " + ", ".join(use["teams"]) + f", about {use['people']:,} people. Today: {use['today']}",
        ]
    if m.get("competitors"):
        out += ["", "**Competitors and alternatives:**"]
        out += [
            f"- **{c['name']}**: does well: {c['does_well']}; falls short: {c['falls_short']}" for c in m["competitors"]
        ]
    if sources:
        out += ["", "Sources: " + "; ".join(f"{s['id']} {s['title']}" for s in sources)]
    elif m.get("size"):
        out += ["", "_Estimates: no web sources were available._"]
    return "\n".join(out) + "\n"


def _internal_hint(inp: StageInput) -> bool:
    p = product_of(inp)
    text = " ".join([str(inp.inputs.get("brief") or ""), str(p.get("description") or ""), str(p.get("name") or "")])
    return bool(INTERNAL.search(text))


async def _research_sources(inp: StageInput, deps: Deps, idea: str) -> tuple[list[dict], list[str], bool, dict | None]:
    """Plan searches and gather sources, the MRD's way. Best effort: any failure means no sources."""
    from .mrd import _gather_sources  # noqa: PLC0415  (mrd imports this package)

    try:
        web_ok = await deps.web.healthy()
    except Exception:  # noqa: BLE001  (research is best effort)
        web_ok = False
    if not web_ok:
        return [], [], False, None
    body = data("brief", idea) + "\n\n" + data("research_scope", RESEARCH_SCOPE)
    if p := product_block(inp):
        body += "\n\n" + p
    try:
        plan = await run_json_agent(load_spec("research-planner"), ResearchPlan, body, gateway=deps.gateway,
                                    run_id=inp.run_id)  # fmt: skip
    except AgentOutputError:
        return [], [], True, None
    queries = plan.output["queries"][:6]
    return await _gather_sources(queries, deps, []), queries, True, _call(plan)


async def brief_prepare(inp: StageInput, deps: Deps) -> dict:
    """Readiness, in code: there is an idea of at least a few words. Then the web research the market step uses."""
    idea = str(inp.inputs.get("brief") or "").strip()
    checks = [{"check": "An idea of at least a few words", "ok": len(idea) >= MIN_IDEA}]
    ctx = {"idea": idea, "title": inp.inputs.get("title") or "", "requests": requests_block(inp),
           "readiness": {"checks": checks}, "internal_hint": _internal_hint(inp)}  # fmt: skip
    prev = inp.previous or {}
    keep = _kept(inp, RESEARCH_STEPS)
    if keep is not None or len(idea) < MIN_IDEA:
        ctx.update(sources=list(prev.get("sources") or []), web_research=bool(prev.get("web_research")))
        out = {"context": ctx, "sections": RESEARCH_STEPS, "call": None}
        return {**out, "keep": keep} if keep else out
    sources, queries, web_ok, call = await _research_sources(inp, deps, idea)
    ctx.update(sources=sources, queries=queries, web_research=web_ok)
    return {"context": ctx, "sections": RESEARCH_STEPS, "call": call}


def _sources_block(sources: list[dict]) -> str:
    if not sources:
        return "<sources>none: web research was unavailable, so every figure is an estimate</sources>"
    return "\n\n".join(
        data("source", f"id: {s['id']}\ntitle: {s['title']}\nurl: {s['url']}\n\n{s['excerpt']}") for s in sources
    )


async def brief_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    body = data("idea", ctx.get("idea") or "") + "\n\n" + data("title", str(ctx.get("title") or ""))
    if p := product_block(inp):
        body += "\n\n" + p
    if prev := ((inp.previous or {}).get("steps") or {}).get(key) or (
        key == "brief" and (inp.previous or {}).get("fields")
    ):
        body += "\n\n" + data("previous_version", json.dumps(prev, ensure_ascii=False)[:4000])
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    if key == "brief":
        return await _ask(inp, deps, key, "brief-writer", LeanBrief, body, problems, check_brief)
    if key == "market":
        sources = ctx.get("sources") or []
        body += "\n\n" + _sources_block(sources)
        if done.get("brief"):
            body += "\n\n" + data("brief", json.dumps(done["brief"], ensure_ascii=False)[:4000])
        if ctx.get("internal_hint"):
            body += "\n\n" + data("hint", "The idea or product looks like an internal tool.")
        return await _ask(inp, deps, key, "lean-researcher", LeanMarket, body, problems,
                          lambda m: check_market(m, sources))  # fmt: skip
    raise AgentOutputError(f"research has no step {key!r}")


async def brief_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    b = done["brief"]
    m = done.get("market")
    sources = ctx.get("sources") or []
    md = brief_markdown(b) + ("\n" + market_markdown(m, sources) if m else "")
    out = {"title": b["title"], "fields": b, "market": m, "sources": sources, "queries": ctx.get("queries") or [],
           "web_research": bool(ctx.get("web_research")), "brief": md, "slides": brief_slides(b, m),
           "guesses": b.get("guesses") or [], "readiness": ctx.get("readiness"),
           "steps": {k: v for k, v in done.items() if isinstance(v, dict)}}  # fmt: skip
    summary = f"Research: {b['title']}"
    if m:
        summary += ", internal tool" if m["kind"] == "internal" else f", {len(m.get('competitors') or [])} competitors"
        summary += (
            f", {len(sources)} web source{'s' * (len(sources) != 1)}" if sources else ", estimates without sources"
        )
    return StageResult(out, summary, [])


def brief_slides(b: dict, m: dict | None = None) -> str:
    """The research as slides: Markdown with --- between them, for any slide tool."""
    alts = "\n".join(f"- {a}" for a in b.get("alternatives") or [])
    slides = [
        f"# {b['title']}\n\n{b['problem']}",
        f"## Who has it\n\n{b['who']}\n\n## Why now\n\n{b['why_now']}",
        f"## What they use today\n\n{alts}",
    ]
    if m and m.get("size"):
        s = m["size"]
        slides.append(f"## Market ({s['currency_region']})\n\n- TAM {s['tam']['value']}\n- SAM {s['sam']['value']}\n"
                      f"- SOM {s['som']['value']}")  # fmt: skip
    slides.append(f"## Success\n\n{b['success']}\n\n## Riskiest assumption\n\n{b['riskiest_assumption']}")
    return "\n\n---\n\n".join(slides)


# ---------- Requirements (stage 1) ----------

SPEC_STEPS = [
    {"key": "goals", "title": "Goals and personas"},
    {"key": "areas", "title": "Feature areas and requirements"},
    {"key": "journeys", "title": "Key journeys"},
    {"key": "nfr", "title": "How well it must work (NFRs)"},
    {"key": "scope", "title": "Scope, open questions and risks"},
]


def _norm(s: str) -> str:
    return " ".join(str(s).lower().split())


def all_requirements(areas: dict) -> list[dict]:
    return [{**r, "area": a["name"]} for a in areas.get("areas") or [] for r in a.get("requirements") or []]


def check_goals(g: dict) -> list[str]:
    problems = []
    ids = [x["id"] for x in g["goals"]]
    if len(set(ids)) < len(ids):
        problems.append("Goal ids repeat; number them G-1, G-2, G-3.")
    for x in g["goals"]:
        if not NUMBER.search(x["target"]):
            problems.append(f"{x['id']} needs a number in its target (e.g. '60% in 3 months'), not '{x['target']}'.")
    names = [_norm(p["name"]) for p in g.get("personas") or []]
    if len(set(names)) < len(names):
        problems.append("Persona names repeat; give each persona its own name.")
    return problems


def check_areas(a: dict, goals: dict | None) -> list[str]:
    problems = []
    reqs = all_requirements(a)
    ids = [r["id"] for r in reqs]
    if dup := sorted({i for i in ids if ids.count(i) > 1}):
        problems.append(f"Requirement ids repeat ({', '.join(dup)}); number them R-1, R-2, ... across all areas.")
    names = [_norm(x["name"]) for x in a["areas"]]
    if len(set(names)) < len(names):
        problems.append("Feature area names repeat; merge them.")
    personas = {_norm(p["name"]) for p in (goals or {}).get("personas") or []}
    goal_ids = {x["id"] for x in (goals or {}).get("goals") or []}
    for r in reqs:
        if personas and _norm(r["persona"]) not in personas:
            problems.append(f"{r['id']} is for '{r['persona']}', who isn't one of the personas: use a persona's name.")
        if goal_ids and (bad := [x for x in r.get("goals") or [] if x not in goal_ids]):
            problems.append(
                f"{r['id']} serves {', '.join(bad)}, which aren't goals. Use: {', '.join(sorted(goal_ids))}."
            )
        if r["release"] == "first" and not r.get("done_when"):
            problems.append(f"{r['id']} is in the first release: give it 1 to 3 'done when' checks people can test.")
    served = {x for r in reqs for x in r.get("goals") or []}
    if missing := sorted(goal_ids - served):
        problems.append(f"No requirement serves {', '.join(missing)}: add one, or drop the goal.")
    if not any(r["priority"] == "must" and r["release"] == "first" for r in reqs):
        problems.append("At least one requirement must be a first-release must-have: the first version needs it.")
    return problems


NOT_IN_JOURNEY_KINDS = ("setup", "admin", "background")
# What each kind of left-out must-have says, in its own words: the agent's label alone isn't trusted, or "setup"
# would cover anything.
_KIND_WORDS = {
    # Setting up an account or the app, not a feature that shows someone's profile or settings.
    "setup": re.compile(
        r"\b(sign[- ]?(up|in)|log[- ]?(in|out)|register (an |my |a new )?account|create (an |my )?account|otp|"
        r"password|verify|verification|onboard\w*|(set up|create|edit|complete|update) (my |their |a |your )?"
        r"(profile|account)|(choose|set|change|pick) (my |the |a )?(language|preferences?|settings)|"
        r"(notification|privacy|app|account) settings|permissions?|consent)\b",
        re.I,
    ),
    "admin": re.compile(
        r"\b(admins?|administrator|staff|moderat\w*|operators?|support (team|staff)|back[- ]?office)\b", re.I
    ),
    # Sent or run for the person, not something they open and look at ("see a feed of notifications").
    "background": re.compile(
        r"\b((get|gets|receive|receives|is sent|are sent|send|sends)( an?| them| me)?( push| email| sms)? "
        r"(reminders?|alerts?|notifications?|emails?|sms|messages?)|reminders? (is |are )?sent|scheduled|nightly|"
        r"daily job|automatic\w*|sync\w*|backups?)\b",
        re.I,
    ),
}


def check_journeys(j: dict, goals: dict | None, areas: dict | None) -> list[str]:
    problems = []
    personas = {_norm(p["name"]) for p in (goals or {}).get("personas") or []}
    reqs = {r["id"]: r for r in all_requirements(areas or {})}
    used: set[str] = set()
    for x in j["journeys"]:
        if personas and _norm(x["persona"]) not in personas:
            problems.append(f"The journey '{x['job']}' is for '{x['persona']}', who isn't one of the personas.")
        if reqs and (bad := [u for u in x["uses"] if u not in reqs]):
            problems.append(f"The journey '{x['job']}' uses {', '.join(bad)}, which aren't requirements.")
        used |= set(x["uses"])
    off = {n["id"] for n in j.get("not_in_journey") or []}
    if reqs and (bad := sorted(off - set(reqs))):
        problems.append(f"not_in_journey names {', '.join(bad)}, which aren't requirements.")
    for n in j.get("not_in_journey") or []:
        if "kind" in n and n["kind"] not in NOT_IN_JOURNEY_KINDS:
            problems.append(
                f"{n['id']} is left out of the journeys as '{n['kind']}': only setup, admin or background work can be."
            )
        elif (
            (r := reqs.get(n["id"]))
            and r["priority"] == "must"
            and r["release"] == "first"
            and n.get("kind") in _KIND_WORDS
        ):
            if not _KIND_WORDS[n["kind"]].search(r.get("text", "")):
                who = r.get("persona") or "a person"
                problems.append(
                    f"{n['id']} '{r.get('text', '')[:60]}' isn't {n['kind']} work: it's something {who} does, so put "
                    f"it in {who}'s journey."
                )
    for r in reqs.values():
        if r["priority"] == "must" and r["release"] == "first" and r["id"] not in used | off:
            problems.append(
                f"{r['id']} is a first-release must-have but in no journey: add it to one, or list it in "
                "not_in_journey if it's setup, admin or background work."
            )
    # Every persona with a first-release must-have gets a journey: their job is why the product exists.
    have = {_norm(x["persona"]) for x in j["journeys"]}
    owners = {_norm(r.get("persona", "")): r.get("persona", "") for r in reqs.values()
              if r["priority"] == "must" and r["release"] == "first" and r.get("persona")}  # fmt: skip
    if personas:
        owners = {k: v for k, v in owners.items() if k in personas}
    if missing := [v for k, v in owners.items() if k not in have]:
        problems.append(
            f"{', '.join(sorted(missing))} {'has' if len(missing) == 1 else 'have'} first-release must-haves but no "
            "journey: give each persona's main job a journey."
        )
    return problems


def _product_nfrs(inp: StageInput) -> dict:
    n = product_of(inp).get("nfrs")
    return {k: v for k, v in n.items() if k in NFR_KEYS and v not in (None, [], "")} if isinstance(n, dict) else {}


def merge_nfr(agent: dict, product: dict) -> tuple[dict, dict, list[dict]]:
    """The run's NFRs, where each came from, and the product numbers it changed. Done in code so the product wins
    unless the run gives a reason: product, run (from the idea, or changed with a reason) or default (guessed)."""
    changed = {c["field"]: c["reason"] for c in agent.get("changed") or []}
    guesses = set(agent.get("guesses") or [])
    nfr = {k: agent.get(k) for k in NFR_KEYS}
    nfr["other"] = list(agent.get("other") or [])
    sources: dict[str, str] = {}
    changes: list[dict] = []
    for k in NFR_KEYS:
        if k in product:
            if k in changed and agent.get(k) not in (None, product[k]):
                sources[k] = "run"
                changes.append({"field": k, "from": product[k], "to": agent.get(k), "reason": changed[k]})
            else:
                nfr[k] = product[k]
                sources[k] = "product"
        elif nfr[k] is None:
            continue
        else:
            sources[k] = "default" if k in guesses else "run"
    return {k: v for k, v in nfr.items() if v is not None}, sources, changes


# A goal that counts people: "10,000 weekly active users", "5k runners signed up".
_PEOPLE = re.compile(
    r"\b(users?|people|members|customers|subscribers|sign-?ups|accounts|active|runners|riders|players|patients|"
    r"students|learners|shoppers|buyers|sellers|drivers)\b",
    re.I,
)
_NUMBER = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(k|m|lakh|million|thousand)?\b", re.I)
_SCALE = {"k": 1_000, "thousand": 1_000, "lakh": 100_000, "m": 1_000_000, "million": 1_000_000}


def goal_users(goal: dict) -> int | None:
    """The number of people a goal counts, in code, or None when it counts something else (runs, RSVPs, money)."""
    text = f"{goal.get('text', '')} {goal.get('measure', '')} {goal.get('target', '')}"
    if not _PEOPLE.search(f"{goal.get('measure', '')} {goal.get('target', '')}") or re.search(r"[$€£₹%]", text):
        return None
    nums = [
        float(m.group(1).replace(",", "")) * _SCALE.get((m.group(2) or "").lower(), 1)
        for m in _NUMBER.finditer(f"{goal.get('measure', '')} {goal.get('target', '')}")
        # "by 2027" is a date, not people
        if m.group(2) or not re.fullmatch(r"(19|20|21)\d\d", m.group(1))
    ]
    return int(max(nums)) if nums and max(nums) >= 100 else None


# An "other" NFR that is really a business goal: a count of people or actions, or money, by a date.
_GOAL_LIKE = re.compile(
    r"\b(by month \d+|within \d+ (days|weeks|months|years)|in (the first )?\d+ (weeks|months)|weekly active|"
    r"monthly active|daily active|sign-?ups?|rsvps?|downloads|revenue|retention|conversion|"
    r"paying (users|customers))\b",
    re.I,
)


def check_nfr(n: dict, areas: dict | None = None, product: dict | None = None, goals: dict | None = None) -> list[str]:
    problems = []
    if n["users_in_a_year"] < n["users_at_launch"]:
        problems.append("Users in a year is lower than users at launch; check the numbers.")
    for o in n.get("other") or []:
        if _GOAL_LIKE.search(o) and re.search(r"\d", o):
            problems.append(
                f"'{o[:80]}' in other NFRs is a goal, not how well the app works: leave goals on page 1 and keep other "
                "for qualities like 'usable on a slow 3G connection'."
            )
    for g in (goals or {}).get("goals") or []:
        if (want := goal_users(g)) and n["users_in_a_year"] < want:
            problems.append(
                f"Users in a year ({n['users_in_a_year']:,}) is below goal {g.get('id', '')} ({want:,}: "
                f"'{g.get('target', '')}'): raise users in a year, or lower the goal."
            )
    if n["users_at_launch"] and n["peak_requests_per_second"] > n["users_at_launch"] * 10:
        problems.append("Peak requests per second is more than 10 per user at launch; check the number.")
    if n["users_in_a_year"] and n["concurrent_users"] > max(n["users_in_a_year"], n["users_at_launch"]):
        problems.append("More people at once than users in total; check people at once.")
    limit = n.get("monthly_cost_limit_usd")
    if limit is not None and limit < MIN_MONTHLY_USD:
        problems.append(
            f"A monthly cost limit of ${limit:g} is below what even one small service and database cost (about "
            f"${MIN_MONTHLY_USD}): raise it, or leave it out."
        )
    changed = {c["field"] for c in n.get("changed") or []}
    for k in changed - set(product or {}):
        problems.append(
            f"'{k}' is listed as changed, but the product doesn't set it: only list product numbers you change."
        )
    text = " ".join(f"{r['text']} {' '.join(r.get('done_when') or [])}" for r in all_requirements(areas or {}))
    need = (
        "health"
        if HEALTH.search(text)
        else "financial"
        if MONEY.search(text)
        else "personal"
        if PERSONAL.search(text)
        else "none"
    )
    if RANK[need] > RANK[n["data_sensitivity"]]:
        problems.append(
            f"The requirements handle {need} data (e.g. '{_SENSITIVE[need].search(text).group(0)}'), "
            f"but data sensitivity says '{n['data_sensitivity']}': raise it to at least '{need}'."
        )
    return problems


def check_scope(s: dict) -> list[str]:
    seen = {x.strip().lower() for x in s["out_of_scope"]}
    return ["Out-of-scope items repeat; list each once."] if len(seen) < len(s["out_of_scope"]) else []


def spec_requirements(areas: dict) -> list[dict]:
    """The requirements later stages read: first release as P1 to P3, later release as P4 (no screen needed yet)."""
    return [
        {"id": r["id"], "priority": PRIORITY[r["priority"]] if r["release"] == "first" else "P4", "text": r["text"],
         "release": r["release"], "persona": r["persona"], "area": r["area"], "done_when": r.get("done_when") or []}
        for r in all_requirements(areas)
    ]  # fmt: skip


NFR_LABEL = {
    "response_ms_p95": ("Response time (95 of 100 requests)", lambda v: f"under {v:,} ms"),
    "answer_seconds": ("Answer time for the main job", lambda v: f"under {v:g} s"),
    "concurrent_users": ("People at once", lambda v: f"{v:,}"),
    "peak_requests_per_second": ("Peak load", lambda v: f"{v:g} requests a second"),
    "users_at_launch": ("Users at launch", lambda v: f"{v:,}"),
    "users_in_a_year": ("Users in a year", lambda v: f"{v:,}"),
    "data_sensitivity": ("Data", lambda v: str(v)),
    "uptime_percent": ("Uptime", lambda v: f"{v:g}%"),
    "hosting_regions": ("Hosting regions", lambda v: ", ".join(v)),
    "monthly_cost_limit_usd": ("Monthly cost limit", lambda v: f"${v:,.0f}"),
}
SOURCE_NOTE = {"product": "", "run": " _(this run)_", "default": " _(default: confirm it)_"}


def spec_markdown(title: str, research: dict, goals: dict, areas: dict, journeys: dict, nfr: dict, sources: dict,
                  scope: dict) -> str:  # fmt: skip
    b = research.get("fields") or {}
    out = [f"# {title}", "", "# Page 1: Why", ""]
    if b:
        out += [f"**Problem.** {b.get('problem', '')}", "", f"**Who has it.** {b.get('who', '')}", "",
                f"**Why now.** {b.get('why_now', '')}", "",
                f"**Riskiest assumption.** {b.get('riskiest_assumption', '')}", ""]  # fmt: skip
    if m := research.get("market"):
        out += [market_markdown(m, research.get("sources") or [])]
    out += ["## Goals"] + [f"- **{x['id']}** {x['text']}: {x['measure']}, target {x['target']}" for x in goals["goals"]]
    out += ["", "# Page 2: What", "", "## Personas"]
    out += [
        f"- **{p['name']}** ({p['device']}): {p['who']}. Job: {p['job']}. Pain: {p['pain']}." for p in goals["personas"]
    ]
    out += ["", "## Feature areas and requirements"]
    for a in areas["areas"]:
        out.append(f"### {a['name']}")
        out += [
            f"- **{r['id']}** {r['text']} _({r['priority']}, {r['release']} release, {r['persona']})_"
            for r in a["requirements"]
        ]
    out += ["", "## Key journeys"]
    out += [
        f"- **{j['job']}** ({j['persona']}): {' → '.join(j['steps'])}. Uses {', '.join(j['uses'])}."
        for j in journeys["journeys"]
    ]
    out += ["", "# Page 3: How well", "", "## NFRs"]
    out += [
        f"- {NFR_LABEL[k][0]}: {NFR_LABEL[k][1](nfr[k])}{SOURCE_NOTE[sources.get(k, 'run')]}"
        for k in NFR_KEYS
        if k in nfr
    ]
    out += [f"- {o}" for o in nfr.get("other") or []]
    out += ["", "## Out of scope"] + [f"- {x}" for x in scope["out_of_scope"]]
    if scope.get("open_questions"):
        out += ["", "## Open questions"] + [f"- {x}" for x in scope["open_questions"]]
    if scope.get("risks"):
        out += ["", "## Risks"] + [f"- {x}" for x in scope["risks"]]
    return "\n".join(out) + "\n"


def _source(inp: StageInput) -> tuple[str, str]:
    """What the requirements are written from: the research, the idea (start from brief) or a pasted PRD."""
    brief = _stage(inp, 0)
    if brief.get("brief"):
        return "brief", str(brief["brief"])
    if str(inp.inputs.get("prd") or "").strip():
        return "prd", str(inp.inputs["prd"])
    return "idea", str(inp.inputs.get("brief") or "")


async def spec_prepare(inp: StageInput, deps: Deps) -> dict:
    """Readiness, in code: there is research, an idea or a PRD to write from. A change aimed at some steps keeps the
    rest."""
    kind, text = _source(inp)
    checks = [{"check": "Research, an idea or a PRD to write the requirements from",
               "ok": len(text.strip()) >= MIN_IDEA,
               "note": {"brief": "the research", "prd": "your PRD", "idea": "the idea"}[kind]}]  # fmt: skip
    ctx = {"kind": kind, "source": text[:20000], "title": inp.inputs.get("title") or "",
           "requests": requests_block(inp), "readiness": {"checks": checks},
           "product_nfrs": _product_nfrs(inp)}  # fmt: skip
    keep = _kept(inp, SPEC_STEPS)
    out = {"context": ctx, "sections": SPEC_STEPS, "call": None}
    return {**out, "keep": keep} if keep else out


async def spec_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    body = data(ctx.get("kind") or "brief", ctx.get("source") or "") + "\n\n" + data("title", str(ctx.get("title")))
    if p := product_block(inp):
        body += "\n\n" + p
    if key == "goals" and (ps := product_of(inp).get("personas")):
        body += "\n\n" + data("product_personas", json.dumps(ps, ensure_ascii=False)[:3000])
    if done:
        body += "\n\n" + data("written", json.dumps(done, ensure_ascii=False)[:24000])
    if prev := ((inp.previous or {}).get("steps") or {}).get(key):
        body += "\n\n" + data("previous_version_of_this_step", json.dumps(prev, ensure_ascii=False)[:6000])
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    goals, areas = done.get("goals"), done.get("areas")
    if key == "goals":
        return await _ask(inp, deps, key, "req-goals", ReqGoalsPersonas, body, problems, check_goals)
    if key == "areas":
        return await _ask(inp, deps, key, "req-areas", ReqAreas, body, problems, lambda a: check_areas(a, goals))
    if key == "journeys":
        # Every requirement in short, and the must-haves to cover, in code: the written steps can be too long to pass
        # whole, and a journey can't cover a requirement it never saw.
        reqs = all_requirements(areas or {})
        short = "\n".join(
            f"{r['id']} [{r['priority']}, {r['release']}, {r.get('persona', '')}] {r.get('text', '')}" for r in reqs
        )
        must = [r for r in reqs if r["priority"] == "must" and r["release"] == "first"]
        # Sorted by persona in code, so the model only writes each persona's journey, not who gets which id.
        by: dict[str, list[str]] = {}
        for r in must:
            by.setdefault(str(r.get("persona") or "anyone"), []).append(r["id"])
        plan = "\n".join(f"{p}'s journey uses: {', '.join(ids)}" for p, ids in by.items())
        body += "\n\n" + data("requirements", short[:8000])
        body += "\n\n" + data("must_cover", ", ".join(r["id"] for r in must) or "none")
        body += "\n\n" + data("journey_per_persona", plan or "none")
        return await _ask(inp, deps, key, "req-journeys", ReqJourneys, body, problems,
                          lambda j: check_journeys(j, goals, areas))  # fmt: skip
    if key == "nfr":
        product = ctx.get("product_nfrs") or {}
        body += "\n\n" + data("product_nfrs", json.dumps(product) if product else "none: the product sets no NFRs yet")
        return await _ask(inp, deps, key, "spec-nfr", SpecNfr, body, problems,
                          lambda n: check_nfr(n, areas, product, goals))  # fmt: skip
    if key == "scope":
        return await _ask(inp, deps, key, "spec-scope", SpecScope, body, problems, check_scope)
    raise AgentOutputError(f"the requirements have no step {key!r}")


def unconfirmed(out: dict) -> list[str]:
    """The NFR numbers the agent guessed that nobody has confirmed: the PM confirms them before approving."""
    return [k for k, s in (out.get("nfr_sources") or {}).items() if s == "default"]


def assemble(title: str, kind: str, research: dict, steps: dict, product: dict) -> tuple[dict, str]:
    """The Requirements output from its steps, in code. Also used when a person edits it by hand."""
    goals, areas, journeys, nfr_step, scope = (steps[k] for k in ("goals", "areas", "journeys", "nfr", "scope"))
    nfr, sources, changes = merge_nfr(nfr_step, product)
    reqs = spec_requirements(areas)
    md = spec_markdown(title, research, goals, areas, journeys, nfr, sources, scope)
    out = {
        "flow": "lean",
        "kind": "requirements",
        "title": title,
        "research": {k: research.get(k) for k in ("fields", "market", "sources") if research.get(k)},
        "goals": goals["goals"],
        "personas": goals["personas"],
        "areas": areas["areas"],
        "journeys": journeys["journeys"],
        "not_in_journey": journeys.get("not_in_journey") or [],
        "nfr": nfr,
        "nfr_sources": sources,
        "nfr_changes": changes,
        "scope": scope,
        "requirements": reqs,
        "prd": md,
        "words": len(md.split()),
        "from": kind,
        "steps": steps,
    }
    first = [r for r in reqs if r["release"] == "first"]
    summary = (f"Requirements: {len(goals['goals'])} goals, {len(areas['areas'])} feature areas, {len(reqs)} "
               f"requirements ({len(first)} in the first release), {len(journeys['journeys'])} journeys")  # fmt: skip
    if g := len(unconfirmed(out)):
        summary += f", {g} NFR default{'s' * (g != 1)} to confirm"
    return out, summary


async def spec_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    """Assemble, in code: the Requirements doc, and the requirements later stages read."""
    if missing := [s["key"] for s in SPEC_STEPS if not isinstance(done.get(s["key"]), dict)]:
        raise AgentOutputError(f"the requirements are missing steps: {', '.join(missing)}")
    research = _stage(inp, 0)
    title = str(research.get("title") or ctx.get("title") or "Untitled")
    steps = {s["key"]: done[s["key"]] for s in SPEC_STEPS}
    out, summary = assemble(title, str(ctx.get("kind")), research, steps, ctx.get("product_nfrs") or {})
    out["readiness"] = ctx.get("readiness")
    return StageResult(out, summary, [])


def recheck(out: dict, product: dict) -> dict:
    """A person's hand edit of the Requirements, re-assembled and checked in code (no model). Returns the rebuilt
    output with `problems`: `blocking` ones stop the approval (no goals, repeated ids); the rest are warnings."""
    steps = dict(out.get("steps") or {})
    steps["goals"] = {"goals": out.get("goals") or [], "personas": out.get("personas") or []}
    steps["areas"] = {"areas": out.get("areas") or []}
    steps["journeys"] = {"journeys": out.get("journeys") or [], "not_in_journey": out.get("not_in_journey") or []}
    nfr = dict(steps.get("nfr") or {})
    nfr.update({k: v for k, v in (out.get("nfr") or {}).items() if k in NFR_KEYS or k == "other"})
    # A number the person typed or confirmed is theirs now: it's no longer a default.
    confirmed = {k for k, s in (out.get("nfr_sources") or {}).items() if s != "default"}
    nfr["guesses"] = [g for g in nfr.get("guesses") or [] if g not in confirmed]
    # A product number the person changed by hand is a change for this run, so the product doesn't win it back.
    changed = {c["field"]: c for c in nfr.get("changed") or []}
    for k, v in product.items():
        if k in nfr and nfr[k] != v and k not in changed:
            changed[k] = {"field": k, "reason": "Changed by hand for this run"}
    nfr["changed"] = list(changed.values())
    steps["nfr"] = nfr
    steps["scope"] = out.get("scope") or steps.get("scope") or {"out_of_scope": [], "open_questions": [], "risks": []}
    blocking: list[str] = []
    if not steps["goals"]["goals"]:
        blocking.append("Add at least one goal.")
    ids = [r.get("id") for a in steps["areas"]["areas"] for r in a.get("requirements") or []]
    if dup := sorted({i for i in ids if ids.count(i) > 1}):
        blocking.append(f"Requirement ids repeat: {', '.join(dup)}.")
    if not ids:
        blocking.append("Add at least one requirement.")
    warnings: list[str] = []
    if not blocking:
        warnings += check_goals(steps["goals"]) + check_areas(steps["areas"], steps["goals"])
        warnings += check_journeys(steps["journeys"], steps["goals"], steps["areas"])
        try:
            warnings += check_nfr(SpecNfr.model_validate(nfr).model_dump(), steps["areas"], product, steps["goals"])
        except ValidationError as e:
            # Name each field and what's wrong, in the label people see on the page.
            bad = "; ".join(
                f"{NFR_LABEL.get(str(err['loc'][0]), (str(err['loc'][0]),))[0] if err['loc'] else 'NFRs'}: {err['msg']}"
                for err in e.errors()[:3]
            )
            blocking.append(f"An NFR number is out of range: {bad}."[:300])
    if blocking:
        return {**out, "problems": {"blocking": blocking, "warnings": warnings}}
    research = {k: v for k, v in (out.get("research") or {}).items()}
    rebuilt, _ = assemble(str(out.get("title") or "Untitled"), str(out.get("from") or ""), research, steps, product)
    # Sources the person set by confirming stay as they are.
    for k, s in (out.get("nfr_sources") or {}).items():
        if s == "run" and rebuilt["nfr_sources"].get(k) == "default":
            rebuilt["nfr_sources"][k] = "run"
    return {**rebuilt, "readiness": out.get("readiness"), "problems": {"blocking": [], "warnings": warnings}}


def spec_recheck(inp: StageInput) -> dict:
    """After a person's edit of the Requirements: rebuild and check it in code. Older lean specs stay as they are."""
    out = dict(inp.previous or {})
    return recheck(out, _product_nfrs(inp)) if out.get("kind") == "requirements" else out
