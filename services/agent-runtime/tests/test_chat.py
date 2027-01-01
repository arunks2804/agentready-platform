"""The chat: the model proposes, code decides what a reply may do on the page and in the mode."""

import json

from prd_fixture import PRD_SECTIONS
from temporalio.testing import ActivityEnvironment
from test_activities import Gw, acts
from test_design_lint import reference
from test_design_stage import LOOK, design, run, stage_input

from agent_runtime.activities import TaskInput
from agent_runtime.chat import design_route, stage_parts, tidy

PRD_OUT = {"sections": PRD_SECTIONS}
SCREENS = [{"title": "Receipts", "job": "See receipts"}, {"title": "Receipt settings", "job": "Set them up"}]
DESIGN_OUT = {"prototype": {**reference(), "screens": SCREENS}}
STAGES = {"1": PRD_OUT, "2": DESIGN_OUT}


def page(stage=2):
    return {"kind": "stage", "stage": stage}


def inp(message="x", mode="auto", stage=2, **over):
    return {"page": page(stage), "mode": mode, "message": message, "stages": STAGES, "look": LOOK, **over}


async def chat(gw, body):
    return await ActivityEnvironment().run(acts(gw).agent_task, TaskInput("chat.reply", body))


async def test_a_question_is_answered_from_the_stages():
    gw = Gw({"stage-chat": {"kind": "answer", "answer": "Two screens: Receipts and Receipt settings."}})
    out = await chat(gw, inp("Which screens are there?"))
    assert out["output"]["kind"] == "answer" and out["output"]["changes"] == []
    sent = gw.sent["stage-chat"][0]
    assert "<stage_1_prd>" in sent and "<stage_2_design>" in sent and "Receipt settings" in sent
    assert "<message>\nWhich screens are there?\n</message>" in sent
    assert '"Design":["Receipts","Receipt settings"]' in sent, "the parts a change may name"


async def test_a_new_requirement_becomes_a_plan_that_starts_at_the_prd():
    reply = {
        "kind": "change",
        "answer": "This adds a requirement, so it starts at the PRD; Design then updates.",
        "changes": [
            {"stage": 2, "parts": ["Receipt settings"], "summary": "Add an SMS toggle", "request": "Add SMS."},
            {
                "stage": 1,
                "parts": ["requirements", "made-up"],
                "summary": "Add FR-10: SMS receipts",
                "request": "FR-10",
            },
        ],
    }
    out = tidy(reply, inp("Send receipts by SMS too"))
    assert [c["stage"] for c in out["changes"]] == [1, 2], "earliest stage first"
    assert out["changes"][0]["parts"] == ["requirements"], "parts the stage doesn't have are dropped"
    assert out["plan"] is True and out["goto"] == 1, "it takes you to the PRD"
    assert out["design"]["route"] == "none"


def test_ask_mode_never_changes_anything():
    reply = {"kind": "change", "answer": "I can add it.", "changes": [{"stage": 2, "summary": "Round the buttons",
                                                                       "request": "Round them."}]}  # fmt: skip
    out = tidy(reply, inp("round the buttons", mode="ask"))
    assert out["kind"] == "answer" and out["changes"] == []
    assert "Round the buttons" in out["answer"] and "Switch to Auto" in out["answer"]


def test_pointed_at_parts_are_used_when_the_model_names_none():
    reply = {"kind": "change", "answer": "ok", "changes": [{"stage": 1, "summary": "Make FR-02 a P2", "request": "P2"}]}
    out = tidy(reply, inp("make it a P2", stage=1, pointed_at=["FR-02"]))
    assert out["changes"][0]["parts"] == ["FR-02"] and out["goto"] is None and out["plan"] is False


def test_a_stage_without_output_cant_be_changed():
    reply = {"kind": "change", "answer": "ok", "changes": [{"stage": 0, "summary": "Add a segment", "request": "x"}]}
    out = tidy(reply, inp("add over-60s"))
    assert out["kind"] == "answer" and out["changes"] == []


def test_code_decides_where_a_design_change_goes():
    one = design_route({"touches": "component", "styles": {"button": {"shape": "pill"}}, "what": "round buttons"}, LOOK)
    assert one["route"] == "deviation" and one["styles"] == {"button": {"shape": "pill"}}
    every = design_route({"styles": {"button": {"shape": "pill"}}, "everywhere": True}, LOOK)
    assert every["route"] == "design_system"
    brand = design_route({"touches": "none", "brand": {"primary": "#ff0000"}}, LOOK)
    assert brand["route"] == "design_system" and brand["touches"] == "brand", "code, not the model, sees the brand"
    same = design_route({"touches": "component", "styles": {"table": {"density": "compact"}}}, LOOK)
    assert same["route"] == "none", "the look already has it"
    assert design_route({"brand": {"primary": "#ff0000"}}, {})["route"] == "none", (
        "no design system, nothing to deviate from"
    )
    bad = design_route({"styles": {"button": {"shape": "triangle"}}, "brand": {"nonsense": "x"}}, LOOK)
    assert bad["route"] == "none", "only real options and brand settings count"


def test_a_new_feature_suggests_a_prefilled_run():
    reply = {"kind": "new_run", "answer": "Better as its own run.", "new_run": {"kind": "feature", "start": "brief"}}
    out = tidy(reply, inp("Add loyalty points for repeat buyers"))
    assert out["new_run"]["title"] == "Add loyalty points for repeat buyers"
    assert out["new_run"]["idea"] == "Add loyalty points for repeat buyers"
    p = tidy({"kind": "change", "answer": "ok", "changes": [{"stage": 1, "summary": "s", "request": "r"}]},
             {"page": {"kind": "product"}, "message": "x", "stages": {}})  # fmt: skip
    assert p["kind"] == "answer" and "start a new run" in p["answer"], "outside a run nothing is changed"


def test_parts_of_each_stage():
    assert "requirements" in stage_parts(1, PRD_OUT) and "FR-01" in stage_parts(1, PRD_OUT)
    assert stage_parts(2, DESIGN_OUT) == ["Receipts", "Receipt settings"]
    assert stage_parts(0, {}) == []


async def test_an_approved_deviation_changes_only_this_runs_design():
    dev = {"what": "pill buttons", "reason": "older users", "styles": {"button": {"shape": "pill"}, "x": {"a": "b"}}}
    gw = Gw({"ux-designer": design()})
    out = await run(gw, stage_input(requests=[{"type": "change", "text": "round buttons", "deviation": dev,
                                               "user": "priya"}]))  # fmt: skip
    o = out["output"]
    assert o["prototype"]["component_styles"]["button"] == {"shape": "pill"}
    assert o["prototype"]["component_styles"]["table"] == {"density": "compact"}, "the rest of the look stays"
    assert o["deviations"][0]["what"] == "pill buttons" and o["deviations"][0]["by"] == "priya"
    assert any("Approved deviation: pill buttons" in p for p in o["lint"]["passed"])
    assert "1 approved deviation" in out["summary"]
    assert "<approved_deviations>" in gw.sent["ux-designer"][0]
    # The next version keeps it.
    again = await run(Gw({"ux-designer": design()}), stage_input(previous=o))
    assert again["output"]["prototype"]["component_styles"]["button"] == {"shape": "pill"}
    assert json.dumps(again["output"]["deviations"]).count("pill buttons") == 1


def test_a_change_run_points_at_the_features_run():
    from agent_runtime.chat import feature_run

    features = [{"id": "r1", "title": "Branded payment receipts"}, {"id": "r2", "title": "Refunds"}]
    assert feature_run("branded payment receipts", features) == "r1"
    assert feature_run("receipts", features) == "r1"
    assert feature_run("payouts", features) == ""
    assert feature_run("", features) == ""


async def test_the_general_chat_knows_what_exists_but_changes_nothing():
    gw = Gw(
        {
            "stage-chat": {
                "kind": "change",
                "answer": "Done.",
                "changes": [{"stage": 1, "summary": "Add SMS", "request": "Add SMS receipts"}],
            }
        }
    )
    body = {
        "page": {"kind": "general"},
        "mode": "auto",
        "message": "What's waiting for me?",
        "runs": [{"id": "r1", "title": "Receipts", "status": "awaiting_approval", "current_stage": 1}],
        "design_systems": [{"id": "nova-merchant", "name": "Nova Merchant"}],
    }
    out = await chat(gw, body)
    sent = gw.sent["stage-chat"][0]
    assert "<runs>" in sent and "Receipts" in sent and "<design_systems>" in sent
    assert out["output"]["kind"] == "answer" and out["output"]["changes"] == [], "changes are made in a run"


async def test_a_design_systems_own_page_sends_it():
    gw = Gw({"stage-chat": {"kind": "answer", "answer": "Teal, from the brand."}})
    body = {"page": {"kind": "design_system", "id": "nova-merchant"}, "mode": "auto", "message": "Why teal?"}
    await chat(gw, {**body, "design_system": {"id": "nova-merchant", "name": "Nova Merchant"}})
    assert '"name":"Nova Merchant"' in gw.sent["stage-chat"][0]


LEAN_STAGES = {
    "1": {"flow": "lean", "prd": "# Spec", "stories": [{"id": "US-1"}, {"id": "US-2"}]},
    "3": {"flow": "lean", "doc": "# How it's built: one service, Kafka for events"},
    "4": {
        "flow": "lean",
        "milestones": [{"id": "M-1", "title": "Logging"}],
        "stories": [{"id": "S-1", "title": "Log"}],
    },
}
STORIES = [{"id": "S-1", "state": "merged"}, {"id": "S-2", "state": "building"}]


def lean_inp(stage=8, story="S-2", **over):
    return {
        "page": {"kind": "stage", "stage": stage, "story": story},
        "mode": "auto",
        "message": "x",
        "stages": LEAN_STAGES,
        "run": {"flow": "lean"},
        "stories": STORIES,
        "story": {"id": story, "stages": {"8": {"files": ["src/a.js"]}}},
        **over,
    }


def change(stage, story="", parts=(), summary="Rename the field"):
    return {"stage": stage, "story": story, "parts": list(parts), "summary": summary, "request": summary}


def test_a_change_to_this_code_is_for_the_story_the_person_is_on():
    out = tidy({"kind": "change", "answer": "ok", "changes": [change(8)]}, lean_inp())
    assert out["changes"] == [
        {
            "stage": 8,
            "story": "S-2",
            "name": "Code · S-2",
            "parts": [],
            "summary": "Rename the field",
            "request": "Rename the field",
        }
    ]
    assert out["goto"] is None


def test_the_chat_only_changes_stories_the_run_has_and_never_the_repository():
    reply = {
        "kind": "change",
        "answer": "ok",
        "changes": [change(8, "S-9"), change(5, summary="Use another repository")],
    }
    out = tidy(reply, lean_inp())
    assert out["changes"] == [] and out["kind"] == "answer"


def test_a_tech_plan_change_from_a_story_starts_at_the_architecture():
    reply = {
        "kind": "change",
        "answer": "ok",
        "changes": [change(3, parts=["shape"], summary="Use NATS instead of Kafka")],
    }
    out = tidy(reply, lean_inp())
    assert out["changes"][0]["name"] == "Architecture" and out["changes"][0]["parts"] == ["shape"]
    assert out["goto"] == 3, "the change starts on another page"


def test_a_lean_spec_redoes_the_step_a_user_story_is_in():
    assert stage_parts(1, LEAN_STAGES["1"]) == ["goals", "stories", "nfr", "scope", "US-1", "US-2"]
    reply = {"kind": "change", "answer": "ok", "changes": [change(1, parts=["US-2"])]}
    out = tidy(reply, lean_inp(stage=1, story=""))
    assert out["changes"][0]["parts"] == ["stories"] and out["changes"][0]["name"] == "Requirements"


def test_the_requirements_doc_redoes_the_step_a_requirement_is_in():
    doc = {"flow": "lean", "kind": "requirements", "requirements": [{"id": "R-1"}, {"id": "R-2"}]}
    assert stage_parts(1, doc) == ["goals", "areas", "journeys", "nfr", "scope", "R-1", "R-2"]
    inp = lean_inp(stage=1, story="")
    inp["stages"]["1"] = doc
    out = tidy({"kind": "change", "answer": "ok", "changes": [change(1, parts=["R-2", "nfr"])]}, inp)
    assert out["changes"][0]["parts"] == ["areas", "nfr"]


async def test_the_chat_on_a_story_reads_its_code_the_plan_and_every_story():
    gw = Gw({"stage-chat": {"kind": "answer", "answer": "S-1 is merged."}})
    await chat(gw, lean_inp())
    sent = gw.sent["stage-chat"][0]
    for tag in ("<stage_names>", "<stage_3_architecture>", "<stage_4_tech_plan>", "<stories>", "<story>"):
        assert tag in sent
    assert "src/a.js" in sent and "Kafka" in sent
