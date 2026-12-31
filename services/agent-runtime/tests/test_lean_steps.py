"""The lean flow's Idea and Spec, step by step: each step checked in code, problems sent back, then assembled."""

# ruff: noqa: E501  (fixtures read better on one line)

import json

from temporalio.testing import ActivityEnvironment
from test_activities import Gw, acts

from agent_runtime.activities import StepInput
from agent_runtime.stages.design_steps import prd_requirements
from agent_runtime.stages.lean_steps import check_brief, check_goals, check_nfr, check_stories

BRIEF = {
    "title": "Workout streaks",
    "problem": "Gym-goers lose motivation after a few weeks because nothing shows their progress.",
    "who": "People who train at a gym 2 to 4 times a week",
    "why_now": "Most new gym members drop off by March.",
    "alternatives": ["Notes app", "Nothing"],
    "success": "500 people log 8 workouts in their first month",
    "riskiest_assumption": "People will log on their phone between sets.",
    "guesses": ["why_now"],
}
GOALS = {
    "users": [{"name": "Regular gym-goer", "need": "See progress and get nudged back"}],
    "goals": [
        {
            "id": "G-1",
            "text": "New users build a habit",
            "measure": "Users with 8+ workouts in month one",
            "target": "40% of sign-ups",
        },
        {"id": "G-2", "text": "Logging is quick", "measure": "Median time to log", "target": "under 20 seconds"},
    ],
}
STORY = {"epic": None, "as_a": "gym-goer", "so_that": "I keep my habit going", "priority": "must",
         "criteria": [{"given": "I trained today", "when": "I log it", "then": "it is saved"}]}  # fmt: skip
STORIES = {
    "epics": [],
    "stories": [
        {**STORY, "id": "US-1", "i_can": "log a workout in a few taps", "goals": ["G-2"]},
        {**STORY, "id": "US-2", "i_can": "see my current streak", "goals": ["G-1"], "priority": "should"},
    ],
}
NFR = {"users_at_launch": 500, "users_in_a_year": 5000, "peak_requests_per_second": 5, "data_sensitivity": "health",
       "uptime_percent": 99, "regions": ["UK"], "other": [], "guesses": ["users_at_launch", "uptime_percent"]}  # fmt: skip
SCOPE = {
    "out_of_scope": ["Social sharing", "Coaching plans"],
    "open_questions": ["Does a rest day break a streak?"],
    "risks": [],
}

BRIEF_BASE = {"run_id": "r1", "stage": 0, "agent": "brief-writer", "template": "brief"}
SPEC_BASE = {"run_id": "r1", "stage": 1, "agent": "spec-writer", "template": "spec"}


def gw(**more):
    return Gw(
        {
            "brief-writer": BRIEF,
            "spec-goals": GOALS,
            "spec-stories": STORIES,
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


async def test_the_idea_becomes_a_one_page_brief_with_guesses_marked():
    g = gw()
    fin, order = await run_all(
        acts(g), {**BRIEF_BASE, "inputs": {"title": "Streaks", "brief": "An app for gym streaks", "start_from": "idea"}}
    )
    assert order == ["brief"]
    out = fin["output"]
    assert out["title"] == "Workout streaks" and "**Why now.** _(guess)_" in out["brief"]
    assert out["slides"].count("---") == 3
    assert fin["summary"] == "One-page brief: Workout streaks, 1 guessed field"
    assert "<idea>\nAn app for gym streaks\n</idea>" in g.sent["brief-writer"][0]


async def test_a_brief_without_a_number_in_its_success_measure_goes_back():
    replies = iter([{**BRIEF, "success": "Lots of people love it"}, BRIEF])
    g = gw(**{"brief-writer": lambda _: next(replies)})
    fin, _ = await run_all(acts(g), {**BRIEF_BASE, "inputs": {"brief": "An app for gym streaks"}})
    assert fin["output"]["title"] == "Workout streaks"
    assert "The success measure needs a number" in g.sent["brief-writer"][1]


async def test_the_spec_is_written_from_the_approved_brief_step_by_step():
    g = gw()
    inputs = {"title": "Streaks", "brief": "gym streaks", "start_from": "idea",
              "stages": {"0": json.dumps({"title": "Workout streaks", "brief": "# Workout streaks\n\nThe brief."})}}  # fmt: skip
    fin, order = await run_all(acts(g), {**SPEC_BASE, "inputs": inputs})
    assert order == ["goals", "stories", "nfr", "scope"]
    out = fin["output"]
    assert "<brief>\n# Workout streaks" in g.sent["spec-goals"][0]
    assert '"G-1"' in g.sent["spec-stories"][0], "later steps see what's written"
    assert "## User stories" in out["prd"] and "Given I trained today, when I log it, then it is saved." in out["prd"]
    assert "Users at launch: 500 _(default, change it if wrong)_" in out["prd"]
    assert fin["summary"] == "One-page spec: 2 goals, 2 user stories (1 must), 2 NFR defaults to check"
    # Design and Architecture read the spec like a PRD's requirements.
    assert prd_requirements(out) == [
        {"id": "US-1", "priority": "P1", "text": "As gym-goer, I can log a workout in a few taps"},
        {"id": "US-2", "priority": "P2", "text": "As gym-goer, I can see my current streak"},
    ]


async def test_stories_must_serve_every_goal_and_name_real_ones():
    replies = iter([{"epics": [], "stories": [{**STORIES["stories"][0], "goals": ["G-9"]}]}, STORIES])
    g = gw(**{"spec-stories": lambda _: next(replies)})
    _, order = await run_all(acts(g), {**SPEC_BASE, "inputs": {"brief": "gym streaks", "start_from": "brief"}})
    assert order == ["goals", "stories", "nfr", "scope"]
    sent = g.sent["spec-stories"][1]
    assert "US-1 serves G-9, which aren't goals" in sent and "No user story serves G-1, G-2" in sent


def test_spec_checks():
    assert check_brief(BRIEF) == []
    assert check_goals(GOALS) == []
    bad = {**GOALS, "goals": [{**GOALS["goals"][0], "target": "more engagement"}]}
    assert "G-1 needs a number in its target" in check_goals(bad)[0]
    assert check_stories(STORIES, GOALS) == []
    no_must = {"epics": [], "stories": [{**s, "priority": "could"} for s in STORIES["stories"]]}
    assert any("must-have" in p for p in check_stories(no_must, GOALS))
    many = {"epics": [], "stories": [{**STORIES["stories"][0], "id": f"US-{i}"} for i in range(1, 10)]}
    assert any("group them in epics" in p for p in check_stories(many, None))
    assert check_nfr(NFR) == []
    assert any("lower than users at launch" in p for p in check_nfr({**NFR, "users_in_a_year": 10}))


async def test_a_pasted_prd_is_turned_into_a_spec():
    g = gw()
    await run_all(
        acts(g), {**SPEC_BASE, "inputs": {"prd": "# Receipts PRD\n\nMerchants need receipts.", "start_from": "prd"}}
    )
    assert "<prd>\n# Receipts PRD" in g.sent["spec-goals"][0]


async def test_a_change_to_one_spec_step_keeps_the_others():
    g = gw()
    prev = {"steps": {"goals": GOALS, "stories": STORIES, "nfr": NFR, "scope": SCOPE}}
    base = {**SPEC_BASE, "inputs": {"brief": "gym streaks"}, "previous": json.dumps(prev),
            "requests": json.dumps([{"type": "change", "text": "Expect 50,000 users", "parts": ["nfr"], "user": "priya"}])}  # fmt: skip
    _, order = await run_all(acts(g), base)
    assert order == ["nfr"]
    assert "Expect 50,000 users" in g.sent["spec-nfr"][0]
