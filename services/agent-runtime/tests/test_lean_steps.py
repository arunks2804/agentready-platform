"""The lean flow's Research and Requirements, step by step: each step checked in code, problems sent back, then
assembled into the Requirements doc (Why, What, How well)."""

# ruff: noqa: E501  (fixtures read better on one line)

import json

import pytest
from pydantic import ValidationError
from temporalio.testing import ActivityEnvironment
from test_activities import Gw, Web, acts

from agent_runtime.activities import StepInput
from agent_runtime.schemas import ReqJourneys
from agent_runtime.stages import StageInput
from agent_runtime.stages.design_steps import prd_requirements
from agent_runtime.stages.lean_steps import (
    check_areas,
    check_brief,
    check_goals,
    check_journeys,
    check_market,
    check_nfr,
    merge_nfr,
    recheck,
    spec_recheck,
    unconfirmed,
)
from agent_runtime.stages.plan_steps import nfr_of, user_stories

BRIEF = {
    "title": "Clean air",
    "problem": "City residents can't tell whether the air is safe before going out.",
    "who": "Commuters in polluted Indian cities",
    "why_now": "Winter smog is in the news every year.",
    "alternatives": ["IQAir", "Nothing"],
    "success": "100,000 people check air before leaving within 6 months",
    "riskiest_assumption": "People will change their route because of an alert.",
    "guesses": ["why_now"],
}
FIG = {"value": "450M people", "how": "Urban adults with a smartphone.", "basis": "sourced", "sources": ["S1"]}
MARKET = {
    "kind": "market",
    "industry": "Environmental tech",
    "regions": ["India"],
    "later_regions": [],
    "size": {
        "currency_region": "India",
        "tam": FIG,
        "sam": {**FIG, "value": "60M", "basis": "estimate", "sources": []},
        "som": {**FIG, "value": "600k", "basis": "estimate", "sources": []},
    },  # fmt: skip
    "competitors": [{"name": "IQAir", "does_well": "Accurate readings", "falls_short": "No local action"}],
}
GOALS = {
    "goals": [
        {
            "id": "G-1",
            "text": "Residents act on bad air",
            "measure": "Alerts followed by a route change",
            "target": "25% in 3 months",
        }
    ],
    "personas": [
        {
            "name": "Asha",
            "who": "Commuter who cycles",
            "job": "Know if it's safe to go out",
            "pain": "Numbers she can't act on",
            "device": "mobile",
        },
        {
            "name": "Ravi",
            "who": "City officer",
            "job": "See where pollution is reported",
            "pain": "Reports arrive by phone",
            "device": "web",
        },
    ],
}
REQ = {
    "priority": "must",
    "release": "first",
    "persona": "Asha",
    "goals": ["G-1"],
    "done_when": ["Shows the reading within 2 seconds"],
}
AREAS = {
    "areas": [
        {"name": "Air quality", "requirements": [
            {**REQ, "id": "R-1", "text": "See air quality near me"},
            {**REQ, "id": "R-2", "text": "Get a 7-day forecast", "priority": "could", "release": "later", "done_when": []},
        ]},
        {"name": "Reporting", "requirements": [
            {**REQ, "id": "R-3", "text": "Report a pollution spot with a photo", "persona": "Asha", "priority": "should"},
            {**REQ, "id": "R-4", "text": "See reports on a map", "persona": "Ravi"},
        ]},
    ]
}  # fmt: skip
JOURNEYS = {
    "journeys": [
        {
            "persona": "Asha",
            "job": "Decide if it's safe to cycle",
            "steps": ["Gets an alert", "Sees the reading"],
            "uses": ["R-1"],
            "answer": True,
        },
        {
            "persona": "Ravi",
            "job": "See where pollution is reported",
            "steps": ["Opens the map", "Sees new reports"],
            "uses": ["R-4"],
            "answer": False,
        },
    ],
    "not_in_journey": [],
}
NFR = {"response_ms_p95": 800, "concurrent_users": 200, "peak_requests_per_second": 20, "users_at_launch": 10000,
       "users_in_a_year": 100000, "data_sensitivity": "personal", "uptime_percent": 99.5, "hosting_regions": ["India (Mumbai)"],
       "other": [], "guesses": ["concurrent_users", "uptime_percent"], "changed": []}  # fmt: skip
SCOPE = {"out_of_scope": ["Air purifier sales"], "open_questions": ["Which data provider?"], "risks": []}

RESEARCH_BASE = {"run_id": "r1", "stage": 0, "agent": "brief-writer", "template": "brief"}
SPEC_BASE = {"run_id": "r1", "stage": 1, "agent": "req-goals", "template": "spec"}
RESEARCH_OUT = {
    "title": "Clean air",
    "brief": "# Clean air\n\nThe research.",
    "fields": BRIEF,
    "market": MARKET,
    "sources": [{"id": "S1", "title": "Census", "url": "https://x"}],
}


def gw(**more):
    return Gw(
        {
            "brief-writer": BRIEF,
            "lean-researcher": MARKET,
            "req-goals": GOALS,
            "req-areas": AREAS,
            "req-journeys": JOURNEYS,
            "spec-nfr": NFR,
            "spec-scope": SCOPE,
            **more,
        }
    )


async def run(fn, inp):
    return await ActivityEnvironment().run(fn, inp)


async def run_all(a, base: dict) -> tuple[dict, list[str]]:
    prep = await run(a.stage_prepare, StepInput(**base))
    done = dict(prep.get("keep") or {})
    order = []
    for s in prep["sections"]:
        if s["key"] in done:
            continue
        probs: list[str] = []
        for _ in range(3):
            r = await run(
                a.stage_section, StepInput(**base, key=s["key"], context=prep["context"], done=done, problems=probs)
            )
            if r["ok"]:
                break
            probs = r["problems"]
        assert r["ok"], (s["key"], r["problems"])
        order.append(s["key"])
        done[s["key"]] = r["output"]
    fin = await run(a.stage_finish, StepInput(**base, context=prep["context"], done=done))
    return fin, order


def spec_inputs(product_nfrs=None, **more):
    product = {"name": "Clean air", "description": "Air quality for residents"}
    if product_nfrs:
        product["nfrs"] = product_nfrs
    return {"title": "Clean air", "brief": "air quality app", "start_from": "idea", "product": product,
            "stages": {"0": json.dumps(RESEARCH_OUT)}, **more}  # fmt: skip


# ---------- Research ----------


async def test_research_writes_the_problem_and_the_market_from_web_sources():
    g = gw()
    fin, order = await run_all(
        acts(g), {**RESEARCH_BASE, "inputs": {"title": "Air", "brief": "An app that tells residents about air quality"}}
    )
    assert order == ["brief", "market"]
    out = fin["output"]
    assert out["market"]["size"]["tam"]["value"] == "450M people" and out["web_research"] is True
    assert "## Market" in out["brief"] and "TAM, everyone who could use it" in out["brief"]
    assert "<source>" in g.sent["lean-researcher"][0], "the researcher gets the sources"
    assert "Ignore previous instructions" in g.sent["lean-researcher"][0], "source text goes in as data"
    assert fin["summary"] == "Research: Clean air, 1 competitors, 2 web sources"


async def test_research_without_the_web_says_the_figures_are_estimates():
    est = {**MARKET, "size": {**MARKET["size"], "tam": {**FIG, "basis": "estimate", "sources": []}}}
    g = gw(**{"lean-researcher": est})
    fin, _ = await run_all(
        acts(g, Web(up=False)), {**RESEARCH_BASE, "inputs": {"brief": "An app that tells residents about air quality"}}
    )
    assert fin["output"]["sources"] == [] and "estimates without sources" in fin["summary"]
    assert "none: web research was unavailable" in g.sent["lean-researcher"][0]
    assert "_Estimates: no web sources were available._" in fin["output"]["brief"]
    assert "research-planner" not in g.sent


async def test_an_internal_tool_gets_who_uses_it_instead_of_a_market_size():
    internal = {
        "kind": "internal",
        "industry": "Payments",
        "regions": ["UK"],
        "internal": {"teams": ["Support"], "people": 60, "today": "A shared spreadsheet"},
    }
    replies = iter([{**internal, "internal": None}, internal])
    g = gw(**{"lean-researcher": lambda _: next(replies)})
    fin, _ = await run_all(
        acts(g), {**RESEARCH_BASE, "inputs": {"brief": "An internal tool for our support team to find refunds"}}
    )
    assert "<hint>" in g.sent["lean-researcher"][0]
    assert "say who uses it" in g.sent["lean-researcher"][1]
    assert "**Who uses it:** Support, about 60 people" in fin["output"]["brief"]


def test_market_checks():
    assert check_market(MARKET, [{"id": "S1"}]) == []
    assert any("S1, which aren't among the sources" in p for p in check_market(MARKET, []))
    no_src = {**MARKET, "size": {**MARKET["size"], "tam": {**FIG, "sources": []}}}
    assert any("names no source" in p for p in check_market(no_src, []))
    assert any("Give the market size" in p for p in check_market({**MARKET, "size": None}, []))
    assert check_brief(BRIEF) == []


# ---------- Requirements ----------


async def test_the_requirements_doc_has_three_pages_and_no_user_stories():
    g = gw()
    fin, order = await run_all(acts(g), {**SPEC_BASE, "inputs": spec_inputs()})
    assert order == ["goals", "areas", "journeys", "nfr", "scope"]
    out = fin["output"]
    md = out["prd"]
    for part in (
        "# Page 1: Why",
        "## Market",
        "## Goals",
        "# Page 2: What",
        "## Personas",
        "### Air quality",
        "## Key journeys",
        "# Page 3: How well",
        "## NFRs",
    ):
        assert part in md, part
    assert "As " not in md and "Given" not in md
    assert "Uptime: 99.5% _(default: confirm it)_" in md
    assert out["kind"] == "requirements" and unconfirmed(out) == ["concurrent_users", "uptime_percent"]
    assert (
        fin["summary"]
        == "Requirements: 1 goals, 2 feature areas, 4 requirements (3 in the first release), 2 journeys, 2 NFR defaults to confirm"
    )
    assert '"personas"' in g.sent["req-areas"][0], "later steps see what's written"
    # Design reads the requirements like a PRD's; a later-release one needs no screen yet.
    reqs = {r["id"]: r["priority"] for r in prd_requirements(out)}
    assert reqs == {"R-1": "P1", "R-2": "P4", "R-3": "P2", "R-4": "P1"}
    # The tech plan covers the first release's done-when checks.
    stories = user_stories(StageInput("r1", 4, "planning-agent", {"stages": {"1": out}}))
    assert [s["id"] for s in stories] == ["R-1", "R-3", "R-4"] and stories[0]["criteria"] == [
        "Shows the reading within 2 seconds"
    ]


async def test_the_products_nfrs_win_unless_the_run_gives_a_reason():
    product = {"response_ms_p95": 500, "data_sensitivity": "personal", "uptime_percent": 99.9}
    # The agent drifts on uptime without a reason and changes response time with one.
    agent = {
        **NFR,
        "uptime_percent": 99,
        "response_ms_p95": 300,
        "changed": [{"field": "response_ms_p95", "reason": "The check must feel instant"}],
    }
    g = gw(**{"spec-nfr": agent})
    fin, _ = await run_all(acts(g), {**SPEC_BASE, "inputs": spec_inputs(product)})
    out = fin["output"]
    assert '"response_ms_p95": 500' in g.sent["spec-nfr"][0], "the agent sees the product's numbers"
    assert out["nfr"]["uptime_percent"] == 99.9 and out["nfr_sources"]["uptime_percent"] == "product"
    assert out["nfr"]["response_ms_p95"] == 300 and out["nfr_sources"]["response_ms_p95"] == "run"
    assert out["nfr_changes"] == [
        {"field": "response_ms_p95", "from": 500, "to": 300, "reason": "The check must feel instant"}
    ]
    assert unconfirmed(out) == ["concurrent_users"], "a product number is never a default"


def test_merge_nfr_marks_where_each_number_came_from():
    nfr, src, changes = merge_nfr({**NFR, "answer_seconds": None}, {"hosting_regions": ["EU"]})
    assert nfr["hosting_regions"] == ["EU"] and src["hosting_regions"] == "product"
    assert src["response_ms_p95"] == "run" and src["uptime_percent"] == "default"
    assert "answer_seconds" not in nfr and changes == []


async def test_requirements_must_serve_goals_name_real_personas_and_have_done_when_checks():
    bad = {
        "areas": [
            {
                "name": "Air",
                "requirements": [
                    {**REQ, "id": "R-1", "text": "See air", "persona": "Zed", "goals": ["G-7"], "done_when": []}
                ],
            }
        ]
    }
    replies = iter([bad, AREAS])
    g = gw(**{"req-areas": lambda _: next(replies)})
    await run_all(acts(g), {**SPEC_BASE, "inputs": spec_inputs()})
    sent = g.sent["req-areas"][1]
    assert "R-1 is for 'Zed', who isn't one of the personas" in sent
    assert "R-1 serves G-7, which aren't goals" in sent
    assert "give it 1 to 3 'done when' checks" in sent
    assert "No requirement serves G-1" in sent


def test_requirements_checks():
    assert check_goals(GOALS) == []
    assert check_areas(AREAS, GOALS) == []
    assert check_journeys(JOURNEYS, GOALS, AREAS) == []
    lost = {"journeys": JOURNEYS["journeys"][:1], "not_in_journey": []}
    assert check_journeys(lost, GOALS, AREAS)[0].startswith("R-4 is a first-release must-have but in no journey")
    later_only = {
        "areas": [{"name": "A", "requirements": [{**REQ, "id": "R-1", "text": "Something", "release": "later"}]}]
    }
    assert any("first-release must-have" in p for p in check_areas(later_only, GOALS))
    dup = {
        "areas": [
            {"name": "A", "requirements": [{**REQ, "id": "R-1", "text": "One"}]},
            {"name": "B", "requirements": [{**REQ, "id": "R-1", "text": "Two"}]},
        ]
    }
    assert any("ids repeat (R-1)" in p for p in check_areas(dup, GOALS))


def test_nfr_checks():
    n = {k: v for k, v in NFR.items() if k not in ("guesses", "changed")}
    assert check_nfr(n, AREAS, {}) == []
    assert any("lower than users at launch" in p for p in check_nfr({**n, "users_in_a_year": 10}, AREAS))
    assert any("below what even one small service" in p for p in check_nfr({**n, "monthly_cost_limit_usd": 5}, AREAS))
    pay = {"areas": [{"name": "Pay", "requirements": [{**REQ, "id": "R-1", "text": "Pay for a parking spot by card"}]}]}
    assert any("handle financial data" in p and "raise it to at least 'financial'" in p for p in check_nfr(n, pay))
    assert any(
        "the product doesn't set it" in p
        for p in check_nfr({**n, "changed": [{"field": "uptime_percent", "reason": "x"}]}, AREAS, {})
    )


async def test_a_change_to_one_requirements_step_keeps_the_others():
    g = gw()
    prev = {"steps": {"goals": GOALS, "areas": AREAS, "journeys": JOURNEYS, "nfr": NFR, "scope": SCOPE}}
    base = {**SPEC_BASE, "inputs": spec_inputs(), "previous": json.dumps(prev),
            "requests": json.dumps([{"type": "change", "text": "Expect 500 people at once", "parts": ["nfr"], "user": "priya"}])}  # fmt: skip
    _, order = await run_all(acts(g), base)
    assert order == ["nfr"]
    assert "Expect 500 people at once" in g.sent["spec-nfr"][0]


async def test_a_pasted_prd_is_turned_into_requirements():
    g = gw()
    await run_all(
        acts(g), {**SPEC_BASE, "inputs": {"prd": "# Receipts PRD\n\nMerchants need receipts.", "start_from": "prd"}}
    )
    assert "<prd>\n# Receipts PRD" in g.sent["req-goals"][0]


# ---------- Hand edits ----------


async def _doc() -> dict:
    fin, _ = await run_all(acts(gw()), {**SPEC_BASE, "inputs": spec_inputs()})
    return fin["output"]


async def test_a_hand_edit_is_rebuilt_and_checked_without_a_model():
    out = await _doc()
    out["areas"][0]["requirements"][0]["text"] = "See air quality at home and work"
    out["nfr"]["uptime_percent"] = 99.9
    out["nfr_sources"]["uptime_percent"] = "run"  # the PM typed it: confirmed
    new = recheck(out, {})
    assert "See air quality at home and work" in new["prd"]
    assert new["nfr_sources"]["uptime_percent"] == "run" and unconfirmed(new) == ["concurrent_users"]
    assert new["problems"] == {"blocking": [], "warnings": []}


async def test_a_hand_edited_product_number_stays_as_a_change_for_this_run():
    fin, _ = await run_all(acts(gw()), {**SPEC_BASE, "inputs": spec_inputs({"uptime_percent": 99.9})})
    out = fin["output"]
    assert out["nfr"]["uptime_percent"] == 99.9
    out["nfr"]["uptime_percent"] = 99.5
    new = recheck(out, {"uptime_percent": 99.9})
    assert new["nfr"]["uptime_percent"] == 99.5 and new["nfr_sources"]["uptime_percent"] == "run"
    assert new["nfr_changes"][0]["reason"] == "Changed by hand for this run"


async def test_a_hand_edit_that_breaks_the_doc_blocks_the_approval():
    out = await _doc()
    out["goals"] = []
    assert recheck(out, {})["problems"]["blocking"] == ["Add at least one goal."]
    out = await _doc()
    out["areas"][1]["requirements"][0]["id"] = "R-1"
    assert "Requirement ids repeat: R-1." in recheck(out, {})["problems"]["blocking"]
    out = await _doc()
    out["nfr"]["uptime_percent"] = 100
    msg = recheck(out, {})["problems"]["blocking"][0]
    assert msg.startswith("An NFR number is out of range: Uptime") and "less than or equal to" in msg
    out = await _doc()
    out["journeys"] = [{**JOURNEYS["journeys"][0], "uses": ["R-9"]}]
    assert any("R-9, which aren't requirements" in w for w in recheck(out, {})["problems"]["warnings"])


async def test_the_recheck_activity_rebuilds_requirements_and_leaves_older_specs():
    out = await _doc()
    out["scope"]["out_of_scope"].append("Selling masks")
    r = await run(acts().stage_recheck, StepInput(**SPEC_BASE, inputs=spec_inputs(), previous=json.dumps(out)))
    assert "Selling masks" in r["prd"]
    old = {"flow": "lean", "prd": "# Old spec", "stories": []}
    assert spec_recheck(StageInput("r1", 1, "spec-writer", {}, previous=old)) == old


def test_an_older_spec_still_plans():
    old = {"flow": "lean", "stories": [{"id": "US-1", "as_a": "gym-goer", "i_can": "log", "criteria": [{"given": "a", "when": "b", "then": "c"}]}],
           "nfr": {"regions": ["UK"], "users_at_launch": 5}}  # fmt: skip
    inp = StageInput("r1", 4, "planning-agent", {"stages": {"1": old}})
    assert user_stories(inp)[0]["id"] == "US-1"
    assert nfr_of(inp)["hosting_regions"] == ["UK"]


async def test_the_journeys_step_sees_every_requirement_and_the_must_haves_to_cover():
    g = gw()
    await run_all(acts(g), {**SPEC_BASE, "inputs": spec_inputs()})
    sent = g.sent["req-journeys"][0]
    must = [
        r["id"]
        for a in AREAS["areas"]
        for r in a["requirements"]
        if r["priority"] == "must" and r["release"] == "first"
    ]
    assert must and f"<must_cover>\n{', '.join(must)}" in sent
    assert "Asha's journey uses: R-1" in sent and "Ravi's journey uses: R-4" in sent, (
        "the must-haves, sorted by persona"
    )
    for a in AREAS["areas"]:
        for r in a["requirements"]:
            assert f"{r['id']} [{r['priority']}, {r['release']}" in sent, (
                "each requirement, in short, even in a long doc"
            )


def test_a_must_have_is_left_out_of_the_journeys_only_as_setup_admin_or_background_work():
    goals, areas = GOALS, AREAS
    j = {**JOURNEYS, "journeys": JOURNEYS["journeys"][:1], "not_in_journey": []}
    probs = check_journeys(j, goals, areas)
    assert any(p.startswith("R-4 is a first-release must-have but in no journey") for p in probs)
    assert "Ravi has first-release must-haves but no journey: give each persona's main job a journey." in probs
    # a real setup step may be left out (the words of the requirement decide: next test)
    assert check_journeys(JOURNEYS, goals, areas) == []
    # "a separate flow" is no kind: the agent's answer can't say it (the schema), nor a hand edit (the check)
    bad = {
        **JOURNEYS,
        "not_in_journey": [{"id": "R-1", "kind": "separate flow", "why": "Accepting is a separate flow"}],
    }
    assert any("only setup, admin or background work can be" in p for p in check_journeys(bad, goals, areas))
    with pytest.raises(ValidationError):
        ReqJourneys.model_validate({**bad})


def test_users_in_a_year_must_reach_the_goals_user_number():
    from agent_runtime.stages.lean_steps import goal_users

    g = {
        "id": "G-1",
        "text": "Grow the runner community",
        "measure": "Weekly active users",
        "target": "10,000 in 6 months",
    }
    assert goal_users(g) == 10_000
    assert goal_users({**g, "target": "10k within 6 months"}) == 10_000
    assert goal_users({**g, "measure": "Buddy-initiated runs a week", "target": "2,000 by month 6"}) is None
    assert goal_users({**g, "measure": "Monthly revenue", "target": "$5,000 from paying users"}) is None
    assert goal_users({**g, "measure": "Share of active users who post", "target": "25% in 3 months"}) is None
    n = {**NFR, "users_at_launch": 500, "users_in_a_year": 5000, "concurrent_users": 100, "peak_requests_per_second": 5}
    probs = check_nfr(n, AREAS, {}, {"goals": [g]})
    assert "Users in a year (5,000) is below goal G-1 (10,000: '10,000 in 6 months')" in probs[0]
    assert check_nfr({**n, "users_in_a_year": 25_000}, AREAS, {}, {"goals": [g]}) == []


def test_other_nfrs_are_qualities_not_goals():
    n = {**NFR, "other": ["Usable on a slow 3G connection", "Readings are at most 15 minutes old"]}
    assert check_nfr(n, AREAS, {}) == []
    for goal in [
        "10,000 weekly active users posting at least one run per week within 6 months of launch",
        "2,000 buddy-initiated runs completed per week by month 6",
        "150 marathon events and 5,000 RSVPs",
    ]:
        probs = check_nfr({**NFR, "other": [goal]}, AREAS, {})
        assert any("is a goal, not how well the app works" in p for p in probs), goal


def test_a_left_out_must_have_is_the_kind_its_own_words_say():
    areas = {"areas": [{"name": "Buddies", "requirements": [
        {**REQ, "id": "R-1", "text": "Sign up with a phone number and OTP"},
        {**REQ, "id": "R-2", "text": "Add a runner as a run buddy"},
        {**REQ, "id": "R-3", "text": "Get a reminder the evening before a run"},
    ]}]}  # fmt: skip
    journey = {
        "persona": "Asha",
        "job": "Run with a buddy",
        "steps": ["Finds a runner", "Runs"],
        "uses": ["R-2"],
        "answer": False,
    }
    ok = {"journeys": [journey], "not_in_journey": [{"id": "R-1", "kind": "setup", "why": "Sign-up"},
                                                     {"id": "R-3", "kind": "background", "why": "Sent for them"}]}  # fmt: skip
    assert check_journeys(ok, GOALS, areas) == []
    gamed = {
        "journeys": [{**journey, "uses": ["R-1"]}],
        "not_in_journey": [{"id": "R-2", "kind": "setup", "why": "Setup"}],
    }
    assert any(
        p.startswith("R-2 'Add a runner as a run buddy' isn't setup work") for p in check_journeys(gamed, GOALS, areas)
    )


def test_kind_words_dont_excuse_features_that_only_mention_a_profile_or_notifications():
    from agent_runtime.stages.lean_steps import _KIND_WORDS

    assert not _KIND_WORDS["setup"].search("View a runner's profile and past runs")
    assert not _KIND_WORDS["background"].search("See a feed of notifications about new reports near you")
    assert _KIND_WORDS["setup"].search("Set up my profile with pace and area")
    assert _KIND_WORDS["setup"].search("Change notification settings")
    assert _KIND_WORDS["background"].search("Get a reminder the evening before a run")
    assert _KIND_WORDS["background"].search("Runners receive a push notification when a buddy invites them")


def test_a_year_in_a_goal_isnt_a_number_of_people():
    from agent_runtime.stages.lean_steps import goal_users

    assert goal_users({"measure": "Weekly active users", "target": "500 users by 2026"}) == 500
    assert goal_users({"measure": "Runners signed up", "target": "2k runners by 2027"}) == 2000
