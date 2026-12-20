"""Validated agent outputs."""

from __future__ import annotations

from pydantic import BaseModel, Field


class Question(BaseModel):
    section: str = Field(max_length=200)
    question: str = Field(min_length=1, max_length=1000)
    blocking: bool
    why: str = Field("", max_length=1000)


class SuggestedEdit(BaseModel):
    section: str = Field(max_length=200)
    current: str = Field("", max_length=4000)
    suggested: str = Field(min_length=1, max_length=4000)
    reason: str = Field("", max_length=1000)


class PRDReview(BaseModel):
    summary: str = Field(min_length=1, max_length=2000)
    ready_for_design: bool
    missing_sections: list[str] = Field(default_factory=list, max_length=20)
    questions: list[Question] = Field(default_factory=list, max_length=8)
    suggested_edits: list[SuggestedEdit] = Field(default_factory=list, max_length=20)


class Judgement(BaseModel):
    """A readiness judge's verdict on one requirement."""

    ok: bool
    evidence: str = Field("", max_length=1500)
    question: str = Field("", max_length=1000)


class ResearchPlan(BaseModel):
    queries: list[str] = Field(min_length=1, max_length=6)


class Competitor(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    offering: str = Field("", max_length=1000)
    gap: str = Field("", max_length=1000)
    sources: list[str] = Field(default_factory=list, max_length=10)


class Claim(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    sources: list[str] = Field(default_factory=list, max_length=10)


class MRD(BaseModel):
    summary: str = Field(min_length=1, max_length=2000)
    problem: list[Claim] = Field(min_length=1, max_length=8)
    customers: list[Claim] = Field(default_factory=list, max_length=8)
    market: list[Claim] = Field(default_factory=list, max_length=8)
    competitors: list[Competitor] = Field(default_factory=list, max_length=10)
    differentiation: list[Claim] = Field(default_factory=list, max_length=8)
    risks: list[Claim] = Field(default_factory=list, max_length=8)
    open_questions: list[str] = Field(default_factory=list, max_length=8)


class PRDDraft(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    prd: str = Field(min_length=50, max_length=20000)
    assumptions: list[str] = Field(default_factory=list, max_length=12)


class ProtoScreen(BaseModel):
    id: str = Field(pattern=r"^[a-z][a-z0-9_-]{0,30}$")
    title: str = Field(min_length=1, max_length=60)
    job: str = Field(min_length=5, max_length=160)


class Principle(BaseModel):
    rule: str = Field(min_length=1, max_length=60)
    how: str = Field(min_length=5, max_length=300)


class Prototype(BaseModel):
    """A functional prototype: a kit app with an in-browser SQLite database. See skills/prototype-kit.md."""

    title: str = Field(min_length=1, max_length=60)
    brand: str = Field(min_length=1, max_length=2)
    accent: str = Field(default="indigo", pattern=r"^(indigo|teal|rose|amber|blue|ink)$")
    schema_sql: str = Field(min_length=20, max_length=20000)
    seed_sql: str = Field(default="", max_length=40000)
    app_js: str = Field(min_length=200, max_length=60000)
    screens: list[ProtoScreen] = Field(min_length=1, max_length=8)
    try_this: list[str] = Field(min_length=3, max_length=6)
    principles: list[Principle] = Field(min_length=3, max_length=8)
