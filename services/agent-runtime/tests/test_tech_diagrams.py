"""Tech plan: how each NFR is met, the cost limit, and the diagrams drawn by code from the plan."""

# ruff: noqa: E501

from agent_runtime.stages.plan_steps import architecture_markdown, check_architecture, check_nfr_plan, nfrs_set
from agent_runtime.stages.tech_diagrams import data_model, deployment, diagrams, sensitive_flow

ARCH = {
    "runtime": "node",
    "parts": [
        {"id": "app", "label": "Mobile web app", "kind": "client", "note": ""},
        {"id": "api", "label": "API service", "kind": "service", "note": ""},
        {"id": "db", "label": "PostgreSQL", "kind": "store", "note": ""},
        {"id": "pay", "label": "Payment provider", "kind": "external", "note": ""},
    ],
    "links": [
        {"from": "app", "to": "api", "label": "HTTPS"},
        {"from": "api", "to": "db", "label": "SQL"},
        {"from": "api", "to": "pay", "label": "charge"},
    ],
    "additions": [],
    "flows": [{"story": "R-1", "parts": ["app", "api", "db"]}, {"story": "R-2", "parts": ["app", "api", "pay"]}],
    "decisions": [
        {"title": "One service", "decision": "A single Node service.", "why": "Small numbers need nothing more."}
    ],
    "monthly_cost_usd": 40,
    "cost_note": "A small container and managed PostgreSQL",
    "nfr_plan": [
        {"nfr": "response_ms_p95", "target": "500 ms", "how": "Indexes on workouts by person.", "tested_at": "build"},
        {
            "nfr": "data_sensitivity",
            "target": "financial",
            "how": "Card numbers stay with the payment provider.",
            "tested_at": "security",
        },
    ],
}
CONTRACTS = {
    "schema_sql": "create table people (id uuid primary key, email text not null);\ncreate table workouts (id uuid primary key, person_id uuid references people(id), minutes int, check (minutes > 0));",
    "story_endpoints": [{"story": "R-1", "endpoints": ["POST /workouts"]}],
}
NFR = {
    "response_ms_p95": 500,
    "data_sensitivity": "financial",
    "uptime_percent": 99.9,
    "hosting_regions": ["UK (London)"],
    "monthly_cost_limit_usd": 30,
}
JOURNEYS = [{"persona": "Jess", "job": "Log a workout", "steps": ["Taps Log", "Saves"], "uses": ["R-1"]}]


def test_every_nfr_needs_a_row_saying_how_it_is_met_and_the_cost_stays_within_the_limit():
    assert nfrs_set(NFR) == [
        "response_ms_p95",
        "data_sensitivity",
        "uptime_percent",
        "hosting_regions",
        "monthly_cost_limit_usd",
    ]
    probs = check_nfr_plan(ARCH, NFR)
    assert "add nfr_plan rows for uptime_percent, hosting_regions, monthly_cost_limit_usd" in probs[0]
    assert "$40 a month is over the $30 limit" in probs[1]
    ok = {"response_ms_p95": 500, "data_sensitivity": "financial"}
    assert check_nfr_plan(ARCH, ok) == []
    assert "rows for NFRs this run doesn't set: data_sensitivity" in check_nfr_plan(ARCH, {"response_ms_p95": 500})[0]


def test_an_older_spec_plan_isnt_asked_for_nfr_rows():
    stories = [{"id": "R-1"}, {"id": "R-2"}]
    assert check_architecture({**ARCH, "nfr_plan": []}, stories, NFR | {"monthly_cost_limit_usd": 100}) == []
    assert check_architecture({**ARCH, "nfr_plan": []}, stories, NFR, need_plan=True)


def test_the_plan_doc_has_the_nfr_table():
    doc = architecture_markdown("Streaks", ARCH)
    assert "## How each NFR is met" in doc
    assert "| data_sensitivity | financial | Card numbers stay with the payment provider. | Security checks |" in doc


def test_the_data_model_is_read_from_schema_sql():
    assert data_model(CONTRACTS["schema_sql"]) == [
        {"table": "people", "columns": ["id", "email"], "refs": []},
        {"table": "workouts", "columns": ["id", "person_id", "minutes"], "refs": ["people"]},
    ]


def test_diagrams_are_drawn_from_the_plan():
    d = diagrams(ARCH, CONTRACTS, NFR, JOURNEYS)
    assert [n["id"] for n in d["architecture"]["nodes"]] == ["app", "api", "db", "pay"]
    (j,) = d["journeys"]
    assert j["journey"] == "Log a workout" and j["requirement"] == "R-1"
    assert [(s["from"], s["to"], s["label"]) for s in j["steps"]] == [
        ("Jess", "Mobile web app", "Taps Log"),
        ("Mobile web app", "API service", "POST /workouts"),
        ("API service", "PostgreSQL", ""),
    ]
    dep = deployment(ARCH, NFR)
    assert dep["regions"] == ["UK (London)"]
    assert {u["part"]: u["copies"] for u in dep["units"]} == {
        "app": 1,
        "api": 2,
        "db": 2,
        "pay": 1,
    }  # 99.9% uptime: two copies
    assert {u["copies"] for u in deployment(ARCH, {"uptime_percent": 99.5})["units"]} == {1}


def test_a_sensitive_data_flow_only_when_the_data_is_personal_or_more():
    s = sensitive_flow(ARCH, NFR)
    assert s["kind"] == "financial"
    assert {
        "from": "API service",
        "to": "Payment provider",
        "protection": "TLS in transit; only what it needs is sent",
    } in s["hops"]
    assert {"part": "PostgreSQL", "protection": "Encrypted at rest; backups encrypted"} in s["parts"]
    assert sensitive_flow(ARCH, {"data_sensitivity": "none"}) is None
    assert diagrams(ARCH, CONTRACTS, {}, [])["sensitive"] is None
