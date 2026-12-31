"""The lean flow's Build per story, in a fake sandbox: readiness that runs the tests, the starting point written by
code, and Code as checked steps (LLD, generate, logic with build, lint and tests), plus a bug's reproducing test."""

# ruff: noqa: E501  (fixtures read better on one line)

from temporalio.testing import ActivityEnvironment
from test_activities import Gw, acts
from test_build_stages import ADDR, DISCOVERY, PKG, FakeBox, edits, fake_box  # noqa: F401  (the fixture)
from test_plan_steps import CONTRACTS

from agent_runtime.activities import RunStageInput, StepInput
from agent_runtime.stages.story_steps import check_lld

STORY = {"id": "S-1", "title": "Log a workout", "user_story": "As gym-goer, I can log a workout", "acceptance": ["US-1.1: Given I trained today, when I log it, then it is saved"],
         "size": "M", "requirement_refs": ["US-1"], "depends_on": [], "endpoints": ["POST /workouts"], "tables": ["workouts"]}  # fmt: skip
BUG = {
    **STORY,
    "id": "B-1",
    "title": "A rest day breaks the streak",
    "user_story": "Steps: log Monday, rest Tuesday, log Wednesday. Expected a 2-day streak, got 1.",
    "endpoints": [],
}
ARCH = {"runtime": "node", "contracts": {**CONTRACTS, "migration": "migrations/20261231120000_init.sql"}}
LLD = {"files": [{"path": "src/handlers/postWorkouts.js", "change": "modify", "why": "Save it"}], "functions": [],
       "flow": ["Save the workout for today"], "failures": ["No date answers 400"],
       "tests": [{"file": "test/workouts.test.js", "proves": "US-1.1"}], "endpoints": ["POST /workouts"]}  # fmt: skip


def inputs(story=STORY, more=None):
    stages = {"3": ARCH, "4": {"stories": [story], "order": [story["id"]]}, "5": DISCOVERY, **(more or {})}
    return {
        "flow": "lean",
        "title": "Streaks",
        "stages": stages,
        "box": {"address": ADDR, "repo": "fitness-freak", "runtime": "node"},
    }


async def stage(gw, n, agent, story=STORY, more=None):
    i = RunStageInput("r1", n, agent, inputs(story, more), None, [], story_id=story["id"])
    return (await ActivityEnvironment().run(acts(gw).run_stage, i))["output"]


async def code_steps(gw, story=STORY):
    a = acts(gw)
    base = {
        "run_id": "r1",
        "stage": 8,
        "agent": "coding-agent",
        "template": "code",
        "inputs": inputs(story, {"7": {"tests_pass": True}}),
        "story_id": story["id"],
    }
    env = ActivityEnvironment()
    prep = await env.run(a.stage_prepare, StepInput(**base))
    done, order = {}, []
    for s in prep["sections"]:
        probs: list[str] = []
        for _ in range(3):
            r = await env.run(
                a.stage_section, StepInput(**base, key=s["key"], context=prep["context"], done=done, problems=probs)
            )
            if r["ok"]:
                break
            probs = r["problems"]
        assert r["ok"], (s["key"], r["problems"])
        order.append(s["key"])
        done[s["key"]] = r["output"]
    fin = await env.run(a.stage_finish, StepInput(**base, context=prep["context"], done=done))
    return fin, order


async def test_a_new_repository_is_ready_and_a_broken_main_stops_the_story():
    o = await stage(Gw(), 6, "gap-agent")
    run = next(c for c in o["checks"] if c["id"] == "tests.run")
    assert run["status"] == "pass" and "new repository" in run["evidence"] and "stop" not in o
    FakeBox.files = {"package.json": PKG, "test/a.test.js": "x"}
    FakeBox.passes = staticmethod(lambda files: False)
    o = await stage(Gw(), 6, "gap-agent")
    assert "Main is already broken" in o["stop"]
    assert next(c for c in o["checks"] if c["id"] == "tests.run")["blocking"] is True


async def test_the_starting_point_is_written_by_code_with_the_contract_files():
    gw = Gw()
    o = await stage(gw, 7, "fix-agent")
    assert gw.sent == {}, "no model: the template and the contract files are fixed"
    assert {"package.json", "src/app.js", "test/health.test.js", "AGENTS.md", "openapi.yaml", "db/schema.sql",
            "db/migrations/20261231120000_init.sql"} <= set(FakeBox.files)  # fmt: skip
    assert ".github/workflows/ci.yml" not in FakeBox.files, "a person adds the CI file once"
    assert o["ci"]["path"] == ".github/workflows/ci.yml" and "npm test" in o["ci"]["content"]
    assert o["tests_pass"] is True and "stop" not in o


async def test_code_runs_as_lld_generate_and_logic_with_the_quick_checks():
    FakeBox.files = {"package.json": PKG, "openapi.yaml": CONTRACTS["openapi_yaml"], "src/routes.js": "x"}
    gw = Gw(
        {
            "lld-writer": LLD,
            "coding-agent": edits(
                ("src/handlers/postWorkouts.js", "export async function postWorkouts() { return { status: 201 } }")
            ),
        }
    )
    fin, order = await code_steps(gw)
    assert order == ["lld", "generate", "logic"]
    out = fin["output"]
    assert out["generated"] == ["src/handlers/postWorkouts.js"], "the handler comes from openapi.yaml, not the model"
    assert [c["check"] for c in out["checks"]] == ["build", "lint", "tests"] and out["builds"] is True
    assert "<lld>" in gw.sent["coding-agent"][0] and "Save the workout for today" in gw.sent["coding-agent"][0]
    assert "<openapi_yaml>" in gw.sent["lld-writer"][0]
    assert fin["summary"].endswith("build, lint and tests pass; 1 handlers generated from the contract")


async def test_a_failing_check_goes_back_to_the_logic_with_the_exact_error():
    FakeBox.files = {"package.json": PKG, "openapi.yaml": CONTRACTS["openapi_yaml"]}
    FakeBox.passes = staticmethod(lambda files: "fixed" in files.get("src/handlers/postWorkouts.js", ""))
    calls = {"n": 0}

    def coder(_):
        calls["n"] += 1
        return edits(("src/handlers/postWorkouts.js", "fixed" if calls["n"] > 4 else "broken"))

    gw = Gw({"lld-writer": LLD, "coding-agent": coder})
    fin, _ = await code_steps(gw)
    retry = gw.sent["coding-agent"][4]
    assert "<fix_these>" in retry and "The build check fails" in retry and "Error: boom" in retry
    assert fin["output"]["builds"] is True


def test_the_lld_stays_inside_the_story():
    scope = {"endpoints": ["POST /workouts"], "tables": []}
    assert check_lld(LLD, scope) == []
    wide = {
        **LLD,
        "endpoints": ["POST /workouts", "DELETE /users"],
        "tests": [],
        "files": [{"path": ".github/workflows/x.yml", "change": "add", "why": "ci"}],
    }
    probs = check_lld(wide, scope)
    assert any("DELETE /users aren't this story's endpoints" in p for p in probs)
    assert any("Name the tests" in p for p in probs) and any("CI or code-owner" in p for p in probs)


async def test_a_bug_is_reproduced_by_a_failing_test_before_it_is_fixed():
    FakeBox.files = {"package.json": PKG}
    FakeBox.passes = staticmethod(lambda files: "fixed" in files.get("src/streak.js", ""))
    rep = {
        "test_path": "test/bug-rest-day.test.js",
        "test_code": "test('a rest day keeps the streak', () => assert.equal(streak(), 2));",
        "expected_failure": "returns 1",
    }
    lld = {**LLD, "endpoints": [], "files": [{"path": "src/streak.js", "change": "modify", "why": "Rest days"}]}
    gw = Gw({"bug-reproducer": rep, "lld-writer": lld, "coding-agent": edits(("src/streak.js", "fixed"))})
    fin, order = await code_steps(gw, BUG)
    assert order == ["reproduce", "lld", "generate", "logic"]
    assert FakeBox.files["test/bug-rest-day.test.js"].startswith("test('a rest day")
    assert "Error: boom" in fin["output"]["reproduction"]["fails_before"]
    assert fin["summary"].startswith("Reproduced the bug with a failing test, then fixed it")
    assert "make it pass without weakening it" in gw.sent["coding-agent"][0]


async def test_a_test_that_already_passes_does_not_count_as_a_reproduction():
    FakeBox.files = {"package.json": PKG}
    FakeBox.passes = staticmethod(lambda files: True)
    rep = {
        "test_path": "test/bug.test.js",
        "test_code": "test('fine', () => {}); // passes already",
        "expected_failure": "returns 1",
    }
    gw = Gw({"bug-reproducer": rep})
    a = acts(gw)
    base = {
        "run_id": "r1",
        "stage": 8,
        "agent": "coding-agent",
        "template": "code",
        "inputs": inputs(BUG),
        "story_id": "B-1",
    }
    r = await ActivityEnvironment().run(
        a.stage_section, StepInput(**base, key="reproduce", context={}, done={}, problems=[])
    )
    assert r["ok"] is False and "doesn't reproduce the bug" in r["problems"][0]
