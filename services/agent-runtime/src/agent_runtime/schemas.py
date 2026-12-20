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
