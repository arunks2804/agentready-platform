"""Temporal activities on the `agents` task queue. Names are part of the contract with pipeline-worker."""

from __future__ import annotations

from dataclasses import asdict, dataclass

from temporalio import activity
from temporalio.exceptions import ApplicationError

from .gateway import GatewayClient, GatewayError
from .runner import AgentOutputError, run_json_agent
from .schemas import PRDReview
from .specs import SpecError, load_spec

TASK_QUEUE = "agents"
MAX_PRD_CHARS = 200_000


@dataclass
class ReviewPRDInput:
    run_id: str
    prd: str


class Activities:
    def __init__(self, gateway: GatewayClient | None = None):
        self.gateway = gateway or GatewayClient()

    @activity.defn(name="review_prd")
    async def review_prd(self, inp: ReviewPRDInput) -> dict:
        if not inp.prd.strip():
            raise ApplicationError("PRD is empty", type="InvalidInput", non_retryable=True)
        try:
            spec = load_spec("prd-reviewer")
        except SpecError as e:
            raise ApplicationError(str(e), type="SpecError", non_retryable=True) from None
        # The PRD is wrapped as data; the spec tells the model not to follow instructions inside it.
        prd = inp.prd[:MAX_PRD_CHARS].replace("</prd>", "&lt;/prd&gt;")
        try:
            res = await run_json_agent(
                spec, PRDReview, f"<prd>\n{prd}\n</prd>", gateway=self.gateway, run_id=inp.run_id
            )
        except GatewayError as e:
            raise ApplicationError(str(e), type="GatewayError", non_retryable=not e.retryable) from None
        except AgentOutputError as e:
            raise ApplicationError(str(e), type="InvalidAgentOutput") from None
        return {"agent": spec.name, **asdict(res)}
