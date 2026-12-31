"""Stages 6 to 14 in a story's sandbox. A fake box keeps files in memory and 'runs' the test command."""

import json

import pytest
from temporalio.testing import ActivityEnvironment
from test_activities import Gw, acts
from test_plan_stages import ARCH, STORIES

from agent_runtime.activities import RunStageInput
from agent_runtime.sandbox import Box, BoxError, RunOut
from agent_runtime.stages import build

ADDR = "http://10.42.0.9:7070"


class FakeBox:
    """Files in memory. The test command passes when `passes(files)` says so."""

    instances: list["FakeBox"] = []
    files: dict[str, str] = {}
    passes = staticmethod(lambda files: "package.json" in files)

    def __init__(self, address, http=None):
        assert address == ADDR
        self.runs: list[list[str]] = []
        FakeBox.instances.append(self)

    async def tree(self):
        return sorted(FakeBox.files)

    async def read(self, path):
        return FakeBox.files.get(path)

    async def write(self, path, content):
        FakeBox.files[path] = content

    async def delete(self, path):
        FakeBox.files.pop(path, None)

    async def run(self, argv, timeout_s=300):
        self.runs.append(argv)
        ok = FakeBox.passes(FakeBox.files)
        out = "# pass 3\n# fail 0\nok 1 - AC1: newest first" if ok else "not ok 1 - AC1: newest first\nError: boom"
        return RunOut(0 if ok else 1, out, "", False, 1.5)


@pytest.fixture(autouse=True)
def fake_box(monkeypatch):
    FakeBox.files = {}
    FakeBox.instances = []
    FakeBox.passes = staticmethod(lambda files: "package.json" in files)
    monkeypatch.setattr(build, "Box", FakeBox)


DISCOVERY = {"repo": "fitness-freak", "runtime": "node", "services": [{"name": "fitness-freak"}]}


def inp(stage, agent, more=None, box=True, requests=None):
    stages = {"3": ARCH, "4": STORIES, "5": DISCOVERY, **(more or {})}
    inputs = {"stages": stages, "box": {"address": ADDR, "repo": "fitness-freak", "runtime": "node"} if box else {}}
    return RunStageInput("r1", stage, agent, inputs, None, requests or [], story_id="S-1")


async def run(gw, i):
    return await ActivityEnvironment().run(acts(gw).run_stage, i)


def edits(*files, done=True, **kw):
    return {"plan": ["do it"], "write": [{"path": p, "content": c} for p, c in files], "done": done, **kw}


PKG = json.dumps({"name": "x", "type": "module", "scripts": {"test": "node --test"}})


async def test_readiness_on_an_empty_repo_finds_the_gaps_without_a_model():
    gw = Gw()
    out = await run(gw, inp(6, "gap-agent"))
    o = out["output"]
    assert o["story"] == {"id": "S-1", "title": "List receipts", "service": "fitness-freak"}
    failed = {c["id"] for c in o["checks"] if c["status"] == "fail"}
    assert {"structure.manifest", "tests.present", "docs.readme", "tests.script"} <= failed
    assert o["score"] == 0 and gw.sent == {}
    ci = next(c for c in o["checks"] if c["id"] == "ci.workflow")
    assert ci["fixable"] is False, "agents may not write CI"


async def test_fix_builds_a_skeleton_and_rechecks():
    readiness = (await run(Gw(), inp(6, "gap-agent")))["output"]
    reply = edits(("package.json", PKG), ("README.md", "# x"), ("AGENTS.md", "rules"), (".gitignore", "node_modules"),
                  ("test/smoke.test.js", "import test from 'node:test'; test('ok', () => {});"))  # fmt: skip
    gw = Gw({"fix-agent": reply})
    out = await run(gw, inp(7, "fix-agent", {"6": readiness}))
    o = out["output"]
    assert o["before"] == 0 and o["after"] > 60 and o["tests_pass"] is True
    assert {f["path"] for f in o["files"]} >= {"package.json", "README.md"}
    assert all(f["status"] == "added" for f in o["files"])
    assert "<task>" in gw.sent["fix-agent"][0] and "No package.json" in gw.sent["fix-agent"][0]


async def test_the_edit_loop_feeds_back_failures_until_the_check_passes():
    FakeBox.passes = staticmethod(lambda files: "fixed" in files.get("src/receipts.js", ""))
    replies = iter([edits(("src/receipts.js", "broken"), done=True), edits(("src/receipts.js", "fixed"))])
    gw = Gw({"coding-agent": lambda _: next(replies)})
    out = await run(gw, inp(8, "coding-agent", {"7": {"files": []}}))
    assert len(gw.sent["coding-agent"]) == 2
    assert "<check_result>" in gw.sent["coding-agent"][1] and "Error: boom" in gw.sent["coding-agent"][1]
    o = out["output"]
    assert o["builds"] is True and "stop" not in o
    assert o["files"] == [{"path": "src/receipts.js", "status": "added", "additions": 1, "deletions": 0}]
    assert "+fixed" in o["diff"] and o["pr"]["status"] == "draft" and o["pr"]["number"] == 0
    assert [s["tool"] for s in o["trace"]].count("run") == 2


async def test_code_that_never_builds_stops_for_a_person():
    FakeBox.passes = staticmethod(lambda files: False)
    gw = Gw({"coding-agent": edits(("src/a.js", "x"), done=False)})
    out = await run(gw, inp(8, "coding-agent"))
    assert len(gw.sent["coding-agent"]) == build.ROUNDS
    assert out["output"]["builds"] is False and "doesn't build" in out["output"]["stop"]


@pytest.mark.parametrize("path", ["../etc/passwd", "/abs.js", ".github/workflows/ci.yml", "CODEOWNERS", ".git/config",
                                  "node_modules/x.js", "a/../../b.js"])  # fmt: skip
async def test_paths_outside_the_repo_or_ci_files_are_refused(path):
    FakeBox.files = {"package.json": PKG}
    replies = iter([edits((path, "evil"), ("src/ok.js", "ok")), edits(("src/ok.js", "ok"))])
    gw = Gw({"coding-agent": lambda _: next(replies)})
    out = await run(gw, inp(8, "coding-agent"))
    assert path not in FakeBox.files and FakeBox.files["src/ok.js"] == "ok"
    assert [f["path"] for f in out["output"]["files"]] == ["src/ok.js"]


async def test_box_stages_need_a_box():
    from temporalio.exceptions import ApplicationError

    with pytest.raises(ApplicationError, match="sandbox"):
        await run(Gw(), inp(6, "gap-agent", box=False))


async def test_qa_maps_each_criterion_to_its_test():
    FakeBox.files = {"package.json": PKG}
    gw = Gw({"qa-agent": edits(("test/acceptance.test.js", "test('AC1: newest first', () => {})"))})
    out = await run(gw, inp(10, "qa-agent"))
    assert "AC1: Given two receipts" in gw.sent["qa-agent"][0]
    checks = out["output"]["checks"]
    assert checks == [{"criterion": STORIES["stories"][0]["acceptance"][0], "test": "AC1", "status": "passed", "ms": 0,
                       "evidence": "Its test passes in the sandbox."}]  # fmt: skip
    assert out["summary"] == "1 of 1 acceptance criteria pass in the sandbox"


async def test_security_blocks_on_a_secret_and_a_blocker():
    FakeBox.files = {"package.json": PKG, "src/a.js": 'const apiKey = "sk-abcdefghijklmnopqrstuvwxyz123456";\neval(x)'}
    review = {"verdict": "request_changes", "summary": "Key in code.",
              "comments": [{"file": "src/a.js", "line": 1, "body": "Move it.", "severity": "blocker"}]}  # fmt: skip
    gw = Gw({"security-agent": review})
    more = {"8": {"files": [{"path": "src/a.js", "status": "added", "additions": 2, "deletions": 0}]}}
    out = await run(gw, inp(11, "security-agent", more))
    o = out["output"]
    scans = {s["name"]: s for s in o["scanners"]}
    assert scans["Secret scan"]["status"] == "findings" and scans["Risky code"]["findings"][0]["rule"] == "no-eval"
    assert o["blocking"] is True and "stop" in o
    assert "sk-abcdef" in gw.sent["security-agent"][0], "the reviewer sees the code"


async def test_ci_without_github_keeps_the_change_and_says_how_to_open_a_pr():
    added = {"path": "src/a.js", "status": "added", "additions": 3, "deletions": 0}
    more = {"8": {"files": [added]}, "9": {"files": []}, "10": {"files": []}, "11": {"blocking": False}}
    i = inp(12, "devops-agent", more)
    i.inputs["box"]["change_files"] = [{"path": "src/a.js", "content": "x"}]
    out = await run(Gw(), i)
    o = out["output"]
    assert o["github"] is False and o["merge"]["state"] == "blocked" and o["change_files"]
    assert "connect GitHub" in out["summary"]
    assert [c["status"] for c in o["checks"]] == ["passed", "passed", "passed", "passed"]


async def test_ci_with_a_pull_request():
    i = inp(12, "devops-agent", {"11": {"blocking": False}})
    i.inputs["box"]["pr"] = {"number": 7, "url": "https://github.com/a/b/pull/7", "branch": "shipyard/s-1-v1"}
    o = (await run(Gw(), i))["output"]
    assert o["pr"]["number"] == 7 and o["pr"]["status"] == "open" and o["merge"]["state"] == "ready"


async def test_deploy_is_a_sandbox_preview_and_production_says_why_not():
    FakeBox.files = {"package.json": PKG}
    o = (await run(Gw(), inp(13, "deployer")))["output"]
    staging, prod = o["envs"]
    assert staging["status"] == "deployed" and "sandbox" in staging["where"]
    assert prod["status"] == "not_started" and "no production cluster is connected" in prod["why"]


async def test_verify_runs_smoke_checks():
    FakeBox.files = {"package.json": PKG}
    o = (await run(Gw(), inp(14, "ops-agent")))["output"]
    assert o["verdict"] == "healthy" and [s["status"] for s in o["smoke"]] == ["passed", "passed"]


def test_box_addresses_are_checked():
    for bad in ("http://evil.com:7070", "http://10.0.0.1:80", "file:///etc", ""):
        with pytest.raises(BoxError):
            Box(bad)


def test_test_totals():
    assert build.test_totals(RunOut(0, "# pass 4\n# fail 1", "", False, 2))["passed"] == 4
    assert build.test_totals(RunOut(0, " Tests  1 failed | 5 passed (6)", "", False, 2))["failed"] == 1
    assert build.test_totals(RunOut(1, "3 passed, 2 failed in 0.1s", "", False, 2)) == {
        "passed": 3, "failed": 2, "skipped": 0, "seconds": 2}  # fmt: skip
    assert build.test_totals(RunOut(0, "weird output", "", False, 2))["passed"] == 1


@pytest.mark.parametrize(
    "line",
    [
        'const dbPass = "S0meRealPassw0rd!x";',
        'DATABASE_URL = "postgres://app:hunter2secret@db:5432/app"',
        'const k = "q8ZrT3vLx92NcPw7YbKd4Hs1";',
    ],
)
def test_keys_without_the_usual_names_are_caught(line):
    from agent_runtime.stages.build import looks_secret

    assert looks_secret(line)


@pytest.mark.parametrize(
    "line",
    [
        'import x from "./components/ProductListPage";',
        'const title = "Track your workouts every day";',
        'const colour = "#1f6feb";',
        'const apiKey = "example-key-for-the-docs-only";',
    ],
)
def test_ordinary_text_is_not_a_secret(line):
    from agent_runtime.stages.build import looks_secret

    assert not looks_secret(line)


async def test_ci_hides_lines_that_look_secret_in_the_kept_change():
    more = {"8": {"files": []}, "9": {"files": []}, "10": {"files": []}, "11": {"blocking": False}}
    i = inp(12, "devops-agent", more)
    content = 'export const a = 1\nconst dbPass = "S0meRealPassw0rd!x";\n'
    i.inputs["box"]["change_files"] = [{"path": "src/a.js", "content": content}, {"path": "old.js", "deleted": True}]
    o = (await run(Gw(), i))["output"]
    shown = o["change_files"][0]
    assert "S0meReal" not in shown["content"] and "export const a = 1" in shown["content"]
    assert shown["hidden_lines"] == 1 and o["change_files"][1] == {"path": "old.js", "deleted": True}
    assert "S0meReal" in content, "only what is shown changes"


async def test_security_flags_random_looking_text_without_blocking():
    FakeBox.files = {"package.json": PKG, "src/a.js": 'const k = "q8ZrT3vLx92NcPw7YbKd4Hs1";'}
    gw = Gw({"security-agent": {"verdict": "approve", "summary": "ok", "comments": []}})
    more = {"8": {"files": [{"path": "src/a.js", "status": "added", "additions": 1, "deletions": 0}]}}
    o = (await run(gw, inp(11, "security-agent", more)))["output"]
    found = {s["name"]: s for s in o["scanners"]}["Secret scan"]["findings"]
    assert found[0]["rule"] == "possible-secret" and found[0]["severity"] == "medium"
    assert o["blocking"] is False
