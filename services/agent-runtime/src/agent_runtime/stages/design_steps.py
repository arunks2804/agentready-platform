"""Stage 2 step by step: plan the screens, write the database, then one screen per step, then put it together.

The run workflow runs these as separate Temporal steps, like the MRD and PRD: each step is checked in code and redone
with the problems found, and a change pointed at one screen redoes only that screen. The look (brand, component
styles, maps) still comes from the product, never from the model (see design.apply_look).
"""

from __future__ import annotations

import json
import re
import sqlite3

from ..design_lint import lint_against_look, lint_prototype
from ..prd_sections import prd_markdown
from ..runner import AgentOutputError, run_json_agent
from ..schemas import DesignDatabase, DesignPlan, DesignScreen
from ..specs import load_spec
from . import Deps, StageInput, StageResult, data, product_block, product_of, requested_parts, requests_block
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


def prd_requirements(prd: dict) -> list[dict]:
    """The PRD's functional requirements (id, priority, text); empty for a PRD without sections."""
    secs = prd.get("sections") if isinstance(prd.get("sections"), dict) else {}
    items = (secs.get("requirements") or {}).get("items") or []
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
    keep = {"database": built["database"]}
    for s in plan["screens"]:
        if s["id"] not in redo and s["id"] in (built.get("screens") or {}):
            keep[f"screen.{s['id']}"] = built["screens"][s["id"]]
    return plan, keep


async def design_prepare(inp: StageInput, deps: Deps) -> dict:
    """Step 1: design readiness, then plan the screens and map each requirement to one."""
    look = product_of(inp).get("look") or {}
    reqs = prd_requirements(_prd_output(inp))
    prev = inp.previous or {}
    req = requests_block(inp)
    ctx = {
        "look": look,
        "requests": req,
        "deviations": deviations_of(inp),
        "readiness": readiness(inp, look, reqs),
        "requirements": reqs,
    }
    kept = _kept(inp, prev)
    if kept is not None:
        plan, keep = kept
        ctx["plan"] = plan
        return {"context": ctx, "sections": _sections(plan), "keep": keep, "call": None}

    spec = load_spec("design-planner")
    body = _inputs_text(inp, look)
    if reqs:
        body += "\n\n" + data("requirements", json.dumps(reqs, ensure_ascii=False))
    if prev.get("prototype"):
        body += "\n\n" + data("previous_screens", json.dumps([s.get("title") for s in prev["prototype"]["screens"]]))
    if ctx["deviations"]:
        body += "\n\n" + data("approved_deviations", json.dumps([d["what"] for d in ctx["deviations"]]))
    if req:
        body += "\n\n" + req
    calls, problems = [], []
    for _ in range(PLAN_TRIES):
        r = await run_json_agent(
            spec,
            DesignPlan,
            body + ("\n\n" + data("problems", "\n".join(f"- {p}" for p in problems)) if problems else ""),
            gateway=deps.gateway,
            run_id=inp.run_id,
        )
        calls.append(r)
        problems = check_plan(r.output, reqs)
        if not problems:
            break
    else:
        raise AgentOutputError(f"the screen plan still misses requirements: {'; '.join(problems)[:500]}")
    plan = r.output
    if look:
        plan["foundation"] = "shadcn"  # a product with a design system is designed on shadcn with its brand
    ctx["plan"] = plan
    return {"context": ctx, "sections": _sections(plan), "call": _call(calls)}


def _sections(plan: dict) -> list[dict]:
    return [{"key": "database", "title": "Database and sample data"}] + [
        {"key": f"screen.{s['id']}", "title": f"Screen: {s['title']}"} for s in plan["screens"]
    ]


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


def check_screen(plan: dict, sid: str, code: str, db: dict) -> list[str]:
    """One screen: it registers itself, its actions are its own, and it passes the prototype lint on its own."""
    ns = "ui" if plan.get("foundation") == "shadcn" else "kit"
    problems: list[str] = []
    if not re.search(rf"{ns}\.screen\(\s*[\"']{re.escape(sid)}[\"']", code):
        problems.append(f'Register the screen with {ns}.screen("{sid}", {{ … }}).')
    for other in plan["screens"]:
        if other["id"] != sid and re.search(rf"{ns}\.screen\(\s*[\"']{re.escape(other['id'])}[\"']", code):
            problems.append(f"Write only the {sid} screen here; {other['id']} is its own step.")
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


async def design_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    """One step: the database, or one screen. Checked in code; ok=False sends the problems back for another try."""
    plan, look = ctx["plan"], ctx.get("look") or {}
    body = _inputs_text(inp, look) + "\n\n" + data("plan", json.dumps(plan, ensure_ascii=False)[:12000])
    if problems:
        body += "\n\n" + data("problems", "\n".join(f"- {p}" for p in problems))
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    try:
        if key == "database":
            r = await run_json_agent(
                load_spec("design-database-writer"), DesignDatabase, body, gateway=deps.gateway, run_id=inp.run_id
            )
            probs = check_database(r.output)
        else:
            sid = key.removeprefix("screen.")
            screen = next(s for s in plan["screens"] if s["id"] == sid)
            body += "\n\n" + data("database", json.dumps(done.get("database") or {}, ensure_ascii=False)[:20000])
            body += "\n\n" + data("screen", json.dumps(screen, ensure_ascii=False))
            written = [k.removeprefix("screen.") for k in done if k.startswith("screen.")]
            body += "\n\n" + data("screens_written", json.dumps(written))
            r = await run_json_agent(
                load_spec("screen-writer"), DesignScreen, body, gateway=deps.gateway, run_id=inp.run_id
            )
            probs = check_screen(plan, sid, r.output["code"], done.get("database") or {})
    except AgentOutputError as e:
        return {"key": key, "ok": False, "output": None, "problems": [f"The answer wasn't usable JSON: {e}"[:400]]}
    out = r.output if key == "database" else r.output["code"]
    return {"key": key, "ok": not probs, "output": out, "problems": probs, "call": _call([r])}


async def design_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    """Last step: put the screens together on the app shell, add the product's look, lint it all. No model call."""
    plan, look, devs = ctx["plan"], ctx.get("look") or {}, ctx.get("deviations") or []
    db = done.get("database") or {}
    screens = {s["id"]: done.get(f"screen.{s['id']}", "") for s in plan["screens"]}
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
    output = {
        "prototype": proto,
        "doc": plan.get("doc") or "",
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
        "built": {"plan": plan, "database": db, "screens": screens},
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
    return StageResult(output, summary, [])
