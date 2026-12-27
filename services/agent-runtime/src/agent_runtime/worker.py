"""Temporal worker for agent activities."""

from __future__ import annotations

import asyncio
import logging
import os

from temporalio.client import Client
from temporalio.worker import Worker

from .activities import TASK_QUEUE, Activities


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    client = await Client.connect(
        os.environ.get("TEMPORAL_ADDRESS", "localhost:7233"),
        namespace=os.environ.get("TEMPORAL_NAMESPACE", "default"),
    )
    acts = Activities()
    worker = Worker(
        client,
        task_queue=TASK_QUEUE,
        activities=[
            acts.preflight,
            acts.run_stage,
            acts.stage_prepare,
            acts.stage_section,
            acts.stage_finish,
            acts.stage_recheck,
            acts.ask_stage,
            acts.agent_task,
        ],
        max_concurrent_activities=int(os.environ.get("MAX_CONCURRENT_AGENTS", "2")),
    )
    logging.getLogger("agent_runtime").info("worker started on task queue %s", TASK_QUEUE)
    await worker.run()


def run() -> None:
    asyncio.run(main())
