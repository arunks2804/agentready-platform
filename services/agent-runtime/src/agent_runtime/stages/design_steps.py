"""Stage 2 step by step, the way a designer works (docs/plans/design-process.md).

Readiness (code) → Understand → Define → Structure → Database → one step per screen (code and design notes) →
Review → Hand off → Assemble (code). The run workflow runs each as its own Temporal step: each answer is checked in
code and redone with the problems found; Structure adds the Database and screen steps after itself; Review sends
screens with high issues back once. A change pointed at one screen redoes only that screen (and the review). Change
runs are a quick design: no Understand, Define or Hand off. The look (brand, component styles, maps) still comes from
the product, never from the model (see design.apply_look).
"""

from __future__ import annotations

import json
import re
import sqlite3

from ..design_checks import (
    align_given,
    check_define,
    check_define_given,
    check_fast_path_review,
    check_handoff,
    check_meets_nfrs,
    check_notes,
    check_review,
    check_structure,
    check_understand,
    fast_path,
    fill_define,
    journey_steps_ok,
    measure_screen,
    no_small_text,
    one_primary,
    sent_back,
    targets_of,
)
from ..design_doc import build_pack, document
from ..design_lint import lint_against_look, lint_prototype
from ..prd_sections import prd_markdown
from ..runner import AgentOutputError, run_json_agent
from ..runner import plain_error as _plain
from ..schemas import (
    DesignDatabase,
    DesignDefine,
    DesignHandoff,
    DesignPlan,
    DesignReview,
    DesignScreen,
    DesignUnderstand,
)
from ..specs import load_spec
from . import (
    Deps,
    StageInput,
    StageResult,
    data,
    product_block,
    product_of,
    requested_parts,
    requests_block,
    scope_of,
)
from .design import (
    MAX_PRD_CHARS,
    _score,
    apply_look,
    brief_and_decisions,
    decisions_of,
    design_brief_of,
    deviations_of,
    look_for_agent,
)

PLAN_TRIES = 2


def _prd_output(inp: StageInput) -> dict:
    stages = inp.inputs.get("stages") or {}
    prd = stages.get("1") or stages.get(1) or {}
    if isinstance(prd, str):
        try:
            prd = json.loads(prd)
        except ValueError:
            prd = {}
    return prd if isinstance(prd, dict) else {}


def lean_given(prd: dict) -> dict:
    """Lean: the Requirements doc's personas, journeys and NFRs, which Design takes as given. Empty otherwise."""
    if prd.get("kind") != "requirements":
        return {}
    return {
        "personas": [p for p in prd.get("personas") or [] if isinstance(p, dict) and p.get("name")],
        "journeys": [j for j in prd.get("journeys") or [] if isinstance(j, dict) and j.get("job")],
        "nfr": {k: v for k, v in (prd.get("nfr") or {}).items() if k not in ("guesses", "changed")},
    }


def prd_requirements(prd: dict) -> list[dict]:
    """The PRD's functional requirements (id, priority, text): a full PRD's requirements section, or a lean spec's
    `requirements` (one per user story); empty for a PRD without either."""
    secs = prd.get("sections") if isinstance(prd.get("sections"), dict) else {}
    items = (secs.get("requirements") or {}).get("items") or prd.get("requirements") or []
    return [
        {"id": str(r["id"]), "priority": str(r.get("priority", "")), "text": str(r.get("text", ""))[:200]}
        for r in items
        if isinstance(r, dict) and r.get("id")
    ]


def check_plan(plan: dict, reqs: list[dict]) -> list[str]:
    """Every P1 to P3 requirement is on a screen, or says why it has none; screen ids are unique; covers are real."""
    problems: list[str] = []
    ids = [s["id"] for s in plan["screens"]]
    if len(set(ids)) != len(ids):
        problems.append("Screen ids must be unique.")
    known = {r["id"] for r in reqs}
    covered: set[str] = set()
    for s in plan["screens"]:
        for c in s["covers"]:
            if known and c not in known:
                problems.append(f"Screen {s['id']} covers {c}, which isn't a requirement in the PRD.")
            covered.add(c)
    off = {x["id"] for x in plan["not_on_screen"]}
    for r in reqs:
        if r["priority"] in ("P1", "P2", "P3") and r["id"] not in covered | off:
            problems.append(
                f"{r['id']} ({r['priority']}) has no screen: add it to the screen that supports it, or list it in "
                "not_on_screen with why it needs none."
            )
    return problems


def readiness(inp: StageInput, look: dict, reqs: list[dict]) -> dict:
    """Design readiness, worked out in code before any screen is written."""
    checks = [
        {"check": "An approved PRD", "ok": bool(prd_markdown(_prd_output(inp)) or inp.inputs.get("prd"))},
        {"check": "Requirements with priorities to design for", "ok": bool(reqs)},
        {
            "check": "A design system to design with",
            "ok": bool(look),
            "note": "" if look else "No design system: the agent follows the product's screens or the defaults.",
        },
        {
            "check": "A design brief: who the screens are for and how they should feel",
            "ok": bool(design_brief_of(inp)),
            "note": ""
            if design_brief_of(inp)
            else "The design system has no brief: the agent goes by the PRD's users.",
        },
        {"check": "Company goals to weigh trade-offs", "ok": bool(product_block(inp))},
    ]
    if open_ := [d for d in decisions_of(inp) if d.get("status") != "decided"]:
        checks.append(
            {
                "check": "Product decisions made",
                "ok": False,
                "note": f"{len(open_)} not decided yet: the agent follows the recommendation and says so.",
            }
        )
    missing = [c["check"] for c in checks if not c["ok"]]
    verdict = "ready" if not missing else ("ready_with_gaps" if checks[0]["ok"] else "not_ready")
    return {"verdict": verdict, "checks": checks}


def _inputs_text(inp: StageInput, look: dict) -> str:
    body = data("prd", (prd_markdown(_prd_output(inp)) or str(inp.inputs.get("prd") or ""))[:MAX_PRD_CHARS])
    if product := product_block(inp):
        body += "\n\n" + product
    if extra := brief_and_decisions(inp):
        body += "\n\n" + extra
    if look:
        body += "\n\n" + data("design_system", look_for_agent(look))
    return body


def _call(rs: list) -> dict | None:
    if not rs:
        return None
    return {
        "model": rs[-1].model,
        "cost_usd": sum(r.cost_usd for r in rs),
        "latency_ms": sum(r.latency_ms for r in rs),
    }


def _screen_of(part: str, screens: list[dict]) -> str | None:
    p = " ".join(str(part).lower().replace("_", " ").split())
    for s in screens:
        if p in (s["id"].replace("_", " "), s["title"].lower()):
            return s["id"]
    return None


FIRST = [
    {"key": "understand", "title": "Understand: jobs, context and measures"},
    {"key": "define", "title": "Define: personas, journeys and concept"},
]
STRUCTURE = {"key": "structure", "title": "Structure: screens, sitemap and flows"}
REVIEW = {"key": "review", "title": "Review: heuristics, laws and journeys"}
HANDOFF = {"key": "handoff", "title": "Hand off: decisions, test plan and analytics"}


def _kept(inp: StageInput, prev: dict) -> tuple[dict, dict] | None:
    """For a change pointed at some screens: the previous plan and the steps it keeps, or None to design afresh."""
    parts = requested_parts(inp)
    built = prev.get("built") if isinstance(prev.get("built"), dict) else {}
    plan = built.get("plan")
    if parts is None or not plan or not built.get("database"):
        return None
    redo = set()
    for p in parts:
        sid = _screen_of(p, plan["screens"])
        if sid is None:
            return None
        redo.add(sid)
    keep = {"structure": plan, "database": built["database"]}
    for k in ("understand", "define"):
        if isinstance(built.get(k), dict):
            keep[k] = built[k]
    for s in plan["screens"]:
        if s["id"] not in redo and s["id"] in (built.get("screens") or {}):
            keep[f"screen.{s['id']}"] = built["screens"][s["id"]]
    return plan, keep


def _unmatched(inp: StageInput, prev: dict) -> list[str]:
    """Parts a change names that match none of the previous screens (so the change redesigns them all)."""
    parts = requested_parts(inp)
    built = prev.get("built") if isinstance(prev.get("built"), dict) else {}
    screens = (built.get("plan") or {}).get("screens") or []
    if not parts or not screens:
        return []
    return sorted(p for p in parts if _screen_of(p, screens) is None)


def _earlier(key: str, ctx: dict, done: dict) -> dict | None:
    """This run's Understand or Define, or the previous version's when a change run skipped the step."""
    v = done.get(key)
    if isinstance(v, dict):
        return v
    v = (ctx.get("earlier") or {}).get(key)
    return v if isinstance(v, dict) else None


def _plan(ctx: dict, done: dict) -> dict:
    s = done.get("structure")
    return s if isinstance(s, dict) and s.get("screens") else ctx.get("plan") or {}


async def design_prepare(inp: StageInput, deps: Deps) -> dict:
    """Step 1, in code: design readiness, and the steps to run. Structure adds the database and screens later."""
    look = product_of(inp).get("look") or {}
    reqs = prd_requirements(_prd_output(inp))
    prev = inp.previous or {}
    quick = scope_of(inp).get("kind") == "change"
    ctx = {
        "look": look,
        "requests": requests_block(inp),
        "deviations": deviations_of(inp),
        "readiness": readiness(inp, look, reqs),
        "requirements": reqs,
        "quick": quick,
        "given": lean_given(_prd_output(inp)),
    }
    built = prev.get("built") if isinstance(prev.get("built"), dict) else {}
    if quick:
        # A change skips research and personas, so it carries the previous version's forward.
        ctx["earlier"] = {k: built[k] for k in ("understand", "define") if isinstance(built.get(k), dict)}
        if unmatched := _unmatched(inp, prev):
            ctx["unmatched"] = unmatched
    head = [] if quick else FIRST
    tail = [REVIEW] if quick else [REVIEW, HANDOFF]
    kept = _kept(inp, prev)
    if kept is not None:
        plan, keep = kept
        ctx["plan"] = plan
        return {"context": ctx, "sections": head + [STRUCTURE] + _sections(plan) + tail, "keep": keep, "call": None}
    return {"context": ctx, "sections": head + [STRUCTURE] + tail, "call": None}


def _sections(plan: dict) -> list[dict]:
    return [{"key": "database", "title": "Database and sample data"}] + [
        {"key": f"screen.{s['id']}", "title": f"Screen: {s['title']}"} for s in plan["screens"]
    ]


def screen_parts(v) -> tuple[str, dict | None]:
    """A screen step's output: its code and notes (older versions kept only the code)."""
    if isinstance(v, str):
        return v, None
    if isinstance(v, dict):
        return str(v.get("code") or ""), v.get("notes") if isinstance(v.get("notes"), dict) else None
    return "", None


def app_header(plan: dict) -> str:
    """The app's shell, written in code from the plan: the title, the brand letter and the navigation."""
    ns = "ui" if plan.get("foundation") == "shadcn" else "kit"
    nav = [
        {"id": s["id"], "label": s["title"], "icon": s.get("icon") or ("LayoutDashboard" if ns == "ui" else "home")}
        for s in plan["screens"]
        if s.get("nav", True)
    ]
    shell = {"title": plan["title"], "brand": plan["brand"], "home": plan["screens"][0]["id"], "nav": nav}
    if ns == "kit":
        head = "const { html, icon, fmt, badge, db } = kit;\n"
    else:
        head = "const { html, db, useDb, fmt, toast, go, icons: I, React } = ui;\n"
    return head + f"{ns}.app({json.dumps(shell, ensure_ascii=False)});\n"


def check_database(d: dict) -> list[str]:
    try:
        con = sqlite3.connect(":memory:")
        con.executescript(d["schema_sql"])
        if d["seed_sql"].strip():
            con.executescript(d["seed_sql"])
        tables = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")]
    except sqlite3.Error as e:
        return [f"The SQL doesn't run in SQLite: {e}"]
    finally:
        con.close()
    return [] if tables else ["The schema creates no tables."]


def block(code: str) -> str:
    """A screen's code in its own block, so names it declares can't clash with another screen's."""
    return "{\n" + code.strip() + "\n}\n"


_ACTIONS_CALL = re.compile(r"(?:kit|ui)\.actions\(\s*\{")
_IDENT = re.compile(r"[A-Za-z_$][\w$]*")


def action_names(code: str) -> list[str]:
    """The top-level keys of each kit.actions({...}) call: the action names, not keys nested inside them."""
    names: list[str] = []
    for m in _ACTIONS_CALL.finditer(code):
        i, depth, quote = m.end(), 0, ""
        expect_key = True
        while i < len(code):
            ch = code[i]
            if quote:
                if ch == "\\":
                    i += 2
                    continue
                if ch == quote:
                    quote = ""
            elif ch in "\"'`":
                quote = ch
            elif ch in "{([":
                depth += 1
            elif ch in "})]":
                if depth == 0:
                    break
                depth -= 1
            elif depth == 0 and ch == ",":
                expect_key = True
            elif depth == 0 and expect_key and (k := _IDENT.match(code, i)):
                rest = code[k.end() :].lstrip()
                if rest.startswith(":") or rest.startswith("("):
                    names.append(k.group())
                expect_key = False
                i = k.end()
                continue
            i += 1
    return names


def _kit_rules(plan: dict, sid: str) -> str:
    """This screen's kit, said up front (the spec's example uses the other kit, and models copy examples)."""
    if plan.get("foundation") == "shadcn":
        return (
            f'Kit: shadcn. Register with ui.screen("{sid}", {{ title, render(params) {{ … }} }}) and take parts from '
            "ui (const { html, Button, Card, Empty, db, fmt } = ui). Give every list an <${Empty} …/> for no rows. "
            'One Button without a variant is the main action; every other Button has variant="outline", '
            '"secondary" or "ghost". There is no kit and no ui.actions, ui.invalid, ui.refresh or ui.confirm here: '
            "buttons use onClick and forms onSubmit (e.preventDefault()), keep fields and errors in React.useState "
            "and show an error in Field's error; write with db.run and read with ui.useDb(() => db.all(…)) so the "
            "screen updates; ui.toast for messages, ui.go(id) to move, ui.now() for the time, a Dialog to ask first."
        )
    return (
        f'Kit: kit. Register with kit.screen("{sid}", {{ title, render(params) {{ … }} }}). Give every list a '
        'kit.empty(…) for no rows. One class="btn primary" is the main action; other buttons are "btn". There is no '
        "ui and no React here: actions go in kit.actions({…})."
    )


# Parts only the kit has: a shadcn screen that calls them stops the whole prototype ("ui.actions is not a function").
_KIT_ONLY = ("actions", "invalid", "refresh", "raw", "esc", "icon", "badge", "empty", "skeleton", "confirm", "current")
_COMMENTS = re.compile(r"/\*.*?\*/|(?<![:\\])//[^\n]*", re.DOTALL)


def same_in_ui(code: str) -> str:
    """The kit's parts that ui has under the same name, renamed in code (kit.now is ui.now)."""
    return re.sub(r"\bkit\.(now|sleep|toast|go|db|fmt|html)\b", r"ui.\1", code)


def wrong_kit(foundation: str, code: str) -> list[str]:
    """Parts of the other kit, which don't exist in this one (models mix the two). Comments don't count."""
    code = _COMMENTS.sub("", code)
    if foundation == "shadcn":
        found = sorted(set(re.findall(r"\bkit\.(\w+)", code)))
        problems = (
            [f"This app uses shadcn: there is no kit here (found kit.{', kit.'.join(found)}). Use ui."] if found else []
        )
        bad = sorted({m for m in re.findall(r"\bui\.(\w+)\b", code) if m in _KIT_ONLY})
        if bad:
            problems.append(
                f"ui has no {', '.join('ui.' + b for b in bad)}: those are the other kit's. Buttons use onClick, forms "
                "onSubmit with React.useState, errors go in Field's error, and asking first uses a Dialog."
            )
        return problems
    found = sorted(set(re.findall(r"\bui\.(\w+)", code)))
    return [f"This app uses the kit: there is no ui here (found ui.{', ui.'.join(found)}). Use kit."] if found else []


def check_screen(plan: dict, sid: str, code: str, db: dict) -> list[str]:
    """One screen: it registers itself, its actions are its own, and it passes the prototype lint on its own."""
    ns = "ui" if plan.get("foundation") == "shadcn" else "kit"
    problems: list[str] = []
    if not re.search(rf"{ns}\.screen\(\s*[\"']{re.escape(sid)}[\"']", code):
        problems.append(f'Register the screen with {ns}.screen("{sid}", {{ … }}).')
    for other in plan["screens"]:
        if other["id"] != sid and re.search(rf"{ns}\.screen\(\s*[\"']{re.escape(other['id'])}[\"']", code):
            problems.append(f"Write only the {sid} screen here; {other['id']} is its own step.")
    problems += wrong_kit(plan.get("foundation", "kit"), code)
    if re.search(rf"{ns}\.app\(", code):
        problems.append(f"Don't call {ns}.app(...): the platform writes the app shell.")
    for key in action_names(code):
        if not key.startswith(f"{sid}_"):
            problems.append(f"Name the action {key!r} {sid}_{key}, so it can't clash with another screen's.")
    proto = {
        "foundation": plan.get("foundation", "kit"),
        "schema_sql": db.get("schema_sql", ""),
        "seed_sql": db.get("seed_sql", ""),
        "app_js": app_header({**plan, "screens": [s for s in plan["screens"] if s["id"] == sid]}) + block(code),
        "screens": [s for s in plan["screens"] if s["id"] == sid],
    }
    r = lint_prototype(proto)
    problems += [f"{i['rule']}: {i['detail']}" for i in r.as_dict()["issues"] if i["severity"] in ("high", "medium")]
    return problems


def _js(v) -> str:
    return json.dumps(v, ensure_ascii=False)


async def _agent(inp: StageInput, deps: Deps, name: str, schema, body: str, problems: list[str]):
    if problems:
        body += "\n\n" + data("problems", "\n".join(f"- {p}" for p in problems))
    return await run_json_agent(load_spec(name), schema, body, gateway=deps.gateway, run_id=inp.run_id)


def _screens_for_review(plan: dict, done: dict, targets: dict) -> list[dict]:
    out = []
    for s in plan["screens"]:
        code, notes = screen_parts(done.get(f"screen.{s['id']}"))
        out.append(
            {
                "id": s["id"],
                "title": s["title"],
                "job": s["job"],
                "nav": s.get("nav", True),
                "code": code[:3500],
                "notes": notes,
                "checks": [c for c in measure_screen(code, s, targets) if not c["ok"]],
            }
        )
    return out


async def design_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    """One step. Checked in code; ok=False sends the problems back for another try."""
    look = ctx.get("look") or {}
    reqs = ctx.get("requirements") or []
    given = ctx.get("given") or {}
    journeys = given.get("journeys") or []
    define = _earlier("define", ctx, done)
    understand = _earlier("understand", ctx, done)
    targets = targets_of(look, define)
    body = _inputs_text(inp, look)
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    more: list[dict] = []
    redo: dict = {}
    try:
        if key == "understand":
            r = await _agent(inp, deps, "design-researcher", DesignUnderstand, body, problems)
            out, probs = r.output, check_understand(r.output)
        elif key == "define":
            body += "\n\n" + data("requirements", _js(reqs)) + "\n\n" + data("understand", _js(understand or {}))
            if given:
                # Lean: the PM approved these; keep them and add the concept and principles.
                body += "\n\n" + data(
                    "given_personas_and_journeys", _js({k: given[k] for k in ("personas", "journeys")})
                )
            r = await _agent(inp, deps, "design-strategist", DesignDefine, body, problems)
            out = fill_define(align_given(r.output, given), reqs, bool(given))
            probs = check_define(out, reqs) + check_define_given(out, given)
        elif key == "structure":
            if reqs:
                body += "\n\n" + data("requirements", _js(reqs))
            if define:
                body += "\n\n" + data("define", _js(define)[:12000])
            prev = inp.previous or {}
            if (prev.get("prototype") or {}).get("screens"):
                body += "\n\n" + data("previous_screens", _js([s.get("title") for s in prev["prototype"]["screens"]]))
            if ctx.get("deviations"):
                body += "\n\n" + data("approved_deviations", _js([d["what"] for d in ctx["deviations"]]))
            r = await _agent(inp, deps, "design-planner", DesignPlan, body, problems)
            out = r.output
            if look:
                out["foundation"] = "shadcn"  # a product with a design system is designed on shadcn with its brand
            probs = check_plan(out, reqs) + check_structure(out, define) + journey_steps_ok(out, journeys)
            more = [] if probs else _sections(out)
        elif key == "review":
            plan = _plan(ctx, done)
            body = data("define", _js(define or {})[:8000]) + "\n\n" + data("plan", _js(plan)[:8000])
            body += "\n\n" + data("screens", _js(_screens_for_review(plan, done, targets))[:40000])
            if journeys:
                body += "\n\n" + data("key_journeys", _js(journeys)) + "\n\n" + data("nfr", _js(given.get("nfr") or {}))
            r = await _agent(inp, deps, "design-critic", DesignReview, body, problems)
            out = r.output
            probs = check_review(out, {s["id"] for s in plan["screens"]}) + check_fast_path_review(out, journeys)
            redo = {} if probs else sent_back(out, [s["id"] for s in plan["screens"]])
        elif key == "handoff":
            plan = _plan(ctx, done)
            notes = {s["id"]: screen_parts(done.get(f"screen.{s['id']}"))[1] for s in plan["screens"]}
            body = data("understand", _js(understand or {})) + "\n\n" + data("define", _js(define or {})[:8000])
            body += "\n\n" + data("plan", _js(plan)[:8000]) + "\n\n" + data("notes", _js(notes)[:16000])
            body += "\n\n" + data("review", _js(done.get("review") or {})[:6000])
            if given.get("nfr"):
                body += "\n\n" + data("nfr", _js(given["nfr"]))
            r = await _agent(inp, deps, "design-handoff", DesignHandoff, body, problems)
            out = r.output
            probs = check_handoff(out, define, understand) + check_meets_nfrs(out, given.get("nfr") or {})
        elif key == "database":
            plan = _plan(ctx, done)
            body += "\n\n" + data("plan", _js(plan)[:12000])
            r = await _agent(inp, deps, "design-database-writer", DesignDatabase, body, problems)
            out, probs = r.output, check_database(r.output)
        else:
            plan = _plan(ctx, done)
            sid = key.removeprefix("screen.")
            screen = next(s for s in plan["screens"] if s["id"] == sid)
            body += "\n\n" + data("plan", _js(plan)[:12000])
            if define:
                body += "\n\n" + data("define", _js({k: define[k] for k in ("personas", "journeys")})[:6000])
            body += "\n\n" + data("targets", _js(targets))
            body += "\n\n" + data("database", _js(done.get("database") or {})[:20000])
            body += "\n\n" + data("screen", _js(screen))
            written = [k.removeprefix("screen.") for k in done if k.startswith("screen.")]
            body += "\n\n" + data("screens_written", _js(written))
            body += "\n\n" + _kit_rules(plan, sid)
            if targets.get("large_text"):
                body += " Large text is needed: no text-xs or text sizes under 14px anywhere."
            r = await _agent(inp, deps, "screen-writer", DesignScreen, body, problems)
            code, notes = one_primary(r.output["code"]), r.output.get("notes")
            if targets.get("large_text"):
                code = no_small_text(code)
            if plan.get("foundation") == "shadcn":
                code = same_in_ui(code)
            checks = measure_screen(code, screen, targets)
            probs = check_screen(plan, sid, code, done.get("database") or {})
            probs += [f"{c['check']}: {c['detail']}." for c in checks if not c["ok"] and c["severity"] == "high"]
            probs += check_notes(notes, checks)
            out = {"code": code, "notes": notes}
    except AgentOutputError as e:
        return {"key": key, "ok": False, "output": None, "problems": [_plain(e)]}
    res = {"key": key, "ok": not probs, "output": out, "problems": probs, "call": _call([r])}
    if more:
        res["more"] = more
    if redo:
        res["redo"] = redo
    return res


async def design_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    """Last step: put the screens together on the app shell, add the product's look, lint it all. No model call."""
    plan, look, devs = _plan(ctx, done), ctx.get("look") or {}, ctx.get("deviations") or []
    db = done.get("database") or {}
    parts = {s["id"]: screen_parts(done.get(f"screen.{s['id']}")) for s in plan["screens"]}
    screens = {sid: code for sid, (code, _) in parts.items()}
    missing = [s["title"] for s in plan["screens"] if not screens[s["id"]]]
    if missing or not db:
        raise AgentOutputError(f"the design is missing steps: {', '.join(missing or ['the database'])}")
    proto = {
        "title": plan["title"],
        "brand": plan["brand"],
        "accent": plan.get("accent", "indigo"),
        "foundation": plan.get("foundation", "kit"),
        "schema_sql": db["schema_sql"],
        "seed_sql": db["seed_sql"],
        "app_js": app_header(plan) + "".join(block(screens[s["id"]]) for s in plan["screens"]),
        "screens": [{"id": s["id"], "title": s["title"], "job": s["job"]} for s in plan["screens"]],
        "try_this": plan["try_this"],
        "principles": plan["principles"],
    }
    proto = apply_look(proto, look, devs)
    r = lint_prototype(proto)
    if look:
        lint_against_look(proto, look, r)
    for d in devs:
        r.passed.append(f"Approved deviation: {d['what']}" + (f" ({d['reason']})" if d.get("reason") else ""))
    lint = r.as_dict()
    proto["critique"] = {"score": _score(lint["issues"]), "passed": lint["passed"], "issues": lint["issues"]}
    req_map = [{"screen": s["title"], "id": s["id"], "covers": s["covers"]} for s in plan["screens"]]
    define = _earlier("define", ctx, done)
    pack = build_pack(
        plan=plan,
        screens=parts,
        look=look,
        reqs=ctx.get("requirements") or [],
        understand=_earlier("understand", ctx, done),
        define=define,
        review=done.get("review") if isinstance(done.get("review"), dict) else None,
        handoff=done.get("handoff") if isinstance(done.get("handoff"), dict) else None,
        targets=targets_of(look, define),
        quick=bool(ctx.get("quick")),
    )
    if given := ctx.get("given") or {}:
        pack["fast_path"] = fast_path(plan, given.get("journeys") or [], screens, given.get("nfr") or {})
        pack["meets_nfrs"] = ((done.get("handoff") or {}) if isinstance(done.get("handoff"), dict) else {}).get(
            "meets_nfrs"
        ) or []
        pack["nfr"] = given.get("nfr") or {}
    output = {
        "prototype": proto,
        "doc": document(plan["title"], plan, pack),
        "pack": pack,
        "architecture": {"nodes": [], "edges": []},
        "decisions": [],
        "api_changes": [],
        "ux": {"screens": [], "flow": []},
        "design_system": (look.get("design_system") if look else None),
        "lint": lint,
        "deviations": devs,
        "readiness": ctx.get("readiness"),
        "requirement_map": req_map,
        "not_on_screen": plan.get("not_on_screen") or [],
        # What a later change keeps when it redoes only some screens.
        "built": {
            "plan": plan,
            "database": db,
            "screens": {sid: done.get(f"screen.{sid}") for sid in screens},
            "understand": pack["understand"],
            "define": pack["define"],
        },
    }
    covered = len({c for s in plan["screens"] for c in s["covers"]})
    summary = (
        f"{len(plan['screens'])} screens covering {covered} requirements, design score {proto['critique']['score']}"
    )
    if look:
        ds = look.get("design_system") or {}
        summary += f", with {ds.get('name')} v{ds.get('version')}"
    if devs:
        summary += f", {len(devs)} approved deviation{'s' if len(devs) != 1 else ''}"
    if pack["review"]:
        summary += f", review {pack['review']['score']}/100"
    if slow := [f["task"] for f in pack.get("fast_path") or [] if not f["ok"]]:
        summary += f", {len(slow)} journey{'s' if len(slow) != 1 else ''} slower than it should be"
    if ctx.get("unmatched"):
        names = ", ".join(f'"{u}"' for u in ctx["unmatched"])
        summary += f". The change named {names}, which matches no screen, so every screen was redesigned"
    return StageResult(output, summary, [])
