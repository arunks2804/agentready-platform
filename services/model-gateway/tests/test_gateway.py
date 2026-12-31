from conftest import CHAT

from model_gateway.versioning import version_hash


def test_health(client):
    assert client.get("/healthz").json() == {"status": "ok"}


def test_providers_show_enabled_without_keys(client):
    body = client.get("/v1/providers").json()
    by = {p["name"]: p for p in body}
    assert by["nvidia"]["enabled"] and by["groq"]["enabled"]
    assert not by["anthropic"]["enabled"] and not by["openai"]["enabled"]
    assert "test-nvidia" not in str(body) and "test-groq" not in str(body)


def test_chat_routes_records_and_strips_thinking(client, backend):
    r = client.post("/v1/chat", json=CHAT)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["routed"] is True
    assert body["provider"] in ("nvidia", "groq")
    assert "<think>" not in body["content"]
    assert body["usage"] == {"prompt_tokens": 100, "completion_tokens": 50}
    assert body["cost_usd"] == 0, "free tiers bill nothing"
    reg = client.get("/v1/registry", params={"agent": "prd-reviewer"}).json()
    assert len(reg) == 1 and reg[0]["runs"] == 1 and reg[0]["version"] == body["version"]


def test_only_keyed_providers_are_used(client, backend):
    for _ in range(20):
        assert client.post("/v1/chat", json=CHAT).status_code == 200
    assert {m for m, _ in backend.calls} <= {
        "nemotron-super-120b",
        "nemotron-lightning-30b",
        "gpt-oss-120b",
        "gpt-oss-20b",
    }


def test_first_call_uses_prior_then_version_hash_matches(client):
    body = client.post("/v1/chat", json=CHAT).json()
    assert body["model"] == "nemotron-super-120b"  # highest prior before any track record
    assert body["version"] == version_hash(
        spec_hash="abc123", model="nemotron-super-120b", temperature=0.1, max_tokens=2048, json_output=False
    )


def test_spec_change_creates_new_version(client):
    a = client.post("/v1/chat", json=CHAT).json()["version"]
    b = client.post("/v1/chat", json={**CHAT, "spec_hash": "def456"}).json()["version"]
    assert a != b


def test_pinned_model(client, backend):
    body = client.post("/v1/chat", json={**CHAT, "model": "gpt-oss-20b"}).json()
    assert body["model"] == "gpt-oss-20b" and body["routed"] is False
    assert backend.calls[-1] == ("gpt-oss-20b", "test-groq")


def test_pinned_model_without_key_is_503(client):
    assert client.post("/v1/chat", json={**CHAT, "model": "claude-sonnet-5-5"}).status_code == 503


def test_unknown_model_is_400(client):
    assert client.post("/v1/chat", json={**CHAT, "model": "nope"}).status_code == 400


def test_rate_limit_falls_back_to_other_provider(client, backend):
    backend.behaviour = {"nemotron-super-120b": "rate", "nemotron-lightning-30b": "rate"}
    body = client.post("/v1/chat", json=CHAT).json()
    assert body["provider"] == "groq"
    # NVIDIA is now cooling down: the next call doesn't try it.
    backend.calls.clear()
    client.post("/v1/chat", json=CHAT)
    assert all(m.startswith("gpt-oss") for m, _ in backend.calls)


def test_all_rate_limited_is_429(client, backend):
    backend.behaviour = {
        m: "rate" for m in ("nemotron-super-120b", "nemotron-lightning-30b", "gpt-oss-120b", "gpt-oss-20b")
    }
    assert client.post("/v1/chat", json=CHAT).status_code == 429


def test_all_failing_is_502_and_failures_recorded(client, backend):
    backend.behaviour = {
        m: "error" for m in ("nemotron-super-120b", "nemotron-lightning-30b", "gpt-oss-120b", "gpt-oss-20b")
    }
    assert client.post("/v1/chat", json=CHAT).status_code == 502
    reg = client.get("/v1/registry").json()
    assert sum(r["failures"] for r in reg) == 4


def test_no_keys_is_503(registry, backend, monkeypatch):
    from fastapi.testclient import TestClient

    from model_gateway.catalog import load_catalog
    from model_gateway.main import create_app

    for v in ("NVIDIA_NIM_API_KEY", "GROQ_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.delenv(v, raising=False)
    c = TestClient(create_app(catalog=load_catalog(), registry=registry, backend=backend))
    assert c.post("/v1/chat", json=CHAT).status_code == 503


def test_feedback(client):
    call_id = client.post("/v1/chat", json=CHAT).json()["call_id"]
    assert client.post("/v1/feedback", json={"call_id": call_id, "success": True, "f1": 0.8}).status_code == 204
    reg = client.get("/v1/registry").json()[0]
    assert reg["successes"] == 1 and reg["avg_f1"] == 0.8
    assert client.post("/v1/feedback", json={"call_id": "missing", "success": True}).status_code == 404


def test_invalid_request_is_422(client):
    assert client.post("/v1/chat", json={**CHAT, "messages": []}).status_code == 422
    assert client.post("/v1/chat", json={**CHAT, "temperature": 5}).status_code == 422


def test_too_large_skips_only_that_model(client, backend):
    backend.behaviour = {"gpt-oss-120b": "large", "gpt-oss-20b": "large", "nemotron-super-120b": "error"}
    body = client.post("/v1/chat", json={**CHAT, "model": None}).json()
    assert body["model"] == "nemotron-lightning-30b"
    # Groq isn't cooling down: a small request can still use it.
    backend.behaviour = {"nemotron-super-120b": "rate", "nemotron-lightning-30b": "rate"}
    assert client.post("/v1/chat", json=CHAT).json()["provider"] == "groq"


def test_requests_too_big_for_the_free_tier_skip_those_models(client, backend):
    big = {**CHAT, "max_tokens": 12000}
    client.post("/v1/chat", json=big)
    assert backend.calls and all(m.startswith("nemotron") for m, _ in backend.calls)


def test_slow_models_get_time_for_long_answers(client, backend):
    backend.behaviour = {"nemotron-lightning-30b": "error", "gpt-oss-120b": "error", "gpt-oss-20b": "error"}
    client.post("/v1/chat", json={**CHAT, "max_tokens": 6000})
    by_model = dict(zip([m for m, _ in backend.calls], backend.timeouts, strict=True))
    assert by_model["nemotron-super-120b"] > 200, "6000 tokens at 25 a second needs more than 2 minutes"


def test_the_callers_budget_caps_each_call(client, backend):
    client.post("/v1/chat", json={**CHAT, "max_tokens": 6000, "timeout_s": 60})
    assert backend.timeouts and backend.timeouts[0] <= 55


def test_avoided_models_are_skipped_while_another_can_answer(client, backend):
    names = ["nemotron-super-120b", "nemotron-lightning-30b", "gpt-oss-120b"]
    r = client.post("/v1/chat", json={**CHAT, "avoid": names})
    assert r.status_code == 200
    assert r.json()["model"] == "gpt-oss-20b"
    r = client.post("/v1/chat", json={**CHAT, "avoid": [*names, "gpt-oss-20b"]})
    assert r.status_code == 200, "avoiding every model still answers"


# Too big for the Groq free tier, so only the two NVIDIA models can take it (like an MRD section with its research).
BIG = {**CHAT, "messages": [{"role": "user", "content": "x" * 30000}], "max_tokens": 8192, "timeout_s": 300}


def test_an_avoided_model_is_the_last_resort_when_the_other_times_out(client, backend):
    backend.behaviour["nemotron-lightning-30b"] = "slow"
    r = client.post("/v1/chat", json={**BIG, "avoid": ["nemotron-super-120b"]})
    assert r.status_code == 200, r.text
    assert r.json()["model"] == "nemotron-super-120b"
    assert [m for m, _ in backend.calls] == ["nemotron-lightning-30b", "nemotron-super-120b"]
    assert backend.timeouts[0] <= 0.6 * 295 + 1, "the first try leaves time for the other model"


def test_a_model_that_timed_out_rests_while_another_can_answer(client, backend):
    backend.behaviour["nemotron-lightning-30b"] = "slow"
    client.post("/v1/chat", json={**BIG, "avoid": ["nemotron-super-120b"]})
    backend.calls.clear()
    for _ in range(3):
        assert client.post("/v1/chat", json=BIG).json()["model"] == "nemotron-super-120b"
    assert "nemotron-lightning-30b" not in [m for m, _ in backend.calls]


def test_an_answer_that_uses_every_token_is_marked_cut_off(client):
    assert client.post("/v1/chat", json={**CHAT, "max_tokens": 50}).json()["cut_off"] is True
    assert client.post("/v1/chat", json={**CHAT, "max_tokens": 51}).json()["cut_off"] is False
