"""Thompson-sampling router over model versions (ported from the AgentReady prototype).

score = quality_sample * (min_cost / cost) ** COST_W * (tps / max_tps) ** SPEED_W

quality_sample is a draw from Beta(successes + 1, failures + 1), where successes
are F1-weighted when F1 is known. Unrated versions start at Beta(1, 1), so they
get tried; established good versions win most of the time but not always.
Before any candidate has a track record, the catalog prior picks greedily.
"""

from __future__ import annotations

import random
from dataclasses import dataclass

from .catalog import Model
from .registry import VersionStats

COST_W = 0.30
SPEED_W = 0.20
_PROXY_TOKENS = (1500, 500)


@dataclass(frozen=True)
class Candidate:
    model: Model
    version: str
    stats: VersionStats | None


def _quality_sample(c: Candidate, rng: random.Random) -> float:
    s = c.stats
    rated = (s.successes + s.failures) if s else 0
    if s and rated:
        if s.avg_f1 is not None:
            succ = s.avg_f1 * rated
            fail = rated - succ
        else:
            succ, fail = s.successes, s.failures
    else:
        succ = fail = 0.0
    return rng.betavariate(succ + 1, fail + 1)


def _cost(c: Candidate) -> float:
    if c.stats and c.stats.avg_cost_usd:
        return max(c.stats.avg_cost_usd, 1e-9)
    i, o = _PROXY_TOKENS
    return max((i * c.model.price_in + o * c.model.price_out) / 1_000_000, 1e-9)


def _tps(c: Candidate) -> float:
    if c.stats and c.stats.avg_tps:
        return max(c.stats.avg_tps, 0.1)
    return c.model.tps


def pick(candidates: list[Candidate], rng: random.Random | None = None) -> Candidate:
    if not candidates:
        raise ValueError("no candidates")
    rng = rng or random.Random()  # noqa: S311 — sampling for routing, not security
    if not any(c.stats and (c.stats.successes + c.stats.failures) for c in candidates):
        return max(candidates, key=lambda c: (c.model.prior, c.model.tps))
    costs = [_cost(c) for c in candidates]
    tps = [_tps(c) for c in candidates]
    lo, hi = min(costs), max(tps)
    scores = [
        _quality_sample(c, rng) * (lo / costs[i]) ** COST_W * (tps[i] / hi) ** SPEED_W for i, c in enumerate(candidates)
    ]
    return candidates[max(range(len(candidates)), key=scores.__getitem__)]
