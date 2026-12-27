"""The MRD runs as template steps: each section is written, checked in code, and redone with its problems."""

import copy
import json

from mrd_fixture import SECTIONS
from test_activities import Gw, Web, acts, run

from agent_runtime.activities import StepInput
from agent_runtime.mrd_sections import check_section, load_template, write_order
from agent_runtime.stages import StageInput

IDS = {"S1", "S2"}


def test_template_has_every_section_and_writes_the_summary_last():
    t = load_template("mrd")
    keys = [s["key"] for s in t["sections"]]
    assert len(keys) == 15 and set(keys) == set(SECTIONS)
    assert [s["key"] for s in write_order(t)].count("market_entry") == 0, "only for runs with new markets"
    assert write_order(t)[-1]["key"] == "summary"
    assert all(s["must"] and s["example"] for s in t["sections"])


def test_every_fixture_section_passes():
    done = {}
    for s in write_order(load_template("mrd")):
        out, probs = check_section(s["key"], copy.deepcopy(SECTIONS[s["key"]]), done, IDS)
        assert probs == [], (s["key"], probs)
        done[s["key"]] = out


def test_a_skipped_field_comes_back_as_a_precise_problem():
    seg = copy.deepcopy(SECTIONS["segments"])
    del seg["segments"][0]["b2b"]
    _, probs = check_section("segments", seg, {}, IDS)
    assert any("is B2B: add b2b with firmographics" in p for p in probs)

    thin = copy.deepcopy(SECTIONS["competitors"])
    thin["competitors"] = thin["competitors"][:1]
    _, probs = check_section("competitors", thin, {}, IDS)
    assert any("at least 3" in p for p in probs)


def test_b2b_segments_need_buyer_and_user_personas():
    done = {"segments": SECTIONS["segments"]}
    only_buyer = copy.deepcopy(SECTIONS["personas"])
    only_buyer["personas"] = [p for p in only_buyer["personas"] if p["type"] != "user"]
    _, probs = check_section("personas", only_buyer, done, IDS)
    assert any("add both the buyer and the user" in p for p in probs)

    wrong = copy.deepcopy(SECTIONS["personas"])
    wrong["personas"][2]["segment"] = "Bakeries"
    _, probs = check_section("personas", wrong, done, IDS)
    assert any("isn't one of the segments" in p for p in probs)
    assert any("Add a persona for the segment 'Cafes'" in p for p in probs)


def test_researched_sections_must_cite_when_there_are_sources():
    uncited = copy.deepcopy(SECTIONS["why_now"])
    uncited["points"][0]["sources"] = []
    _, probs = check_section("why_now", uncited, {}, IDS)
    assert probs and "Cite the web sources" in probs[0]
    out, probs = check_section("why_now", uncited, {}, set())
    assert probs == [] and out, "without web research, nothing can be cited"


def test_regulation_needs_rules_or_a_reason():
    none = {"relevant": False, "items": [], "not_relevant_why": ""}
    _, probs = check_section("regulation", none, {}, set())
    assert any("say in not_relevant_why" in p for p in probs)
    none["not_relevant_why"] = "An internal tool with no personal or financial data."
    assert check_section("regulation", none, {}, set())[1] == []


def test_differentiation_names_the_competitors_it_beats():
    done = {"competitors": SECTIONS["competitors"]}
    bad = copy.deepcopy(SECTIONS["differentiation"])
    bad["points"][0]["beats"] = ["Someone else"]
    _, probs = check_section("differentiation", bad, done, IDS)
    assert any("must name at least one of the competitors" in p for p in probs)


async def test_section_step_returns_problems_then_passes_on_the_redo():
    def reply(content):
        if "<problems>" in content:
            return SECTIONS["risks"]
        return {"risks": SECTIONS["risks"]["risks"][:1]}

    gw = Gw({"mrd-section-writer": reply})
    a = acts(gw, Web())
    base = dict(run_id="r1", stage=0, agent="research-agent", template="mrd", inputs={"brief": "Receipts"})
    ctx = {"brief": "Receipts", "sources": [], "web_research": False}
    first = await run(a.stage_section, StepInput(**base, key="risks", context=ctx, done={}))
    assert first["ok"] is False and any("at least 3" in p for p in first["problems"])
    second = await run(
        a.stage_section, StepInput(**base, key="risks", context=ctx, done={}, problems=first["problems"])
    )
    assert second["ok"] is True and len(second["output"]["risks"]) == 3
    assert "at least 3" in gw.sent["mrd-section-writer"][1], "the redo is told what was wrong"


async def test_prepare_and_finish_steps():
    gw = Gw()
    a = acts(gw, Web())
    base = dict(run_id="r1", stage=0, agent="research-agent", template="mrd", inputs={"brief": "Receipts"})
    prep = await run(a.stage_prepare, StepInput(**base))
    assert [s["key"] for s in prep["sections"]][-1] == "summary" and len(prep["sections"]) == 14
    assert [s["id"] for s in prep["context"]["sources"]] == ["S1", "S2"]
    assert "rules and regulations" in gw.sent["research-planner"][0], "research covers every section"
    res = await run(a.stage_finish, StepInput(**base, context=prep["context"], done=copy.deepcopy(SECTIONS)))
    assert res["output"]["template"] == {"id": "mrd", "version": 2}
    assert "prd-writer" not in gw.sent
    json.dumps(res)


async def test_finish_refuses_a_missing_section():
    import pytest
    from temporalio.exceptions import ApplicationError

    a = acts()
    base = dict(run_id="r1", stage=0, agent="research-agent", template="mrd", inputs={"brief": "Receipts"})
    done = {k: v for k, v in copy.deepcopy(SECTIONS).items() if k != "personas"}
    with pytest.raises(ApplicationError, match="missing sections: Personas"):
        await run(a.stage_finish, StepInput(**base, context={"sources": []}, done=done))


async def test_a_change_pointed_at_personas_keeps_the_other_sections_and_sources():
    gw = Gw()
    a = acts(gw, Web())
    prev = {"mrd": copy.deepcopy(SECTIONS), "sources": [{"id": "S1", "title": "t", "url": "u", "excerpt": "e"}],
            "queries": ["q"], "web_research": True}  # fmt: skip
    req = {"type": "change", "user": "priya", "text": "Add an over-60s persona", "parts": ["personas"]}
    base = dict(run_id="r1", stage=0, agent="research-agent", template="mrd", inputs={"brief": "Receipts"})
    prep = await run(a.stage_prepare, StepInput(**base, previous=prev, requests=[req]))
    assert set(prep["keep"]) == set(SECTIONS) - {"personas", "summary"}
    assert [s["id"] for s in prep["context"]["sources"]] == ["S1"], "the same sources, no new research"
    assert "research-planner" not in gw.sent


def _sit_inp(scope: dict, product: dict) -> StageInput:
    return StageInput("r1", 0, "research-agent", {"brief": "x", "scope": scope, "product": product})


def test_the_intake_works_out_what_research_the_run_needs():
    from agent_runtime.stages.mrd import mrd_situation, situation_text

    sit = mrd_situation(
        _sit_inp(
            {"kind": "initiative", "markets": ["UK", "India"]},
            {
                "name": "Fitpal",
                "kind": "existing",
                "markets": ["UK"],
                "personas": [{"name": "Sam", "segment": "Gym-goers"}],
            },
        )
    )
    assert sit == {
        "whole_product": False,
        "known_markets": ["UK"],
        "markets": ["India"],
        "known_personas": [{"name": "Sam", "segment": "Gym-goers"}],
    }
    text = situation_text(sit)
    assert "size the reach of what's new" in text and "market entry for each, by exact name): India" in text
    assert "Sam (Gym-goers)" in text
    assert [s["key"] for s in write_order(load_template("mrd"), sit)].count("market_entry") == 1
    assert mrd_situation(_sit_inp({"kind": "product"}, {}))["whole_product"]


def test_every_new_market_has_an_entry_and_reused_personas_exist():
    sit = {"markets": ["India", "Brazil"], "known_personas": [{"name": "Dev", "segment": "Gym-goers"}]}
    _, probs = check_section("market_entry", copy.deepcopy(SECTIONS["market_entry"]), {}, IDS, sit)
    assert probs == ["Add the entry for the market 'Brazil' (use its exact name)."]
    personas = copy.deepcopy(SECTIONS["personas"])
    personas["personas"][0]["reused"] = True
    _, probs = check_section("personas", personas, {}, IDS, sit)
    assert any("marked reused but isn't one of the product's personas (Dev)" in p for p in probs)
