"""Lean Design: the Requirements' personas, journeys and NFRs go in; fast-to-the-answer and the NFR statements come out."""

# ruff: noqa: E501

from agent_runtime.design_checks import (
    check_define_given,
    check_fast_path_review,
    check_meets_nfrs,
    fast_path,
    journey_steps_ok,
)
from agent_runtime.design_doc import document
from agent_runtime.stages.design_steps import lean_given, prd_requirements

REQS_DOC = {
    "kind": "requirements",
    "personas": [{"name": "Jess", "who": "Gym regular", "job": "Keep a streak", "pain": "Forgets", "device": "mobile"}],
    "journeys": [
        {
            "persona": "Jess",
            "job": "See my streak",
            "steps": ["Opens the app", "Sees the streak"],
            "uses": ["R-1"],
            "answer": True,
        },
        {"persona": "Jess", "job": "Log a workout", "steps": ["Taps Log", "Saves"], "uses": ["R-2"], "answer": False},
    ],
    "nfr": {"response_ms_p95": 500, "answer_seconds": 2, "data_sensitivity": "health", "guesses": ["uptime_percent"]},
    "requirements": [
        {"id": "R-1", "priority": "P1", "text": "See the streak"},
        {"id": "R-2", "priority": "P1", "text": "Log"},
    ],
}
PLAN = {
    "screens": [{"id": "home", "title": "Home"}, {"id": "stats", "title": "Stats"}, {"id": "log", "title": "Log"}],
    "flows": [
        {
            "task": "See my streak",
            "steps": [{"step": "Opens", "screen": "home"}, {"step": "Sees it", "screen": "home"}],
        },
        {
            "task": "Log a workout",
            "steps": [
                {"step": "a", "screen": "home"},
                {"step": "b", "screen": "log"},
                {"step": "c", "screen": "log"},
                {"step": "d", "screen": "log"},
            ],
        },
    ],
}


def test_design_takes_the_requirements_personas_journeys_and_nfrs_as_given():
    g = lean_given(REQS_DOC)
    assert [p["name"] for p in g["personas"]] == ["Jess"]
    assert [j["job"] for j in g["journeys"]] == ["See my streak", "Log a workout"]
    assert g["nfr"] == {"response_ms_p95": 500, "answer_seconds": 2, "data_sensitivity": "health"}
    assert lean_given({"sections": {}}) == {}  # a full PRD: Design works it out itself
    assert [r["id"] for r in prd_requirements(REQS_DOC)] == ["R-1", "R-2"]


def test_define_must_keep_the_approved_personas_and_journeys():
    given = lean_given(REQS_DOC)
    d = {"personas": [{"name": "Jess"}], "journeys": [{"task": "See my streak"}, {"task": "Log a workout"}]}
    assert check_define_given(d, given) == []
    d = {"personas": [{"name": "Maya"}], "journeys": [{"task": "Check my streak"}]}
    probs = " ".join(check_define_given(d, given))
    assert "Keep the persona 'Jess'" in probs and "Keep the journey 'See my streak'" in probs


def test_a_journey_over_3_steps_goes_back():
    probs = journey_steps_ok(PLAN, lean_given(REQS_DOC)["journeys"])
    assert probs == [
        "The journey 'Log a workout' takes 4 steps: get it to the job in 3 or fewer (put the answer or the main action on the first screen)."
    ]


def test_fast_path_flags_go_find_screens_and_spinners():
    given = lean_given(REQS_DOC)
    codes = {
        "home": "kit.list(documents.map(d => kit.link(d.title)))",  # a list to go and find
        "log": "kit.loading('Saving...')",
    }
    rows = {r["task"]: r for r in fast_path(PLAN, given["journeys"], codes, given["nfr"])}
    assert rows["See my streak"]["steps"] == 2
    assert "lists things to go and find" in " ".join(rows["See my streak"]["notes"])
    assert any("spinner" in n for n in rows["Log a workout"]["notes"])
    assert any("4 steps" in n for n in rows["Log a workout"]["notes"])
    good = {"home": "kit.stat({label: 'Streak', value: summary.days})", "log": "stream the save state"}
    plan = {**PLAN, "flows": [PLAN["flows"][0], {"task": "Log a workout", "steps": PLAN["flows"][1]["steps"][:2]}]}
    assert all(r["ok"] for r in fast_path(plan, given["journeys"], good, given["nfr"]))


def test_the_critic_must_say_how_fast_each_journey_is():
    journeys = lean_given(REQS_DOC)["journeys"]
    r = {"fast_path": [{"task": "See my streak", "steps_now": 1, "quicker": "", "why": "On Home."}]}
    assert check_fast_path_review(r, journeys) == [
        "Give a fast_path entry for the journey 'Log a workout' (steps now, a quicker path if any, and why)."
    ]


def test_the_handoff_says_how_the_design_meets_each_nfr_that_shows_on_screen():
    nfr = lean_given(REQS_DOC)["nfr"]
    probs = check_meets_nfrs({"meets_nfrs": [{"nfr": "data_sensitivity", "statement": "x" * 12}]}, nfr)
    assert len(probs) == 2 and "response time" in probs[0] and "time to an answer" in probs[1]
    assert check_meets_nfrs({}, {"data_sensitivity": "none"}) == []


def test_the_design_doc_has_the_fast_path_and_the_nfr_statements():
    pack = {
        "quick": True,
        "structure": {"nav": [], "screens": [], "objects": [], "flows": [], "interactions": []},
        "screens": [],
        "contrast": [],
        "targets": {},
        "review": None,
        "handoff": None,
        "trace": [],
        "fast_path": [{"task": "See my streak", "steps": 1, "ok": True, "notes": []}],
        "meets_nfrs": [
            {"nfr": "data_sensitivity", "statement": "Card numbers are masked except the last 4", "screens": ["pay"]}
        ],
    }
    doc = document("Streaks", {"screens": []}, pack)
    assert "## How the design meets the NFRs" in doc and "- Card numbers are masked except the last 4 (pay)" in doc
    assert "| See my streak | 1 | OK |" in doc


def test_the_approved_personas_and_journeys_are_put_back_in_code_where_the_model_reworded_them():
    from agent_runtime.design_checks import align_given, check_define_given

    given = {
        "personas": [{"name": "Arjun"}, {"name": "Neha"}],
        "journeys": [
            {"persona": "Arjun", "job": "Find a partner, invite, run together and post the run"},
            {"persona": "Neha", "job": "Register her race and reach Indian runners directly"},
        ],
    }
    d = {
        "personas": [{"name": "Arjun Mehta"}, {"name": "Neha"}],
        "journeys": [
            {"persona": "Neha", "task": "Register a race so runners can find it"},
            {"persona": "Arjun Mehta", "task": "Find a running partner and run together"},
        ],
    }
    out = align_given(d, given)
    assert check_define_given(out, given) == []
    assert [j["task"] for j in out["journeys"]] == [given["journeys"][1]["job"], given["journeys"][0]["job"]]
    assert d["journeys"][0]["task"] == "Register a race so runners can find it", (
        "the model's answer isn't changed in place"
    )
    assert out["top_tasks"] == [g["job"] for g in given["journeys"]], "the top tasks are the approved jobs"
    # a persona the model left out is carried over from the Requirements
    dropped = align_given({**d, "personas": d["personas"][:1]}, {**given, "personas": [*given["personas"], {
        "name": "Sandeep", "who": "Running coach in Bengaluru", "job": "Find students", "pain": "Word of mouth only",
        "device": "mobile"}]})  # fmt: skip
    assert "Sandeep" in [p["name"] for p in dropped["personas"]]
    # a journey the model left out still goes back to it
    short = {**d, "journeys": d["journeys"][:1]}
    assert any("Find a partner" in p for p in check_define_given(align_given(short, given), given))


def test_define_fills_in_code_what_it_would_otherwise_ask_again():
    from agent_runtime.design_checks import fill_define

    d = {"chosen": "the Buddy-first concept", "concepts": [{"name": "Buddy-first"}, {"name": "Feed-first"}],
         "priorities": [{"id": "R-1", "moscow": "must"}, {"id": "R-99", "moscow": "must"}]}  # fmt: skip
    reqs = [{"id": "R-1", "priority": "P1"}, {"id": "R-2", "priority": "P2"}, {"id": "R-3", "priority": "P4"}]
    out = fill_define(d, reqs, lean=True)
    assert out["chosen"] == "Buddy-first"
    assert out["priorities"] == [{"id": "R-1", "moscow": "must"}, {"id": "R-2", "moscow": "should"},
                                 {"id": "R-3", "moscow": "wont"}]  # fmt: skip
    assert fill_define(d, reqs, lean=False)["priorities"] == d["priorities"], "the full flow's designer decides"


def test_reworded_journeys_are_matched_as_a_whole_not_first_come_first_served():
    from agent_runtime.design_checks import align_given, check_define_given

    given = {"personas": [], "journeys": [{"persona": "Asha", "job": "Book a slot for a health check"},
                                          {"persona": "Priya", "job": "Get a vaccination slot booked"}]}  # fmt: skip
    d = {"personas": [], "journeys": [{"persona": "X", "task": "Book a slot for a vaccination"},
                                      {"persona": "Y", "task": "Book a slot for a checkup"}]}  # fmt: skip
    out = align_given(d, given)
    assert [j["task"] for j in out["journeys"]] == ["Get a vaccination slot booked", "Book a slot for a health check"]
    assert check_define_given(out, given) == []
