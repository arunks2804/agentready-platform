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
