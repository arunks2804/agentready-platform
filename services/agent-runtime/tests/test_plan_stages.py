"""Stages 3 to 5: architecture, stories and where the code goes."""

import json

from temporalio.testing import ActivityEnvironment
from test_activities import Gw, acts

from agent_runtime.activities import RunStageInput
from agent_runtime.stages.plan import build_order, check_stories

PRD = {"prd": "# PRD: Receipts\n\n## Goals\nMerchants see receipts.\n\n## Requirements\nFR-01 List receipts."}
DESIGN = {"doc": "Two screens.", "prototype": {"screens": [{"id": "list", "title": "Receipts", "job": "See them"}]}}
ARCH = {
    "doc": "# Architecture\n\nOne API and a database.",
    "runtime": "node",
    "architecture": {
        "nodes": [
            {"id": "web", "label": "Web app", "kind": "client", "change": "new"},
            {"id": "api", "label": "Receipts API", "kind": "service", "change": "new"},
            {"id": "db", "label": "Database", "kind": "store", "change": "new"},
        ],
        "edges": [{"from": "web", "to": "api", "label": "JSON"}, {"from": "api", "to": "db"}],
    },
    "decisions": [
        {"id": "ADR-1", "title": "SQLite", "context": "Small.", "decision": "Use SQLite.", "consequences": []}
    ],
    "api_changes": [{"service": "api", "method": "GET", "path": "/v1/receipts", "summary": "List receipts"}],
}
STORIES = {
    "stories": [
        {"id": "S-1", "title": "List receipts", "user_story": "As a merchant...", "size": "M",
         "acceptance": ["Given two receipts, when I open the list, then both show, newest first."]},
        {"id": "S-2", "title": "Search receipts", "user_story": "As a merchant...", "depends_on": ["S-1"],
         "acceptance": ["Given receipts, when I search for 12.50, then only matching receipts show."]},
    ]
}  # fmt: skip


def inp(stage, agent, stages, product=None, requests=None, previous=None):
    inputs = {"stages": stages, "product": json.dumps(product or {}), "title": "Receipts"}
    return RunStageInput("r1", stage, agent, inputs, previous, requests or [])


async def run(gw, i):
    return await ActivityEnvironment().run(acts(gw).run_stage, i)


async def test_architecture_reads_the_prd_and_design_and_checks_the_arrows():
    gw = Gw({"architect": ARCH})
    out = await run(gw, inp(3, "architect", {"1": PRD, "2": DESIGN}))
    sent = gw.sent["architect"][0]
    assert "Merchants see receipts." in sent and "<design>" in sent and "Receipts" in sent
    o = out["output"]
    assert o["runtime"] == "node" and o["architecture"]["edges"][0]["from"] == "web"
    assert "problems" not in o
    assert "3 parts (3 new)" in out["summary"] and "1 decisions" in out["summary"]
    assert len(gw.sent["architect"]) == 1


async def test_an_arrow_to_nothing_goes_back_once():
    bad = json.loads(json.dumps(ARCH))
    bad["architecture"]["edges"].append({"from": "api", "to": "queue"})
    replies = iter([bad, ARCH])
    gw = Gw({"architect": lambda _: next(replies)})
    out = await run(gw, inp(3, "architect", {"1": PRD, "2": DESIGN}))
    assert len(gw.sent["architect"]) == 2
    assert "'queue', which isn't a part" in gw.sent["architect"][1]
    assert "problems" not in out["output"]


async def test_stories_are_checked_and_put_in_build_order():
    gw = Gw({"planning-agent": STORIES})
    out = await run(gw, inp(4, "planning-agent", {"1": PRD, "3": ARCH}))
    assert "<architecture>" in gw.sent["planning-agent"][0]
    assert out["output"]["order"] == ["S-1", "S-2"]
    assert out["summary"] == "2 stories, each one pull request"


def test_story_checks():
    bad = {"stories": [
        {"id": "S-1", "acceptance": ["It works."], "depends_on": ["S-9"]},
        {"id": "S-1", "acceptance": ["Given x, when y, then z."], "depends_on": ["S-1"]},
    ]}  # fmt: skip
    problems = check_stories(bad)
    assert any("used twice" in p for p in problems)
    assert any("S-9, which isn't a story" in p for p in problems)
    assert any("depends on itself" in p for p in problems)
    assert any("Given/When/Then" in p for p in problems)


def test_build_order_puts_dependencies_first():
    order = build_order([{"id": "S-2", "depends_on": ["S-1"]}, {"id": "S-1"}, {"id": "S-3", "depends_on": ["S-2"]}])
    assert order == ["S-1", "S-2", "S-3"]


async def test_discovery_uses_the_products_repo_or_a_new_one():
    gw = Gw()
    out = await run(
        gw, inp(5, "catalog-agent", {"3": ARCH, "4": STORIES}, {"name": "Merchant Hub", "repos": ["nova/merchant-hub"]})
    )
    o = out["output"]
    assert o["repo"] == "nova/merchant-hub" and o["new_repo"] is False and o["runtime"] == "node"
    assert [m["story_id"] for m in o["mapping"]] == ["S-1", "S-2"]
    assert gw.sent == {}, "no model call"

    out = await run(gw, inp(5, "catalog-agent", {"3": ARCH, "4": STORIES}, {"name": "Fitness Freak!"}))
    assert out["output"]["repo"] == "fitness-freak" and out["output"]["new_repo"] is True
    # A repo name that isn't owner/name is ignored, not used as a path.
    out = await run(gw, inp(5, "catalog-agent", {"4": STORIES}, {"name": "X", "repos": ["../../etc"]}))
    assert out["output"]["new_repo"] is True
