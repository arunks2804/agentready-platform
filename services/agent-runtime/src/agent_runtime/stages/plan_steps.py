"""The lean flow's Build plan, run once per run as checked Temporal steps (docs/plans/lean-flow.md).

Stage 3: readiness (code), the light architecture, the contracts as files (`schema.sql`, `openapi.yaml`), assemble.
Stage 4: readiness (code), the technical stories, assemble.

The models write; code checks what a person shouldn't have to spot: the architecture starts from one service and one
database and every addition names the NFR number that needs it; every user story has a flow, an endpoint and its
acceptance criteria covered; every endpoint and table belongs to a story; no story depends on itself in a loop.

The outputs keep the keys later stages read (stage 3's `runtime`, `architecture`, `api_changes`, `data_model`;
stage 4's `stories` and `order`), so the story phase works the same in both flows."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime

import yaml

from ..schemas import LeanArchitecture, LeanContracts, TechStories
from . import Deps, StageInput, StageResult, data, product_block, requested_parts, requests_block
from .lean_steps import _ask, _stage
from .plan import build_order
from .tech_diagrams import diagrams

# The simplest shape needs no reason: people use it through a client, one service, one database, outside services.
FREE = {"client": 99, "external": 99, "service": 1, "store": 1}
METHODS = ("get", "post", "put", "patch", "delete")
# A whole app can need many stories: milestones keep them readable, so the cap is only a guard against runaway output.
MAX_TECH_STORIES = 40

# An addition must name an NFR whose number is big enough to need it. Below these, one service and one database do.
NEEDS = {
    "users_at_launch": lambda n: n.get("users_at_launch", 0) >= 100_000,
    "users_in_a_year": lambda n: n.get("users_in_a_year", 0) >= 100_000,
    "peak_requests_per_second": lambda n: n.get("peak_requests_per_second", 0) >= 200,
    "uptime_percent": lambda n: n.get("uptime_percent", 0) >= 99.9,
    "hosting_regions": lambda n: len(n.get("hosting_regions") or []) > 1,
    "concurrent_users": lambda n: n.get("concurrent_users", 0) >= 1000,
    # A cache is worth it when answers must feel instant.
    "response_ms_p95": lambda n: 0 < n.get("response_ms_p95", 10**9) < 300,
    "answer_seconds": lambda n: 0 < (n.get("answer_seconds") or 10**9) <= 2,
    "data_sensitivity": lambda n: n.get("data_sensitivity") in ("financial", "health"),
}

_TABLE = re.compile(r"create\s+table\s+(?:if\s+not\s+exists\s+)?\"?([a-z_][a-z0-9_]*)\"?\s*\(", re.I)
_REF = re.compile(r"references\s+\"?([a-z_][a-z0-9_]*)\"?", re.I)
_DANGER = re.compile(r"\b(drop|truncate|grant|revoke|alter\s+system|copy)\b|\bcreate\s+(role|user|extension)\b", re.I)


# ---------- inputs ----------


def user_stories(inp: StageInput) -> list[dict]:
    """What the tech plan must cover, one entry per requirement with its checks as `criteria`: a Requirements doc's
    first-release requirements (done-when checks), or an older lean spec's user stories (Given/When/Then)."""
    spec = _stage(inp, 1)
    if spec.get("flow") != "lean":
        return []
    if spec.get("kind") == "requirements":
        return [
            {"id": r["id"], "priority": r.get("priority", ""), "as_a": r.get("persona", ""), "i_can": r.get("text", ""),
             "criteria": list(r.get("done_when") or [])}
            for r in spec.get("requirements") or []
            if isinstance(r, dict) and r.get("id") and r.get("release", "first") == "first"
        ]  # fmt: skip
    return [s for s in spec.get("stories") or [] if isinstance(s, dict) and s.get("id")]


def nfr_of(inp: StageInput) -> dict:
    """The run's NFRs. An older spec's `regions` is read as `hosting_regions`."""
    n = _stage(inp, 1).get("nfr")
    if not isinstance(n, dict):
        return {}
    n = dict(n)
    if "regions" in n and "hosting_regions" not in n:
        n["hosting_regions"] = n.pop("regions")
    return n


def criteria_ids(stories: list[dict]) -> list[str]:
    return [f"{s['id']}.{k}" for s in stories for k in range(1, len(s.get("criteria") or []) + 1)]


def _screens(inp: StageInput) -> tuple[set[str], set[str]]:
    plan = ((_stage(inp, 2).get("built") or {}).get("plan")) or {}
    on = {c for s in plan.get("screens") or [] for c in s.get("covers") or []}
    off = {o.get("id") for o in plan.get("not_on_screen") or [] if isinstance(o, dict)}
    return on, off


def _story_lines(stories: list[dict]) -> str:
    out = []
    for s in stories:
        out.append(f"{s['id']} [{s.get('priority', '')}] As {s.get('as_a')}, I can {s.get('i_can')}")
        for k, c in enumerate(s.get("criteria") or [], 1):
            text = c if isinstance(c, str) else f"Given {c.get('given')}, when {c.get('when')}, then {c.get('then')}"
            out.append(f"  {s['id']}.{k} {text}")
    return "\n".join(out)


# ---------- checks ----------


NFR_KEYS = (
    "response_ms_p95", "answer_seconds", "concurrent_users", "peak_requests_per_second", "users_at_launch",
    "users_in_a_year", "data_sensitivity", "uptime_percent", "hosting_regions", "monthly_cost_limit_usd",
)  # fmt: skip


def nfrs_set(nfr: dict) -> list[str]:
    """The NFRs a run has numbers for (an empty list of regions or a missing number doesn't count)."""
    return [k for k in NFR_KEYS if nfr.get(k) not in (None, "", [])]


def check_nfr_plan(a: dict, nfr: dict) -> list[str]:
    """Every NFR gets one row saying how it's met and where it's tested; the cost stays within the limit."""
    problems: list[str] = []
    rows = [r["nfr"] for r in a.get("nfr_plan") or []]
    problems += [f"nfr_plan has {k} twice: one row each." for k in sorted({k for k in rows if rows.count(k) > 1})]
    if missing := [k for k in nfrs_set(nfr) if k not in rows]:
        problems.append(f"Say how each NFR is met: add nfr_plan rows for {', '.join(missing)}.")
    if extra := [k for k in rows if k not in nfrs_set(nfr)]:
        problems.append(f"nfr_plan has rows for NFRs this run doesn't set: {', '.join(sorted(set(extra)))}.")
    limit = nfr.get("monthly_cost_limit_usd")
    if limit is not None and a["monthly_cost_usd"] > limit:
        problems.append(
            f"About ${a['monthly_cost_usd']:,.0f} a month is over the ${limit:,.0f} limit: choose a lighter shape, "
            "or say in cost_note which NFR to relax."
        )
    return problems


def check_architecture(a: dict, stories: list[dict], nfr: dict, need_plan: bool = False) -> list[str]:
    problems: list[str] = check_nfr_plan(a, nfr) if need_plan else []
    ids = [p["id"] for p in a["parts"]]
    problems += [f"Part id {i!r} is used twice." for i in sorted({i for i in ids if ids.count(i) > 1})]
    for e in a["links"]:
        for end in (e.get("from") or e.get("from_"), e.get("to")):
            if end not in ids:
                problems.append(f"A link points at {end!r}, which isn't a part.")
    used = {e.get("from") or e.get("from_") for e in a["links"]} | {e["to"] for e in a["links"]}
    used |= {p for f in a["flows"] for p in f["parts"]}
    problems += [f"{i} isn't used by any link or flow: remove it." for i in ids if i not in used]
    # The simplest shape first: anything beyond it names the NFR number that needs it.
    added = {x["part"]: x for x in a["additions"]}
    seen: dict[str, int] = {}
    for p in a["parts"]:
        seen[p["kind"]] = seen.get(p["kind"], 0) + 1
        if seen[p["kind"]] > FREE.get(p["kind"], 0) and p["id"] not in added:
            problems.append(
                f"{p['id']} ({p['kind']}) goes beyond one service and one database: add it to additions with "
                "the NFR number that needs it, or leave it out."
            )
    for x in a["additions"]:
        if x["part"] not in ids:
            problems.append(f"Addition {x['part']!r} isn't a part.")
        elif nfr and (need := NEEDS.get(x["nfr"])) and not need(nfr):
            problems.append(
                f"{x['part']} is justified by {x['nfr']} = {nfr.get(x['nfr'])}, which one service and one database "
                "handle: leave it out."
            )
    flows = {f["story"] for f in a["flows"]}
    for f in a["flows"]:
        problems += [
            f"{f['story']}'s flow passes through {p!r}, which isn't a part." for p in f["parts"] if p not in ids
        ]
    problems += [f"{s['id']} has no flow: show which parts it passes through." for s in stories if s["id"] not in flows]
    return problems


def tables_in(sql: str) -> list[str]:
    return [t.lower() for t in _TABLE.findall(sql)]


def operations(doc: dict) -> dict[str, dict]:
    """'METHOD /path' -> operation, from a parsed OpenAPI document."""
    out = {}
    for path, item in (doc.get("paths") or {}).items():
        if not isinstance(item, dict):
            continue
        for m in METHODS:
            if isinstance(item.get(m), dict):
                out[f"{m.upper()} {path}"] = item[m]
    return out


def _refs(node, found: list[str]) -> list[str]:
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "$ref" and isinstance(v, str):
                found.append(v)
            else:
                _refs(v, found)
    elif isinstance(node, list):
        for v in node:
            _refs(v, found)
    return found


def _resolves(doc: dict, ref: str) -> bool:
    if not ref.startswith("#/"):
        return False  # only local references: the contract is one file
    node = doc
    for part in ref[2:].split("/"):
        if not isinstance(node, dict) or part not in node:
            return False
        node = node[part]
    return True


def parse_openapi(text: str) -> tuple[dict, list[str]]:
    try:
        doc = yaml.safe_load(text)
    except yaml.YAMLError as e:
        return {}, [f"openapi.yaml isn't valid YAML: {str(e)[:200]}"]
    if not isinstance(doc, dict):
        return {}, ["openapi.yaml must be a mapping with openapi, info and paths."]
    problems = []
    if not str(doc.get("openapi", "")).startswith("3."):
        problems.append("openapi.yaml must say openapi: 3.0.3 (or another 3.x).")
    if not isinstance(doc.get("info"), dict) or not doc["info"].get("title"):
        problems.append("openapi.yaml needs info with a title and version.")
    if not operations(doc):
        problems.append("openapi.yaml has no operations under paths.")
    return doc, problems


def check_contracts(c: dict, stories: list[dict]) -> list[str]:
    sql = c["schema_sql"]
    problems: list[str] = []
    if m := _DANGER.search(sql):
        problems.append(f"schema.sql only creates tables and indexes; remove {m.group(0)!r}.")
    tables = tables_in(sql)
    if not tables:
        problems.append("schema.sql has no CREATE TABLE.")
    problems += [f"Table {t} is created twice." for t in sorted({t for t in tables if tables.count(t) > 1})]
    problems += [
        f"A foreign key references {r}, which isn't a table."
        for r in {r.lower() for r in _REF.findall(sql)} - set(tables)
    ]
    if sql.count("(") != sql.count(")"):
        problems.append("schema.sql's brackets don't match.")
    doc, probs = parse_openapi(c["openapi_yaml"])
    problems += probs
    ops = operations(doc)
    for key, op in ops.items():
        if not op.get("responses"):
            problems.append(f"{key} has no responses.")
        xt = op.get("x-tables")
        if not isinstance(xt, list) or not xt:
            problems.append(f"{key} doesn't list the tables it uses in x-tables.")
        else:
            problems += [
                f"{key} uses table {t}, which schema.sql doesn't create." for t in xt if str(t).lower() not in tables
            ]
    problems += [
        f"The reference {r} doesn't point at anything in openapi.yaml."
        for r in sorted(set(_refs(doc, [])))
        if not _resolves(doc, r)
    ]
    mapped = {}
    for se in c["story_endpoints"]:
        mapped.setdefault(se["story"], []).extend(se["endpoints"])
        problems += [
            f"{se['story']} uses {e}, which isn't in openapi.yaml." for e in se["endpoints"] if ops and e not in ops
        ]
    problems += [f"{s['id']} has no endpoint: say which ones it calls." for s in stories if s["id"] not in mapped]
    return problems


def find_cycle(stories: list[dict]) -> list[str]:
    deps = {s["id"]: list(s.get("depends_on") or []) for s in stories}
    state: dict[str, int] = {}
    path: list[str] = []

    def visit(n: str) -> list[str]:
        state[n] = 1
        path.append(n)
        for d in deps.get(n, []):
            if state.get(d) == 1:
                return path[path.index(d) :] + [d]
            if d in deps and not state.get(d) and (c := visit(d)):
                return c
        state[n] = 2
        path.pop()
        return []

    for n in deps:
        if not state.get(n) and (c := visit(n)):
            return c
    return []


def is_bug(inp: StageInput) -> bool:
    return inp.inputs.get("start_from") == "bug"


def check_milestones(t: dict) -> list[str]:
    """Every story is in exactly one milestone, and nothing depends on a story in a later milestone."""
    problems: list[str] = []
    ids = {s["id"] for s in t["stories"]}
    where: dict[str, int] = {}
    mids = [m["id"] for m in t.get("milestones") or []]
    problems += [f"Milestone id {i} is used twice." for i in sorted({i for i in mids if mids.count(i) > 1})]
    for k, m in enumerate(t.get("milestones") or []):
        for sid in m["stories"]:
            if sid not in ids:
                problems.append(f"{m['id']} lists {sid}, which isn't a story.")
            elif sid in where:
                problems.append(f"{sid} is in more than one milestone.")
            else:
                where[sid] = k
    problems += [f"{i} isn't in any milestone." for i in sorted(ids - set(where))]
    for s in t["stories"]:
        for d in s["depends_on"]:
            if s["id"] in where and d in where and where[d] > where[s["id"]]:
                problems.append(f"{s['id']} depends on {d}, which is in a later milestone: move one of them.")
    return problems


def check_tech_stories(t: dict, stories: list[dict], contracts: dict, bug: bool = False) -> list[str]:
    problems: list[str] = []
    techs = t["stories"]
    ids = [s["id"] for s in techs]
    problems += [f"Story id {i} is used twice." for i in sorted({i for i in ids if ids.count(i) > 1})]
    want = "B-" if bug else "S-"
    problems += [f"Story id {i} must start with {want} in this run." for i in ids if not i.startswith(want)]
    problems += check_milestones(t)
    known_us = {s["id"] for s in stories}
    for s in techs:
        problems += [f"{s['id']} depends on {d}, which isn't a story." for d in s["depends_on"] if d not in ids]
        problems += [
            f"{s['id']} names {u}, which isn't a user story."
            for u in s["user_stories"]
            if known_us and u not in known_us
        ]
    if cycle := find_cycle(techs):
        problems.append(f"The stories depend on each other in a loop: {' -> '.join(cycle)}.")
    if bug:
        # A bug run fixes one thing: the fewest stories that fix it, not the whole feature again.
        if len(techs) > 3:
            problems.append(f"{len(techs)} stories for one bug; use at most 3 (ideally one).")
        return problems
    covered = {c for s in techs for c in s["criteria"]}
    problems += [
        f"Acceptance criterion {c} isn't covered by any story." for c in criteria_ids(stories) if c not in covered
    ]
    if contracts:
        doc, _ = parse_openapi(contracts.get("openapi_yaml") or "")
        owned_e = {e for s in techs for e in s["endpoints"]}
        owned_t = {x for s in techs for x in s["tables"]}
        problems += [f"Endpoint {e} doesn't belong to any story." for e in operations(doc) if e not in owned_e]
        problems += [
            f"Table {x} doesn't belong to any story."
            for x in tables_in(contracts.get("schema_sql") or "")
            if x not in owned_t
        ]
    if len(techs) > MAX_TECH_STORIES:
        problems.append(f"{len(techs)} stories; at most {MAX_TECH_STORIES} per run (merge small ones).")
    return problems


# ---------- stage 3: architecture and contracts ----------

PLAN_STEPS = [("shape", "Light architecture"), ("contracts", "Contracts: schema.sql and openapi.yaml")]


def _readiness(inp: StageInput, stories: list[dict]) -> dict:
    on, off = _screens(inp)
    missing = [s["id"] for s in stories if s["id"] not in on and s["id"] not in off]
    checks = [
        {
            "check": "User stories with acceptance criteria",
            "ok": bool(stories) and all(s.get("criteria") for s in stories),
        },
        {"check": "NFRs as numbers", "ok": bool(nfr_of(inp))},
        {"check": "An approved design", "ok": bool(_stage(inp, 2))},
        {
            "check": "Every user story has a screen or a reason",
            "ok": not missing,
            "note": f"No screen for {', '.join(missing)}: the architecture plans them from the spec."
            if missing
            else "",
        },
    ]
    verdict = "ready" if all(c["ok"] for c in checks) else ("ready_with_gaps" if checks[0]["ok"] else "not_ready")
    return {"verdict": verdict, "checks": checks}


async def build_plan_prepare(inp: StageInput, deps: Deps) -> dict:
    stories = user_stories(inp)
    ctx = {"readiness": _readiness(inp, stories), "requests": requests_block(inp)}
    sections = [{"key": k, "title": t} for k, t in PLAN_STEPS]
    built = (inp.previous or {}).get("built") or {}
    keep = {}
    if (parts := requested_parts(inp)) is not None and built:
        # A change to the contracts keeps the architecture; a change to the shape redoes both.
        keep = {} if "shape" in parts else {k: built[k] for k, _ in PLAN_STEPS if k in built and k not in parts}
    return {"context": ctx, "sections": sections, "keep": keep, "call": None}


def _base(inp: StageInput, stories: list[dict]) -> str:
    spec = _stage(inp, 1)
    body = [data("user_stories", _story_lines(stories) or str(spec.get("prd") or "")[:12000])]
    if n := nfr_of(inp):
        body.append(data("nfr", json.dumps(n)))
    if p := product_block(inp):
        body.append(p)
    return "\n\n".join(body)


async def build_plan_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    stories = user_stories(inp)
    body = _base(inp, stories)
    prev = ((inp.previous or {}).get("built") or {}).get(key)
    if prev:
        body += "\n\n" + data("previous_version", json.dumps(prev)[:12000])
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    if key == "shape":
        nfr = nfr_of(inp)
        # The Requirements doc's NFRs each need a row in the plan; an older spec's didn't ask for one.
        need = _stage(inp, 1).get("kind") == "requirements"
        return await _ask(inp, deps, key, "lean-architect", LeanArchitecture, body, problems,
                          lambda o: check_architecture(o, stories, nfr, need))  # fmt: skip
    shape = done.get("shape") or {}
    body += "\n\n" + data("architecture", json.dumps(shape)[:8000])
    db = ((_stage(inp, 2).get("built") or {}).get("database")) or {}
    if db.get("schema_sql"):
        body += "\n\n" + data("prototype_schema", str(db["schema_sql"])[:8000])
    return await _ask(inp, deps, key, "contract-writer", LeanContracts, body, problems,
                      lambda o: check_contracts(o, stories))  # fmt: skip


def _columns(sql: str, table: str) -> list[str]:
    m = re.search(
        rf"create\s+table\s+(?:if\s+not\s+exists\s+)?\"?{re.escape(table)}\"?\s*\((.*?)\)\s*;", sql, re.I | re.S
    )
    if not m:
        return []
    cols = []
    for line in re.split(r",\s*\n|,(?![^(]*\))", m.group(1)):
        w = line.strip().split()
        if w and w[0].lower() not in ("primary", "foreign", "unique", "constraint", "check"):
            cols.append(w[0].strip('"'))
    return cols[:30]


def architecture_markdown(title: str, a: dict) -> str:
    lines = [
        f"# {title}: how it's built",
        "",
        f"Built with **{a['runtime']}**. About **${a['monthly_cost_usd']:,.0f} a month**: {a['cost_note']}",
        "",
    ]
    lines += [
        "## Parts",
        *[f"- **{p['label']}** ({p['kind']}){': ' + p['note'] if p['note'] else ''}" for p in a["parts"]],
        "",
    ]
    if a["additions"]:
        lines += [
            "## Added beyond one service and one database",
            *[f"- **{x['part']}**, for {x['nfr']}: {x['why']}" for x in a["additions"]],
            "",
        ]
    lines += ["## Decisions", *[f"- **{d['title']}.** {d['decision']} _Why:_ {d['why']}" for d in a["decisions"]], ""]
    if a.get("nfr_plan"):
        lines += ["## How each NFR is met", "", "| NFR | Target | How | Tested at |", "|---|---|---|---|"]
        lines += [f"| {r['nfr']} | {r['target']} | {r['how']} | {TESTED_AT[r['tested_at']]} |" for r in a["nfr_plan"]]
        lines.append("")
    lines += ["## How each requirement flows", *[f"- {f['story']}: {' → '.join(f['parts'])}" for f in a["flows"]]]
    return "\n".join(lines)


TESTED_AT = {
    "build": "Build: endpoint timings before the merge",
    "security": "Security checks",
    "preview": "Preview: a short load test",
    "after_production": "Checked after production",
}


async def build_plan_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    a, c = done["shape"], done["contracts"]
    doc, _ = parse_openapi(c["openapi_yaml"])
    ops = operations(doc)
    tables = tables_in(c["schema_sql"])
    kind = {
        "cache": "store",
        "store": "store",
        "queue": "queue",
        "client": "client",
        "service": "service",
        "external": "external",
    }
    added = {x["part"] for x in a["additions"]}
    nodes = [{"id": p["id"], "label": p["label"], "kind": kind[p["kind"]], "change": "new",
              "note": p["note"] or ("cache" if p["kind"] == "cache" else "")} for p in a["parts"]]  # fmt: skip
    edges = [
        {"from": e.get("from") or e.get("from_"), "to": e["to"], "label": e.get("label") or "", "change": "new"}
        for e in a["links"]
    ]
    stamp = datetime.now(UTC).strftime("%Y%m%d%H%M%S")
    title = str(inp.inputs.get("title") or "The product")
    out = {
        "flow": "lean",
        "doc": architecture_markdown(title, a),
        "runtime": a["runtime"],
        "architecture": {"nodes": nodes, "edges": edges},
        "decisions": [
            {
                "id": f"D-{i}",
                "title": d["title"],
                "status": "proposed",
                "context": d["why"],
                "decision": d["decision"],
                "consequences": [],
            }
            for i, d in enumerate(a["decisions"], 1)
        ],  # fmt: skip
        "api_changes": [
            {
                "service": "api",
                "method": k.split(" ", 1)[0],
                "path": k.split(" ", 1)[1],
                "summary": str(op.get("summary") or "")[:200],
                "change": "new",
            }
            for k, op in ops.items()
        ],  # fmt: skip
        "goal_map": [],
        "data_model": [
            {"name": t, "change": "new", "fields": _columns(c["schema_sql"], t), "note": ""} for t in tables
        ],
        "contracts": {
            "schema_sql": c["schema_sql"],
            "openapi_yaml": c["openapi_yaml"],
            "migration": f"migrations/{stamp}_init.sql",
            "story_endpoints": c["story_endpoints"],
        },
        "additions": a["additions"],
        "flows": a["flows"],
        "nfr_plan": a.get("nfr_plan") or [],
        "diagrams": diagrams(a, c, nfr_of(inp), _stage(inp, 1).get("journeys") or []),
        "cost": {"monthly_usd": a["monthly_cost_usd"], "note": a["cost_note"]},
        "readiness": ctx.get("readiness"),
        "built": {"shape": a, "contracts": c},
    }
    extra = f", {len(added)} addition{'s' * (len(added) != 1)} for NFRs" if added else ", one service and one database"
    summary = (
        f"Light architecture{extra}; {len(ops)} endpoints and {len(tables)} tables as contract files; "
        f"about ${a['monthly_cost_usd']:,.0f} a month"
    )
    return StageResult(out, summary, [])


# ---------- stage 4: technical stories ----------


async def tech_stories_prepare(inp: StageInput, deps: Deps) -> dict:
    arch = _stage(inp, 3)
    stories = user_stories(inp)
    checks = [
        {"check": "User stories with acceptance criteria", "ok": bool(stories)},
        {"check": "Contract files (schema.sql and openapi.yaml)", "ok": bool(arch.get("contracts"))},
    ]
    ctx = {"readiness": {"verdict": "ready" if all(c["ok"] for c in checks) else "ready_with_gaps", "checks": checks},
           "requests": requests_block(inp)}  # fmt: skip
    return {
        "context": ctx,
        "sections": [{"key": "stories", "title": "Milestones and technical stories"}],
        "call": None,
    }


async def tech_stories_section(
    inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]
) -> dict:
    stories = user_stories(inp)
    contracts = _stage(inp, 3).get("contracts") or {}
    body = _base(inp, stories)
    if contracts:
        body += "\n\n" + data("schema_sql", str(contracts.get("schema_sql") or "")[:10000])
        body += "\n\n" + data("openapi_yaml", str(contracts.get("openapi_yaml") or "")[:16000])
    if prev := (inp.previous or {}).get("stories"):
        body += "\n\n" + data("previous_version", json.dumps(prev)[:10000])
    bug = is_bug(inp)
    if bug:
        body += "\n\n" + data("bug_report", str(inp.inputs.get("brief") or "")[:4000])
        body += (
            "\n\nThis run fixes the bug in bug_report: write the fewest stories that fix it (ideally one), with ids "
            "B-1, B-2, … in one milestone. Don't plan the rest of the feature again."
        )
    if ctx.get("requests"):
        body += "\n\n" + ctx["requests"]
    return await _ask(inp, deps, key, "tech-stories", TechStories, body, problems,
                      lambda o: check_tech_stories(o, stories, contracts, bug))  # fmt: skip


async def tech_stories_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    t = done["stories"]
    us = {s["id"]: s for s in user_stories(inp)}

    def criterion(ref: str) -> str:
        sid, k = ref.rsplit(".", 1)
        cs = (us.get(sid) or {}).get("criteria") or []
        c = cs[int(k) - 1] if 0 < int(k) <= len(cs) else None
        return f"{ref}: Given {c['given']}, when {c['when']}, then {c['then']}" if c else ref

    def user_story(s: dict) -> str:
        u = us.get(s["user_stories"][0]) or {}
        return f"As {u.get('as_a')}, I can {u.get('i_can')}, so that {u.get('so_that')}" if u else s["title"]

    stories = [
        {
            "id": s["id"],
            "title": s["title"],
            "user_story": user_story(s)[:400],
            # Stories that only lay groundwork (the database) are checked by their tests, not a user's criteria.
            "acceptance": [criterion(c) for c in s["criteria"]][:8]
            or [f"Given the contracts, when {s['id']}'s tests run, then they pass"],
            "size": s["size"],
            "requirement_refs": s["user_stories"],
            "depends_on": s["depends_on"],
            "kind": s["kind"],
            "endpoints": s["endpoints"],
            "tables": s["tables"],
            "criteria": s["criteria"],
        }
        for s in t["stories"]
    ]
    total = criteria_ids(list(us.values()))
    milestones = [
        {"id": m["id"], "title": m["title"], "goal": m["goal"], "stories": m["stories"]} for m in t["milestones"]
    ]
    out = {
        "flow": "lean",
        "stories": stories,
        "order": milestone_order(stories, milestones),
        "milestones": milestones,
        "risks": t.get("risks") or [],
        "plan": tech_plan(_stage(inp, 3)),
        "notes": t.get("notes") or "",
        "coverage": {"criteria": len(total), "covered": len({c for s in stories for c in s["criteria"]} & set(total))},
        "readiness": ctx.get("readiness"),
    }
    if is_bug(inp):
        out["coverage"] = None
        if triage := (inp.previous or {}).get("triage"):
            out["triage"] = triage  # where the bug is fixed stays with the plan
    m = len(milestones)
    what = "the bug's fix" if is_bug(inp) else f"all {len(total)} acceptance criteria"
    return StageResult(
        out,
        f"Tech plan: {m} milestone{'s' * (m != 1)}, {len(stories)} stories covering {what}",
        [],
    )


def milestone_order(stories: list[dict], milestones: list[dict]) -> list[str]:
    """Build order: milestone by milestone, and within one, each story after the ones it depends on."""
    order = build_order(stories)
    rank = {sid: k for k, m in enumerate(milestones) for sid in m["stories"]}
    return sorted(order, key=lambda sid: (rank.get(sid, len(milestones)), order.index(sid)))


def tech_plan(arch: dict) -> dict:
    """What people approve in the Tech plan, from the architecture: the parts, key choices, stack, APIs and cost.
    The contract files, each story and its design stay with the agents (shown under details)."""
    if not arch:
        return {}
    nodes = (arch.get("architecture") or {}).get("nodes") or []
    return {
        "runtime": arch.get("runtime") or "",
        "parts": [{"label": n.get("label"), "kind": n.get("kind"), "note": n.get("note") or ""} for n in nodes][:20],
        "links": ((arch.get("architecture") or {}).get("edges") or [])[:40],
        "choices": [
            {"title": d.get("title"), "decision": d.get("decision"), "why": d.get("context")}
            for d in arch.get("decisions") or []
        ][:8],
        "apis": [
            f"{a.get('method')} {a.get('path')}: {a.get('summary')}".rstrip(": ") for a in arch.get("api_changes") or []
        ][:60],
        "tables": [d.get("name") for d in arch.get("data_model") or []][:40],
        "additions": arch.get("additions") or [],
        "cost": arch.get("cost"),
        "nfr_plan": arch.get("nfr_plan") or [],
        "diagrams": arch.get("diagrams") or None,
    }
