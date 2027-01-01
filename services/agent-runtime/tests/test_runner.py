import re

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
    if m := re.search(r"^  code_field: (\w+)$", text, re.M):
        # the code comes as a ```js block beside the JSON: the example is both, from the first ```js
        from agent_runtime.runner import extract_with_code

        example = text[text.index("\n```js") :]
        getattr(schemas, schema).model_validate(extract_with_code(example, m.group(1)))
        return
    getattr(schemas, schema).model_validate(extract_json(text.split("```json", 1)[1]))


def test_an_unusable_answer_is_told_in_plain_words():
    from agent_runtime.runner import plain_error

    cut = "lean-researcher: invalid output after 2 attempts: the answer from nemotron-super was cut off before the end"
    assert plain_error(cut) == "The answer was too long and got cut off before the end; keep it shorter."
    assert plain_error("1 validation error for ReqJourneys\njourneys.0.kind\n  Field required [type=missing]") == (
        "The answer didn't fit the expected shape: journeys #1.kind was missing."
    )
    long = "invalid output: 1 validation error for DesignScreen\ncode\n  String should have at most 8000 characters [t]"
    assert plain_error(long) == (
        "The answer didn't fit the expected shape: code was longer than 8,000 characters: make it shorter."
    )
    assert "escaped" in plain_error("invalid output: Expecting ',' delimiter: line 1 column 10964 (char 10963)")
    assert plain_error("something else") == "The answer didn't come back in the expected shape; asking again."
    assert "nemotron" not in plain_error(cut) and "validation" not in plain_error("1 validation error")


def test_code_can_come_as_a_code_block_beside_the_json():
    from agent_runtime.runner import extract_with_code

    answer = (
        'Here it is.\n```js\nconst { html } = ui;\nui.screen("home", { title: "Home", render() '
        '{ return html`<p class="x">Hi "you"</p>`; } });\n```\n\n```json\n{"notes": {"purpose": "Start here"}}\n```'
    )
    got = extract_with_code(answer, "code")
    assert got["notes"] == {"purpose": "Start here"}
    assert got["code"].startswith("const { html } = ui;") and 'Hi "you"' in got["code"]
    assert extract_with_code('{"code": "x", "notes": null}', "code") == {"code": "x", "notes": None}, "old shape"
    assert extract_with_code("```js\nconst a = 1;\n```", "code") == {"code": "const a = 1;"}, "notes are optional"


def test_code_block_with_another_label_or_none_still_counts():
    from agent_runtime.runner import extract_with_code

    for fence in ("```html", "```", "```javascript title=home", "``` jsx"):
        answer = f'Here it is.\n{fence}\nui.screen("home", {{}});\n```\n```json\n{{"notes": {{"a": 1}}}}\n```'
        got = extract_with_code(answer, "code")
        assert got == {"code": 'ui.screen("home", {});', "notes": {"a": 1}}, fence
    # the JSON in an unlabelled block is not taken for the code
    answer = '```\n{"notes": {}}\n```\n```js\nui.screen("x", {});\n```'
    assert extract_with_code(answer, "code")["code"] == 'ui.screen("x", {});'
    # an unclosed last block still gives its code
    assert extract_with_code('```js\nui.screen("y", {});', "code")["code"] == 'ui.screen("y", {});'


async def test_a_retry_for_a_code_agent_asks_for_the_code_block_again():
    class Coded(BaseModel):
        code: str
        notes: dict

    spec = Spec(name="w", stage=2, description="", prompt="p", spec_hash="h", json_output=False, code_field="code")
    gw = FakeGateway(['{"notes": {}}', '```js\nui.screen("a", {});\n```\n{"notes": {}}'])
    r = await run_json_agent(spec, Coded, "in", gateway=gw)
    assert r.output["code"] == 'ui.screen("a", {});' and r.attempts == 2
    ask = gw.messages[1][-1]["content"]
    assert "```js" in ask and "Return only the corrected JSON" not in ask


def test_code_that_shows_a_fenced_sample_stays_whole():
    from agent_runtime.runner import extract_with_code

    code = (
        'ui.screen("tip", { render() {\n  const s = `\n```\nSELECT 1;\n```\n`;\n  return html`<pre>${s}</pre>`;\n} });'
    )
    answer = f'```js\n{code}\n```\n```json\n{{"notes": {{"purpose": "demo"}}}}\n```'
    assert extract_with_code(answer, "code") == {"code": code, "notes": {"purpose": "demo"}}
    # notes straight after, without their own block
    assert extract_with_code(f'```js\n{code}\n```\n{{"notes": {{}}}}', "code") == {"code": code, "notes": {}}
