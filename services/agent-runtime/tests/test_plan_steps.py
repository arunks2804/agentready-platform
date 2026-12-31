"""The lean Build plan, step by step: light architecture, contract files and technical stories, each checked in code."""

# ruff: noqa: E501  (fixtures read better on one line)

import json

from test_activities import Gw, acts
from test_lean_steps import NFR, STORIES, run_all

from agent_runtime.stages.plan_steps import check_architecture, check_contracts, check_tech_stories, find_cycle

US = STORIES["stories"]  # US-1 and US-2, one criterion each
SPEC = {"flow": "lean", "stories": US, "nfr": NFR, "prd": "# Spec"}
DESIGN = {"built": {"plan": {"screens": [{"id": "log", "covers": ["US-1", "US-2"]}], "not_on_screen": []},
                    "database": {"schema_sql": "CREATE TABLE workouts (id uuid PRIMARY KEY);"}}}  # fmt: skip
SHAPE = {
    "runtime": "node",
    "parts": [{"id": "app", "label": "Web app", "kind": "client", "note": ""},
              {"id": "api", "label": "API", "kind": "service", "note": ""},
              {"id": "db", "label": "PostgreSQL", "kind": "store", "note": ""}],
    "links": [{"from": "app", "to": "api", "label": "HTTPS"}, {"from": "api", "to": "db", "label": "SQL"}],
    "additions": [],
    "flows": [{"story": "US-1", "parts": ["app", "api", "db"]}, {"story": "US-2", "parts": ["app", "api", "db"]}],
    "decisions": [{"title": "One service", "decision": "A Node service and PostgreSQL.", "why": "500 users need nothing more."}],
    "monthly_cost_usd": 25,
    "cost_note": "A small container and a starter database",
}  # fmt: skip
OPENAPI = """openapi: 3.0.3
info: {title: Streaks, version: 0.1.0}
paths:
  /workouts:
    post:
      summary: Log a workout
      x-tables: [workouts]
      requestBody: {content: {application/json: {schema: {$ref: '#/components/schemas/Workout'}}}}
      responses: {'201': {description: Logged}}
  /streak:
    get:
      summary: The streak
      x-tables: [workouts]
      responses: {'200': {description: Days}}
components:
  schemas:
    Workout: {type: object, properties: {done_on: {type: string}}}
"""
SQL = "CREATE TABLE users (\n  id uuid PRIMARY KEY,\n  name text NOT NULL\n);\nCREATE TABLE workouts (\n  id uuid PRIMARY KEY,\n  user_id uuid NOT NULL REFERENCES users (id),\n  done_on date NOT NULL\n);"
CONTRACTS = {"schema_sql": SQL, "openapi_yaml": OPENAPI,
             "story_endpoints": [{"story": "US-1", "endpoints": ["POST /workouts"]}, {"story": "US-2", "endpoints": ["GET /streak"]}]}  # fmt: skip
TECH = {"stories": [
    {"id": "S-1", "title": "Log a workout", "kind": "full", "user_stories": ["US-1"], "criteria": ["US-1.1"], "endpoints": ["POST /workouts"], "tables": ["users", "workouts"], "depends_on": [], "size": "M"},
    {"id": "S-2", "title": "Show the streak", "kind": "full", "user_stories": ["US-2"], "criteria": ["US-2.1"], "endpoints": ["GET /streak"], "tables": [], "depends_on": ["S-1"], "size": "S"},
], "notes": ""}  # fmt: skip

PLAN_BASE = {"run_id": "r1", "stage": 3, "agent": "architect", "template": "build-plan"}
TECH_BASE = {"run_id": "r1", "stage": 4, "agent": "planning-agent", "template": "tech-stories"}


def gw(**more):
    return Gw({"lean-architect": SHAPE, "contract-writer": CONTRACTS, "tech-stories": TECH, **more})


def stages(**more):
    return {"1": json.dumps(SPEC), "2": json.dumps(DESIGN), **more}


async def test_the_build_plan_is_a_light_architecture_and_contract_files():
    g = gw()
    fin, order = await run_all(acts(g), {**PLAN_BASE, "inputs": {"title": "Streaks", "stages": stages()}})
    assert order == ["shape", "contracts"]
    out = fin["output"]
    assert out["readiness"]["verdict"] == "ready"
    assert "US-1.1 Given I trained today" in g.sent["lean-architect"][0]
    assert "<prototype_schema>" in g.sent["contract-writer"][0] and '"api"' in g.sent["contract-writer"][0]
    # What the story phase and the run page read, worked out in code from the contract files.
    assert out["runtime"] == "node" and [n["id"] for n in out["architecture"]["nodes"]] == ["app", "api", "db"]
    assert {(a["method"], a["path"]) for a in out["api_changes"]} == {("POST", "/workouts"), ("GET", "/streak")}
    assert [t["name"] for t in out["data_model"]] == ["users", "workouts"]
    assert out["data_model"][1]["fields"] == ["id", "user_id", "done_on"]
    assert out["contracts"]["migration"].startswith("migrations/2") and out["contracts"]["migration"].endswith(
        "_init.sql"
    )
    assert fin["summary"].startswith("Light architecture, one service and one database; 2 endpoints and 2 tables")


async def test_a_queue_for_a_small_product_goes_back():
    queue = {**SHAPE, "parts": [*SHAPE["parts"], {"id": "jobs", "label": "Queue", "kind": "queue", "note": ""}],
             "links": [*SHAPE["links"], {"from": "api", "to": "jobs", "label": ""}]}  # fmt: skip
    justified = {
        **queue,
        "additions": [{"part": "jobs", "nfr": "peak_requests_per_second", "why": "Busy mornings need it"}],
    }
    replies = iter([queue, justified, SHAPE])
    g = gw(**{"lean-architect": lambda _: next(replies)})
    fin, _ = await run_all(acts(g), {**PLAN_BASE, "inputs": {"stages": stages()}})
    assert "jobs (queue) goes beyond one service and one database" in g.sent["lean-architect"][1]
    assert "justified by peak_requests_per_second = 5" in g.sent["lean-architect"][2], (
        "a small number doesn't need a queue"
    )
    assert fin["output"]["additions"] == []


def test_architecture_checks():
    assert check_architecture(SHAPE, US, NFR) == []
    big = {**NFR, "peak_requests_per_second": 800}
    cache = {**SHAPE, "parts": [*SHAPE["parts"], {"id": "cache", "label": "Redis", "kind": "cache", "note": ""}],
             "links": [*SHAPE["links"], {"from": "api", "to": "cache"}],
             "additions": [{"part": "cache", "nfr": "peak_requests_per_second", "why": "800 requests a second at peak"}]}  # fmt: skip
    assert check_architecture(cache, US, big) == [], "a big number may add a cache"
    no_flow = {**SHAPE, "flows": SHAPE["flows"][:1]}
    assert check_architecture(no_flow, US, NFR) == ["US-2 has no flow: show which parts it passes through."]
    lonely = {**SHAPE, "parts": [*SHAPE["parts"], {"id": "mail", "label": "Email", "kind": "external", "note": ""}]}
    assert "mail isn't used by any link or flow: remove it." in check_architecture(lonely, US, NFR)


def test_contract_checks():
    assert check_contracts(CONTRACTS, US) == []
    bad_sql = {**CONTRACTS, "schema_sql": SQL + "\nDROP TABLE users;\nCREATE TABLE x (id int REFERENCES nope (id));"}
    probs = check_contracts(bad_sql, US)
    assert any("remove 'DROP'" in p for p in probs) and any("references nope" in p for p in probs)
    no_tables = {
        **CONTRACTS,
        "openapi_yaml": OPENAPI.replace(
            "x-tables: [workouts]\n      responses: {'200'", "x-tables: [streaks]\n      responses: {'200'"
        ),
    }
    assert "GET /streak uses table streaks, which schema.sql doesn't create." in check_contracts(no_tables, US)
    broken = {**CONTRACTS, "openapi_yaml": OPENAPI.replace("#/components/schemas/Workout", "#/components/schemas/Nope")}
    assert "The reference #/components/schemas/Nope doesn't point at anything in openapi.yaml." in check_contracts(
        broken, US
    )
    assert "openapi.yaml isn't valid YAML" in check_contracts({**CONTRACTS, "openapi_yaml": "paths: [: :"}, US)[0]
    missing = {**CONTRACTS, "story_endpoints": [{"story": "US-1", "endpoints": ["POST /workouts", "GET /nope"]}]}
    probs = check_contracts(missing, US)
    assert (
        "US-1 uses GET /nope, which isn't in openapi.yaml." in probs
        and "US-2 has no endpoint: say which ones it calls." in probs
    )


async def test_technical_stories_cover_every_criterion_and_keep_the_breakdown_shape():
    g = gw()
    arch = {"contracts": CONTRACTS}
    fin, order = await run_all(acts(g), {**TECH_BASE, "inputs": {"stages": stages(**{"3": json.dumps(arch)})}})
    assert order == ["stories"]
    out = fin["output"]
    assert out["order"] == ["S-1", "S-2"] and out["coverage"] == {"criteria": 2, "covered": 2}
    s1 = out["stories"][0]
    assert s1["user_story"] == "As gym-goer, I can log a workout in a few taps, so that I keep my habit going"
    assert s1["acceptance"] == ["US-1.1: Given I trained today, when I log it, then it is saved"]
    assert s1["requirement_refs"] == ["US-1"] and s1["endpoints"] == ["POST /workouts"]
    assert "<openapi_yaml>" in g.sent["tech-stories"][0]
    assert fin["summary"] == "2 technical stories covering all 2 acceptance criteria, each one pull request"


def test_technical_story_checks():
    assert check_tech_stories(TECH, US, CONTRACTS) == []
    loop = {"stories": [{**TECH["stories"][0], "depends_on": ["S-2"]}, TECH["stories"][1]]}
    assert "The stories depend on each other in a loop: S-1 -> S-2 -> S-1." in check_tech_stories(loop, US, CONTRACTS)
    gaps = {
        "stories": [
            {**TECH["stories"][0], "tables": ["workouts"]},
            {**TECH["stories"][1], "criteria": [], "endpoints": []},
        ]
    }
    probs = check_tech_stories(gaps, US, CONTRACTS)
    assert "Acceptance criterion US-2.1 isn't covered by any story." in probs
    assert (
        "Endpoint GET /streak doesn't belong to any story." in probs
        and "Table users doesn't belong to any story." in probs
    )
    assert find_cycle([{"id": "S-1", "depends_on": ["S-1"]}]) == ["S-1", "S-1"]
