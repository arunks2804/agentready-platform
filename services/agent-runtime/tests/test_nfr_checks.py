"""Build and Ship test the NFRs in the sandbox: endpoint timings (9), data protection (11), a load test (13)."""

# ruff: noqa: E501

import copy

from test_build_stages import PKG, STORIES, FakeBox, Gw, edits, fake_box, inp, run  # noqa: F401
from test_plan_stages import ARCH

from agent_runtime.sandbox import RunOut
from agent_runtime.stages import nfr_checks as n

OPENAPI = """openapi: 3.0.3
info: {title: x, version: '1'}
components:
  securitySchemes:
    session: {type: http, scheme: bearer}
security: [{session: []}]
paths:
  /workouts:
    get: {summary: list}
    post:
      summary: log
      requestBody:
        content:
          application/json:
            example: {minutes: 30}
  /workouts/{id}:
    get: {summary: one}
  /health:
    get: {summary: up, security: []}
  /nudges/run:
    post: {summary: run}
"""
EPS = ["GET /workouts", "POST /workouts", "GET /workouts/{id}", "POST /nudges/run", "GET /health"]


def stages(nfr):
    arch = copy.deepcopy(ARCH)
    arch["contracts"] = {"openapi_yaml": OPENAPI, "story_endpoints": [{"story": "R-1", "endpoints": EPS}]}
    stories = copy.deepcopy(STORIES)
    stories["stories"][0].update({"user_stories": ["R-1"], "endpoints": []})
    return {"1": {"kind": "requirements", "nfr": nfr}, "3": arch, "4": stories}


def test_only_safe_endpoints_are_called_and_the_rest_say_why():
    i = inp(9, "test-agent", stages({"response_ms_p95": 300}))
    eps = n.story_endpoints(i, i.inputs["stages"]["4"]["stories"][0])
    assert eps == EPS
    calls, skipped = n.timing_plan(i, eps)
    assert [c["endpoint"] for c in calls] == ["GET /workouts", "POST /workouts", "GET /health"]
    assert calls[1]["json"] == '{"minutes": 30}'
    assert {s["endpoint"]: s["why"] for s in skipped} == {
        "GET /workouts/{id}": "needs an id in the path",
        "POST /nudges/run": "the contract has no example body to send",
    }
    _, bad = n.timing_plan(i, ["GET /a;rm$(x)"])
    assert bad == [{"endpoint": "GET /a;rm$(x)", "why": "the path has characters it won't send"}]
    script = n.timing_script("node", calls)
    assert "--data-binary @.nfr/nfr-body-1.json" in script and "$(x)" not in script


def test_timings_are_compared_with_the_p95_target():
    calls = [{"endpoint": "GET /workouts", "n": 0}, {"endpoint": "GET /health", "n": 2}]
    out = "\n".join(
        [f"EP 0 200 {0.1 + i / 1000:.3f}" for i in range(19)] + ["EP 0 200 0.900"] + ["EP 2 200 0.020"] * 20
    )
    rows = n.timing_checks(
        {"response_ms_p95": 300}, calls, [{"endpoint": "GET /x/{id}", "why": "needs an id in the path"}], out
    )
    assert [(r["endpoint"], r["status"]) for r in rows] == [
        ("GET /workouts", "passed"),
        ("GET /health", "passed"),
        ("GET /x/{id}", "not_measured"),
    ]
    assert rows[0]["result"] == "118 ms"
    slow = "\n".join(["EP 0 200 0.500"] * 20)
    assert n.timing_checks({"response_ms_p95": 300}, calls[:1], [], slow)[0] | {} == {
        "nfr": "response_ms_p95",
        "endpoint": "GET /workouts",
        "target": "300 ms",
        "result": "500 ms",
        "status": "missed",
        "detail": "p95 of 20 calls, 200 ms over",
    }
    assert n.timing_checks({"response_ms_p95": 300}, calls, [], "NOSTART")[0]["status"] == "not_measured"
    assert n.timing_checks({}, calls, [], slow) == []


def test_personal_data_needs_sign_in_and_no_personal_fields_in_logs():
    import yaml

    doc = yaml.safe_load(OPENAPI)
    texts = {
        "src/a.js": "console.log('saved', user.email)\nconst email = req.body.email;",
        "src/b.js": "logger.info('ok')",
    }
    rows = n.data_checks({"data_sensitivity": "personal"}, doc, ["GET /workouts", "GET /health"], texts)
    assert [(r["check"], r["status"]) for r in rows] == [
        ("Sign-in on every endpoint", "missed"),
        ("No personal fields in logs", "missed"),
    ]
    assert "GET /health" in rows[0]["detail"] and rows[1]["detail"] == "src/a.js:1 logs email"
    ok = n.data_checks({"data_sensitivity": "health"}, doc, ["GET /workouts"], {"src/b.js": "logger.info('ok')"})
    assert [r["status"] for r in ok] == ["passed", "passed"]
    assert n.data_checks({"data_sensitivity": "none"}, doc, ["GET /health"], texts) == []


def test_the_load_test_is_capped_for_the_sandbox_and_live_only_nfrs_wait_for_production():
    assert n.load_rate({"peak_requests_per_second": 200}) == n.MAX_SANDBOX_RPS
    script = n.load_script("node", "/workouts", 5)
    assert "seq 1 150" in script and "sleep 0.200" in script
    out = "\n".join(["EP 0 200 0.050"] * 590 + ["EP 0 500 0.050"] * 10)
    (row,) = n.load_checks({"peak_requests_per_second": 200, "response_ms_p95": 300}, "/workouts", out)
    assert (
        row["status"] == "missed" and row["result"] == "20 a second (capped at 20 in the sandbox): p95 50 ms, 10 errors"
    )
    assert n.load_checks({"peak_requests_per_second": 5}, None, "")[0]["status"] == "not_measured"
    assert [r["status"] for r in n.live_only({"uptime_percent": 99.9, "hosting_regions": ["UK"]})] == [
        "after_production"
    ] * 2


async def test_stage_9_stops_the_merge_when_an_endpoint_is_slower_than_the_nfr(monkeypatch):
    FakeBox.files = {"package.json": PKG}

    async def fake_run(self, argv, timeout_s=300):
        self.runs.append(argv)
        if "EP " in argv[-1]:
            assert FakeBox.files[".nfr/nfr-body-1.json"] == '{"minutes": 30}'  # the body is there while timing
            return RunOut(0, "\n".join([f"EP {k} 200 0.500" for k in (0, 1, 4)] * 20), "", False, 9)
        return RunOut(0, "# pass 3\n# fail 0", "", False, 1)

    monkeypatch.setattr(FakeBox, "run", fake_run)
    gw = Gw({"test-agent": edits(("test/a.test.js", "ok"))})
    o = (await run(gw, inp(9, "test-agent", stages({"response_ms_p95": 300}))))["output"]
    assert [r["status"] for r in o["nfr_checks"]] == ["missed", "missed", "missed", "not_measured", "not_measured"]
    assert "Slower than the NFR (300 ms p95)" in o["stop"]
    assert ".nfr/nfr-body-1.json" not in FakeBox.files  # cleaned up, never in the pull request


async def test_stage_11_blocks_when_personal_data_is_logged():
    FakeBox.files = {"package.json": PKG, "src/a.js": "console.log(user.email)"}
    more = {
        **stages({"data_sensitivity": "personal"}),
        "8": {"files": [{"path": "src/a.js", "status": "added", "additions": 1, "deletions": 0}]},
    }
    gw = Gw({"security-agent": {"verdict": "approve", "summary": "Fine.", "comments": []}})
    o = (await run(gw, inp(11, "security-agent", more)))["output"]
    assert o["blocking"] is True and "Data protection:" in o["stop"] and "src/a.js:1 logs email" in o["stop"]


async def test_stage_13_runs_the_load_test_and_says_what_waits_for_production(monkeypatch):
    FakeBox.files = {"package.json": PKG}

    async def fake_run(self, argv, timeout_s=300):
        out = "\n".join(["EP 0 200 0.040"] * 150) if "EP " in argv[-1] else ""
        return RunOut(0, out, "", False, 1)

    monkeypatch.setattr(FakeBox, "run", fake_run)
    nfr = {
        "peak_requests_per_second": 5,
        "response_ms_p95": 300,
        "uptime_percent": 99.9,
        "hosting_regions": ["UK (London)"],
    }
    o = (await run(Gw(), inp(13, "deployer", stages(nfr))))["output"]
    assert [(r["nfr"], r["status"]) for r in o["nfr_checks"]] == [
        ("peak_requests_per_second", "passed"),
        ("uptime_percent", "after_production"),
        ("hosting_regions", "after_production"),
    ]
    assert "not proof" in o["nfr_note"] and "stop" not in o


async def test_web_research_keeps_only_http_links():
    from types import SimpleNamespace as NS

    from agent_runtime.stages.mrd import _gather_sources

    class Web:
        async def search(self, q, n=5):
            return [
                NS(url="javascript:alert(1)", title="x", snippet="bad"),
                NS(url="https://ok.example/a", title="ok", snippet="good"),
            ]

        async def fetch(self, url):
            return NS(title="ok", url=url, text="text")

    sources = await _gather_sources(["q"], NS(web=Web()), [])
    assert [s["url"] for s in sources] == ["https://ok.example/a"]
