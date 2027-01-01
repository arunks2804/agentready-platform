import asyncio
from types import SimpleNamespace

from model_gateway import providers
from model_gateway.catalog import Model, load_catalog


def _capture(monkeypatch):
    seen = {}

    async def fake(**kw):
        seen.update(kw)
        msg = SimpleNamespace(content="{}")
        return SimpleNamespace(
            choices=[SimpleNamespace(message=msg)], usage=SimpleNamespace(prompt_tokens=1, completion_tokens=1)
        )

    monkeypatch.setattr(providers.litellm, "acompletion", fake)
    return seen


def _model(**kw):
    return Model(name="m", provider="nvidia", litellm="nvidia_nim/x", price_in=0, price_out=0, **kw)


def test_a_json_answer_switches_off_the_hidden_thinking(monkeypatch):
    seen = _capture(monkeypatch)
    asyncio.run(providers.LiteLLMBackend().complete(_model(think_off=True), "k", [], 0.2, 100, True))
    assert seen["extra_body"] == {"chat_template_kwargs": {"enable_thinking": False}}


def test_thinking_stays_on_for_free_text_and_for_models_without_the_switch(monkeypatch):
    seen = _capture(monkeypatch)
    asyncio.run(providers.LiteLLMBackend().complete(_model(think_off=True), "k", [], 0.2, 100, False))
    assert "extra_body" not in seen
    seen.clear()
    asyncio.run(providers.LiteLLMBackend().complete(_model(), "k", [], 0.2, 100, True))
    assert "extra_body" not in seen


def test_the_nvidia_models_have_the_switch_on():
    nvidia = load_catalog().providers["nvidia"].models
    assert nvidia and all(m.think_off for m in nvidia)
