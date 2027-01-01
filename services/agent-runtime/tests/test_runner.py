import pytest
from pydantic import BaseModel

from agent_runtime.gateway import ChatResult
from agent_runtime.runner import AgentOutputError, extract_json, run_json_agent
from agent_runtime.specs import Spec

SPEC = Spec(name="t", stage=1, description="", prompt="p", spec_hash="h1", json_output=True)


class Out(BaseModel):
    ok: bool


class FakeGateway:
    def __init__(self, replies):
        self.replies = list(replies)
        self.messages = []
        self.feedback_calls = []

    async def chat(self, **kw):
        self.messages.append(kw["messages"])
        n = len(self.messages)
        return ChatResult(f"c{n}", "m", "v", "p", self.replies.pop(0), 0.001, 100)

    async def feedback(self, call_id, success, f1=None):
        self.feedback_calls.append((call_id, success))


@pytest.mark.parametrize("text", ['{"ok": true}', 'Sure:\n```json\n{"ok": true}\n```', 'x {"ok": true} y'])
def test_extract_json(text):
    assert extract_json(text) == {"ok": True}


@pytest.mark.parametrize("text", ["no json", "[1, 2]", "{broken"])
def test_extract_json_rejects(text):
    with pytest.raises(ValueError):
        extract_json(text)


async def test_valid_first_time():
    gw = FakeGateway(['{"ok": true}'])
    r = await run_json_agent(SPEC, Out, "in", gateway=gw)
    assert r.output == {"ok": True} and r.attempts == 1
    assert gw.feedback_calls == [("c1", True)]


async def test_retries_once_with_error_then_succeeds():
    gw = FakeGateway(['{"ok": "maybe"}', '{"ok": false}'])
    r = await run_json_agent(SPEC, Out, "in", gateway=gw)
    assert r.output == {"ok": False} and r.attempts == 2
    assert gw.feedback_calls == [("c1", False), ("c2", True)]
    assert "invalid" in gw.messages[1][-1]["content"]
    assert r.cost_usd == pytest.approx(0.002) and r.call_ids == ["c1", "c2"]


async def test_a_cut_off_answer_is_asked_again_from_another_model():
    class CutOff(FakeGateway):
        def __init__(self, replies):
            super().__init__(replies)
            self.avoid = []

        async def chat(self, **kw):
            self.avoid.append(kw.get("avoid"))
            self.room = [*getattr(self, "room", []), kw["max_tokens"]]
            r = await super().chat(**kw)
            return ChatResult(r.call_id, "small", "v", "p", r.content, 0.001, 100, cut_off=len(self.messages) == 1)

    gw = CutOff(['{"ok": tr', '{"ok": true}'])
    r = await run_json_agent(SPEC, Out, "in", gateway=gw)
    assert r.output == {"ok": True} and r.attempts == 2
    assert gw.avoid == [None, ["small"]]
    assert gw.room == [SPEC.max_tokens, SPEC.max_tokens * 2], "the retry gets twice the room"
    assert gw.messages[1] == gw.messages[0], "asked afresh, without the unfinished answer"
    assert gw.feedback_calls == [("c1", False), ("c2", True)]


async def test_fails_after_two_bad_outputs():
    gw = FakeGateway(["nope", "still nope"])
    with pytest.raises(AgentOutputError):
        await run_json_agent(SPEC, Out, "in", gateway=gw)
    assert gw.feedback_calls == [("c1", False), ("c2", False)]


@pytest.mark.parametrize(
    ("agent", "schema"),
    [
        ("prd-reviewer", "PRDReview"),
        ("research-agent", "MRD"),
        ("design-planner", "DesignPlan"),
        ("design-researcher", "DesignUnderstand"),
        ("design-strategist", "DesignDefine"),
        ("design-critic", "DesignReview"),
        ("design-handoff", "DesignHandoff"),
        ("brief-writer", "LeanBrief"),
        ("spec-nfr", "SpecNfr"),
        ("spec-scope", "SpecScope"),
        ("lean-architect", "LeanArchitecture"),
        ("contract-writer", "LeanContracts"),
        ("tech-stories", "TechStories"),
        ("lld-writer", "Lld"),
        ("bug-reproducer", "Reproduction"),
        ("screen-writer", "DesignScreen"),
        ("research-planner", "ResearchPlan"),
        ("lean-researcher", "LeanMarket"),
        ("req-goals", "ReqGoalsPersonas"),
        ("req-areas", "ReqAreas"),
        ("req-journeys", "ReqJourneys"),
        ("readiness-judge", "Judgement"),
    ],
)
def test_json_examples_in_specs_are_valid(agent, schema):
    """The example in each spec must match its output schema, or models will copy an invalid shape."""
    from pathlib import Path

    from agent_runtime import schemas

    text = (Path(__file__).resolve().parents[3] / "agents" / f"{agent}.md").read_text()
    getattr(schemas, schema).model_validate(extract_json(text.split("```json", 1)[1]))


def test_an_unusable_answer_is_told_in_plain_words():
    from agent_runtime.runner import plain_error

    cut = "lean-researcher: invalid output after 2 attempts: the answer from nemotron-super was cut off before the end"
    assert plain_error(cut) == "The answer was too long and got cut off before the end; trying again with more room."
    assert plain_error("1 validation error for ReqJourneys\njourneys.0.kind\n  Field required") == (
        "The answer didn't come back in the expected shape; asking again."
    )
    assert "nemotron" not in plain_error(cut) and "validation" not in plain_error("1 validation error")
