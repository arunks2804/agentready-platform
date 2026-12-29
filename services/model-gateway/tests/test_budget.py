import pytest
from conftest import CHAT
from fastapi.testclient import TestClient

from model_gateway.catalog import load_catalog
from model_gateway.main import create_app
from model_gateway.providers import Cooldowns

FREE = ("nemotron-super-120b", "nemotron-lightning-30b", "gpt-oss-120b", "gpt-oss-20b")
RUN = {**CHAT, "run_id": "run-1"}


@pytest.fixture
def paid(registry, backend, keys, monkeypatch):
    """A gateway with a paid provider (Anthropic) keyed as well as the free ones."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-anthropic")
    return TestClient(create_app(catalog=load_catalog(), registry=registry, backend=backend, cooldowns=Cooldowns()))


def free_fail(backend):
    for m in FREE:
        backend.behaviour[m] = "error"


def set_budget(c, run_cap=2.0, monthly=30.0, at_limit="free_only"):
    r = c.put(
        "/v1/budget",
        json={"run_cap_usd": run_cap, "monthly_usd": monthly, "at_limit": at_limit, "updated_by": "ada"},
    )
    assert r.status_code == 200, r.text
    return r.json()


def test_defaults(paid):
    b = paid.get("/v1/budget").json()
    assert (b["run_cap_usd"], b["monthly_usd"], b["at_limit"], b["warn_at"]) == (2.0, 30.0, "free_only", 0.8)
    assert b["month_spent_usd"] == 0
    assert set(b["paid_models"]) == {"claude-sonnet-5-5", "claude-haiku-5-5"}


def test_free_models_come_first_even_with_a_paid_key(paid, backend):
    for _ in range(20):
        assert paid.post("/v1/chat", json=RUN).status_code == 200
    assert {m for m, _ in backend.calls} <= set(FREE)
    assert paid.get("/v1/runs/run-1/spend").json()["spent_usd"] == 0


def test_paid_model_is_the_backup_and_its_cost_counts(paid, backend):
    free_fail(backend)
    r = paid.post("/v1/chat", json=RUN)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["provider"] == "anthropic" and body["cost_usd"] > 0
    assert backend.calls[-1][0].startswith("claude-")
    assert [m for m, _ in backend.calls[:-1]] and all(m in FREE for m, _ in backend.calls[:-1]), "free tried first"
    spend = paid.get("/v1/runs/run-1/spend").json()
    assert spend["spent_usd"] == pytest.approx(body["cost_usd"])
    assert paid.get("/v1/budget").json()["month_spent_usd"] == pytest.approx(body["cost_usd"])


def test_run_cap_stops_paid_models_until_money_is_added(paid, backend):
    set_budget(paid, run_cap=0.005)
    free_fail(backend)
    r = paid.post("/v1/chat", json=RUN)
    assert r.status_code == 402
    assert "this run has used $0.00 of its $0.01 cap" in r.json()["detail"]
    assert "free models could not answer" in r.json()["detail"]
    assert not any(m.startswith("claude-") for m, _ in backend.calls), "no paid call over the cap"

    r = paid.post("/v1/runs/run-1/allowance", json={"extra_usd": 1, "updated_by": "priya"})
    assert r.status_code == 200 and r.json()["cap_usd"] == pytest.approx(1.005)
    assert paid.post("/v1/chat", json=RUN).status_code == 200
    # Another run still has only the plain cap.
    assert paid.post("/v1/chat", json={**CHAT, "run_id": "run-2"}).status_code == 402


def test_free_models_keep_working_over_the_cap(paid, backend):
    set_budget(paid, run_cap=0, monthly=0)
    assert paid.post("/v1/chat", json=RUN).status_code == 200
    assert backend.calls[-1][0] in FREE


def test_monthly_budget_stops_paid_models(paid, backend):
    set_budget(paid, monthly=0.001)
    free_fail(backend)
    r = paid.post("/v1/chat", json={**CHAT, "run_id": None})
    assert r.status_code == 402
    assert "this month's $0.00" in r.json()["detail"] and "until next month" in r.json()["detail"]


def test_pinned_paid_model_obeys_the_cap(paid):
    set_budget(paid, run_cap=0.001)
    r = paid.post("/v1/chat", json={**RUN, "model": "claude-sonnet-5-5"})
    assert r.status_code == 402 and "free models" not in r.json()["detail"]


def test_pause_stops_everything_once_the_month_is_used(paid, backend):
    free_fail(backend)
    assert paid.post("/v1/chat", json=RUN).status_code == 200  # some paid spend this month
    set_budget(paid, monthly=0.0001, at_limit="pause")
    backend.behaviour.clear()
    r = paid.post("/v1/chat", json=RUN)
    assert r.status_code == 402 and "runs pause at the limit" in r.json()["detail"]


def test_failed_calls_cost_nothing(paid, backend):
    for m in (*FREE, "claude-sonnet-5-5", "claude-haiku-5-5"):
        backend.behaviour[m] = "error"
    assert paid.post("/v1/chat", json=RUN).status_code == 502
    assert paid.get("/v1/runs/run-1/spend").json()["spent_usd"] == 0


@pytest.mark.parametrize(
    "body",
    [
        {"run_cap_usd": -1, "monthly_usd": 30, "at_limit": "free_only", "updated_by": "ada"},
        {"run_cap_usd": 2, "monthly_usd": 10**9, "at_limit": "free_only", "updated_by": "ada"},
        {"run_cap_usd": 2, "monthly_usd": 30, "at_limit": "spend_anyway", "updated_by": "ada"},
        {"run_cap_usd": 2, "monthly_usd": 30, "at_limit": "pause"},
    ],
)
def test_bad_budget_is_422(paid, body):
    assert paid.put("/v1/budget", json=body).status_code == 422


def test_allowance_limits(paid):
    assert paid.post("/v1/runs/run-1/allowance", json={"extra_usd": 0, "updated_by": "p"}).status_code == 422
    assert paid.post("/v1/runs/run-1/allowance", json={"extra_usd": 101, "updated_by": "p"}).status_code == 422
    assert paid.post("/v1/runs/bad%20id/allowance", json={"extra_usd": 1, "updated_by": "p"}).status_code == 422
    for _ in range(10):
        assert paid.post("/v1/runs/run-1/allowance", json={"extra_usd": 100, "updated_by": "p"}).status_code == 200
    assert paid.post("/v1/runs/run-1/allowance", json={"extra_usd": 1, "updated_by": "p"}).status_code == 400


def test_settings_are_kept(paid):
    set_budget(paid, run_cap=5, monthly=50, at_limit="pause")
    b = paid.get("/v1/budget").json()
    assert (b["run_cap_usd"], b["monthly_usd"], b["at_limit"], b["updated_by"]) == (5, 50, "pause", "ada")


def test_typical_run_is_the_average_billed_money_per_run(paid, backend):
    assert paid.post("/v1/chat", json={**CHAT, "run_id": "a"}).status_code == 200  # free
    free_fail(backend)
    r = paid.post("/v1/chat", json={**CHAT, "run_id": "b"})
    b = paid.get("/v1/budget").json()
    assert b["runs_counted"] == 2
    assert b["typical_run_usd"] == pytest.approx(r.json()["cost_usd"] / 2)
