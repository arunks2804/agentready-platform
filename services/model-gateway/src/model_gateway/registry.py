"""Model registry: every call recorded; per-version stats aggregated from calls."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    Integer,
    MetaData,
    String,
    Table,
    and_,
    case,
    create_engine,
    func,
    select,
    update,
)
from sqlalchemy.engine import Engine

metadata = MetaData()

calls = Table(
    "model_calls",
    metadata,
    Column("call_id", String(36), primary_key=True),
    Column("agent", String(100), nullable=False, index=True),
    Column("model", String(100), nullable=False),
    Column("version", String(12), nullable=False),
    Column("provider", String(50), nullable=False),
    Column("run_id", String(64)),
    Column("prompt_tokens", Integer, nullable=False, default=0),
    Column("completion_tokens", Integer, nullable=False, default=0),
    Column("cost_usd", Float, nullable=False, default=0.0),
    Column("latency_ms", Integer, nullable=False, default=0),
    Column("error", String(500)),
    # Quality, set later through feedback; NULL until rated.
    Column("success", Boolean),
    Column("f1", Float),
    Column("created_at", DateTime(timezone=True), nullable=False),
)


@dataclass(frozen=True)
class VersionStats:
    agent: str
    model: str
    version: str
    runs: int
    successes: int
    failures: int
    avg_f1: float | None
    avg_cost_usd: float | None
    avg_latency_ms: float | None
    avg_tps: float | None


class Registry:
    def __init__(self, engine: Engine):
        self.engine = engine
        metadata.create_all(engine)

    @classmethod
    def from_url(cls, url: str) -> Registry:
        return cls(create_engine(url, pool_pre_ping=True))

    def record_call(
        self,
        *,
        agent: str,
        model: str,
        version: str,
        provider: str,
        run_id: str | None,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        cost_usd: float = 0.0,
        latency_ms: int = 0,
        error: str | None = None,
    ) -> str:
        call_id = str(uuid.uuid4())
        with self.engine.begin() as c:
            c.execute(
                calls.insert().values(
                    call_id=call_id,
                    agent=agent,
                    model=model,
                    version=version,
                    provider=provider,
                    run_id=run_id,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    cost_usd=cost_usd,
                    latency_ms=latency_ms,
                    error=(error or None) and error[:500],
                    # A provider error is a failure of that version.
                    success=False if error else None,
                    created_at=datetime.now(UTC),
                )
            )
        return call_id

    def feedback(self, call_id: str, success: bool, f1: float | None = None) -> bool:
        with self.engine.begin() as c:
            res = c.execute(update(calls).where(calls.c.call_id == call_id).values(success=success, f1=f1))
            return res.rowcount > 0

    def stats(self, agent: str | None = None) -> list[VersionStats]:
        ok = calls.c.error.is_(None)
        tps = case(
            (and_(ok, calls.c.latency_ms > 0), calls.c.completion_tokens * 1000.0 / calls.c.latency_ms),
            else_=None,
        )
        q = select(
            calls.c.agent,
            calls.c.model,
            calls.c.version,
            func.count().label("runs"),
            func.sum(case((calls.c.success.is_(True), 1), else_=0)).label("successes"),
            func.sum(case((calls.c.success.is_(False), 1), else_=0)).label("failures"),
            func.avg(calls.c.f1).label("avg_f1"),
            func.avg(case((ok, calls.c.cost_usd), else_=None)).label("avg_cost"),
            func.avg(case((ok, calls.c.latency_ms), else_=None)).label("avg_latency"),
            func.avg(tps).label("avg_tps"),
        ).group_by(calls.c.agent, calls.c.model, calls.c.version)
        if agent:
            q = q.where(calls.c.agent == agent)
        with self.engine.connect() as c:
            rows = c.execute(q).all()
        return [
            VersionStats(
                agent=r.agent,
                model=r.model,
                version=r.version,
                runs=int(r.runs),
                successes=int(r.successes or 0),
                failures=int(r.failures or 0),
                avg_f1=_f(r.avg_f1),
                avg_cost_usd=_f(r.avg_cost),
                avg_latency_ms=_f(r.avg_latency),
                avg_tps=_f(r.avg_tps),
            )
            for r in rows
        ]


def _f(v) -> float | None:
    return None if v is None else float(v)
