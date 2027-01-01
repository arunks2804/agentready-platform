"""Build and Ship test the NFRs (docs/plans/lean-flow.md), in code, in the story's sandbox:
- stage 9 times the story's endpoints against the p95 response time before the merge;
- stage 11 checks data protection when the data is personal or more (auth on endpoints, no personal fields logged);
- stage 13 runs a short load test at the peak rate (capped for the sandbox) before production;
- uptime and hosting regions can only be seen live, so they say "checked after production".
Nothing here calls a model. An endpoint it can't call is "not measured", never guessed."""

from __future__ import annotations

import json
import math
import re

from .plan import stage_out

SENSITIVE = ("personal", "financial", "health")
PORT = 3000
CALLS = 20
LOAD_SECONDS = 30
MAX_SANDBOX_RPS = 20  # the sandbox is small: a first check at up to this rate, not proof of production capacity
BODY_DIR = ".nfr"  # in the workspace, deleted after timing; the git broker also skips it so it can't reach a PR
SAFE_PATH = re.compile(r"^/[A-Za-z0-9/_\-.]{0,120}$")
ENDPOINT = re.compile(r"^(GET|POST|PUT|PATCH|DELETE) (/\S{0,120})$")
# Personal fields that must never reach a log line.
PERSONAL = re.compile(
    r"\b(email|phone|first_?name|last_?name|full_?name|address|postcode|zip|date_?of_?birth|dob|ssn|passport|"
    r"card_?number|pan|cvv|iban|password|heart_?rate|weight|diagnos\w*|medical\w*)\b",
    re.I,
)
LOG_CALL = re.compile(
    r"\b(console\.(log|info|warn|error|debug)|logger\.\w+|logging\.\w+|log\.(Print\w*|Info\w*|Debug\w*|Warn\w*|Error\w*)|print)\s*\(",
    re.I,
)  # noqa: E501
START_BG = {
    "node": f"npm install --no-audit --no-fund --loglevel=error >/dev/null 2>&1; PORT={PORT} npm start >/tmp/app.log 2>&1 &",  # noqa: E501
    "go": f"go build -o /tmp/app . && (PORT={PORT} /tmp/app >/tmp/app.log 2>&1 &)",
    "python": f"test -f main.py && (PORT={PORT} python main.py >/tmp/app.log 2>&1 &)",
}
WAIT = (
    f"i=0; until curl -s -o /dev/null http://127.0.0.1:{PORT}/ || [ $i -ge 30 ]; do i=$((i+1)); sleep 1; done; "
    f"curl -s -o /dev/null http://127.0.0.1:{PORT}/ || {{ echo NOSTART; exit 0; }}"
)


def run_nfr(inp) -> dict:
    """The run's NFRs from the Requirements (or an older spec)."""
    n = stage_out(inp, 1).get("nfr")
    if not isinstance(n, dict):
        return {}
    n = dict(n)
    if "regions" in n and "hosting_regions" not in n:
        n["hosting_regions"] = n.pop("regions")
    return n


def _contract(inp) -> tuple[dict, list[dict]]:
    arch = stage_out(inp, 3)
    c = arch.get("contracts") or {}
    try:
        import yaml

        doc = yaml.safe_load(c.get("openapi_yaml") or "") or {}
    except Exception:  # noqa: BLE001 - a broken contract means nothing to call, not a crash
        doc = {}
    return (doc if isinstance(doc, dict) else {}), c.get("story_endpoints") or []


def story_endpoints(inp, story: dict) -> list[str]:
    """The endpoints the tech story builds, or the ones its requirements use in the contract."""
    eps = [e for e in story.get("endpoints") or [] if ENDPOINT.match(e)]
    if eps:
        return eps[:12]
    _, by_req = _contract(inp)
    want = set(story.get("user_stories") or [])
    return [e for s in by_req if s.get("story") in want for e in s.get("endpoints") or [] if ENDPOINT.match(e)][:12]


def _example(doc: dict, method: str, path: str) -> dict | None:
    op = ((doc.get("paths") or {}).get(path) or {}).get(method.lower()) or {}
    content = ((op.get("requestBody") or {}).get("content") or {}).get("application/json") or {}
    ex = content.get("example")
    if ex is None and isinstance(content.get("examples"), dict) and content["examples"]:
        ex = next(iter(content["examples"].values())).get("value")
    return ex if isinstance(ex, dict | list) else None


def timing_plan(inp, endpoints: list[str]) -> tuple[list[dict], list[dict]]:
    """Which endpoints can be called safely (with a body from the contract's example), and which can't and why."""
    doc, _ = _contract(inp)
    calls, skipped = [], []
    for k, e in enumerate(endpoints):
        m = ENDPOINT.match(e)
        method, path = m.group(1), m.group(2)
        if "{" in path:
            skipped.append({"endpoint": e, "why": "needs an id in the path"})
        elif not SAFE_PATH.match(path):
            skipped.append({"endpoint": e, "why": "the path has characters it won't send"})
        elif method == "GET" or method == "DELETE":
            calls.append({"endpoint": e, "method": method, "path": path, "body": None, "n": k})
        elif (ex := _example(doc, method, path)) is not None:
            body = f"{BODY_DIR}/nfr-body-{k}.json"
            calls.append({"endpoint": e, "method": method, "path": path, "body": body, "n": k, "json": json.dumps(ex)})
        else:
            skipped.append({"endpoint": e, "why": "the contract has no example body to send"})
    return calls, skipped


def timing_script(runtime: str, calls: list[dict]) -> str:
    """Start the app, then call each endpoint CALLS times and print each time in ms. Paths are checked against
    SAFE_PATH and methods come from a fixed list, so nothing from the contract can change the command."""
    lines = [START_BG[runtime], WAIT]
    for c in calls:
        body = f"-H 'content-type: application/json' --data-binary @{c['body']} " if c["body"] else ""
        lines.append(
            f"for i in $(seq 1 {CALLS}); do curl -s -o /dev/null -m 15 "
            f"-w 'EP {c['n']} %{{http_code}} %{{time_total}}\\n' "
            f"-X {c['method']} {body}http://127.0.0.1:{PORT}{c['path']}; done"
        )
    return "; ".join(lines)


def p95(ms: list[float]) -> float:
    s = sorted(ms)
    return s[max(0, math.ceil(0.95 * len(s)) - 1)] if s else 0.0


def parse_times(stdout: str) -> dict[int, dict]:
    """'EP <n> <status> <seconds>' lines -> per endpoint: times in ms and the error count."""
    out: dict[int, dict] = {}
    for line in stdout.splitlines():
        p = line.split()
        if len(p) == 4 and p[0] == "EP" and p[1].isdigit():
            r = out.setdefault(int(p[1]), {"ms": [], "errors": 0})
            try:
                r["ms"].append(float(p[3]) * 1000)
            except ValueError:
                continue
            if not p[2].startswith(("2", "3")):
                r["errors"] += 1
    return out


def timing_checks(nfr: dict, calls: list[dict], skipped: list[dict], stdout: str) -> list[dict]:
    target = nfr.get("response_ms_p95")
    if not target:
        return []
    if "NOSTART" in stdout:
        return [{"nfr": "response_ms_p95", "target": f"{target} ms", "status": "not_measured",
                 "detail": "The app didn't start in the sandbox, so nothing was timed."}]  # fmt: skip
    times = parse_times(stdout)
    rows = []
    for c in calls:
        t = times.get(c["n"])
        if not t or not t["ms"]:
            rows.append({"nfr": "response_ms_p95", "endpoint": c["endpoint"], "target": f"{target} ms",
                         "status": "not_measured", "detail": "No answer from the endpoint."})  # fmt: skip
            continue
        v = round(p95(t["ms"]))
        errs = f"; {t['errors']} of {len(t['ms'])} calls failed" if t["errors"] else ""
        ok = v <= target and not t["errors"]
        rows.append({"nfr": "response_ms_p95", "endpoint": c["endpoint"], "target": f"{target} ms",
                     "result": f"{v} ms", "status": "passed" if ok else "missed",
                     "detail": f"p95 of {len(t['ms'])} calls{errs}" + ("" if v <= target else f", {v - target} ms over")})  # fmt: skip  # noqa: E501
    rows += [{"nfr": "response_ms_p95", "endpoint": s["endpoint"], "target": f"{target} ms", "status": "not_measured",
              "detail": f"Not called: {s['why']}."} for s in skipped]  # fmt: skip
    return rows


def data_checks(nfr: dict, doc: dict, endpoints: list[str], texts: dict[str, str]) -> list[dict]:
    """Personal data or more: every endpoint the story builds needs sign-in, and no personal field is logged."""
    kind = nfr.get("data_sensitivity")
    if kind not in SENSITIVE:
        return []
    rows = []
    schemes = ((doc.get("components") or {}).get("securitySchemes")) or {}
    top = doc.get("security")
    open_ = []
    for e in endpoints:
        m = ENDPOINT.match(e)
        op = (((doc.get("paths") or {}).get(m.group(2)) or {}).get(m.group(1).lower())) or {}
        sec = op.get("security", top)
        if not schemes or not sec:
            open_.append(e)
    rows.append({"nfr": "data_sensitivity", "target": kind, "check": "Sign-in on every endpoint",
                 "status": "missed" if open_ else "passed",
                 "detail": (f"No sign-in in the contract for {', '.join(open_)}." if open_
                            else f"All {len(endpoints)} endpoints need sign-in.")})  # fmt: skip
    leaks = []
    for path, text in texts.items():
        for i, line in enumerate(text.splitlines(), 1):
            if LOG_CALL.search(line) and (f := PERSONAL.search(line)):
                leaks.append({"file": path, "line": i, "field": f.group(1)})
    rows.append({"nfr": "data_sensitivity", "target": kind, "check": "No personal fields in logs",
                 "status": "missed" if leaks else "passed",
                 "detail": ("; ".join(f"{x['file']}:{x['line']} logs {x['field']}" for x in leaks[:5]) if leaks
                            else f"Checked {len(texts)} changed files.")})  # fmt: skip
    return rows


def load_rate(nfr: dict) -> float:
    return min(float(nfr.get("peak_requests_per_second") or 0), MAX_SANDBOX_RPS)


def load_script(runtime: str, path: str, rps: float) -> str:
    """Start the app, then send rps requests a second for LOAD_SECONDS at one GET endpoint, each in the
    background, and print each time. The path is checked against SAFE_PATH first."""
    n = int(rps * LOAD_SECONDS)
    gap = f"{1 / rps:.3f}"
    return "; ".join([
        START_BG[runtime], WAIT,
        f"for i in $(seq 1 {n}); do (curl -s -o /dev/null -m 10 -w 'EP 0 %{{http_code}} %{{time_total}}\\n' "
        f"http://127.0.0.1:{PORT}{path} &); sleep {gap}; done; wait; sleep 2",
    ])  # fmt: skip


def load_checks(nfr: dict, path: str | None, stdout: str) -> list[dict]:
    peak = nfr.get("peak_requests_per_second")
    if not peak:
        return []
    rps = load_rate(nfr)
    base = {"nfr": "peak_requests_per_second", "target": f"{peak:g} a second"}
    if not path:
        return [{**base, "status": "not_measured", "detail": "No GET endpoint without an id to load test."}]
    if "NOSTART" in stdout:
        return [{**base, "status": "not_measured", "detail": "The app didn't start in the sandbox."}]
    t = parse_times(stdout).get(0) or {"ms": [], "errors": 0}
    sent = int(rps * LOAD_SECONDS)
    if not t["ms"]:
        return [{**base, "status": "not_measured", "detail": "No answers came back."}]
    v = round(p95(t["ms"]))
    target = nfr.get("response_ms_p95")
    slow = bool(target and v > target)
    errs = t["errors"] + max(0, sent - len(t["ms"]))
    capped = f" (capped at {MAX_SANDBOX_RPS} in the sandbox)" if rps < peak else ""
    return [{**base, "result": f"{rps:g} a second{capped}: p95 {v} ms, {errs} errors",
             "status": "missed" if slow or errs else "passed",
             "detail": f"{sent} requests to GET {path} over {LOAD_SECONDS} s."
                       + (f" p95 is over the {target} ms target." if slow else "")}]  # fmt: skip


def live_only(nfr: dict) -> list[dict]:
    """What the sandbox can't show: uptime and hosting regions are checked once it runs in production."""
    rows = []
    if nfr.get("uptime_percent"):
        rows.append({"nfr": "uptime_percent", "target": f"{nfr['uptime_percent']}%", "status": "after_production",
                     "detail": "Checked after production: needs a connected cluster and time."})  # fmt: skip
    if nfr.get("hosting_regions"):
        where = ", ".join(nfr["hosting_regions"])
        detail = "Checked after production: where it's deployed."
        rows.append({"nfr": "hosting_regions", "target": where, "status": "after_production", "detail": detail})
    return rows


def missed(rows: list[dict]) -> list[dict]:
    return [r for r in rows if r["status"] == "missed"]
