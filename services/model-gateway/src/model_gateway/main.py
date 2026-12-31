"""model-gateway HTTP API. See contracts/openapi/model-gateway.yaml."""

from __future__ import annotations

import hmac
import logging
import os
import time
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Path, Response
from pydantic import BaseModel, Field

from . import budget as budgeting
from . import router as routing
from .catalog import Catalog, estimate_cost, load_catalog
from .providers import (
    ChatBackend,
    Cooldowns,
    LiteLLMBackend,
    ProviderError,
    ProviderTimeout,
    RateLimited,
    strip_thinking,
)
from .registry import Registry
from .versioning import version_hash

log = logging.getLogger("model_gateway")


class Message(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    agent: str = Field(min_length=1, max_length=100)
    spec_hash: str = Field(min_length=1, max_length=64)
    messages: list[Message] = Field(min_length=1)
    model: str | None = None
    temperature: float = Field(0.1, ge=0, le=2)
    max_tokens: int = Field(2048, ge=1, le=32768)
    json_output: bool = False
    run_id: str | None = Field(None, pattern=r"^[A-Za-z0-9-]{1,64}$")
    # The caller's whole budget for this request; the gateway won't start a model call it can't finish in time.
    timeout_s: float | None = Field(None, ge=10, le=900)
    # Models to skip this time if another can take it, e.g. one whose last answer was cut off.
    avoid: list[str] = Field(default_factory=list, max_length=10)


class Usage(BaseModel):
    prompt_tokens: int
    completion_tokens: int


class ChatResponse(BaseModel):
    call_id: str
    model: str
    version: str
    provider: str
    content: str
    usage: Usage
    cost_usd: float
    latency_ms: int
    routed: bool
    # True when the answer used every token allowed: it was probably cut off before the end.
    cut_off: bool = False


class BudgetIn(BaseModel):
    run_cap_usd: float = Field(ge=0, le=budgeting.MAX_RUN_CAP)
    monthly_usd: float = Field(ge=0, le=budgeting.MAX_MONTHLY)
    at_limit: Literal["free_only", "pause"]
    updated_by: str = Field(min_length=1, max_length=100)


class AllowanceIn(BaseModel):
    extra_usd: float = Field(gt=0, le=100)
    updated_by: str = Field(min_length=1, max_length=100)


RUN_ID = Path(pattern=r"^[A-Za-z0-9-]{1,64}$")


class Feedback(BaseModel):
    call_id: str
    success: bool
    f1: float | None = Field(None, ge=0, le=1)


def create_app(
    catalog: Catalog | None = None,
    registry: Registry | None = None,
    backend: ChatBackend | None = None,
    cooldowns: Cooldowns | None = None,
    slow_models: Cooldowns | None = None,
    admin_token: str | None = None,
) -> FastAPI:
    catalog = catalog or load_catalog()
    registry = registry or Registry.from_url(os.environ.get("DATABASE_URL", "sqlite:///./model_gateway.db"))
    backend = backend or LiteLLMBackend()
    cooldowns = cooldowns or Cooldowns()
    # Models that just timed out rest for 10 minutes, so retries go to another model instead of waiting again.
    slow = slow_models or Cooldowns(seconds=600.0)
    budget = budgeting.Budget(registry, catalog)
    app = FastAPI(title="Shipyard model gateway", version="0.1.0")
    # Changing spending needs the key only platform-api holds (it checks people's roles first). Agents reach this
    # service to call models, so being on the network is not enough. No key set: nobody can change spending.
    app.state.budget = budget
    admin = admin_token if admin_token is not None else os.environ.get("GATEWAY_ADMIN_TOKEN", "")

    def require_admin(x_admin_token: str = Header("")) -> None:
        if not admin or not hmac.compare_digest(x_admin_token.encode(), admin.encode()):
            raise HTTPException(401, "changing spending needs the platform's key")

    def budget_view() -> dict:
        lim = budget.limits()
        typical, runs = registry.typical_run(catalog.paid_providers(), datetime.now(UTC) - timedelta(days=90))
        return {
            "run_cap_usd": lim.run_cap_usd,
            "monthly_usd": lim.monthly_usd,
            "at_limit": lim.at_limit,
            "warn_at": budgeting.WARN_AT,
            "month_spent_usd": round(budget.month_spent(), 6),
            "month_start": budgeting.month_start().isoformat(),
            "paid_models": [m.name for m in catalog.enabled_models() if catalog.paid(m)],
            # What a run actually cost in paid models over the last 90 days, for the estimate before a run starts.
            "typical_run_usd": round(typical, 6),
            "runs_counted": runs,
            "updated_by": lim.updated_by,
            "updated_at": lim.updated_at.isoformat() if lim.updated_at else None,
        }

    def spend_view(run_id: str) -> dict:
        lim = budget.limits()
        extra = registry.allowance(run_id)
        return {
            "run_id": run_id,
            "spent_usd": round(budget.run_spent(run_id), 6),
            "cap_usd": round(lim.run_cap_usd + extra, 6),
            "extra_usd": extra,
        }

    @app.get("/v1/budget")
    def get_budget():
        return budget_view()

    @app.put("/v1/budget", dependencies=[Depends(require_admin)])
    def put_budget(body: BudgetIn):
        registry.set_budget(
            run_cap_usd=body.run_cap_usd,
            monthly_usd=body.monthly_usd,
            at_limit=body.at_limit,
            updated_by=body.updated_by,
        )
        return budget_view()

    @app.get("/v1/runs/{run_id}/spend")
    def run_spend(run_id: str = RUN_ID):
        return spend_view(run_id)

    @app.post("/v1/runs/{run_id}/allowance", dependencies=[Depends(require_admin)])
    def add_allowance(body: AllowanceIn, run_id: str = RUN_ID):
        if registry.add_allowance(run_id, body.extra_usd, body.updated_by, budgeting.MAX_ALLOWANCE) is None:
            raise HTTPException(400, f"a run can get at most ${budgeting.MAX_ALLOWANCE:,.0f} extra")
        return spend_view(run_id)

    @app.get("/healthz")
    def health():
        return {"status": "ok"}

    @app.get("/v1/providers")
    def providers():
        return [
            {"name": p.name, "label": p.label, "enabled": p.enabled, "models": [m.name for m in p.models]}
            for p in catalog.providers.values()
        ]

    @app.get("/v1/registry")
    def registry_list(agent: str | None = None):
        return [s.__dict__ for s in registry.stats(agent)]

    @app.post("/v1/feedback", status_code=204)
    def feedback(body: Feedback):
        if not registry.feedback(body.call_id, body.success, body.f1):
            raise HTTPException(404, "unknown call_id")
        return Response(status_code=204)

    @app.post("/v1/chat", response_model=ChatResponse)
    async def chat(req: ChatRequest):
        try:
            limits = budget.check()
        except budgeting.BudgetReached as e:
            raise HTTPException(402, str(e)) from e
        if req.model:
            m = catalog.model(req.model)
            if not m:
                raise HTTPException(400, f"unknown model {req.model}")
            if not catalog.provider_of(m).enabled:
                raise HTTPException(503, f"no key for provider {m.provider}")
            pool = [m]
        else:
            pool = catalog.enabled_models()
        if not pool:
            raise HTTPException(503, "no provider has a key")

        stats = {(s.model, s.version): s for s in registry.stats(req.agent)}
        # A rough token count (about 3 characters a token): enough to skip models whose free tier can't take it.
        prompt_est = sum(len(m.content) for m in req.messages) // 3 + 50
        too_big = [m.name for m in pool if not m.fits(prompt_est, req.max_tokens)]
        if len(pool) > 1:
            pool = [m for m in pool if m.name not in too_big] or pool
        if len(pool) > 1 and req.avoid:
            # Avoid is a preference: a model asked to avoid stays as the last resort, after the others.
            kept = [m for m in pool if m.name not in req.avoid]
            pool = kept + [m for m in pool if m.name in req.avoid] if kept else pool
            last_resort = {m.name for m in pool if m.name in req.avoid} if kept else set()
        else:
            last_resort = set()
        # Paid models are a backup: used only when no free model is left to try.
        paid = {m.name for m in pool if catalog.paid(m)}
        if len(paid) < len(pool):
            last_resort |= paid
        deadline = time.monotonic() + req.timeout_s - 5 if req.timeout_s else None

        def candidates():
            out = []
            for m in pool:
                if cooldowns.blocked(m.provider):
                    continue
                if len(pool) > 1 and slow.blocked(m.name) and any(not slow.blocked(o.name) for o in pool):
                    continue
                v = version_hash(
                    spec_hash=req.spec_hash,
                    model=m.name,
                    temperature=req.temperature,
                    max_tokens=req.max_tokens,
                    json_output=req.json_output,
                )
                out.append(routing.Candidate(m, v, stats.get((m.name, v))))
            return out

        tried: set[str] = set()
        last_error = "no provider available"
        rate_limited_only = True
        over_budget = ""
        called = False
        # Try the routed choice, then fall back once per remaining model on rate limits or errors.
        for _ in range(len(pool)):
            cands = [c for c in candidates() if c.model.name not in tried]
            if not cands:
                break
            # The router picks among the preferred models; avoided ones come only when nothing else is left.
            first_choice = [x for x in cands if x.model.name not in last_resort] or cands
            # Of the last resorts, free ones (models asked to avoid) come before paid ones.
            first_choice = [x for x in first_choice if x.model.name not in paid] or first_choice
            c = routing.pick(first_choice)
            tried.add(c.model.name)
            hold = budget.most(c.model, prompt_est, req.max_tokens)
            if hold:
                why = budget.why_not(limits, c.model, req.run_id, prompt_est, req.max_tokens)
                if why:
                    over_budget = why
                    continue
            provider = catalog.provider_of(c.model)
            started = time.monotonic()
            timeout = c.model.call_timeout(req.max_tokens)
            if deadline is not None:
                left = deadline - started
                # With another model still to try, keep time for it: this one gets at most 60% of what's left.
                others = [x for x in candidates() if x.model.name not in tried]
                timeout = min(timeout, left * 0.6 if others else left)
                if timeout < 20:
                    last_error, rate_limited_only = f"{last_error}; no time left to try another model", False
                    break
            called = True
            budget.hold(req.run_id, hold)
            # The hold is freed however the call ends (failure, cancel, success), after its cost is recorded.
            try:
                try:
                    out = await backend.complete(
                        c.model,
                        provider.api_key() or "",
                        [msg.model_dump() for msg in req.messages],
                        req.temperature,
                        req.max_tokens,
                        req.json_output,
                        timeout_s=timeout,
                    )
                except (RateLimited, ProviderError) as e:
                    latency = int((time.monotonic() - started) * 1000)
                    if isinstance(e, RateLimited):
                        cooldowns.block(c.model.provider)
                    else:
                        rate_limited_only = False
                        if isinstance(e, ProviderTimeout):
                            slow.block(c.model.name)
                    last_error = str(e)
                    registry.record_call(
                        agent=req.agent,
                        model=c.model.name,
                        version=c.version,
                        provider=c.model.provider,
                        run_id=req.run_id,
                        latency_ms=latency,
                        error=last_error,
                    )
                    log.warning("provider call failed: %s: %s", c.model.name, last_error[:200])
                    continue
                latency = int((time.monotonic() - started) * 1000)
                cost = estimate_cost(c.model, out.prompt_tokens, out.completion_tokens)
                call_id = registry.record_call(
                    agent=req.agent,
                    model=c.model.name,
                    version=c.version,
                    provider=c.model.provider,
                    run_id=req.run_id,
                    prompt_tokens=out.prompt_tokens,
                    completion_tokens=out.completion_tokens,
                    cost_usd=cost,
                    latency_ms=latency,
                )
                return ChatResponse(
                    call_id=call_id,
                    model=c.model.name,
                    version=c.version,
                    provider=c.model.provider,
                    content=strip_thinking(out.content),
                    usage=Usage(prompt_tokens=out.prompt_tokens, completion_tokens=out.completion_tokens),
                    # What was billed: free tiers cost nothing (the registry keeps the list-price estimate for routing).
                    cost_usd=cost if catalog.paid(c.model) else 0.0,
                    latency_ms=latency,
                    routed=req.model is None,
                    cut_off=out.completion_tokens >= req.max_tokens,
                )
            finally:
                budget.release(req.run_id, hold)
        if over_budget:
            # The only models left would break a limit: say so, as that is what a person can act on.
            note = f" The free models could not answer: {last_error[:200]}" if called else ""
            raise HTTPException(402, over_budget + note)
        if tried and rate_limited_only:
            raise HTTPException(429, f"all providers rate limited: {last_error}")
        raise HTTPException(502, f"all providers failed: {last_error}")

    return app


def app_factory() -> FastAPI:
    return create_app()
