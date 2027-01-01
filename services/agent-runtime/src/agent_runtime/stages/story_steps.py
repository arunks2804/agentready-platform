"""The lean flow's Build, per story, in the story's sandbox (docs/plans/lean-flow.md).

Readiness (stage 6) runs the build and tests on the starting code: if main is already broken, the story stops and
says so instead of building on it. Starting point and fixes (stage 7) writes a new repository's fixed stack template
and the run's contract files by code, then lets the fix agent close what's left. Code (stage 8) runs as checked
steps: the LLD, code generated from the contract (no AI), the logic (the coding agent), and the quick checks
(build, lint, unit and regression tests) in code; a failing check goes back to the logic with the exact error.

Bug stories (part 5) add one step first: a test that reproduces the bug, which must fail before the fix."""

from __future__ import annotations

import json

from ..runner import AgentOutputError, run_json_agent
from ..runner import plain_error as _plain
from ..schemas import Lld, Reproduction
from ..specs import load_spec
from ..stacks import ci_file, contract_files, handlers, starting_point
from . import Deps, StageInput, StageResult, data, product_of, requests_block
from .build import (
    BUILD_CMD,
    SKIP,
    TEST_CMD,
    Edits,
    Trace,
    edit_loop,
    open_box,
    pr_stub,
    readiness_checks,
    repo_name,
    run_cmd,
    runtime_of,
    safe_path,
    score,
    stage_out,
    story_block,
    story_of,
    story_ref,
)

LINT_CMD = {
    "node": ["sh", "-c", "npm run lint --if-present"],
    "python": ["sh", "-c", "python -m compileall -q ."],
    "go": ["sh", "-c", "go vet ./..."],
}
TAIL = 3000


def is_lean(inp: StageInput) -> bool:
    return inp.inputs.get("flow") == "lean"


def is_bug(inp: StageInput) -> bool:
    return str(inp.story_id).startswith("B-")


# ---------- 6 Readiness: the starting code actually builds and passes its tests ----------


async def starting_code_check(box, rt: str, trace: Trace) -> dict:
    files = [f for f in await box.tree() if not SKIP.search(f)]
    if not files:
        return {"id": "tests.run", "title": "The starting code builds and its tests pass", "category": "tests",
                "kind": "script", "status": "pass", "evidence": "A new repository: the starting point is written next.",
                "fixable": True, "blocking": False}  # fmt: skip
    out = await run_cmd(box, TEST_CMD[rt], trace, "tests on the starting code")
    return {
        "id": "tests.run",
        "title": "The starting code builds and its tests pass",
        "category": "tests",
        "kind": "script",
        "status": "pass" if out.ok else "fail",
        "evidence": "The tests pass on main." if out.ok else f"The tests fail on main:\n{out.tail(1500)}",
        "fixable": False,
        "blocking": not out.ok,
    }


async def lean_readiness(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    trace = Trace()
    checks = await readiness_checks(box, rt)
    run = await starting_code_check(box, rt, trace)
    checks.append(run)
    s = score(checks)
    out = {"story": story_ref(inp), "repo": repo_name(inp), "score": s, "checks": checks, "trace": trace.steps}
    if run["status"] == "fail":
        out["stop"] = (
            "Main is already broken: its tests fail before this story changes anything. Fix main (or merge the fix "
            "that's waiting), then retry this story."
        )
        return StageResult(out, "Main is broken: its tests fail before any change", [])
    gaps = [c for c in checks if c["status"] == "fail"]
    return StageResult(
        out, f"Starts from working code; {len(gaps)} gaps, {sum(c['fixable'] for c in gaps)} fixable", []
    )


# ---------- 7 Starting point and fixes ----------


async def lean_starting_point(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    trace = Trace()
    edits = Edits()
    before = stage_out(inp, 6).get("checks") or await readiness_checks(box, rt)
    files = set(f for f in await box.tree() if not SKIP.search(f))
    p = product_of(inp)
    name = str(p.get("name") or inp.inputs.get("title") or "app")
    template, ci = [], None
    manifest = {"node": "package.json", "python": "pyproject.toml", "go": "go.mod"}[rt]
    if manifest not in files:
        # A new (or empty) repository: the stack's fixed starting point, written by code.
        for path, body in starting_point(rt, name, str(p.get("description") or "")).items():
            if path not in files:
                await edits.write(box, path, body)
                template.append(path)
        trace.add("write_template", rt, f"{len(template)} files")
        ci = {
            **ci_file(rt),
            "note": "Add this file to the repository yourself, once: Shipyard doesn't commit CI files.",
        }
    for path, body in contract_files(stage_out(inp, 3).get("contracts") or {}).items():
        if path not in files and path not in edits.after:
            await edits.write(box, path, body)
            template.append(path)
    first = await run_cmd(box, TEST_CMD[rt], trace, "tests on the starting point")
    after = await readiness_checks(box, rt)
    gaps = [c for c in after if c["status"] == "fail" and c.get("fixable")]
    calls = []
    if gaps or not first.ok:
        task = "\n\n".join(
            x
            for x in [
                data(
                    "task",
                    "Fix these readiness gaps so later agents can build and test the repository. Don't write the "
                    "story's feature yet.\n"
                    + "\n".join(f"- {g['title']}: {g['evidence']}" for g in gaps)
                    + ("" if first.ok else f"\n- The tests fail:\n{first.tail(TAIL)}"),
                ),
                data("runtime", rt),
                requests_block(inp),
            ]
            if x
        )
        edits, last, calls, _ = await edit_loop("fix-agent", box, task, TEST_CMD[rt], deps=deps, run_id=inp.run_id,
                                                trace=trace, edits=edits)  # fmt: skip
        after = await readiness_checks(box, rt)
        first = last or first
    out = {
        "story": story_ref(inp),
        "prs": [],
        "before": score(before),
        "after": score(after),
        "template": template,
        "ci": ci,
        "rechecked": [{"id": c["id"], "title": c["title"], "status": c["status"]} for c in after],
        "trace": trace.steps,
        "files": edits.files(),
        "tests_pass": first.ok,
    }
    if not first.ok:
        out["stop"] = "The starting point's tests still fail. Look at the trace, then request changes."
    what = (
        f"{rt} starting point ({len(template)} files)"
        if ci
        else f"{len(template)} contract files added"
        if template
        else "nothing to add"
    )
    return StageResult(out, f"{what}; readiness {out['before']} \u2192 {out['after']}", calls)


# ---------- 8 Code, as steps ----------


def _story_scope(inp: StageInput) -> dict:
    s = story_of(inp)
    return {"endpoints": list(s.get("endpoints") or []), "tables": list(s.get("tables") or [])}


async def code_prepare(inp: StageInput, deps: Deps) -> dict:
    s = story_of(inp)
    box = open_box(inp, deps)
    files = [f for f in await box.tree() if not SKIP.search(f)]
    checks = [
        {"check": "The story has acceptance criteria", "ok": bool(s.get("acceptance"))},
        {"check": "The starting point builds", "ok": stage_out(inp, 7).get("tests_pass", True) is not False},
        {
            "check": "The contract files are in the repository",
            "ok": "openapi.yaml" in files or not stage_out(inp, 3).get("contracts"),
        },
    ]
    keys = [
        ("lld", "Low-level design"),
        ("generate", "Code from the contract"),
        ("logic", "Logic, with build, lint and tests"),
    ]
    if is_bug(inp):
        keys.insert(0, ("reproduce", "A test that reproduces the bug"))
    ctx = {"readiness": {"verdict": "ready" if all(c["ok"] for c in checks) else "ready_with_gaps", "checks": checks},
           "requests": requests_block(inp), "scope": _story_scope(inp)}  # fmt: skip
    return {"context": ctx, "sections": [{"key": k, "title": t} for k, t in keys], "call": None}


def check_lld(lld: dict, scope: dict) -> list[str]:
    problems = []
    for f in lld["files"]:
        if safe_path(f["path"]) is None:
            problems.append(f"{f['path']} is outside the repository, or a CI or code-owner file agents can't change.")
    if not lld["tests"]:
        problems.append("Name the tests that prove the story works.")
    if extra := [e for e in lld["endpoints"] if scope["endpoints"] and e not in scope["endpoints"]]:
        problems.append(f"{', '.join(extra)} aren't this story's endpoints: stay inside the story.")
    return problems


async def _call(inp: StageInput, deps: Deps, agent: str, schema, body: str, problems: list[str]):
    if problems:
        body += "\n\n" + data("problems", "\n".join(f"- {p}" for p in problems))
    try:
        return await run_json_agent(load_spec(agent), schema, body, gateway=deps.gateway, run_id=inp.run_id), None
    except AgentOutputError as e:
        return None, _plain(e)


def _meta(r) -> dict | None:
    return {"model": r.model, "cost_usd": r.cost_usd, "latency_ms": r.latency_ms} if r else None


async def generate(inp: StageInput, deps: Deps, box) -> list[str]:
    """Code from the contract, no AI: handler files for the story's endpoints. Safe to run again."""
    rt = runtime_of(inp)
    files = set(await box.tree())
    written = []
    for path, body in handlers(rt, _story_scope(inp)["endpoints"], files).items():
        await box.write(path, body)
        written.append(path)
    return written


async def quick_checks(box, rt: str, trace: Trace) -> list[dict]:
    """Build, lint, then the unit and regression tests (all of them), stopping at the first failure."""
    out = []
    for name, cmd in (("build", BUILD_CMD[rt]), ("lint", LINT_CMD[rt]), ("tests", TEST_CMD[rt])):
        r = await run_cmd(box, cmd, trace, name)
        out.append({"check": name, "ok": r.ok, "tail": "" if r.ok else r.tail(TAIL)})
        if not r.ok:
            break
    return out


async def code_section(inp: StageInput, deps: Deps, key: str, ctx: dict, done: dict, problems: list[str]) -> dict:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    scope = ctx.get("scope") or _story_scope(inp)
    contracts = stage_out(inp, 3).get("contracts") or {}
    base = "\n\n".join(x for x in [story_block(inp), data("runtime", rt), data("scope", json.dumps(scope)),
                                    ctx.get("requests") or ""] if x)  # fmt: skip
    if key == "reproduce":
        r, err = await _call(inp, deps, "bug-reproducer", Reproduction, base, problems)
        if err:
            return {"key": key, "ok": False, "output": None, "problems": [err], "call": None}
        rep = r.output
        path = safe_path(rep["test_path"])
        if path is None:
            return {
                "key": key,
                "ok": False,
                "output": rep,
                "problems": [f"{rep['test_path']} can't be written."],
                "call": _meta(r),
            }
        await box.write(path, rep["test_code"])
        trace = Trace()
        ran = await run_cmd(box, TEST_CMD[rt], trace, "the reproducing test, before the fix")
        if ran.ok:
            why = "The tests pass with the new test, so it doesn't reproduce the bug: make it fail as the report says."
            return {"key": key, "ok": False, "output": rep, "call": _meta(r), "problems": [why]}
        return {
            "key": key,
            "ok": True,
            "output": {**rep, "fails_before": ran.tail(1500)},
            "problems": [],
            "call": _meta(r),
        }
    if key == "lld":
        body = base + "\n\n" + data("openapi_yaml", str(contracts.get("openapi_yaml") or "")[:12000])
        files = [f for f in await box.tree() if not SKIP.search(f)]
        body += "\n\n" + data("files", "\n".join(files[:300]))
        if rep := done.get("reproduce"):
            body += "\n\n" + data("reproducing_test", json.dumps(rep)[:4000])
        r, err = await _call(inp, deps, "lld-writer", Lld, body, problems)
        if err:
            return {"key": key, "ok": False, "output": None, "problems": [err], "call": None}
        probs = check_lld(r.output, scope)
        return {"key": key, "ok": not probs, "output": r.output, "problems": probs, "call": _meta(r)}
    if key == "generate":
        written = await generate(inp, deps, box)
        return {"key": key, "ok": True, "output": {"files": written}, "problems": [], "call": None}
    # logic: the coding agent fills in what's left, following the LLD; the quick checks decide.
    await generate(inp, deps, box)  # again, in case the box was restored from before this stage
    trace = Trace()
    task = "\n\n".join(
        x
        for x in [
            data(
                "task",
                "Write the logic for this story, following the low-level design. The handler files generated from "
                "openapi.yaml are already there: fill them in and register them in the routes. Add the tests the "
                "LLD names, one per acceptance criterion. Keep the change inside the story."
                + (
                    " A test that reproduces the bug is already there: make it pass without weakening it."
                    if is_bug(inp)
                    else ""
                ),
            ),
            base,
            data("lld", json.dumps(done.get("lld") or {})[:8000]),
            data("fix_these", "\n".join(problems)) if problems else "",
        ]
        if x
    )
    edits, _, calls, plan = await edit_loop(
        "coding-agent", box, task, TEST_CMD[rt], deps=deps, run_id=inp.run_id, trace=trace
    )
    checks = await quick_checks(box, rt, trace)
    failed = [c for c in checks if not c["ok"]]
    files = edits.files()
    probs = [f"The {c['check']} check fails:\n{c['tail']}" for c in failed]
    if not files:
        probs.append("No files changed: write the story's code.")
    cost = sum(c.cost_usd for c in calls)
    out = {"files": files, "plan": plan, "checks": checks, "trace": trace.steps,
           "diff": edits.diff(files[0]["path"]) if files else ""}  # fmt: skip
    call = {"model": calls[-1].model if calls else "", "cost_usd": cost, "latency_ms": sum(c.latency_ms for c in calls)}
    return {"key": key, "ok": not probs, "output": out, "problems": probs, "call": call}


async def code_finish(inp: StageInput, deps: Deps, ctx: dict, done: dict) -> StageResult:
    s = story_of(inp)
    logic = done.get("logic") or {}
    files = logic.get("files") or []
    out = {
        "story": story_ref(inp),
        "pr": pr_stub(inp, files, f"{s['id']}: {s.get('title', '')}"),
        "plan": logic.get("plan") or [],
        "files": files,
        "diff": logic.get("diff") or "",
        "trace": logic.get("trace") or [],
        "builds": all(c["ok"] for c in logic.get("checks") or []),
        "checks": logic.get("checks") or [],
        "lld": done.get("lld"),
        "generated": (done.get("generate") or {}).get("files") or [],
        "reproduction": done.get("reproduce"),
        "readiness": ctx.get("readiness"),
    }
    a, d = sum(f["additions"] for f in files), sum(f["deletions"] for f in files)
    gen = len(out["generated"])
    summary = f"{len(files)} files, +{a} \u2212{d}; build, lint and tests pass" + (
        f"; {gen} handlers generated from the contract" if gen else ""
    )
    if out["reproduction"]:
        summary = "Reproduced the bug with a failing test, then fixed it: " + summary
    return StageResult(out, summary, [])
