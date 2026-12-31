"""Stages 3 to 5, once per run: the architecture, the stories, and where each story's code goes.

The models write the architecture and the stories. Code checks them (every story testable, ids unique, links real)
and works out the repository, so a model can't send code somewhere nobody chose.
"""

from __future__ import annotations

import json
import re
from typing import Literal

from pydantic import BaseModel, Field

from ..runner import run_json_agent
from ..specs import load_spec
from . import Deps, StageInput, StageResult, data, product_block, product_of, requests_block
from .design import approved_prd

MAX_STORIES = 8
RUNTIMES = ("node", "python", "go")


def stage_out(inp: StageInput, n: int) -> dict:
    stages = inp.inputs.get("stages") or {}
    v = stages.get(str(n), stages.get(n)) or {}
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            v = {}
    return v if isinstance(v, dict) else {}


def previous_block(inp: StageInput) -> str:
    """The last version and what people asked to change, so a redo keeps what was fine."""
    out = []
    if inp.previous:
        out.append(data("previous_version", json.dumps(inp.previous)[:12000]))
    if r := requests_block(inp):
        out.append(r)
    return "\n\n".join(out)


def design_summary(design: dict) -> str:
    p = design.get("prototype") or {}
    body = {
        "screens": p.get("screens") or [],
        "design_note": str(design.get("doc") or "")[:4000],
        "requirement_map": design.get("requirement_map") or [],
    }
    return json.dumps(body)[:10000]


# ---------- 3 Architecture ----------


class ArchNode(BaseModel):
    id: str = Field(max_length=40)
    label: str = Field(max_length=80)
    kind: Literal["client", "service", "store", "external", "queue"]
    change: Literal["new", "changed", "same"] = "new"
    note: str = Field(default="", max_length=200)


class ArchEdge(BaseModel):
    from_: str = Field(alias="from", max_length=40)
    to: str = Field(max_length=40)
    label: str = Field(default="", max_length=80)
    change: Literal["new", "same"] = "new"

    model_config = {"populate_by_name": True}


class Architecture(BaseModel):
    nodes: list[ArchNode] = Field(min_length=1, max_length=20)
    edges: list[ArchEdge] = Field(default_factory=list, max_length=40)


class Decision(BaseModel):
    id: str = Field(max_length=20)
    title: str = Field(max_length=120)
    status: Literal["proposed", "accepted"] = "proposed"
    context: str = Field(max_length=800)
    decision: str = Field(max_length=800)
    consequences: list[str] = Field(default_factory=list, max_length=6)


class ApiChange(BaseModel):
    service: str = Field(max_length=60)
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE"]
    path: str = Field(max_length=120)
    summary: str = Field(max_length=200)
    change: Literal["new", "changed", "removed"] = "new"


class Table(BaseModel):
    name: str = Field(max_length=60)
    change: Literal["new", "changed"] = "new"
    fields: list[str] = Field(default_factory=list, max_length=30)
    note: str = Field(default="", max_length=200)


class ArchitectureDraft(BaseModel):
    doc: str = Field(max_length=8000, description="Overview, main flows and risks in Markdown, one page")
    runtime: Literal["node", "python", "go"] = "node"
    architecture: Architecture
    decisions: list[Decision] = Field(default_factory=list, max_length=8)
    api_changes: list[ApiChange] = Field(default_factory=list, max_length=30)
    data_model: list[Table] = Field(default_factory=list, max_length=20)
    goal_map: list[dict] = Field(default_factory=list, max_length=30, description="[{goal, covered_by: [node ids]}]")


def check_architecture(a: dict) -> list[str]:
    """What's wrong with an architecture that a person shouldn't have to spot: edges to nothing, duplicate ids."""
    ids = [n["id"] for n in a["architecture"]["nodes"]]
    problems = [f"node id {i!r} is used twice" for i in {i for i in ids if ids.count(i) > 1}]
    for e in a["architecture"]["edges"]:
        for end in (e.get("from") or e.get("from_"), e.get("to")):
            if end not in ids:
                problems.append(f"an arrow points at {end!r}, which isn't a part of the architecture")
    return problems


async def run_architecture(inp: StageInput, deps: Deps) -> StageResult:
    spec = load_spec("architect")
    prd = approved_prd(inp)
    design = stage_out(inp, 2)
    parts = [data("prd", prd)]
    if design:
        parts.append(data("design", design_summary(design)))
    if pb := product_block(inp):
        parts.append(pb)
    if prev := previous_block(inp):
        parts.append(prev)
    res = await run_json_agent(spec, ArchitectureDraft, "\n\n".join(parts), gateway=deps.gateway, run_id=inp.run_id)
    out = ArchitectureDraft.model_validate(res.output).model_dump(by_alias=True)
    calls = [res]
    if problems := check_architecture(out):
        retry = "\n\n".join([*parts, data("fix_these", "\n".join(f"- {p}" for p in problems))])
        res2 = await run_json_agent(spec, ArchitectureDraft, retry, gateway=deps.gateway, run_id=inp.run_id)
        out2 = ArchitectureDraft.model_validate(res2.output).model_dump(by_alias=True)
        calls.append(res2)
        if not check_architecture(out2):
            out = out2
        else:
            out["problems"] = problems
    n = out["architecture"]["nodes"]
    summary = (
        f"{len(n)} parts ({sum(1 for x in n if x['change'] == 'new')} new), {len(out['decisions'])} decisions, "
        f"{len(out['api_changes'])} API changes; built with {out['runtime']}"
    )
    return StageResult(output=out, summary=summary, calls=calls)


# ---------- 4 Breakdown ----------


class Story(BaseModel):
    id: str = Field(pattern=r"^S-\d{1,3}$")
    title: str = Field(max_length=120)
    user_story: str = Field(max_length=400)
    acceptance: list[str] = Field(min_length=1, max_length=8)
    size: Literal["S", "M", "L"] = "M"
    requirement_refs: list[str] = Field(default_factory=list, max_length=12)
    depends_on: list[str] = Field(default_factory=list, max_length=8)


class Breakdown(BaseModel):
    stories: list[Story] = Field(min_length=1, max_length=20)
    notes: str = Field(default="", max_length=2000)


def check_stories(b: dict) -> list[str]:
    ids = [s["id"] for s in b["stories"]]
    problems = [f"story id {i} is used twice" for i in {i for i in ids if ids.count(i) > 1}]
    for s in b["stories"]:
        problems += [f"{s['id']} depends on {d}, which isn't a story" for d in s["depends_on"] if d not in ids]
        if s["id"] in s["depends_on"]:
            problems.append(f"{s['id']} depends on itself")
        if not any(w in a.lower() for a in s["acceptance"] for w in ("given", "when", "then")):
            problems.append(
                f"{s['id']}'s acceptance criteria aren't written as Given/When/Then, so a test can't check them"
            )
    if len(ids) > MAX_STORIES:
        problems.append(f"{len(ids)} stories; at most {MAX_STORIES} per run (merge small ones)")
    return problems


def build_order(stories: list[dict]) -> list[str]:
    """Stories in an order where each comes after what it depends on (the listed order breaks ties)."""
    done: list[str] = []
    left = [s for s in stories]
    while left:
        ready = [s for s in left if all(d in done for d in s.get("depends_on") or [])]
        nxt = ready[0] if ready else left[0]  # a cycle: take the next one rather than stop
        done.append(nxt["id"])
        left.remove(nxt)
    return done


async def run_breakdown(inp: StageInput, deps: Deps) -> StageResult:
    spec = load_spec("planning-agent")
    arch = stage_out(inp, 3)
    parts = [data("prd", approved_prd(inp))]
    if arch:
        keep = {k: arch.get(k) for k in ("doc", "architecture", "api_changes", "data_model", "runtime")}
        parts.append(data("architecture", json.dumps(keep)[:12000]))
    if design := stage_out(inp, 2):
        parts.append(data("design", design_summary(design)))
    if prev := previous_block(inp):
        parts.append(prev)
    res = await run_json_agent(spec, Breakdown, "\n\n".join(parts), gateway=deps.gateway, run_id=inp.run_id)
    calls = [res]
    out = Breakdown.model_validate(res.output).model_dump()
    if problems := check_stories(out):
        retry = "\n\n".join([*parts, data("fix_these", "\n".join(f"- {p}" for p in problems))])
        res2 = await run_json_agent(spec, Breakdown, retry, gateway=deps.gateway, run_id=inp.run_id)
        calls.append(res2)
        out2 = Breakdown.model_validate(res2.output).model_dump()
        out = out2 if len(check_stories(out2)) < len(problems) else out
    out["stories"] = out["stories"][:MAX_STORIES]
    out["order"] = build_order(out["stories"])
    if left := check_stories(out):
        out["problems"] = left
    return StageResult(output=out, summary=f"{len(out['stories'])} stories, each one pull request", calls=calls)


# ---------- 5 Service discovery ----------

_SLUG = re.compile(r"[^a-z0-9]+")


def slug(text: str) -> str:
    return _SLUG.sub("-", text.lower()).strip("-")[:60] or "app"


async def run_discovery(inp: StageInput, deps: Deps) -> StageResult:
    """Where each story's code goes. No model: the product's repository if it has one, else a new one Shipyard
    creates for it. Every story maps there, so it has an owner (the product's tech lead)."""
    p = product_of(inp)
    stories = stage_out(inp, 4).get("stories") or []
    runtime = stage_out(inp, 3).get("runtime") or "node"
    runtime = runtime if runtime in RUNTIMES else "node"
    repos = [r for r in p.get("repos") or [] if isinstance(r, str) and re.fullmatch(r"[\w.-]+/[\w.-]+", r)]
    name = p.get("name") or inp.inputs.get("title") or "app"
    if repos:
        repo, new, why = repos[0], False, "the product's repository"
    else:
        repo, new, why = slug(name), True, "a new repository for the product (none is connected yet)"
    service = {
        "name": slug(name),
        "repo": repo,
        "new": new,
        "owner": "tech-lead",
        "language": {"node": "TypeScript / Node", "python": "Python", "go": "Go"}[runtime],
        "runtime": runtime,
        "description": str(p.get("description") or inp.inputs.get("title") or "")[:200],
        "readiness": 0,
        "has_openapi": False,
        "has_agents_md": False,
    }
    mapping = [
        {
            "story_id": s["id"],
            "services": [service["name"]],
            "reason": f"All of this run's code goes to {why}.",
            "confidence": "high",
        }
        for s in stories
        if isinstance(s, dict) and s.get("id")
    ]
    out = {"services": [service], "mapping": mapping, "issues": [], "repo": repo, "new_repo": new, "runtime": runtime}
    where = f"new repository {repo}" if new else repo
    return StageResult(output=out, summary=f"{len(mapping)} stories mapped to {where}", calls=[])
