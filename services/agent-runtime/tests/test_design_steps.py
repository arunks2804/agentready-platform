"""Stage 2 step by step, the way a designer works: understand, define, structure, screens, review, hand off."""

# ruff: noqa: E501  (fixtures and expectations read better on one line)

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
    "objects": [{"name": "Receipt", "fields": ["email", "status"], "relations": [], "states": ["pending", "sent"]}],
    "flows": [
        {
            "task": "Re-send a receipt",
            "steps": [
                {"step": "Sees a failed one", "screen": "overview"},
                {"step": "Re-sends it", "screen": "receipts"},
            ],
        },  # fmt: skip
        {"task": "Check receipts work", "steps": [{"step": "Opens the overview", "screen": "overview"}]},
    ],
    "interactions": [{"pattern": "confirm", "screen": "receipts", "how": "Re-sending asks first."}],
}
RULES_ALL = [
    "pareto", "one-primary-action", "hierarchy", "every-state", "hick", "fitts", "miller", "jakob", "von-restorff",
    "tesler", "doherty", "peak-end", "accessibility", "responsive", "words", "localization", "trust",
]  # fmt: skip
NOTES = {
    "purpose": "See and re-send receipts.",
    "persona": "Sam",
    "journey_steps": ["Sees a failed one"],
    "rules": [{"rule": r, "applied": True, "how": f"Applied {r} on this screen."} for r in RULES_ALL],
    "tradeoffs": [],
}
UNDERSTAND = {
    "jobs": [{"job": "When a payment settles, I want a receipt sent, so customers trust me.", "source": "prd"},
             {"job": "When a receipt fails, I want to re-send it, so nobody misses one.", "source": "prd"}],
    "context": {"devices": ["laptop"], "places": ["office"], "frequency": "daily", "expertise": "Shop owners",
                "source": "product"},
    "comparables": [],
    "assumptions": [{"text": "Owners check receipts weekly", "risk": "low", "source": "guess"}],
    "measures": [{"name": "Task success", "target": "95%", "how": "Usability test"}],
}  # fmt: skip
DEFINE = {
    "personas": [{"name": "Sam", "role": "Shop owner", "goals": ["Happy customers"], "pains": ["Missed receipts"],
                  "device": "laptop", "situation": "Between customers", "accessibility": [], "source": "product"}],
    "top_tasks": ["Re-send a receipt", "Check receipts work"],
    "journeys": [
        {"task": "Re-send a receipt", "persona": "Sam", "entry": "Sees a failed badge",
         "steps": [{"step": "Opens receipts"}, {"step": "Re-sends"}], "success": "Customer gets it",
         "failures": [{"what": "Email bounces", "recovery": "Shows the bounce and lets him fix the address"}]},
        {"task": "Check receipts work", "persona": "Sam", "entry": "Opens the app",
         "steps": [{"step": "Looks at the overview"}, {"step": "Sees all sent"}], "success": "Knows they work",
         "failures": [{"what": "None sent yet", "recovery": "An empty state explains"}]},
    ],
    "problem": "Shop owners miss failed receipts and customers lose trust.",
    "principles": [{"rule": "Status first", "why": "They glance"}, {"rule": "One click to fix", "why": "They are busy"},
                   {"rule": "Plain words", "why": "Not technical"}],
    "priorities": [{"id": r, "moscow": "must"} for r in ["FR-01", "FR-02", "FR-03"]],
    "concepts": [{"name": "Status board", "idea": "Overview shows sent, failed and pending counts first."},
                 {"name": "Inbox", "idea": "A list of receipts like an email inbox."}],
    "chosen": "Status board",
    "why_chosen": "Owners want to know at a glance whether it works.",
}  # fmt: skip
HEUR = [{"id": i, "name": f"Heuristic {i}", "score": 4, "note": ""} for i in range(1, 11)]
REVIEW_OK = {"heuristics": HEUR, "laws": [], "walkthroughs": [], "issues": [], "summary": "Clear and quick to use."}
HANDOFF = {
    "decisions": [{"decision": "Home layout", "options": ["Status board", "Inbox"], "chosen": "Status board", "why": "They glance at it."},
                  {"decision": "Re-send", "options": ["Confirm", "Undo"], "chosen": "Confirm", "why": "Emails go out."}],
    "dev_notes": ["Re-sending is rate limited to once a minute."],
    "components": [],
    "ds_gaps": [],
    "test_plan": [{"task": "Re-send a receipt", "persona": "Sam", "success": "Re-sends in under 30 s", "measure": "Task success"}],
    "analytics": [{"event": "receipt_resent", "when": "A receipt is re-sent", "measure": "Task success"}],
}  # fmt: skip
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


def gw(plan=PLAN, screens=None, review=None, **more):
    screens = screens or {}

    def write_screen(body: str) -> dict:
        sid = json.loads(body.split("<screen>")[1].split("</screen>")[0])["id"]
        got = screens.get(sid, screen(sid))
        return got if isinstance(got, dict) else {"code": got, "notes": NOTES}

    return Gw(
        {
            "design-researcher": UNDERSTAND,
            "design-strategist": DEFINE,
            "design-planner": plan,
            "design-database-writer": DB,
            "screen-writer": write_screen,
            "design-critic": review or REVIEW_OK,
            "design-handoff": HANDOFF,
            **more,
        }
    )


async def run_all(a, base: dict, prep: dict | None = None) -> tuple[dict, dict, list[str]]:
    """What the run workflow does: every step in order, adding the steps a step adds, honouring a send-back once."""
    prep = prep or await run(a.stage_prepare, StepInput(**base))
    secs = list(prep["sections"])
    done = dict(prep.get("keep") or {})
    order, sent_back, seeds, i = [], set(), {}, 0
    while i < len(secs):
        key = secs[i]["key"]
        if key in done:
            i += 1
            continue
        probs = seeds.pop(key, [])
        r = await run(a.stage_section, StepInput(**base, key=key, context=prep["context"], done=done, problems=probs))
        assert r["ok"], (key, r["problems"])
        order.append(key)
        done[key] = r["output"]
        known = {s["key"] for s in secs}
        secs[i + 1 : i + 1] = [m for m in r.get("more") or [] if m["key"] not in known]
        if r.get("redo") and key not in sent_back:
            sent_back.add(key)
            for k, p in r["redo"].items():
                done.pop(k, None)
                seeds[k] = p
            done.pop(key)
            i = min(j for j, s in enumerate(secs) if s["key"] in r["redo"])
            continue
        i += 1
    fin = await run(a.stage_finish, StepInput(**base, context=prep["context"], done=done))
    return fin, done, order


BASE = {"run_id": "r1", "stage": 2, "agent": "ux-designer", "template": "design"}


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


async def test_the_design_runs_like_a_designer_works():
    g = gw()
    a = acts(g)
    base = {**BASE, "inputs": stage_inputs()}
    prep = await run(a.stage_prepare, StepInput(**base))
    assert [s["key"] for s in prep["sections"]] == ["understand", "define", "structure", "review", "handoff"]
    assert prep["call"] is None, "readiness is worked out in code"
    assert prep["context"]["readiness"]["checks"][0] == {"check": "An approved PRD", "ok": True}
    fin, done, order = await run_all(a, base, prep)
    assert order == [
        "understand",
        "define",
        "structure",
        "database",
        "screen.overview",
        "screen.receipts",
        "review",
        "handoff",
    ]
    assert "<understand>" in g.sent["design-strategist"][0] and "<requirements>" in g.sent["design-strategist"][0]
    assert "<define>" in g.sent["design-planner"][0] and "<define>" in g.sent["screen-writer"][0]
    assert "<targets>" in g.sent["screen-writer"][0] and "<screens>" in g.sent["design-critic"][0]
    assert "<review>" in g.sent["design-handoff"][0]
    out = fin["output"]
    js = out["prototype"]["app_js"]
    assert js.startswith("const { html, icon, fmt, badge, db } = kit;\nkit.app(") and js.count("{\nconst {") == 2
    assert out["lint"]["ok"], out["lint"]["issues"]
    assert out["requirement_map"][1] == {"screen": "Receipts", "id": "receipts", "covers": REQS[1:]}
    pack = out["pack"]
    assert pack["define"]["chosen"] == "Status board" and pack["review"]["score"] == 80
    assert pack["screens"][0]["notes"]["persona"] == "Sam"
    assert {c["check"] for c in pack["screens"][0]["checks"]} >= {"One primary button", "At most 7 fields at once"}
    assert pack["trace"][1]["screens"] == ["Receipts"] and pack["trace"][1]["journeys"] == ["Re-send a receipt"]
    assert pack["trace"][1]["tests"] == ["Re-send a receipt"]
    doc = out["doc"]
    for h in ["## 1. Understand", "## 2. Define", "## 3. Structure", "## 4. Screens and design notes",
              "## 5. Review (score 80/100)", "## 6. Hand off", "## Traceability"]:  # fmt: skip
        assert h in doc, h
    assert "**fitts** ✓" in doc and "Chosen: **Status board**" in doc
    assert out["built"]["define"]["chosen"] == "Status board"
    assert out["built"]["screens"]["overview"]["notes"]["persona"] == "Sam"
    assert (
        fin["summary"].startswith(f"2 screens covering {len(REQS)} requirements") and "review 80/100" in fin["summary"]
    )


async def test_a_plan_that_misses_a_requirement_or_a_journey_goes_back():
    bad = copy.deepcopy(PLAN)
    bad["screens"][1]["covers"] = []
    bad["flows"] = bad["flows"][:1]
    a = acts(gw(plan=bad))
    base = {**BASE, "inputs": stage_inputs()}
    prep = await run(a.stage_prepare, StepInput(**base))
    r = await run(a.stage_section, StepInput(**base, key="structure", context=prep["context"], done={"define": DEFINE}))
    assert not r["ok"] and "more" not in r, "no screens are added from a plan that fails"
    assert any("has no screen" in p for p in r["problems"])
    assert any("'Check receipts work' has no flow" in p for p in r["problems"])


def test_structure_checks_flows_reach_real_screens():
    from agent_runtime.design_checks import check_structure

    p = copy.deepcopy(PLAN)
    p["flows"][0]["steps"][1]["screen"] = "ghost"
    p["screens"][1]["nav"] = False
    probs = check_structure(p, DEFINE)
    assert any("'ghost', which isn't a screen" in x for x in probs)
    assert any("Nothing reaches the screen 'receipts'" in x for x in probs)
    p = copy.deepcopy(PLAN)
    p["screens"] = [{**PLAN["screens"][0], "id": f"s{i}"} for i in range(8)]
    p["flows"] = []
    assert any("8 screens in the navigation" in x for x in check_structure(p, None))


def test_define_checks_journeys_concepts_and_priorities():
    from agent_runtime.design_checks import check_define

    reqs = prd_requirements({"sections": PRD_SECTIONS})
    assert check_define(DEFINE, reqs) == []
    d = copy.deepcopy(DEFINE)
    d["journeys"][0]["task"] = "Something else"
    d["journeys"][1]["persona"] = "Nobody"
    d["chosen"] = "Mystery"
    d["priorities"] = d["priorities"][:1]
    probs = " ".join(check_define(d, reqs))
    assert "isn't one of the top tasks" in probs and "'Re-send a receipt' has no journey" in probs
    assert (
        "'Nobody', who isn't one of your personas" in probs and "`chosen`" in probs and "missing: FR-02, FR-03" in probs
    )


async def test_a_screen_is_measured_and_its_notes_must_match():
    two = screen("receipts").replace(
        '<div class="card">', '<button class="btn primary">Export</button><div class="card">'
    )
    a = acts(gw(screens={"receipts": {"code": two, "notes": {**NOTES, "rules": NOTES["rules"][:3]}}}))
    base = {**BASE, "inputs": stage_inputs()}
    prep = await run(a.stage_prepare, StepInput(**base))
    done = {"structure": PLAN, "database": DB, "define": DEFINE}
    r = await run(a.stage_section, StepInput(**base, key="screen.receipts", context=prep["context"], done=done))
    assert not r["ok"]
    probs = " ".join(r["problems"])
    assert "One primary button" not in probs, "the second main button is made outline in code"
    assert r["output"]["code"].count("btn primary") == 1
    assert "Design notes miss these rules" in probs and "fitts" in probs


def test_measured_checks():
    from agent_runtime.design_checks import check_notes, measure_screen

    detail = {"id": "receipt", "nav": False}
    code = 'kit.screen("receipt", { render() { return html`<p class="tiny">x</p><button>Delete</button>`; } });'
    checks = {c["check"]: c for c in measure_screen(code, detail, {"large_text": True})}
    assert not checks["A way back"]["ok"] and not checks["Deleting asks first or can be undone"]["ok"]
    assert not checks["No small text (large text needed)"]["ok"]
    fixed = code.replace('class="tiny"', "").replace("<button>Delete</button>",
            "<button onclick=${() => kit.confirm({title: 'Delete?'})}>Delete</button><a>Back</a>")  # fmt: skip
    assert all(c["ok"] for c in measure_screen(fixed, detail, {"large_text": True}))
    probs = check_notes(NOTES, list(checks.values()))
    assert any("say accessible, but the screen uses small text" in p for p in probs)
    ui = 'html`<${Button}>Save<//><${Button} variant="outline">Cancel<//><${Button} variant="default">Go<//>`'
    assert measure_screen(ui, {"id": "x"}, {})[0]["detail"] == "2 primary button(s) in the code"


async def test_the_review_sends_screens_with_high_issues_back_once():
    issue = {"screen": "receipts", "rule": "user control", "severity": "high", "problem": "Re-send isn't confirmed.",
             "fix": "Ask with kit.confirm before re-sending."}  # fmt: skip
    reviews = iter([{**REVIEW_OK, "issues": [issue]}, REVIEW_OK])
    g = gw(review=lambda _: next(reviews))
    a = acts(g)
    base = {**BASE, "inputs": stage_inputs()}
    fin, done, order = await run_all(a, base)
    assert order[-4:] == ["review", "screen.receipts", "review", "handoff"]
    assert "Review (user control): Re-send isn't confirmed. Fix: Ask with kit.confirm" in g.sent["screen-writer"][-1]
    assert len(g.sent["design-critic"]) == 2
    assert fin["output"]["pack"]["review"]["issues"] == []


async def test_review_issues_must_name_real_screens():
    a = acts(gw(review={**REVIEW_OK, "issues": [{"screen": "ghost", "rule": "words", "severity": "low", "problem": "Seems off here.",
                                                   "fix": "Fix it."}]}))  # fmt: skip
    base = {**BASE, "inputs": stage_inputs()}
    prep = await run(a.stage_prepare, StepInput(**base))
    done = {
        "structure": PLAN,
        "database": DB,
        "screen.overview": screen("overview"),
        "screen.receipts": screen("receipts"),
    }
    r = await run(a.stage_section, StepInput(**base, key="review", context=prep["context"], done=done))
    assert not r["ok"] and "'ghost'" in r["problems"][0]


def test_handoff_ties_tests_to_journeys_and_events_to_measures():
    from agent_runtime.design_checks import check_handoff

    assert check_handoff(HANDOFF, DEFINE, UNDERSTAND) == []
    h = copy.deepcopy(HANDOFF)
    h["test_plan"][0]["task"] = "Do a thing"
    h["analytics"][0]["measure"] = "Happiness"
    probs = " ".join(check_handoff(h, DEFINE, UNDERSTAND))
    assert "'Do a thing' isn't a journey" in probs and "'Happiness', which isn't a UX success measure" in probs


def test_contrast_is_worked_out_from_the_theme():
    from agent_runtime.design_checks import contrast, ratio, targets_of

    assert ratio("#000000", "#ffffff") == 21.0
    checks = {c["check"]: c for c in contrast({"primary": "#ffcc00"})}
    assert not checks["White text on the brand colour (buttons)"]["ok"]
    assert checks["Text on background"]["ok"]
    assert not contrast({"primary": "#6b7280", "contrast": "AAA"})[1]["ok"], "AAA needs 7:1"
    assert targets_of({}, {"personas": [{"accessibility": ["Large text"]}]})["large_text"]
    assert targets_of({"brand": {"text_size": "large", "tap": "large"}}, None) == {
        "large_text": True,
        "tap_px": 48,
        "contrast": "AA",
    }


async def test_a_change_run_is_a_quick_design():
    inputs = {**stage_inputs(), "scope": {"kind": "change"}}
    a = acts(gw())
    base = {**BASE, "inputs": inputs}
    prep = await run(a.stage_prepare, StepInput(**base))
    assert [s["key"] for s in prep["sections"]] == ["structure", "review"]
    fin, _, order = await run_all(a, base, prep)
    assert "understand" not in order and fin["output"]["pack"]["quick"] is True
    assert "Quick design" in fin["output"]["doc"]


def test_checks_ignore_lookalikes_and_catch_inline_styles():
    from agent_runtime.design_checks import check_notes, measure_screen

    detail = {"id": "receipt", "nav": False}
    lookalike = 'html`<input aria-label="Notes" placeholder="Delete notes..."><span class="chip">Remove filter</span>'
    lookalike += "<${Dialog}><button>Cancel</button><//>`"
    checks = {c["check"]: c for c in measure_screen(lookalike, detail, {})}
    assert "Deleting asks first or can be undone" not in checks, "a placeholder or filter chip isn't a delete"
    assert not checks["A way back"]["ok"], "a dialog's Cancel isn't a way back from the screen"
    real = "html`<button onclick=${() => remove(id)}>Delete receipt</button>`"
    assert not {c["check"]: c for c in measure_screen(real, {"id": "x"}, {})}["Deleting asks first or can be undone"][
        "ok"
    ]
    inline = 'html`<p style=${{ fontSize: "12px" }}>Small print</p>`'
    assert not measure_screen(inline, {"id": "x"}, {"large_text": True})[-1]["ok"]
    bare = 'kit.screen("r", { render() { const rows = db.all("SELECT 1"); return html`<input name="q">${rows.map(r => r)}`; } });'
    checks = {c["check"]: c for c in measure_screen(bare, {"id": "r"}, {})}
    assert not checks["Lists have an empty state"]["ok"] and not checks["Every input has a label"]["ok"]
    probs = " ".join(check_notes(NOTES, list(checks.values())))
    assert "some inputs have no label" in probs and "a list has no empty state" in probs
    good = bare.replace('<input name="q">', '<input aria-label="Search" name="q">').replace(
        "${rows.map", "${kit.empty('None yet')}${rows.map"
    )
    assert all(c["ok"] for c in measure_screen(good, {"id": "r"}, {}))


def test_the_traceability_table_survives_pipes_in_requirements():
    from agent_runtime.design_doc import _cell

    assert _cell("Export | print\nnow") == "Export \\| print now"
    assert _cell("") == "—"


async def test_a_change_run_carries_research_forward_and_says_when_a_name_matches_no_screen():
    built = {"plan": PLAN, "database": DB, "screens": {"overview": screen("overview"), "receipts": screen("receipts")},
             "understand": UNDERSTAND, "define": DEFINE}  # fmt: skip
    g = gw()
    base = {
        **BASE,
        "inputs": {**stage_inputs(), "scope": {"kind": "change"}},
        "previous": {"built": built, "prototype": {"screens": PLAN["screens"]}},
        "requests": [{"text": "Add a search box", "parts": ["Receipt list"], "user": "priya"}],
    }
    prep = await run(acts(g).stage_prepare, StepInput(**base))
    assert prep["context"]["unmatched"] == ["Receipt list"]
    assert prep["context"]["earlier"]["define"] == DEFINE
    fin, _, order = await run_all(acts(g), base, prep)
    assert "understand" not in order and "define" not in order
    assert "<define>" in g.sent["screen-writer"][0], "screens still get the personas and journeys"
    assert fin["output"]["pack"]["define"] == DEFINE
    assert '"Receipt list", which matches no screen, so every screen was redesigned' in fin["summary"]


async def test_a_change_to_one_screen_redoes_only_that_screen():
    built = {"plan": PLAN, "database": DB, "screens": {"overview": screen("overview"), "receipts": screen("receipts")},
             "understand": UNDERSTAND, "define": DEFINE}  # fmt: skip
    g = gw()
    base = {
        **BASE,
        "inputs": stage_inputs(),
        "previous": {"built": built, "prototype": {"screens": PLAN["screens"]}},
        "requests": [{"text": "Add a search box", "parts": ["Receipts"], "user": "priya"}],
    }
    prep = await run(acts(g).stage_prepare, StepInput(**base))
    assert set(prep["keep"]) == {"structure", "database", "screen.overview", "understand", "define"}
    fin, _, order = await run_all(acts(g), base, prep)
    assert order == ["screen.receipts", "review", "handoff"]
    assert "design-planner" not in g.sent, "the plan is kept"
    assert fin["output"]["pack"]["screens"][0]["notes"] is None, "an older screen kept as code still shows"


async def test_the_design_brief_and_product_decisions_reach_the_design_steps():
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
    base = {**BASE, "inputs": inputs}
    prep = await run(a.stage_prepare, StepInput(**base))
    checks = {c["check"]: c for c in prep["context"]["readiness"]["checks"]}
    assert checks["A design brief: who the screens are for and how they should feel"]["ok"]
    assert checks["Product decisions made"]["note"].startswith("1 not decided yet")
    await run_all(a, base, prep)
    for agent in [
        "design-researcher",
        "design-strategist",
        "design-planner",
        "design-database-writer",
        "screen-writer",
    ]:
        assert "<design_brief>" in g.sent[agent][0], agent
    sent = g.sent["design-planner"][0]
    assert "<design_brief>\nhow they should feel: Gentle, warm, encouraging\navoid: Red or blame" in sent
    assert "- Which design system? -> Use Nova Merchant v2 (decided); why: Familiar." in sent
    assert "Offline first? -> Yes, cache a week (not decided yet, recommended)" in sent


async def test_without_a_brief_readiness_says_so():
    a = acts(gw())
    prep = await run(a.stage_prepare, StepInput(**BASE, inputs=stage_inputs()))
    checks = {c["check"]: c for c in prep["context"]["readiness"]["checks"]}
    assert not checks["A design brief: who the screens are for and how they should feel"]["ok"]
    assert "Product decisions made" not in checks


def test_a_shadcn_screen_using_the_other_kit_is_sent_back():
    from agent_runtime.stages.design_steps import same_in_ui, wrong_kit

    code = 'ui.screen("feed", { render() { return html`x`; } });\nui.actions({ feed_save() { kit.invalid(f, "a", "b"); } });'
    got = wrong_kit("shadcn", code)
    assert any("kit.invalid" in p for p in got) and any("ui.actions" in p for p in got)
    # the parts ui has under the same name are renamed in code, so they don't cost a retry
    assert same_in_ui("const t = kit.now(); await kit.sleep(5); kit.toast('ok')") == (
        "const t = ui.now(); await ui.sleep(5); ui.toast('ok')"
    )
    assert wrong_kit("shadcn", same_in_ui("const t = kit.now(); ui.toast(t)")) == []
    # comments and links don't count
    assert wrong_kit("shadcn", "// kept for kit.actions registration\nconst u = 'https://x.io//kit.y';") == []
    # and the kit's screens can't use ui
    assert wrong_kit("kit", "kit.screen('a', {}); ui.toast('x')") != []
    assert wrong_kit("kit", "kit.screen('a', {}); kit.actions({})") == []
