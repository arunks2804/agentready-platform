"""The MRD's sections: the shape each must have, and the checks that catch skipped or thin content.

The template (templates/mrd.json) says the order and what each section must contain, in words for the agent. This
module holds the matching rules in code, so a small model that leaves something out is caught and asked again.
"""

from __future__ import annotations

import json
import os
from functools import cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, ValidationError, model_validator

Text = Field(min_length=3, max_length=1500)
Sources = Field(default_factory=list, max_length=10)


class Claim(BaseModel):
    text: str = Field(min_length=10, max_length=1500)
    sources: list[str] = Sources


# ---------- sections ----------


class Problem(BaseModel):
    who: str = Field(min_length=10, max_length=400)
    pains: list[Claim] = Field(min_length=2, max_length=8)
    frequency: str = Field(min_length=3, max_length=300)
    cost_today: Claim


class WhyNow(BaseModel):
    points: list[Claim] = Field(min_length=1, max_length=6)


class SizeEstimate(BaseModel):
    value: str = Field(min_length=1, max_length=100)
    formula: str = Field(min_length=5, max_length=400)
    assumptions: list[str] = Field(min_length=1, max_length=8)
    basis: Literal["sourced", "estimate"]
    sources: list[str] = Sources


class MarketSize(BaseModel):
    region_currency: str = Field(min_length=2, max_length=120)
    tam: SizeEstimate
    sam: SizeEstimate
    som: SizeEstimate


class Firmographics(BaseModel):
    industries: list[str] = Field(min_length=1, max_length=10)
    company_size: str = Text
    revenue: str = Text
    regions: list[str] = Field(min_length=1, max_length=10)
    growth_stage: str = Text


class Technographics(BaseModel):
    current_tools: list[str] = Field(min_length=1, max_length=12)
    deployment: str = Text
    tech_maturity: str = Text


class Roles(BaseModel):
    buyer: str = Text
    users: list[str] = Field(min_length=1, max_length=8)
    influencers: list[str] = Field(default_factory=list, max_length=8)


class Buying(BaseModel):
    decision_maker: str = Text
    cycle: str = Text
    budget: str = Text
    contract: str = Text


class B2B(BaseModel):
    firmographics: Firmographics
    technographics: Technographics
    roles: Roles
    buying: Buying


class Demographics(BaseModel):
    age: str = Text
    income: str = Text
    location: str = Text
    life_stage: str = Text


class Psychographics(BaseModel):
    values: list[str] = Field(min_length=1, max_length=8)
    attitudes: list[str] = Field(min_length=1, max_length=8)
    motivations: list[str] = Field(min_length=1, max_length=8)


class Behaviour(BaseModel):
    habits: list[str] = Field(min_length=1, max_length=8)
    current_apps: list[str] = Field(min_length=1, max_length=12)
    frequency: str = Text
    willingness_to_pay: str = Text


class Channels(BaseModel):
    devices: list[str] = Field(min_length=1, max_length=6)
    discovery: list[str] = Field(min_length=1, max_length=8)


class B2C(BaseModel):
    demographics: Demographics
    psychographics: Psychographics
    behaviour: Behaviour
    channels: Channels


class Segment(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    kind: Literal["B2B", "B2C"]
    description: str = Field(min_length=10, max_length=600)
    b2b: B2B | None = None
    b2c: B2C | None = None
    needs: list[str] = Field(min_length=1, max_length=8)
    pains: list[str] = Field(min_length=1, max_length=8)
    alternatives: list[str] = Field(min_length=1, max_length=8)
    size: Claim
    willingness_to_pay: str = Text
    priority: int = Field(ge=1, le=10)
    priority_why: str = Field(min_length=5, max_length=400)
    sources: list[str] = Sources

    @model_validator(mode="after")
    def _details_for_its_kind(self) -> Segment:
        if self.kind == "B2B" and self.b2b is None:
            raise ValueError(
                f"segment {self.name!r} is B2B: add b2b with firmographics, technographics, roles and buying"
            )
        if self.kind == "B2C" and self.b2c is None:
            raise ValueError(
                f"segment {self.name!r} is B2C: add b2c with demographics, psychographics, behaviour and channels"
            )
        return self


class Segments(BaseModel):
    model: Literal["B2B", "B2C", "both"]
    why: str = Field(min_length=10, max_length=600)
    segments: list[Segment] = Field(min_length=2, max_length=6)

    @model_validator(mode="after")
    def _kinds_match_model(self) -> Segments:
        kinds = {s.kind for s in self.segments}
        if self.model != "both" and kinds != {self.model}:
            raise ValueError(f"model is {self.model} but segments are {', '.join(sorted(kinds))}; make them agree")
        if self.model == "both" and kinds != {"B2B", "B2C"}:
            raise ValueError("model is both: include at least one B2B and one B2C segment")
        return self


class Persona(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    role: str = Field(min_length=3, max_length=200)
    age_range: str = Field(min_length=2, max_length=40)
    location: str = Field(min_length=2, max_length=120)
    segment: str = Field(min_length=3, max_length=120)
    type: Literal["buyer", "user", "both", "consumer"]
    goals: list[str] = Field(min_length=1, max_length=6)
    frustrations: list[str] = Field(min_length=1, max_length=6)
    day_in_life: str = Field(min_length=20, max_length=800)
    tools: list[str] = Field(min_length=1, max_length=10)
    decides_and_buys: str = Field(min_length=10, max_length=600)
    success: str = Field(min_length=10, max_length=400)
    quote: str = Field(min_length=10, max_length=300)
    sources: list[str] = Sources
    assumptions: list[str] = Field(default_factory=list, max_length=8)
    reused: bool = False  # one of the product's earlier personas, kept by name


class Personas(BaseModel):
    personas: list[Persona] = Field(min_length=2, max_length=12)


class Competitor(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    kind: Literal["direct", "indirect", "status_quo"]
    offering: str = Field(min_length=10, max_length=600)
    target_segment: str = Text
    pricing: str = Field(min_length=2, max_length=300)
    strengths: list[str] = Field(min_length=1, max_length=6)
    gaps: list[str] = Field(min_length=1, max_length=6)
    sources: list[str] = Sources


class Competitors(BaseModel):
    competitors: list[Competitor] = Field(min_length=3, max_length=10)

    @model_validator(mode="after")
    def _mix(self) -> Competitors:
        kinds = {c.kind for c in self.competitors}
        if "direct" not in kinds:
            raise ValueError("include at least one direct competitor")
        if not kinds & {"indirect", "status_quo"}:
            raise ValueError("include at least one indirect competitor or the status quo (doing nothing)")
        return self


class DiffPoint(BaseModel):
    text: str = Field(min_length=10, max_length=600)
    segment: str = Field(min_length=3, max_length=120)
    beats: list[str] = Field(min_length=1, max_length=6)
    sources: list[str] = Sources


class Differentiation(BaseModel):
    points: list[DiffPoint] = Field(min_length=2, max_length=6)


class BusinessModel(BaseModel):
    who_pays: str = Text
    pricing_model: str = Field(min_length=5, max_length=300)
    price_points: list[str] = Field(min_length=1, max_length=6)
    revenue_streams: list[str] = Field(min_length=1, max_length=6)
    rationale: Claim


class GtmChannel(BaseModel):
    segment: str = Field(min_length=3, max_length=120)
    channels: list[str] = Field(min_length=1, max_length=8)
    first_step: str = Field(min_length=10, max_length=400)


class GoToMarket(BaseModel):
    channels: list[GtmChannel] = Field(min_length=1, max_length=8)


class Rule(BaseModel):
    rule: str = Field(min_length=2, max_length=200)
    region: str = Field(min_length=2, max_length=100)
    impact: str = Field(min_length=10, max_length=600)
    sources: list[str] = Sources


class Regulation(BaseModel):
    relevant: bool
    items: list[Rule] = Field(default_factory=list, max_length=10)
    not_relevant_why: str = Field("", max_length=600)

    @model_validator(mode="after")
    def _items_or_reason(self) -> Regulation:
        if self.relevant and not self.items:
            raise ValueError("relevant is true: list the rules that apply")
        if not self.relevant and len(self.not_relevant_why.strip()) < 10:
            raise ValueError("relevant is false: say in not_relevant_why why no rules apply")
        return self


Level = Literal["low", "medium", "high"]


class Risk(BaseModel):
    risk: str = Field(min_length=10, max_length=400)
    likelihood: Level
    impact: Level
    mitigation: str = Field(min_length=10, max_length=600)
    sources: list[str] = Sources


class Risks(BaseModel):
    risks: list[Risk] = Field(min_length=3, max_length=10)


class Measure(BaseModel):
    metric: str = Field(min_length=5, max_length=200)
    target: str = Field(min_length=1, max_length=120)
    timeframe: str = Field(min_length=3, max_length=120)
    why: str = Field(min_length=10, max_length=400)


class SuccessMeasures(BaseModel):
    measures: list[Measure] = Field(min_length=3, max_length=8)


class OpenQuestion(BaseModel):
    question: str = Field(min_length=10, max_length=400)
    how: str = Field(min_length=10, max_length=400)


class OpenQuestions(BaseModel):
    questions: list[OpenQuestion] = Field(min_length=2, max_length=8)


class MarketEntryItem(BaseModel):
    market: str = Field(min_length=2, max_length=60)
    localisation: str = Field(min_length=10, max_length=600)
    payments: str = Field(min_length=10, max_length=600)
    pricing: str = Field(min_length=10, max_length=600)
    local_rules: str = Field(min_length=10, max_length=600)
    devices: str = Field(min_length=10, max_length=600)
    local_competitors: list[str] = Field(default_factory=list, max_length=8)
    differences_within: str = Field(min_length=10, max_length=600)
    sources: list[str] = Sources


class MarketEntry(BaseModel):
    markets: list[MarketEntryItem] = Field(min_length=1, max_length=10)


class Summary(BaseModel):
    text: str = Field(min_length=80, max_length=2000)


MODELS: dict[str, type[BaseModel]] = {
    "problem": Problem,
    "why_now": WhyNow,
    "market_size": MarketSize,
    "segments": Segments,
    "personas": Personas,
    "competitors": Competitors,
    "differentiation": Differentiation,
    "business_model": BusinessModel,
    "go_to_market": GoToMarket,
    "market_entry": MarketEntry,
    "regulation": Regulation,
    "risks": Risks,
    "success_measures": SuccessMeasures,
    "open_questions": OpenQuestions,
    "summary": Summary,
}

# Sections whose claims should be backed by web sources when research worked.
RESEARCHED = {"problem", "why_now", "market_size", "segments", "competitors", "regulation", "market_entry"}


# ---------- template ----------


def templates_dir() -> Path:
    env = os.environ.get("SPECS_ROOT")
    root = Path(env) if env else Path(__file__).resolve().parents[4]
    return root / "templates"


@cache
def load_template(name: str = "mrd") -> dict:
    t = json.loads((templates_dir() / f"{name}.json").read_text())
    keys = [s["key"] for s in t["sections"]]
    unknown = [k for k in keys if k not in MODELS]
    if unknown or len(set(keys)) != len(keys):
        raise ValueError(f"template {name}: unknown or repeated sections {unknown}")
    return t


def applicable(t: dict, situation: dict | None = None) -> list[dict]:
    """The template's sections this run needs: a section marked when "markets" only when the run has target markets."""
    sit = situation or {}
    return [s for s in t["sections"] if s.get("when") != "markets" or sit.get("markets")]


def write_order(t: dict, situation: dict | None = None) -> list[dict]:
    """Sections in the order they're written: those marked write_last (the summary) after the rest."""
    secs = applicable(t, situation)
    return [s for s in secs if not s.get("write_last")] + [s for s in secs if s.get("write_last")]


# ---------- checks ----------


def _walk_sources(v, out: list[list[str]]) -> None:
    if isinstance(v, dict):
        for k, x in v.items():
            if k == "sources" and isinstance(x, list):
                out.append(x)
            else:
                _walk_sources(x, out)
    elif isinstance(v, list):
        for x in v:
            _walk_sources(x, out)


def clean_sources(section: dict, ids: set[str]) -> int:
    """Drops citations to sources that don't exist (in place); returns how many cited lists remain non-empty."""
    lists: list[list[str]] = []
    _walk_sources(section, lists)
    cited = 0
    for lst in lists:
        lst[:] = [s for s in lst if s in ids]
        cited += bool(lst)
    return cited


def _names(items) -> set[str]:
    return {str(x).strip().lower() for x in items}


def check_section(
    key: str, raw: dict, done: dict, source_ids: set[str], situation: dict | None = None
) -> tuple[dict | None, list[str]]:
    """Validates one section and checks it against the sections already written and the run's situation.

    Returns the cleaned section and an empty list, or None and the problems to send back to the agent."""
    try:
        sec = MODELS[key].model_validate(raw).model_dump()
    except ValidationError as e:
        probs = []
        for err in e.errors()[:8]:
            where = ".".join(str(p) for p in err["loc"]) or key
            probs.append(f"{where}: {err['msg']}")
        return None, probs
    problems: list[str] = []
    cited = clean_sources(sec, source_ids)
    if source_ids and key in RESEARCHED and cited == 0:
        problems.append("Cite the web sources (S1, S2, ...) that support this section; none of its points cite one.")

    segs = done.get("segments", {}).get("segments", [])
    seg_names = _names(s["name"] for s in segs)
    if key == "personas" and segs:
        by_seg: dict[str, list[dict]] = {}
        for p in sec["personas"]:
            if p["segment"].strip().lower() not in seg_names:
                problems.append(
                    f"Persona {p['name']} names segment {p['segment']!r}, which isn't one of the segments: "
                    + ", ".join(s["name"] for s in segs)
                )
            by_seg.setdefault(p["segment"].strip().lower(), []).append(p)
        for s in segs:
            ps = by_seg.get(s["name"].strip().lower(), [])
            if not ps:
                problems.append(f"Add a persona for the segment {s['name']!r}.")
            elif s["kind"] == "B2B":
                types = {p["type"] for p in ps}
                if not ("both" in types or {"buyer", "user"} <= types):
                    problems.append(
                        f"Segment {s['name']!r} is B2B: add both the buyer and the user (or one persona of type both)."
                    )
    sit = situation or {}
    if key == "personas":
        known = _names(p.get("name", "") for p in sit.get("known_personas") or [])
        for p in sec["personas"]:
            if p["reused"] and p["name"].strip().lower() not in known:
                problems.append(
                    f"Persona {p['name']} is marked reused but isn't one of the product's personas"
                    + (f" ({', '.join(x['name'] for x in sit['known_personas'])})" if known else " (it has none yet)")
                    + "; mark it new or use the exact name."
                )
    if key == "market_entry":
        covered = _names(m["market"] for m in sec["markets"])
        for m in sit.get("markets") or []:
            if m.strip().lower() not in covered:
                problems.append(f"Add the entry for the market {m!r} (use its exact name).")
    if key == "go_to_market" and segs:
        covered = _names(c["segment"] for c in sec["channels"])
        for s in segs:
            if s["name"].strip().lower() not in covered:
                problems.append(f"Add the channels for the segment {s['name']!r}.")
    if key == "differentiation":
        comp = _names(c["name"] for c in done.get("competitors", {}).get("competitors", []))
        if comp:
            for p in sec["points"]:
                if not _names(p["beats"]) & comp:
                    problems.append(
                        f"The point {p['text'][:60]!r} must name at least one of the competitors it beats: "
                        + ", ".join(c["name"] for c in done["competitors"]["competitors"])
                    )
    if key == "market_size":
        for k in ("tam", "sam", "som"):
            if not any(ch.isdigit() for ch in sec[k]["value"] + sec[k]["formula"]):
                problems.append(f"{k.upper()} needs a number and a formula with numbers in it.")
    return (None, problems) if problems else (sec, [])


def missing_sections(t: dict, done: dict, situation: dict | None = None) -> list[str]:
    return [s["title"] for s in applicable(t, situation) if s["key"] not in done]
