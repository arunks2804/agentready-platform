"""Stage 2 step by step: plan the screens, the database, one screen per step, then put it together."""

import copy
import json

from prd_fixture import PRD_SECTIONS
from temporalio.testing import ActivityEnvironment
from test_activities import Gw, acts

from agent_runtime.activities import StepInput
from agent_runtime.stages.design_steps import app_header, block, check_plan, check_screen, prd_requirements

REQS = [r["id"] for r in PRD_SECTIONS["requirements"]["items"]]

PLAN = {
    "title": "Receipts",
    "brand": "N",
    "accent": "teal",
    "foundation": "kit",
    "screens": [
        {"id": "overview", "title": "Overview", "job": "See whether receipts are working.", "covers": REQS[:1]},
        {"id": "receipts", "title": "Receipts", "job": "Find a receipt and re-send it.", "covers": REQS[1:]},
    ],
    "not_on_screen": [],
    "data": "Receipts with status sent, failed and pending.",
    "try_this": ["Open the overview.", "Re-send a failed receipt.", "Reload the page: your data is still there."],
    "principles": [
        {"rule": "One primary action", "how": "Each screen has one filled button."},
        {"rule": "All states", "how": "Empty, error and success are designed."},
        {"rule": "Plain words", "how": "Receipts, not transactions."},
    ],
    "doc": "# Design: Receipts\n\nTwo screens.",
}
DB = {
    "schema_sql": "CREATE TABLE receipts (id INTEGER PRIMARY KEY, email TEXT, status TEXT, created_at TEXT);",
    "seed_sql": "INSERT INTO receipts (email, status, created_at) VALUES ('a@x.com','sent','2026-01-01'),"
    "('b@x.com','failed','2026-01-02');",
}


SCREEN = """const { html, icon, fmt, badge, db } = kit;
kit.screen("SID", {
  title: "TITLE",
  render() {
    const rows = db.all("SELECT * FROM receipts ORDER BY created_at DESC");
    if (!rows.length) {
      return kit.empty({ icon: "inbox", title: "No receipts yet", body: "They appear after a payment.", action: "" });
    }
    return html`<div class="page"><div class="page-head"><h1 class="page-title">TITLE</h1>
      <button class="btn primary" data-act="ACT">${icon("send")}Re-send</button></div>
      <div class="card">${rows.map((r) => html`<p>${r.email} ${badge(r.status, "ok")}</p>`)}</div></div>`;
  },
});
kit.actions({ ACT: async () => { kit.toast("Receipt re-sent"); } });"""


def screen(sid: str, action: str | None = None) -> str:
    return SCREEN.replace("SID", sid).replace("TITLE", sid.title()).replace("ACT", action or f"{sid}_resend")


def stage_inputs():
    prd = {"title": "Receipts", "sections": copy.deepcopy(PRD_SECTIONS)}
    product = {"id": "merchant", "name": "Merchant Dashboard", "kind": "existing", "repos": ["payments"]}
    return {"prd": "", "stages": {"1": prd}, "product": json.dumps(product)}


def gw(plan=PLAN, screens=None):
    screens = screens or {}

    def write_screen(body: str) -> dict:
        sid = json.loads(body.split("<screen>")[1].split("</screen>")[0])["id"]
        return {"code": screens.get(sid, screen(sid))}

    return Gw({"design-planner": plan, "design-database-writer": DB, "screen-writer": write_screen})


async def run(fn, inp):
    return await ActivityEnvironment().run(fn, inp)


def test_every_requirement_needs_a_screen_or_a_reason():
    reqs = prd_requirements({"sections": PRD_SECTIONS})
    assert check_plan(PLAN, reqs) == []
    p = copy.deepcopy(PLAN)
    p["screens"][1]["covers"] = []
    probs = check_plan(p, reqs)
    assert len(probs) == len(REQS) - 1 and "has no screen" in probs[0]
    p["not_on_screen"] = [{"id": r, "why": "Runs in the background."} for r in REQS[1:]]
    assert check_plan(p, reqs) == []
    p["screens"][0]["covers"] = ["FR-99"]
    assert any("FR-99, which isn't a requirement" in x for x in check_plan(p, reqs))


def test_a_screen_is_checked_on_its_own():
    assert check_screen(PLAN, "overview", screen("overview"), DB) == []
    probs = check_screen(PLAN, "overview", screen("overview", action="resend"), DB)
    assert any("Name the action 'resend' overview_resend" in p for p in probs)
    probs = check_screen(PLAN, "overview", screen("receipts"), DB)
    assert any('kit.screen("overview"' in p for p in probs) and any("receipts is its own step" in p for p in probs)
    assert any("app shell" in p for p in check_screen(PLAN, "overview", "kit.app({});" + screen("overview"), DB))


def test_action_names_are_the_top_level_keys_only():
    from agent_runtime.stages.design_steps import action_names

    code = """kit.actions({ a_save: async (f, d) => { kit.toast("Saved, {x}", { tone: "ok" }); },
      a_send(el) { return { nested: 1 }; }, "quoted": 1 });
    kit.actions({b_go: () => kit.go("x", { id: 1 })});"""
    assert action_names(code) == ["a_save", "a_send", "b_go"]


def test_the_shell_is_written_in_code_and_screens_get_their_own_block():
    h = app_header(PLAN)
    assert 'kit.app({"title": "Receipts", "brand": "N", "home": "overview"' in h
    assert '"id": "receipts", "label": "Receipts"' in h
    assert block("const x = 1;") == "{\nconst x = 1;\n}\n"


async def test_the_design_runs_step_by_step():
    g = gw()
    a = acts(g)
    base = {"run_id": "r1", "stage": 2, "agent": "ux-designer", "template": "design", "inputs": stage_inputs()}
    prep = await run(a.stage_prepare, StepInput(**base))
    assert [s["key"] for s in prep["sections"]] == ["database", "screen.overview", "screen.receipts"]
    assert prep["context"]["readiness"]["checks"][0] == {"check": "An approved PRD", "ok": True}
    assert "<requirements>" in g.sent["design-planner"][0]
    done = {}
    for sec in prep["sections"]:
        r = await run(a.stage_section, StepInput(**base, key=sec["key"], context=prep["context"], done=done))
        assert r["ok"], (sec["key"], r["problems"])
        done[sec["key"]] = r["output"]
    assert '"id": "overview"' in g.sent["screen-writer"][0] and "<database>" in g.sent["screen-writer"][0]
    fin = await run(a.stage_finish, StepInput(**base, context=prep["context"], done=done))
    out = fin["output"]
    js = out["prototype"]["app_js"]
    assert js.startswith("const { html, icon, fmt, badge, db } = kit;\nkit.app(") and js.count("{\nconst {") == 2
    assert out["lint"]["ok"], out["lint"]["issues"]
    assert out["requirement_map"][1] == {"screen": "Receipts", "id": "receipts", "covers": REQS[1:]}
    assert out["built"]["screens"]["overview"] == done["screen.overview"]
    assert fin["summary"].startswith(f"2 screens covering {len(REQS)} requirements")


async def test_a_plan_that_misses_a_requirement_is_redone_once():
    bad = copy.deepcopy(PLAN)
    bad["screens"][1]["covers"] = []
    replies = iter([bad, PLAN])
    g = Gw({"design-planner": lambda _: next(replies)})
    base = {"run_id": "r1", "stage": 2, "agent": "ux-designer", "template": "design", "inputs": stage_inputs()}
    prep = await run(acts(g).stage_prepare, StepInput(**base))
    assert len(g.sent["design-planner"]) == 2 and "has no screen" in g.sent["design-planner"][1]
    assert prep["call"]["cost_usd"] == 0.002


async def test_a_change_to_one_screen_redoes_only_that_screen():
    built = {"plan": PLAN, "database": DB, "screens": {"overview": screen("overview"), "receipts": screen("receipts")}}
    g = gw()
    base = {
        "run_id": "r1",
        "stage": 2,
        "agent": "ux-designer",
        "template": "design",
        "inputs": stage_inputs(),
        "previous": {"built": built, "prototype": {"screens": PLAN["screens"]}},
        "requests": [{"text": "Add a search box", "parts": ["Receipts"], "user": "priya"}],
    }
    prep = await run(acts(g).stage_prepare, StepInput(**base))
    assert "design-planner" not in g.sent, "the plan is kept"
    assert set(prep["keep"]) == {"database", "screen.overview"}
    assert prep["call"] is None


async def test_the_design_brief_and_product_decisions_reach_every_design_step():
    g = gw()
    a = acts(g)
    inputs = stage_inputs()
    product = json.loads(inputs["product"])
    product["design_brief"] = {"feel": "Gentle, warm, encouraging", "avoid": "Red or blame for a missed day"}
    product["decisions"] = [
        {"question": "Which design system?", "status": "decided", "choice": "Use Nova Merchant v2", "why": "Familiar."},
        {"question": "Offline first?", "status": "proposed", "choice": "Yes, cache a week", "why": "Patchy signal."},
    ]
    inputs["product"] = json.dumps(product)
    base = {"run_id": "r1", "stage": 2, "agent": "ux-designer", "template": "design", "inputs": inputs}
    prep = await run(a.stage_prepare, StepInput(**base))
    sent = g.sent["design-planner"][0]
    assert "<design_brief>\nhow they should feel: Gentle, warm, encouraging\navoid: Red or blame" in sent
    assert "- Which design system? -> Use Nova Merchant v2 (decided); why: Familiar." in sent
    assert "Offline first? -> Yes, cache a week (not decided yet, recommended)" in sent
    checks = {c["check"]: c for c in prep["context"]["readiness"]["checks"]}
    assert checks["A design brief: who the screens are for and how they should feel"]["ok"]
    assert checks["Product decisions made"]["note"].startswith("1 not decided yet")
    sec = prep["sections"][0]
    await run(a.stage_section, StepInput(**base, key=sec["key"], context=prep["context"], done={}))
    assert "<design_brief>" in g.sent["design-database-writer"][0]


async def test_without_a_brief_readiness_says_so():
    a = acts(gw())
    base = {"run_id": "r1", "stage": 2, "agent": "ux-designer", "template": "design", "inputs": stage_inputs()}
    prep = await run(a.stage_prepare, StepInput(**base))
    checks = {c["check"]: c for c in prep["context"]["readiness"]["checks"]}
    assert not checks["A design brief: who the screens are for and how they should feel"]["ok"]
    assert "Product decisions made" not in checks
