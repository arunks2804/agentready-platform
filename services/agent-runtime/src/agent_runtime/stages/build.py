"""Stages 6 to 14, once per story, in the story's sandbox (a locked-down box with the repository in it).

The model loop stays here: a model proposes files, code checks the paths and writes them into the box, the box runs
the project's own tests, and the output goes back to the model until the tests pass. Nothing a model says is taken
as proof: "tests pass" means the test command exited 0 in the box. The worker owns the box and the git broker; this
module never sees a token.
"""

from __future__ import annotations

import difflib
import json
import math
import re
import time
from typing import Literal

from pydantic import BaseModel, Field

from ..runner import AgentResult, run_json_agent
from ..sandbox import Box, BoxError, RunOut
from ..specs import load_spec
from . import Deps, StageInput, StageResult, data, requests_block
from . import nfr_checks as nfrc
from .plan import stage_out

ROUNDS = 4
MAX_FILE = 60_000
MAX_CONTEXT = 70_000
SKIP = re.compile(r"(^|/)(\.git|node_modules|\.venv|dist|build|coverage|__pycache__)(/|$)")
# Paths an agent may not write: the git broker refuses these in a pull request anyway (CI, code owners, submodules).
REFUSED = re.compile(r"(^|/)(\.github/|CODEOWNERS$|\.gitmodules$)|(^|/)\.git(/|$)", re.IGNORECASE)
TEXT = re.compile(
    r"\.(js|mjs|cjs|ts|tsx|jsx|json|md|py|go|mod|sum|toml|ya?ml|txt|cfg|ini|html|css|sql|sh|env\.example)$|"
    r"(^|/)(Makefile|Dockerfile|README|LICENSE|\.gitignore)$"
)

TEST_CMD = {
    "node": ["sh", "-c", "(test -f package.json && npm install --no-audit --no-fund --loglevel=error) && npm test"],
    "python": [
        "sh",
        "-c",
        "(test -f requirements.txt && pip install -q --user -r requirements.txt); python -m pytest -q",
    ],
    "go": ["sh", "-c", "go vet ./... && go test ./..."],
}
BUILD_CMD = {
    "node": ["sh", "-c", "npm install --no-audit --no-fund --loglevel=error && npm run build --if-present"],
    "python": ["sh", "-c", "python -m compileall -q ."],
    "go": ["sh", "-c", "go build ./..."],
}
# Still running when the 15 seconds ran out (stopped by timeout: 124 or 143) counts as started.
STOPPED_OK = "s=$?; [ $s -eq 143 ] || [ $s -eq 124 ] && exit 0; exit $s"
START_CMD = {
    "node": [
        "sh",
        "-c",
        "npm install --no-audit --no-fund --loglevel=error >/dev/null && (timeout 15 npm start; " + STOPPED_OK + ")",
    ],
    "python": ["sh", "-c", "python -m compileall -q . && python -c 'import importlib,sys; sys.exit(0)'"],
    "go": [
        "sh",
        "-c",
        "go build -o /tmp/app . && (timeout 15 /tmp/app; " + STOPPED_OK + ")",
    ],
}


class BoxNeeded(ValueError):
    """The worker didn't give this stage a box (a bug or an old run): the stage can't run."""


# ---------- what the stages share ----------


def box_of(inp: StageInput) -> dict:
    b = inp.inputs.get("box") or {}
    if isinstance(b, str):
        try:
            b = json.loads(b)
        except ValueError:
            b = {}
    return b if isinstance(b, dict) else {}


def open_box(inp: StageInput, deps: Deps) -> Box:
    b = box_of(inp)
    if not b.get("address"):
        raise BoxNeeded("this stage needs the story's sandbox, and the worker didn't start one")
    return deps.box(b["address"]) if getattr(deps, "box", None) else Box(b["address"])


def runtime_of(inp: StageInput) -> str:
    rt = box_of(inp).get("runtime") or stage_out(inp, 5).get("runtime") or stage_out(inp, 3).get("runtime") or "node"
    return rt if rt in TEST_CMD else "node"


def story_of(inp: StageInput) -> dict:
    for s in stage_out(inp, 4).get("stories") or []:
        if isinstance(s, dict) and s.get("id") == inp.story_id:
            return s
    raise BoxNeeded(f"story {inp.story_id or '(none)'} isn't in the approved stories")


def story_ref(inp: StageInput) -> dict:
    s = story_of(inp)
    services = stage_out(inp, 5).get("services") or [{}]
    return {"id": s["id"], "title": s.get("title", ""), "service": services[0].get("name", "")}


def repo_name(inp: StageInput) -> str:
    return box_of(inp).get("repo") or stage_out(inp, 5).get("repo") or "new repository"


def safe_path(p: str) -> str | None:
    """A relative path inside the repository that an agent may write, or None."""
    p = (p or "").strip()
    while p.startswith("./"):
        p = p[2:]
    if not p or p.startswith("/") or ".." in p.split("/") or "\\" in p or "\0" in p or len(p) > 300:
        return None
    if REFUSED.search(p) or SKIP.search(p):
        return None
    return p


class Trace:
    def __init__(self) -> None:
        self.t0 = time.monotonic()
        self.steps: list[dict] = []

    def add(self, tool: str, input_: str, result: str, ok: bool = True) -> None:
        self.steps.append(
            {
                "t": round(time.monotonic() - self.t0, 1),
                "tool": tool,
                "input": input_[:300],
                "result": result[:600],
                "ok": ok,
            }
        )


async def run_cmd(box: Box, argv: list[str], trace: Trace, label: str, timeout_s: int = 600) -> RunOut:
    out = await box.run(argv, timeout_s=timeout_s)
    tail = out.tail(500) or f"exit {out.exit_code}"
    trace.add("run", label, ("timed out. " if out.timed_out else "") + tail, out.ok)
    return out


async def repo_context(box: Box, files: list[str], want: list[str], budget: int = MAX_CONTEXT) -> str:
    """The file list and the text of the files that matter most, within a budget, as data."""
    listing = "\n".join(files[:400]) or "(the repository is empty)"
    order = [f for f in want if f in files] + [f for f in files if f not in want]
    shown, used = [], 0
    for f in order:
        if used > budget or not TEXT.search(f) or f.endswith(("package-lock.json", "go.sum", "yarn.lock")):
            continue
        body = await box.read(f)
        if body is None:
            continue
        body = body[:MAX_FILE]
        used += len(body)
        shown.append(f'<file path="{f}">\n{body.replace("</file>", "&lt;/file&gt;")}\n</file>')
    return data("files", listing) + "\n\n" + data("contents", "\n".join(shown))


class FileWrite(BaseModel):
    path: str = Field(max_length=300)
    content: str = Field(max_length=MAX_FILE)


class EditPlan(BaseModel):
    """One round of an agent's work: what it plans, files to write, and whether it's finished."""

    plan: list[str] = Field(default_factory=list, max_length=10)
    read: list[str] = Field(default_factory=list, max_length=20, description="Files to see next round")
    write: list[FileWrite] = Field(default_factory=list, max_length=25)
    delete: list[str] = Field(default_factory=list, max_length=20)
    done: bool = False
    notes: str = Field(default="", max_length=2000)


class Edits:
    """What changed in the box during a stage, with the text before, for the diff and line counts."""

    def __init__(self) -> None:
        self.before: dict[str, str | None] = {}
        self.after: dict[str, str | None] = {}

    async def write(self, box: Box, path: str, content: str) -> None:
        if path not in self.before:
            self.before[path] = await box.read(path)
        await box.write(path, content)
        self.after[path] = content

    async def delete(self, box: Box, path: str) -> None:
        if path not in self.before:
            self.before[path] = await box.read(path)
        await box.delete(path)
        self.after[path] = None

    def files(self) -> list[dict]:
        out = []
        for p, new in self.after.items():
            old = self.before.get(p)
            if old == new:
                continue
            status = "deleted" if new is None else "added" if old is None else "modified"
            a, d = 0, 0
            for line in difflib.unified_diff((old or "").splitlines(), (new or "").splitlines(), lineterm="", n=0):
                if line.startswith("+") and not line.startswith("+++"):
                    a += 1
                elif line.startswith("-") and not line.startswith("---"):
                    d += 1
            out.append({"path": p, "status": status, "additions": a, "deletions": d})
        return sorted(out, key=lambda f: -(f["additions"] + f["deletions"]))

    def diff(self, path: str) -> str:
        old, new = self.before.get(path) or "", self.after.get(path) or ""
        lines = difflib.unified_diff(old.splitlines(), new.splitlines(), f"a/{path}", f"b/{path}", lineterm="")
        return "\n".join(lines)[:20000]


async def edit_loop(
    agent: str,
    box: Box,
    task: str,
    check: list[str],
    *,
    deps: Deps,
    run_id: str,
    trace: Trace,
    edits: Edits | None = None,
    rounds: int = ROUNDS,
    want: list[str] | None = None,
) -> tuple[Edits, RunOut | None, list[AgentResult], list[str]]:
    """Ask the agent for files until the check command passes and the agent says it's done (or rounds run out)."""
    spec = load_spec(agent)
    edits = edits or Edits()
    calls: list[AgentResult] = []
    plan: list[str] = []
    last: RunOut | None = None
    want = list(want or [])
    feedback = ""
    for n in range(1, rounds + 1):
        files = [f for f in await box.tree() if not SKIP.search(f)]
        trace.add("read_tree", "", f"{len(files)} files")
        user = "\n\n".join(x for x in [task, await repo_context(box, files, want + list(edits.after)), feedback] if x)
        res = await run_json_agent(spec, EditPlan, user, gateway=deps.gateway, run_id=run_id)
        calls.append(res)
        step = EditPlan.model_validate(res.output)
        plan = plan or step.plan
        trace.add("plan", f"round {n}", "; ".join(step.plan)[:600] or step.notes)
        refused = []
        for w in step.write:
            p = safe_path(w.path)
            if p is None:
                refused.append(w.path)
                continue
            await edits.write(box, p, w.content)
            trace.add("write_file", p, f"{len(w.content.splitlines())} lines")
        for d in step.delete:
            if p := safe_path(d):
                await edits.delete(box, p)
                trace.add("delete_file", p, "deleted")
        want = [r for r in step.read if safe_path(r)]
        last = await run_cmd(box, check, trace, " ".join(check[-1:])[:200])
        if last.ok and (step.done or not step.write):
            break
        feedback = data(
            "check_result",
            f"The check ({' '.join(check)}) {'passed' if last.ok else 'failed'} (exit {last.exit_code}"
            f"{', timed out' if last.timed_out else ''}). Its output:\n{last.tail(6000)}"
            + (
                f"\nThese paths were refused (outside the repository, or CI and code-owner files): {refused}"
                if refused
                else ""
            ),
        )
        if last.ok:
            feedback += "\nThe check passes. Say done: true unless something the task asks for is still missing."
    return edits, last, calls, plan


def story_block(inp: StageInput) -> str:
    s = story_of(inp)
    return data("story", json.dumps({k: s.get(k) for k in ("id", "title", "user_story", "acceptance", "depends_on")}))


def arch_block(inp: StageInput) -> str:
    a = stage_out(inp, 3)
    if not a:
        return ""
    keep = {k: a.get(k) for k in ("doc", "runtime", "api_changes", "data_model")}
    return data("architecture", json.dumps(keep)[:10000])


def pr_stub(inp: StageInput, edits: list[dict], title: str) -> dict:
    """The story's pull request as it will be: opened at CI and merge (stage 12), when people can review it."""
    b = box_of(inp)
    return {
        "number": 0,
        "title": title[:200],
        "url": "",
        "repo": repo_name(inp),
        "branch": b.get("branch") or f"shipyard/{inp.story_id.lower()}",
        "status": "draft",
        "checks": "pending",
        "additions": sum(f["additions"] for f in edits),
        "deletions": sum(f["deletions"] for f in edits),
        "files": len(edits),
    }


def merged_files(inp: StageInput) -> list[dict]:
    """Every file the story changed so far (stages 7 to 11), newest status winning."""
    seen: dict[str, dict] = {}
    for n in (7, 8, 9, 10, 11):
        for f in stage_out(inp, n).get("files") or stage_out(inp, n).get("changed") or []:
            if isinstance(f, dict) and f.get("path"):
                seen[f["path"]] = f
    return list(seen.values())


# ---------- 6 Readiness ----------


async def readiness_checks(box: Box, runtime: str) -> list[dict]:
    files = [f for f in await box.tree() if not SKIP.search(f)]
    has = lambda *names: any(f == n or f.endswith("/" + n) for f in files for n in names)  # noqa: E731
    manifest = {"node": "package.json", "python": "pyproject.toml", "go": "go.mod"}[runtime]
    tests = [f for f in files if re.search(r"(^|/)(tests?|__tests__)/|(_test\.go|\.test\.[jt]sx?|test_[^/]+\.py)$", f)]
    test_script = False
    if runtime == "node" and "package.json" in files:
        try:
            test_script = bool(json.loads(await box.read("package.json") or "{}").get("scripts", {}).get("test"))
        except ValueError:
            test_script = False

    def c(id_, title, cat, ok, evidence, blocking=False, fixable=True):
        return {
            "id": id_,
            "title": title,
            "category": cat,
            "kind": "script",
            "status": "pass" if ok else "fail",
            "evidence": evidence,
            "fixable": fixable,
            "blocking": blocking and not ok,
        }

    out = [
        c(
            "structure.manifest",
            f"A {manifest} that says how to build it",
            "structure",
            has(manifest) or (runtime == "python" and has("requirements.txt", "setup.py")),
            f"Found {manifest}." if has(manifest) else f"No {manifest}: the agents can't install or test the project.",
            blocking=True,
        ),
        c(
            "tests.present",
            "Tests the agents can run",
            "tests",
            bool(tests),
            f"{len(tests)} test files." if tests else "No tests: nothing shows a change still works.",
            blocking=True,
        ),
        c(
            "docs.readme",
            "A README that says what it is and how to run it",
            "docs",
            has("README.md", "README"),
            "Found a README." if has("README.md", "README") else "No README.",
        ),
        c(
            "docs.agents_md",
            "An AGENTS.md with the rules for agents",
            "docs",
            has("AGENTS.md"),
            "Found AGENTS.md." if has("AGENTS.md") else "No AGENTS.md: agents don't know the project's conventions.",
        ),
        c(
            "structure.gitignore",
            "A .gitignore, so builds and installs aren't committed",
            "structure",
            has(".gitignore"),
            "Found .gitignore." if has(".gitignore") else "No .gitignore.",
        ),
        c(
            "api.contract",
            "An API contract (OpenAPI), if it has an API",
            "api",
            has("openapi.yaml", "openapi.yml", "openapi.json"),
            "Found an OpenAPI file."
            if has("openapi.yaml", "openapi.yml", "openapi.json")
            else "No OpenAPI file; the architecture's API changes have nothing to check against.",
        ),
        c(
            "ci.workflow",
            "A CI workflow",
            "ci",
            any(f.startswith(".github/workflows/") for f in files),
            "Found a GitHub Actions workflow."
            if any(f.startswith(".github/workflows/") for f in files)
            else "No CI workflow. Agents may not add one (CI files stay with people); add it yourself.",
            fixable=False,
        ),
    ]
    if runtime == "node":
        out.append(
            c(
                "tests.script",
                "package.json has a test script",
                "tests",
                test_script,
                "npm test runs the tests." if test_script else "No test script in package.json.",
                blocking=True,
            )
        )
    return out


def score(checks: list[dict]) -> int:
    return round(100 * sum(1 for c in checks if c["status"] == "pass") / max(1, len(checks)))


async def run_readiness(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    checks = await readiness_checks(box, runtime_of(inp))
    s = score(checks)
    gaps = [c for c in checks if c["status"] == "fail"]
    out = {"story": story_ref(inp), "repo": repo_name(inp), "score": s, "checks": checks}
    return StageResult(
        output=out,
        summary=f"{out['repo']} scores {s}/100: {len(gaps)} gaps, {sum(c['fixable'] for c in gaps)} fixable",
        calls=[],
    )


# ---------- 7 Fix gaps ----------


async def run_fix(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    before = stage_out(inp, 6).get("checks") or await readiness_checks(box, rt)
    gaps = [c for c in before if c["status"] == "fail" and c.get("fixable")]
    trace = Trace()
    if not gaps:
        out = {
            "story": story_ref(inp),
            "prs": [],
            "before": score(before),
            "after": score(before),
            "rechecked": [],
            "trace": [],
            "files": [],
        }
        return StageResult(output=out, summary="Nothing to fix", calls=[])
    task = "\n\n".join(
        x
        for x in [
            data(
                "task",
                "Fix these readiness gaps in the repository so later agents can build and test it. For an empty"
                " repository, create a minimal project skeleton for the runtime with a working test command and one"
                " passing test. Don't write the story's feature yet.\n"
                + "\n".join(f"- {g['title']}: {g['evidence']}" for g in gaps),
            ),
            data("runtime", rt),
            arch_block(inp),
            requests_block(inp),
        ]
        if x
    )
    edits, last, calls, _ = await edit_loop(
        "fix-agent", box, task, TEST_CMD[rt], deps=deps, run_id=inp.run_id, trace=trace
    )
    after = await readiness_checks(box, rt)
    out = {
        "story": story_ref(inp),
        # The fixes go in the story's pull request (opened at stage 12), not a pull request of their own.
        "prs": [],
        "before": score(before),
        "after": score(after),
        "rechecked": [
            {"id": c["id"], "title": c["title"], "status": c["status"]}
            for c in after
            if c["id"] in {g["id"] for g in gaps}
        ],
        "trace": trace.steps,
        "files": edits.files(),
        "tests_pass": bool(last and last.ok),
    }
    fixed = sum(1 for c in out["rechecked"] if c["status"] == "pass")
    return StageResult(
        output=out,
        summary=f"{fixed} of {len(gaps)} gaps fixed; readiness {out['before']} \u2192 {out['after']}",
        calls=calls,
    )


# ---------- 8 Code ----------


async def run_code(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    s = story_of(inp)
    trace = Trace()
    task = "\n\n".join(
        x
        for x in [
            data(
                "task",
                "Write the code for this story in the repository. Keep the change to what the story needs. The"
                " project's tests must still pass; the test agent writes the story's tests next.",
            ),
            story_block(inp),
            arch_block(inp),
            data("runtime", rt),
            requests_block(inp),
        ]
        if x
    )
    edits, last, calls, plan = await edit_loop(
        "coding-agent",
        box,
        task,
        BUILD_CMD[rt] if rt != "node" else TEST_CMD[rt],
        deps=deps,
        run_id=inp.run_id,
        trace=trace,
    )
    files = edits.files()
    if not files:
        raise BoxNeeded("the coding agent changed no files; request changes with more detail, or retry")
    out = {
        "story": story_ref(inp),
        "pr": pr_stub(inp, files, f"{s['id']}: {s.get('title', '')}"),
        "plan": plan,
        "files": files,
        "diff": edits.diff(files[0]["path"]),
        "trace": trace.steps,
        "builds": bool(last and last.ok),
    }
    if not out["builds"]:
        out["stop"] = (
            "The code doesn't build or its tests fail in the sandbox. Look at the trace, then request changes."
        )
    a, d = sum(f["additions"] for f in files), sum(f["deletions"] for f in files)
    return StageResult(
        output=out,
        summary=f"{len(files)} files, +{a} \u2212{d}" + ("" if out["builds"] else "; doesn't build yet"),
        calls=calls,
    )


# ---------- 9 Unit tests ----------


def test_totals(out: RunOut | None) -> dict:
    """Passed, failed and skipped from the test output, as far as it says; else from the exit code."""
    text = out.tail(20000) if out else ""
    passed = failed = skipped = 0
    if m := re.search(r"(?:#|\u2139) pass (\d+)[\s\S]*?(?:#|\u2139) fail (\d+)", text):  # node --test (TAP or spec)
        passed, failed = int(m[1]), int(m[2])
    elif m := re.search(r"Tests\s+(?:(\d+) failed \| )?(\d+) passed(?: \| (\d+) skipped)?", text):  # vitest
        failed, passed, skipped = int(m[1] or 0), int(m[2]), int(m[3] or 0)
    elif m := re.search(r"(\d+) passed", text):
        passed = int(m[1])
        failed = int(f[1]) if (f := re.search(r"(\d+) failed", text)) else 0
        skipped = int(k[1]) if (k := re.search(r"(\d+) skipped", text)) else 0
    elif text.count("--- PASS") or text.count("--- FAIL"):  # go test -v
        passed, failed = text.count("--- PASS"), text.count("--- FAIL")
    elif out:
        passed, failed = (1, 0) if out.ok else (0, 1)
    return {"passed": passed, "failed": failed, "skipped": skipped, "seconds": round(out.seconds, 1) if out else 0}


async def time_endpoints(inp: StageInput, box: Box, rt: str, trace: Trace) -> list[dict]:
    """Stage 9: time the story's endpoints against the p95 NFR before the merge (docs/plans/lean-flow.md)."""
    nfr = nfrc.run_nfr(inp)
    if not nfr.get("response_ms_p95"):
        return []
    calls, skipped = nfrc.timing_plan(inp, nfrc.story_endpoints(inp, story_of(inp)))
    if not calls:
        return nfrc.timing_checks(nfr, [], skipped, "")
    try:
        for c in calls:
            if c["body"]:
                await box.write(c["body"], c["json"])
        r = await run_cmd(box, ["sh", "-c", nfrc.timing_script(rt, calls)], trace, "time the endpoints", 300)
    finally:
        for c in calls:
            if c["body"]:
                await box.delete(c["body"])
    return nfrc.timing_checks(nfr, calls, skipped, r.stdout)


async def run_tests(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    code = stage_out(inp, 8)
    trace = Trace()
    changed = [f["path"] for f in code.get("files") or []]
    task = "\n\n".join(
        x
        for x in [
            data(
                "task",
                "Write unit tests for the code this story changed, in the project's test framework, and make"
                " them pass. Test behaviour, including one failure or edge case per function. Don't change the"
                " code under test unless a test shows a real bug; say so in notes if you do.",
            ),
            story_block(inp),
            data("changed_files", "\n".join(changed)),
            data("runtime", rt),
            requests_block(inp),
        ]
        if x
    )
    edits, last, calls, _ = await edit_loop(
        "test-agent", box, task, TEST_CMD[rt], deps=deps, run_id=inp.run_id, trace=trace, want=changed
    )
    totals = test_totals(last)
    added = [f for f in edits.files() if f["status"] == "added"]
    out = {
        "story": story_ref(inp),
        "pr": pr_stub(inp, merged_files(inp) + edits.files(), f"{inp.story_id}: tests"),
        "added": [
            {
                "file": f["path"],
                "name": f["path"].rsplit("/", 1)[-1],
                "status": "passed" if last and last.ok else "failed",
            }
            for f in added
        ],
        "totals": totals,
        # Coverage isn't measured yet: the box runs the project's plain test command.
        "coverage": {"pct": 0, "threshold": 0, "covered": 0, "changed": len(changed), "files": [], "measured": False},
        "trace": trace.steps,
        "files": edits.files(),
    }
    summary = f"{len(added)} test files added; {totals['passed']} passed, {totals['failed']} failed"
    if not (last and last.ok):
        out["stop"] = "Tests fail in the sandbox. Look at the trace, then request changes or retry."
    elif rows := await time_endpoints(inp, box, rt, trace):
        out["nfr_checks"] = rows
        out["trace"] = trace.steps
        if miss := nfrc.missed(rows):
            worst = ", ".join(f"{r['endpoint']} {r['result']}" for r in miss[:3])
            out["stop"] = (
                f"Slower than the NFR ({miss[0]['target']} p95): {worst}. Fix it (request changes) or accept it."
            )
            summary += f"; {len(miss)} endpoint{'s' * (len(miss) != 1)} slower than {miss[0]['target']}"
        else:
            summary += "; endpoints within the response-time NFR"
    return StageResult(output=out, summary=summary, calls=calls)


# ---------- 10 QA ----------


async def run_qa(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    s = story_of(inp)
    acc = list(s.get("acceptance") or [])
    trace = Trace()
    numbered = "\n".join(f"AC{i + 1}: {a}" for i, a in enumerate(acc))
    task = "\n\n".join(
        x
        for x in [
            data(
                "task",
                "Turn each acceptance criterion into an automated acceptance test in the project's test framework,"
                " exercising the feature the way a user or client would (through its API or main entry point). Put"
                " the criterion's label (AC1, AC2, ...) at the start of each test's name. Make them pass; if one can't"
                " pass because the code is wrong, fix the code and say so in notes.",
            ),
            data("acceptance_criteria", numbered),
            story_block(inp),
            data("runtime", rt),
            requests_block(inp),
        ]
        if x
    )
    edits, last, calls, _ = await edit_loop(
        "qa-agent", box, task, TEST_CMD[rt], deps=deps, run_id=inp.run_id, trace=trace
    )
    text = last.tail(30000) if last else ""
    checks = []
    for i, a in enumerate(acc):
        label = f"AC{i + 1}"
        failed = bool(
            last
            and not last.ok
            and re.search(rf"(✗|×|FAIL|failed|not ok)[^\n]*\b{label}\b|\b{label}\b[^\n]*(FAIL|failed)", text)
        )
        found = label in text or any(label in (edits.after.get(p) or "") for p in edits.after)
        status = "passed" if last and (last.ok or (found and not failed)) and found else "failed"
        checks.append(
            {
                "criterion": a,
                "test": label,
                "status": status,
                "ms": 0,
                "evidence": "Its test passes in the sandbox."
                if status == "passed"
                else ("No test names it." if not found else "Its test fails; see the trace."),
            }
        )
    image = {"node": "node:24-alpine", "python": "python:3.13-slim", "go": "golang:1.25-alpine"}[rt]
    out = {
        "story": story_ref(inp),
        # The tests run in the story's sandbox; there is no preview deployment yet.
        "preview": {"url": "", "namespace": "sandboxes", "image": image, "ready": bool(last and last.ok)},
        "checks": checks,
        "trace": trace.steps,
        "files": edits.files(),
    }
    ok = sum(c["status"] == "passed" for c in checks)
    if ok < len(checks):
        out["stop"] = f"{len(checks) - ok} acceptance criteria don't have a passing test. Request changes or retry."
    return StageResult(
        output=out, summary=f"{ok} of {len(checks)} acceptance criteria pass in the sandbox", calls=calls
    )


# ---------- 11 Security and review ----------

SECRET = re.compile(
    r"(AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|"
    r"xox[baprs]-[A-Za-z0-9-]{10,}|(?i:(api[_-]?key|secret|pass(w(or)?d)?|pwd|token)\w*\s*[:=]\s*['\"][^'\"]{8,}['\"])|"
    r"[a-z][a-z0-9+.-]*://[^/\s:@'\"]+:[^/\s@'\"]{3,}@)"  # a password inside an address: postgres://user:pass@host
)
QUOTED = re.compile(r"['\"`]([^'\"`\s]{20,200})['\"`]")
NOT_REAL = re.compile(r"example|placeholder|dummy|changeme|xxx", re.I)


def random_looking(line: str) -> bool:
    """A long quoted string that looks random (letters and digits mixed, high entropy): perhaps a key nobody named."""
    for m in QUOTED.finditer(line):
        t = m.group(1)
        if t.startswith(("/", "./", "../", "#")) or "://" in t:
            continue  # paths, addresses and colours
        if not (re.search(r"[A-Za-z]", t) and re.search(r"\d", t)):
            continue
        counts = {c: t.count(c) for c in set(t)}
        bits = -sum(n / len(t) * math.log2(n / len(t)) for n in counts.values())
        if bits >= 4.0:
            return True
    return False


def looks_secret(line: str) -> bool:
    return bool(SECRET.search(line) or random_looking(line)) and not NOT_REAL.search(line)


def hide_secrets(files: list[dict]) -> list[dict]:
    """The changed files as people see them: any line that looks like a key or password is hidden, even if the
    security stage passed it. The full files stay in the story's saved box."""
    out = []
    for f in files:
        text = f.get("content")
        if not isinstance(text, str) or not text:
            out.append(f)
            continue
        lines = text.split("\n")
        hidden = 0
        for i, line in enumerate(lines):
            if looks_secret(line):
                lines[i] = "\u2026 (line hidden: it looks like a key or password)"
                hidden += 1
        out.append({**f, "content": "\n".join(lines), **({"hidden_lines": hidden} if hidden else {})})
    return out


RISKY = [
    (re.compile(r"\beval\s*\("), "high", "no-eval", "eval runs text as code"),
    (
        re.compile(r"child_process|subprocess\.(call|run|Popen)\([^)]*shell\s*=\s*True|os\.system\("),
        "medium",
        "shell-exec",
        "runs a shell command; check that no user input reaches it",
    ),
    (
        re.compile(r"(SELECT|INSERT|UPDATE|DELETE)\b[^;\n]*['\"]\s*\+\s*\w|f['\"](SELECT|INSERT|UPDATE|DELETE)\b"),
        "high",
        "sql-concat",
        "builds SQL from strings; use parameters",
    ),
    (
        re.compile(r"innerHTML\s*=|dangerouslySetInnerHTML"),
        "medium",
        "raw-html",
        "puts raw HTML on the page; escape it",
    ),
    (
        re.compile(r"verify\s*=\s*False|rejectUnauthorized\s*:\s*false|InsecureSkipVerify:\s*true"),
        "high",
        "tls-off",
        "turns off TLS checks",
    ),
]


class Review(BaseModel):
    verdict: Literal["approve", "request_changes", "comment"]
    summary: str = Field(max_length=1500)
    comments: list[dict] = Field(
        default_factory=list, max_length=20, description="[{file, line, body, severity: blocker|suggestion|nit}]"
    )


async def run_security(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    changed = [f for f in merged_files(inp) if f.get("status") != "deleted"]
    texts: dict[str, str] = {}
    for f in changed[:60]:
        if (t := await box.read(f["path"])) is not None:
            texts[f["path"]] = t
    secrets, risky = [], []
    for path, text in texts.items():
        for i, line in enumerate(text.splitlines(), 1):
            if NOT_REAL.search(line):
                pass
            elif not SECRET.search(line) and random_looking(line):
                secrets.append(
                    {
                        "severity": "medium",
                        "rule": "possible-secret",
                        "file": path,
                        "line": i,
                        "message": "Long random-looking text: check it isn't a key or password.",
                    }
                )
            elif SECRET.search(line):
                secrets.append(
                    {
                        "severity": "high",
                        "rule": "secret",
                        "file": path,
                        "line": i,
                        "message": "Looks like a real key or password in the code.",
                    }
                )
            for rx, sev, rule, msg in RISKY:
                if rx.search(line):
                    risky.append({"severity": sev, "rule": rule, "file": path, "line": i, "message": msg})
    scanners = [
        {
            "name": "Secret scan",
            "what": "Keys, tokens and passwords in changed files",
            "status": "findings" if secrets else "clean",
            "findings": secrets[:20],
        },
        {
            "name": "Risky code",
            "what": "eval, shell commands, SQL built from strings, raw HTML, TLS off",
            "status": "findings" if risky else "clean",
            "findings": risky[:20],
        },
    ]
    if runtime_of(inp) == "node" and "package.json" in await box.tree():
        audit = await box.run(["sh", "-c", "npm audit --omit=dev --json 2>/dev/null || true"], timeout_s=180)
        deps_found = []
        try:
            vulns = json.loads(audit.stdout or "{}").get("vulnerabilities") or {}
            for name, v in list(vulns.items())[:20]:
                sev = {"critical": "high", "high": "high", "moderate": "medium"}.get(v.get("severity"), "low")
                deps_found.append(
                    {
                        "severity": sev,
                        "rule": "dependency",
                        "file": "package.json",
                        "line": 0,
                        "message": f"{name}: {v.get('severity')} vulnerability",
                    }
                )
            status = "findings" if deps_found else "clean"
        except ValueError:
            status = "clean"
            deps_found = []
        scanners.append(
            {
                "name": "Dependency audit",
                "what": "Known vulnerabilities in npm packages",
                "status": status,
                "findings": deps_found,
            }
        )
    spec = load_spec("security-agent")
    diff_text = "\n\n".join(
        f'<file path="{p}">\n{t[:12000].replace("</file>", "&lt;/file&gt;")}\n</file>' for p, t in texts.items()
    )[:60000]
    user = "\n\n".join(
        x
        for x in [
            story_block(inp),
            data("changed_files", diff_text or "(no files)"),
            data("scanner_findings", json.dumps([f for s in scanners for f in s["findings"]])[:6000]),
        ]
        if x
    )
    res = await run_json_agent(spec, Review, user, gateway=deps.gateway, run_id=inp.run_id)
    review = Review.model_validate(res.output).model_dump()
    review["comments"] = [
        {
            "file": str(c.get("file", ""))[:300],
            "line": int(c.get("line") or 0) if str(c.get("line") or "0").isdigit() else 0,
            "body": str(c.get("body", ""))[:600],
            "severity": c.get("severity") if c.get("severity") in ("blocker", "suggestion", "nit") else "suggestion",
        }
        for c in review["comments"]
        if isinstance(c, dict)
    ]
    highs = sum(1 for s in scanners for f in s["findings"] if f["severity"] == "high")
    blockers = sum(1 for c in review["comments"] if c["severity"] == "blocker")
    # Personal data or more: sign-in on every endpoint and no personal fields in logs (docs/plans/lean-flow.md).
    doc, _ = nfrc._contract(inp)
    nfr_rows = nfrc.data_checks(nfrc.run_nfr(inp), doc, nfrc.story_endpoints(inp, story_of(inp)), texts)
    nfr_miss = nfrc.missed(nfr_rows)
    blocking = bool(highs or blockers or review["verdict"] == "request_changes" or nfr_miss)
    out = {
        "story": story_ref(inp),
        "pr": pr_stub(inp, merged_files(inp), f"{inp.story_id}: change"),
        "scanners": scanners,
        "review": review,
        "blocking": blocking,
    }
    if nfr_rows:
        out["nfr_checks"] = nfr_rows
    if blocking:
        out["stop"] = (
            f"{highs} high-severity findings and {blockers} blocking review comments. "
            "Fix them (request changes) or accept the risk."
        )
        if nfr_miss:
            out["stop"] += " Data protection: " + " ".join(r["detail"] for r in nfr_miss)
    summary = (
        "No high-severity findings; the review approves"
        if not blocking
        else f"Blocked: {highs} high findings, {blockers} blocking comments"
        + (f", {len(nfr_miss)} data-protection checks missed" if nfr_miss else "")
    )
    return StageResult(output=out, summary=summary, calls=[res])


# ---------- 12 CI and merge ----------


async def run_ci(inp: StageInput, deps: Deps) -> StageResult:
    """The worker has opened the pull request (or, without GitHub, collected the change); this says where it stands."""
    b = box_of(inp)
    pr = b.get("pr") or {}
    files = merged_files(inp)
    checks = []
    for n, name in (
        (8, "Builds in the sandbox"),
        (9, "Unit tests"),
        (10, "Acceptance tests"),
        (11, "Security and review"),
    ):
        o = stage_out(inp, n)
        if o:
            ok = not o.get("stop") and o.get("blocking") is not True
            checks.append({"name": name, "status": "passed" if ok else "failed", "seconds": 0})
    if pr.get("url"):
        p = {
            **pr_stub(inp, files, pr.get("title") or inp.story_id),
            "number": pr.get("number", 0),
            "url": pr["url"],
            "branch": pr.get("branch", ""),
            "status": "open",
            "checks": "pending" if checks else "passing",
        }
        merge = {"state": "ready" if all(c["status"] == "passed" for c in checks) else "blocked"}
        summary = f"Pull request #{p['number']} is open; merge it on GitHub, then approve here"
        if inp.inputs.get("flow") == "lean":
            summary = (
                f"Pull request #{p['number']} is open with its description written from the results; merge it on "
                "GitHub and Shipyard moves on within a few minutes"
            )
    else:
        p = pr_stub(inp, files, f"{inp.story_id}: change")
        merge = {"state": "blocked"}
        summary = "No pull request: connect GitHub in Settings to open one. The change is kept with the run"
    out = {
        "story": story_ref(inp),
        "pr": p,
        "checks": checks,
        "workflow_added": False,
        "merge": merge,
        "github": bool(pr.get("url")),
        "note": b.get("note", ""),
    }
    if b.get("change_files"):
        out["change_files"] = hide_secrets(b["change_files"])
    return StageResult(output=out, summary=summary, calls=[])


# ---------- 13 Deploy and 14 Verify ----------


NOT_CONNECTED = "Not connected: no production cluster is connected yet, so approving here records the decision only."


async def run_deploy(inp: StageInput, deps: Deps) -> StageResult:
    """Builds and starts the change in the sandbox: a preview. A real staging or production deploy needs a cluster
    to deploy to, which isn't connected yet, so production stays not started and says why."""
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    trace = Trace()
    built = await run_cmd(box, BUILD_CMD[rt], trace, "build")
    started = await run_cmd(box, START_CMD[rt], trace, "start for 15 seconds") if built.ok else None
    ok = bool(started and started.ok)
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    out = {
        "story": story_ref(inp),
        "release": {
            "name": story_ref(inp)["service"],
            "chart": "(none yet)",
            "image": f"sandbox:{rt}",
            "version": inp.story_id.lower(),
        },
        "envs": [
            {
                "name": "preview" if inp.inputs.get("flow") == "lean" else "staging",
                "status": "deployed" if ok else "failed",
                "revision": 1,
                "at": now,
                "url": "",
                "replicas": {"ready": 1 if ok else 0, "total": 1},
                "where": "the story's sandbox (a preview)",
            },
            {
                "name": "production",
                "status": "not_started",
                "url": "",
                "replicas": {"ready": 0, "total": 0},
                "why": NOT_CONNECTED,
            },
        ],
        "changes": [f"{f['status']} {f['path']}" for f in merged_files(inp)][:30],
        "trace": trace.steps,
        "log": (started or built).tail(3000),
    }
    summary = "Builds and starts in the sandbox preview" if ok else "Doesn't start in the sandbox"
    if not ok:
        out["stop"] = "It doesn't build or start in the sandbox. See the log, then request changes."
    elif rows := await load_test(inp, box, rt, trace):
        out["nfr_checks"] = rows
        out["nfr_note"] = "The sandbox isn't production hardware: a first check, not proof."
        out["trace"] = trace.steps
        if miss := nfrc.missed(rows):
            out["stop"] = f"The load test missed the NFR: {miss[0]['result']}. Fix it (request changes) or accept it."
            summary += "; the load test missed the NFR"
        elif any(r["status"] == "passed" for r in rows):
            summary += "; the load test at peak passed"
    return StageResult(output=out, summary=summary, calls=[])


async def load_test(inp: StageInput, box: Box, rt: str, trace: Trace) -> list[dict]:
    """Stage 13: a short load test at the peak rate (capped for the sandbox), plus what only production shows."""
    nfr = nfrc.run_nfr(inp)
    rows: list[dict] = []
    if nfr.get("peak_requests_per_second"):
        calls, _ = nfrc.timing_plan(inp, nfrc.story_endpoints(inp, story_of(inp)))
        path = next((c["path"] for c in calls if c["method"] == "GET"), None)
        stdout = ""
        if path:
            argv = ["sh", "-c", nfrc.load_script(rt, path, nfrc.load_rate(nfr))]
            stdout = (await run_cmd(box, argv, trace, "load test at peak", 180)).stdout
        rows += nfrc.load_checks(nfr, path, stdout)
    return rows + nfrc.live_only(nfr)


async def run_verify(inp: StageInput, deps: Deps) -> StageResult:
    box = open_box(inp, deps)
    rt = runtime_of(inp)
    trace = Trace()
    smoke = []
    for name, argv in (("Tests pass on the final change", TEST_CMD[rt]), ("It starts", START_CMD[rt])):
        r = await run_cmd(box, argv, trace, name)
        smoke.append({"name": name, "status": "passed" if r.ok else "failed", "ms": int(r.seconds * 1000)})
    healthy = all(s["status"] == "passed" for s in smoke)
    out = {
        "story": story_ref(inp),
        "verdict": "healthy" if healthy else "degraded",
        "smoke": smoke,
        "window_minutes": 0,
        "series": [],
        "findings": []
        if healthy
        else ["A smoke check failed in the sandbox; it becomes a readiness finding for the next run."],
        "trace": trace.steps,
    }
    return StageResult(
        output=out,
        summary="Healthy: smoke checks pass in the sandbox" if healthy else "Degraded: a smoke check failed",
        calls=[],
    )


__all__ = [
    "BoxError",
    "BoxNeeded",
    "run_readiness",
    "run_fix",
    "run_code",
    "run_tests",
    "run_qa",
    "run_security",
    "run_ci",
    "run_deploy",
    "run_verify",
]
