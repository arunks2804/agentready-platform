"""Temporal activities on the `agents` task queue. Names are part of the contract with pipeline-worker."""

from __future__ import annotations

import json
from dataclasses import dataclass, field

import httpx
from temporalio import activity
from temporalio.exceptions import ApplicationError

from .gateway import BudgetReached, GatewayClient, GatewayError
from .readiness import Context, preflight
from .runner import AgentOutputError, run_text_agent
from .sandbox import BoxError
from .specs import SpecError, load_spec
from .stages import HANDLERS, STEPS, Deps, StageInput
from .stages.build import BoxNeeded
from .tasks import TASKS, TaskError
from .web import WebClient, WebError

TASK_QUEUE = "agents"


@dataclass
class PreflightInput:
    run_id: str
    stage: int
    agent: str
    inputs: dict
    resolutions: list | None = None
    story_id: str = ""


@dataclass
class RunStageInput:
    run_id: str
    stage: int
    agent: str
    inputs: dict
    previous: dict | None = None
    requests: list | None = None
    resolutions: list | None = None
    story_id: str = ""


@dataclass
class StepInput:
    """One step of a stage that runs as several workflow steps (the MRD today): prepare, a section, or finish."""

    run_id: str
    stage: int
    agent: str
    template: str
    inputs: dict
    previous: dict | None = None
    requests: list | None = None
    resolutions: list | None = None
    key: str = ""  # the section, for stage_section
    context: dict | None = None  # what stage_prepare returned
    done: dict | None = None  # sections already written and checked
    problems: list | None = None  # what failed in the last attempt at this section
    story_id: str = ""  # a story's stage (6 to 14): its box stages run as steps too


@dataclass
class AskInput:
    run_id: str
    stage: int
    agent: str
    question: str
    output: dict = field(default_factory=dict)
    history: list | None = None
    story_id: str = ""


@dataclass
class TaskInput:
    task: str
    input: dict = field(default_factory=dict)


def _app_error(e: Exception) -> ApplicationError:
    if isinstance(e, TaskError):
        return ApplicationError(str(e), type="InvalidInput", non_retryable=True)
    if isinstance(e, SpecError):
        return ApplicationError(str(e), type="SpecError", non_retryable=True)
    if isinstance(e, BudgetReached):
        return ApplicationError(str(e), type="BudgetReached", non_retryable=True)
    if isinstance(e, GatewayError):
        return ApplicationError(str(e), type="GatewayError", non_retryable=not e.retryable)
    if isinstance(e, AgentOutputError):
        return ApplicationError(str(e), type="InvalidAgentOutput")
    if isinstance(e, WebError):
        return ApplicationError(str(e), type="WebError")
    if isinstance(e, BoxNeeded):
        return ApplicationError(str(e), type="InvalidInput", non_retryable=True)
    if isinstance(e, BoxError):
        # The sandbox went away or answered badly: the worker starts a new one on retry.
        return ApplicationError(str(e), type="SandboxError", non_retryable=True)
    raise e


def _decode(v):
    """Go sends some fields as raw JSON; accept either decoded values or JSON strings."""
    if isinstance(v, str):
        try:
            return json.loads(v)
        except ValueError:
            return v
    return v


class Activities:
    def __init__(self, gateway: GatewayClient | None = None, web: WebClient | None = None):
        self.gateway = gateway or GatewayClient()
        self.web = web or WebClient()

    async def _gateway_ok(self) -> bool:
        try:
            async with httpx.AsyncClient(base_url=self.gateway.base_url, timeout=5) as c:
                r = await c.get("/v1/providers")
            return r.status_code == 200 and any(p.get("enabled") for p in r.json())
        except (httpx.HTTPError, ValueError):
            return False

    @activity.defn(name="preflight")
    async def preflight(self, inp: PreflightInput) -> dict:
        try:
            spec = load_spec(inp.agent)
            ctx = Context(
                run_id=inp.run_id,
                stage=inp.stage,
                agent=inp.agent,
                inputs=inp.inputs or {},
                resolutions=[_decode(r) for r in (inp.resolutions or [])],
                gateway=self.gateway,
                probes={"gateway": self._gateway_ok, "web": self.web.healthy},
            )
            return (await preflight(spec, ctx)).to_dict()
        except (SpecError, GatewayError, AgentOutputError, WebError) as e:
            raise _app_error(e) from None

    @activity.defn(name="run_stage")
    async def run_stage(self, inp: RunStageInput) -> dict:
        handler = HANDLERS.get(inp.agent)
        if handler is None:
            raise ApplicationError(f"no handler for agent {inp.agent}", type="SpecError", non_retryable=True)
        si = StageInput(
            run_id=inp.run_id,
            stage=inp.stage,
            agent=inp.agent,
            inputs=inp.inputs or {},
            previous=_decode(inp.previous) or None,
            requests=_decode(inp.requests) or [],
            resolutions=[_decode(r) for r in (inp.resolutions or [])],
            story_id=inp.story_id,
        )
        try:
            res = await handler(si, Deps(self.gateway, self.web))
        except (SpecError, GatewayError, AgentOutputError, WebError, BoxError, BoxNeeded) as e:
            raise _app_error(e) from None
        return res.to_dict(inp.agent)

    def _step_input(self, inp: StepInput) -> StageInput:
        if inp.template not in STEPS:
            raise ApplicationError(f"no steps for template {inp.template}", type="SpecError", non_retryable=True)
        return StageInput(
            run_id=inp.run_id,
            stage=inp.stage,
            agent=inp.agent,
            inputs=inp.inputs or {},
            previous=_decode(inp.previous) or None,
            requests=_decode(inp.requests) or [],
            resolutions=[_decode(r) for r in (inp.resolutions or [])],
            story_id=inp.story_id,
        )

    @activity.defn(name="stage_prepare")
    async def stage_prepare(self, inp: StepInput) -> dict:
        si = self._step_input(inp)
        try:
            return await STEPS[inp.template].prepare(si, Deps(self.gateway, self.web))
        except (SpecError, GatewayError, AgentOutputError, WebError, BoxError, BoxNeeded) as e:
            raise _app_error(e) from None

    @activity.defn(name="stage_section")
    async def stage_section(self, inp: StepInput) -> dict:
        si = self._step_input(inp)
        try:
            return await STEPS[inp.template].section(
                si,
                Deps(self.gateway, self.web),
                inp.key,
                _decode(inp.context) or {},
                _decode(inp.done) or {},
                list(inp.problems or []),
            )
        except (SpecError, GatewayError, WebError, BoxError, BoxNeeded) as e:
            raise _app_error(e) from None

    @activity.defn(name="stage_finish")
    async def stage_finish(self, inp: StepInput) -> dict:
        si = self._step_input(inp)
        try:
            res = await STEPS[inp.template].finish(
                si, Deps(self.gateway, self.web), _decode(inp.context) or {}, _decode(inp.done) or {}
            )
        except (SpecError, GatewayError, AgentOutputError, WebError, BoxError, BoxNeeded) as e:
            raise _app_error(e) from None
        return res.to_dict(inp.agent)

    @activity.defn(name="stage_recheck")
    async def stage_recheck(self, inp: StepInput) -> dict:
        """A person's edit of a templated stage, with its code checks worked out again (no model call)."""
        si = self._step_input(inp)
        fn = STEPS[inp.template].recheck
        return fn(si) if fn else dict(si.previous or {})

    @activity.defn(name="ask_stage")
    async def ask_stage(self, inp: AskInput) -> dict:
        try:
            spec = load_spec("stage-assistant")
            output = json.dumps(_decode(inp.output), indent=1)[:40_000].replace("</output>", "&lt;/output&gt;")
            hist = json.dumps(_decode(inp.history) or [])[:6000]
            user = (
                f"Stage {inp.stage}, produced by the agent `{inp.agent}`.\n<output>\n{output}\n</output>\n"
                f"<history>{hist}</history>\n<question>{inp.question[:5000]}</question>"
            )
            res = await run_text_agent(spec, user, gateway=self.gateway, run_id=inp.run_id)
        except (SpecError, GatewayError) as e:
            raise _app_error(e) from None
        return {"answer": res.output["text"], "model": res.model, "cost_usd": res.cost_usd}

    @activity.defn(name="agent_task")
    async def agent_task(self, inp: TaskInput) -> dict:
        handler = TASKS.get(inp.task)
        if handler is None:
            raise ApplicationError(f"unknown task {inp.task}", type="InvalidInput", non_retryable=True)
        try:
            res = await handler(_decode(inp.input) or {}, self.gateway)
        except (TaskError, SpecError, GatewayError, AgentOutputError) as e:
            raise _app_error(e) from None
        return {"output": res.output, "model": res.model, "cost_usd": res.cost_usd}
