"""The PRD runs as template steps: each section is written, checked in code (against the MRD and the sections before
it), and redone with its problems; then it is reviewed and its product readiness scored."""

import copy
import json

from mrd_fixture import SECTIONS as MRD
from prd_fixture import PRD_SECTIONS
from test_activities import REVIEW, Gw, PreflightInput, RunStageInput, acts, run

from agent_runtime.activities import StepInput
from agent_runtime.prd_sections import (
    check_section,
    load_prd_template,
    prd_markdown,
    prd_write_order,
    readiness,
    vague,
)
from agent_runtime.stages import StageInput
from agent_runtime.stages.design import approved_prd

IDS = {"S1", "S2"}
MRD_OUT = {
    "mrd": MRD,
    "sources": [{"id": "S1", "title": "A", "url": "https://a"}, {"id": "S2", "title": "B", "url": "https://b"}],
}


def done_before(key: str) -> dict:
    out = {}
    for s in prd_write_order():
        if s["key"] == key:
            return out
        out[s["key"]] = copy.deepcopy(PRD_SECTIONS[s["key"]])
    return out


def probs(key: str, sec: dict) -> list[str]:
    return check_section(key, sec, done_before(key), MRD, IDS)[1]


def test_template_has_every_section_in_order():
    keys = [s["key"] for s in load_prd_template()["sections"]]
    assert keys[:3] == ["problem", "solution", "goals"] and len(keys) == 14
    assert keys.index("journey") < keys.index("requirements")
    assert prd_write_order()[-1]["key"] == "summary"
    assert all(s["must"] and s["example"] for s in load_prd_template()["sections"])


def test_every_fixture_section_passes_and_unknown_citations_are_dropped():
    done = {}
    for s in prd_write_order():
        out, p = check_section(s["key"], copy.deepcopy(PRD_SECTIONS[s["key"]]), done, MRD, IDS)
        assert p == [], (s["key"], p)
        done[s["key"]] = out
    assert done["problem"]["evidence"][1]["sources"] == ["S2"]


def test_every_mrd_persona_must_be_in_users():
    u = copy.deepcopy(PRD_SECTIONS["users"])
    u["personas"] = u["personas"][:2]
    assert any("persona 'Ali'" in p for p in probs("users", u))


def test_requirements_trace_to_capabilities_and_are_testable():
    r = copy.deepcopy(PRD_SECTIONS["requirements"])
    r["items"] = [x for x in r["items"] if x["capability"] == "C1"]
    r["items"].append({**r["items"][0], "id": "FR-09", "capability": "C7"})
    r["items"][0]["acceptance"] = ["Receipts arrive fast"]
    p = probs("requirements", r)
    assert any("Capability C2 (Find receipts) has no requirement" in x for x in p)
    assert any("FR-09 names capability C7" in x for x in p)
    assert any("'fast' isn't testable" in x for x in p)
    assert vague("Arrives fast, within 60 seconds") is None, "a number makes it testable"


def test_goals_analytics_compliance_and_nfr_checks():
    g = copy.deepcopy(PRD_SECTIONS["goals"])
    g["goals"][0]["target"] = "Much lower"
    assert any("must be a number" in x for x in probs("goals", g))

    a = copy.deepcopy(PRD_SECTIONS["analytics"])
    a["events"] = a["events"][:1] + [{**a["events"][0], "name": "other_event", "measures_goal": "Something else"}]
    assert any("measures the goal 'Adoption'" in x for x in probs("analytics", a))

    c = copy.deepcopy(PRD_SECTIONS["compliance"])
    c["items"][0]["rule"] = "PCI DSS"
    c["items"][0]["requirement_ids"] = ["FR-77"]
    p = probs("compliance", c)
    assert any("MRD's rule 'UK GDPR'" in x for x in p) and any("FR-77" in x for x in p)

    n = copy.deepcopy(PRD_SECTIONS["nfr"])
    n["items"] = [i for i in n["items"] if i["category"] != "privacy"]
    assert any("missing: privacy" in x for x in probs("nfr", n))
    # The MRD fixture plans an entry for India: the PRD's localisation must cover it.
    n = copy.deepcopy(PRD_SECTIONS["nfr"])
    assert not any("MRD's market" in x for x in probs("nfr", n))
    for i in n["items"]:
        if i["category"] == "localisation":
            i["requirement"] = "Receipts in English"
    assert any("cover the MRD's market 'India'" in x for x in probs("nfr", n))


def test_readiness_verdicts():
    secs = copy.deepcopy(PRD_SECTIONS)
    ok = readiness(secs, MRD, {"questions": []})
    assert ok["verdict"] == "ready" and ok["score"] == 100 and ok["assumptions"] == 1
    assert readiness(secs, MRD, REVIEW)["verdict"] == "gaps_first", "a blocking review question"
    secs["analytics"]["events"] = secs["analytics"]["events"][:1]
    gaps = readiness(secs, MRD, {"questions": []})
    assert gaps["verdict"] == "proceed_with_gaps" and gaps["score"] < 100


def test_a_persons_edits_reach_later_stages():
    edited = copy.deepcopy(PRD_SECTIONS)
    edited["requirements"]["items"][0]["text"] = "The system shall email a receipt and a text message."
    out = {"title": "Receipts", "sections": edited, "prd": "# stale markdown"}
    md = prd_markdown(out)
    assert md.startswith("# PRD: Receipts") and "and a text message" in md
    inp = StageInput("r1", 2, "ux-designer", {"stages": {"1": out}})
    assert "and a text message" in approved_prd(inp)


async def test_steps_from_the_mrd():
    gw = Gw()
    a = acts(gw)
    base = dict(
        run_id="r1",
        stage=1,
        agent="prd-reviewer",
        template="prd",
        inputs={"title": "Receipts", "brief": "Receipts", "stages": {"0": MRD_OUT}},
    )
    prep = await run(a.stage_prepare, StepInput(**base))
    assert prep["keep"] == {} and len(prep["sections"]) == 14 and prep["call"] is None
    sec = await run(a.stage_section, StepInput(**base, key="users", context=prep["context"], done=done_before("users")))
    assert sec["ok"] is True
    sent = gw.sent["prd-section-writer"][0]
    assert "<mrd>" in sent and "Independent shops" in sent and "S1: A (https://a)" in sent
    res = await run(a.stage_finish, StepInput(**base, context=prep["context"], done=copy.deepcopy(PRD_SECTIONS)))
    o = res["output"]
    assert o["from"] == "mrd" and o["readiness"]["verdict"] == "gaps_first"
    assert "stories, epics" in gw.sent["prd-reviewer"][0]
    json.dumps(res)


async def test_a_change_request_rewrites_every_section():
    gw = Gw()
    prev = {"sections": PRD_SECTIONS, "review": REVIEW, "title": "Receipts"}
    inp = StepInput(
        run_id="r1",
        stage=1,
        agent="prd-reviewer",
        template="prd",
        inputs={"stages": {"0": MRD_OUT}},
        previous=prev,
        requests=[{"type": "change", "user": "priya", "text": "Add SMS receipts"}],
    )
    prep = await run(acts(gw).stage_prepare, inp)
    assert prep["keep"] == {} and "Add SMS receipts" in prep["context"]["requests"]


async def test_preflight_passes_when_the_prd_will_be_written_from_the_mrd():
    rep = await run(acts().preflight, PreflightInput("r1", 1, "prd-reviewer", {"prd": "", "stages": {"0": MRD_OUT}}))
    assert next(i for i in rep["items"] if i["id"] == "prd.present")["status"] == "pass"


# ---------- what the run is: straight from the idea, and the company goal ----------

GOAL = "Merchants trust us with their money"


def test_goals_must_name_the_company_goal_exactly():
    sec = copy.deepcopy(PRD_SECTIONS["goals"])
    p = check_section("goals", sec, done_before("goals"), MRD, IDS, goals=[GOAL])[1]
    assert any(GOAL in x for x in p), "no company goal named"
    sec["company_goal"] = "merchants trust us with their money"
    assert check_section("goals", sec, done_before("goals"), MRD, IDS, goals=[GOAL])[1] == []
    sec["company_goal"] = "Make money"
    p = check_section("goals", sec, done_before("goals"), MRD, IDS, goals=[GOAL, "Cut run cost"])[1]
    assert p and "'Cut run cost'" in p[0], "with options, it lists them"
    assert check_section("goals", copy.deepcopy(PRD_SECTIONS["goals"]), done_before("goals"), MRD, IDS)[1] == []


def test_from_an_idea_the_users_are_assumptions():
    sec = copy.deepcopy(PRD_SECTIONS["users"])
    p = check_section("users", sec, done_before("users"), {}, IDS, from_idea=True)[1]
    assert p and "assumptions" in p[0]
    sec["assumptions"] = ["Sam, Jo and Ali are assumed from the idea"]
    assert check_section("users", sec, done_before("users"), {}, IDS, from_idea=True)[1] == []


async def test_a_prd_can_be_written_straight_from_the_idea():
    def reply(content: str) -> dict:
        key = json.loads(content.split("<section>", 1)[1].split("</section>", 1)[0])["key"]
        sec = copy.deepcopy(PRD_SECTIONS[key])
        if key == "goals":
            sec["company_goal"] = GOAL
        if key == "users" and "<problems>" in content:
            sec["assumptions"] = ["The personas are assumed from the idea"]
        return sec

    gw = Gw({"prd-section-writer": reply})
    scope = {"kind": "feature", "goal": {"id": "trust", "title": GOAL}, "markets": ["India", "UK"]}
    inputs = {
        "brief": "Merchants want to send receipts by WhatsApp",
        "start_from": "brief",
        "title": "WhatsApp receipts",
    }
    out = await run(
        acts(gw).run_stage, RunStageInput("r1", 1, "prd-reviewer", {**inputs, "stages": {}, "scope": scope})
    )
    o = out["output"]
    assert o["from"] == "idea"
    first = gw.sent["prd-section-writer"][0]
    assert "There is no MRD" in first and "<run_scope>" in first
    assert "a feature of an existing product" in first and "target markets: India, UK" in first and GOAL in first
    users = [m for m in gw.sent["prd-section-writer"] if '"key": "users"' in m]
    assert len(users) == 2 and "assumptions" in users[1], "the users are redone until they're marked as assumptions"
    assert o["sections"]["goals"]["company_goal"] == GOAL and f"**Company goal:** {GOAL}" in o["prd"]


async def test_preflight_lets_a_straight_to_prd_run_start():
    inputs = {"brief": "Merchants want to send receipts by WhatsApp", "start_from": "brief", "stages": {}}
    out = await run(acts().preflight, PreflightInput("r1", 1, "prd-reviewer", inputs))
    present = next(i for i in out["items"] if i["id"] == "prd.present")
    assert present["status"] == "pass" and "straight from the idea" in present["evidence"]


async def test_a_change_pointed_at_a_requirement_rewrites_only_its_section():
    gw = Gw()
    prev = {"sections": PRD_SECTIONS, "review": REVIEW, "title": "Receipts"}
    req = {"type": "change", "user": "priya", "text": "Make FR-02 a P2", "parts": ["FR-02"]}
    inp = StepInput(run_id="r1", stage=1, agent="prd-reviewer", template="prd", inputs={"stages": {"0": MRD_OUT}},
                    previous=prev, requests=[req])  # fmt: skip
    prep = await run(acts(gw).stage_prepare, inp)
    assert "requirements" not in prep["keep"] and "summary" not in prep["keep"]
    assert set(prep["keep"]) == set(PRD_SECTIONS) - {"requirements", "summary"}
    assert "change only: FR-02" in prep["context"]["requests"]


async def test_an_edit_gets_its_readiness_worked_out_again():
    from agent_runtime.activities import StepInput as SI

    secs = copy.deepcopy(PRD_SECTIONS)
    stale = {"sections": secs, "review": {"questions": []}, "readiness": {"verdict": "stale"}}
    inp = SI("r1", 1, "prd-reviewer", "prd", {"stages": {"0": {"mrd": MRD}}}, previous=stale)
    out = await run(acts(Gw()).stage_recheck, inp)
    assert out["readiness"] == readiness(secs, MRD, {"questions": []}), "worked out from what the person wrote"
    assert out["sections"] == secs
    broken = await run(acts(Gw()).stage_recheck, SI("r1", 1, "prd-reviewer", "prd", {}, previous={"prd": "# x"}))
    assert broken == {"prd": "# x"}, "an edit without sections is kept as written"
