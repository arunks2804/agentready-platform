"""Spending limits. Free models are always used first; a paid model is a backup, and only when its call fits both the
run's cap and the month's budget. The limits count only money actually billed (paid providers, successful calls),
plus calls still in flight, so two calls at once can't both squeeze under the same limit."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime

from .catalog import Catalog, Model, estimate_cost
from .registry import Registry

AT_LIMIT = ("free_only", "pause")
DEFAULT_RUN_CAP = 2.0
DEFAULT_MONTHLY = 30.0
DEFAULT_AT_LIMIT = "free_only"
WARN_AT = 0.8
MAX_RUN_CAP = 1000.0
MAX_MONTHLY = 100000.0
MAX_ALLOWANCE = 1000.0


@dataclass(frozen=True)
class Limits:
    run_cap_usd: float = DEFAULT_RUN_CAP
    monthly_usd: float = DEFAULT_MONTHLY
    at_limit: str = DEFAULT_AT_LIMIT
    updated_by: str | None = None
    updated_at: datetime | None = None


class BudgetReached(Exception):
    def __init__(self, scope: str, message: str):
        super().__init__(message)
        self.scope = scope


def month_start(now: datetime | None = None) -> datetime:
    now = now or datetime.now(UTC)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _money(v: float) -> str:
    return f"${v:,.2f}"


class Budget:
    def __init__(self, registry: Registry, catalog: Catalog):
        self.registry = registry
        self.catalog = catalog
        # Calls to paid models still in flight: what they may cost at most.
        self._month_held = 0.0
        self._run_held: dict[str, float] = {}

    def limits(self) -> Limits:
        row = self.registry.get_budget()
        if not row:
            return Limits()
        return Limits(row["run_cap_usd"], row["monthly_usd"], row["at_limit"], row["updated_by"], row["updated_at"])

    def month_spent(self) -> float:
        return self.registry.spent(self.catalog.paid_providers(), since=month_start())

    def run_spent(self, run_id: str) -> float:
        return self.registry.spent(self.catalog.paid_providers(), run_id=run_id)

    def run_limit(self, run_id: str, limits: Limits | None = None) -> float:
        return (limits or self.limits()).run_cap_usd + self.registry.allowance(run_id)

    def check(self) -> Limits:
        """Before any call: with 'pause', nothing runs once the month's budget is used up."""
        lim = self.limits()
        if lim.at_limit == "pause":
            spent = self.month_spent() + self._month_held
            if spent > 0 and spent >= lim.monthly_usd:
                raise BudgetReached(
                    "month",
                    f"Budget reached: {_money(spent)} of this month's {_money(lim.monthly_usd)} is used, and runs "
                    "pause at the limit. A platform admin can raise the monthly budget in Settings.",
                )
        return lim

    def most(self, model: Model, prompt_tokens: int, max_tokens: int) -> float:
        """The most a call can cost: the whole answer allowance used."""
        return estimate_cost(model, prompt_tokens, max_tokens) if self.catalog.paid(model) else 0.0

    def why_not(self, lim: Limits, model: Model, run_id: str | None, prompt_tokens: int, max_tokens: int) -> str | None:
        """None when the call fits both limits; otherwise which limit it would break."""
        cost = self.most(model, prompt_tokens, max_tokens)
        if cost == 0:
            return None
        month = self.month_spent() + self._month_held
        if month + cost > lim.monthly_usd:
            return (
                f"Budget reached: {_money(month)} of this month's {_money(lim.monthly_usd)} is used, so paid models "
                "are off until next month. A platform admin can raise the monthly budget in Settings."
            )
        if run_id:
            spent = self.run_spent(run_id) + self._run_held.get(run_id, 0.0)
            cap = self.run_limit(run_id, lim)
            if spent + cost > cap:
                return (
                    f"Budget reached: this run has used {_money(spent)} of its {_money(cap)} cap. "
                    "Add money to this run to let paid models continue."
                )
        return None

    # Holds live in this process. That is safe only with one gateway process (one replica, one uvicorn worker, as
    # deployed, with singleCopy in the Helm values); more copies would each see only their own holds. Move holds to the
    # database before scaling.
    def hold(self, run_id: str | None, amount: float) -> None:
        self._month_held += amount
        if run_id:
            self._run_held[run_id] = self._run_held.get(run_id, 0.0) + amount

    def release(self, run_id: str | None, amount: float) -> None:
        self._month_held = max(0.0, self._month_held - amount)
        if run_id:
            left = self._run_held.get(run_id, 0.0) - amount
            if left > 1e-12:
                self._run_held[run_id] = left
            else:
                self._run_held.pop(run_id, None)
