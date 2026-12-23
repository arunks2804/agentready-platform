"""Validated agent outputs."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator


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
    foundation: Literal["kit", "shadcn"] = "kit"
    theme: BrandTokens | None = Field(default=None, description="The pinned design system's brand, copied as given")
    component_styles: ComponentStyles | None = Field(
        default=None, description="The pinned design system's component styles, copied as given"
    )


# ---------- Options decisions (skills/decision-options.md) ----------
Fit = Literal["good", "medium", "poor"]


class OptionFit(BaseModel):
    """How one option does against one company goal or PRD requirement, with the reason."""

    against: str = Field(min_length=1, max_length=80)
    fit: Fit
    why: str = Field(min_length=5, max_length=240)


class DecisionOption(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,40}$")
    title: str = Field(min_length=1, max_length=80)
    summary: str = Field(min_length=5, max_length=200)
    fits: list[OptionFit] = Field(min_length=2, max_length=10)
    problems: list[str] = Field(min_length=1, max_length=5)
    lock_in: Literal["low", "medium", "high"]
    effort: Literal["low", "medium", "high"]
    cost: str = Field(min_length=1, max_length=80, description="Always labelled as an estimate")
    team_fit: Literal["strong", "good", "new", "weak"]
    better_if: str = Field(default="", max_length=200)


class OtherOption(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,40}$")
    title: str = Field(min_length=1, max_length=80)
    reason: str = Field(min_length=5, max_length=200, description="Why it wasn't shortlisted")


class Decision(BaseModel):
    """Every candidate evaluated: the top 3 in full, the rest with a one-line reason. Any of them can be chosen."""

    id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,40}$")
    question: str = Field(min_length=5, max_length=200)
    options: list[DecisionOption] = Field(min_length=2, max_length=3)
    others: list[OtherOption] = Field(default_factory=list, max_length=20)
    recommended: str
    why: str = Field(min_length=10, max_length=500)
    assumptions: list[str] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def _consistent(self) -> Decision:
        ids = [o.id for o in self.options] + [o.id for o in self.others]
        if len(ids) != len(set(ids)):
            raise ValueError("option ids must be unique across options and others")
        if self.recommended not in {o.id for o in self.options}:
            raise ValueError("recommended must be one of the fully described options")
        return self


# ---------- Design systems ----------
HEX = r"^#[0-9a-fA-F]{6}$"


class BrandTokens(BaseModel):
    primary: str = Field(pattern=HEX)
    neutral: Literal["slate", "zinc", "stone"] = "slate"
    font_heading: Literal["system", "humanist", "geometric", "serif", "rounded", "mono"] = "system"
    font_body: Literal["system", "humanist", "geometric", "serif", "rounded", "mono"] = "system"
    radius: Literal["square", "soft", "round"] = "soft"
    density: Literal["compact", "comfortable", "spacious"] = "comfortable"
    logo_text: str = Field(min_length=1, max_length=3)


class WordChoice(BaseModel):
    say: str = Field(min_length=1, max_length=40)
    avoid: str = Field(min_length=1, max_length=40)
    why: str = Field(default="", max_length=160)


class LibraryChoice(BaseModel):
    kind: Literal["primary", "tables", "charts", "editor", "diagrams"]
    library: str = Field(min_length=1, max_length=60, description="A catalog id, 'company', 'none' or 'other:<name>'")
    reason: str = Field(min_length=5, max_length=240)


DomainArea = Literal["tables", "forms", "statuses", "charts", "components", "rules"]


class DomainChoice(BaseModel):
    """A domain pack added to a design system, and the component groups it should change."""

    pack: str = Field(pattern=r"^[a-z][a-z0-9_-]{0,30}$", description="A domain pack id from <domains>")
    areas: list[DomainArea] = Field(min_length=1, max_length=6)
    reason: str = Field(min_length=5, max_length=240)


class ButtonStyle(BaseModel):
    shape: Literal["square", "rounded", "pill"] = "rounded"
    weight: Literal["medium", "bold"] = "medium"
    size: Literal["compact", "default", "large"] = "default"


class InputStyle(BaseModel):
    style: Literal["outlined", "filled", "underlined"] = "outlined"
    size: Literal["compact", "default", "large"] = "default"


class TableStyle(BaseModel):
    density: Literal["compact", "normal", "spacious"] = "normal"
    stripes: bool = False
    borders: Literal["none", "rows", "all"] = "rows"
    header: Literal["plain", "shaded", "bold"] = "plain"


class BadgeStyle(BaseModel):
    shape: Literal["rounded", "pill"] = "rounded"
    case: Literal["normal", "upper"] = "normal"


class CardStyle(BaseModel):
    style: Literal["border", "shadow", "both"] = "both"
    padding: Literal["compact", "normal", "spacious"] = "normal"


class ComponentStyles(BaseModel):
    """How each component looks in a design system. Colours come from the brand, never from here."""

    button: ButtonStyle = Field(default_factory=ButtonStyle)
    input: InputStyle = Field(default_factory=InputStyle)
    table: TableStyle = Field(default_factory=TableStyle)
    badge: BadgeStyle = Field(default_factory=BadgeStyle)
    card: CardStyle = Field(default_factory=CardStyle)


ComponentKey = Literal["button", "input", "table", "badge", "card"]


class ComponentEdit(BaseModel):
    """The agent's answer to "Ask about this component": new settings for that one component, previewed before accept.

    If the request can't be met with the component's options (another component, colours, something new), the agent
    leaves `settings` empty and explains in `reply`.
    """

    component: ComponentKey
    settings: dict[str, str | bool] = Field(default_factory=dict, max_length=6)
    reply: str = Field(min_length=3, max_length=300)

    @model_validator(mode="after")
    def _settings_belong_to_component(self) -> ComponentEdit:
        model = ComponentStyles.model_fields[self.component].annotation
        current = model().model_dump()  # type: ignore[misc, union-attr]
        unknown = set(self.settings) - set(current)
        if unknown:
            raise ValueError(f"{self.component} has no option {sorted(unknown)}")
        model(**{**current, **self.settings})  # type: ignore[misc]  # raises on a value the option doesn't have
        return self


class DesignSystemProposal(BaseModel):
    """What the Design System agent proposes. Everything in it is 'proposed' until a design lead saves it."""

    brand: BrandTokens
    tone: list[str] = Field(min_length=2, max_length=5)
    words: list[WordChoice] = Field(default_factory=list, max_length=12)
    libraries: list[LibraryChoice] = Field(min_length=1, max_length=5)
    rules: list[str] = Field(default_factory=list, max_length=10, description="Company rules, beyond the platform's")
    domains: list[DomainChoice] = Field(default_factory=list, max_length=3)
    styles: ComponentStyles = Field(default_factory=ComponentStyles)
    decisions: list[Decision] = Field(default_factory=list, max_length=4)
    notes: list[str] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def _one_per_kind(self) -> DesignSystemProposal:
        kinds = [c.kind for c in self.libraries]
        if len(kinds) != len(set(kinds)):
            raise ValueError("one library choice per kind")
        if "primary" not in kinds:
            raise ValueError("a primary foundation is required (it may be 'agent' only in a decision)")
        return self


# ---------- Tech profiles ----------
class TechChoiceOut(BaseModel):
    area: str = Field(min_length=1, max_length=40)
    choice: str = Field(min_length=1, max_length=120)
    reason: str = Field(min_length=5, max_length=240)
    source: Literal["repos", "company", "proposed"]


class TechProfileProposal(BaseModel):
    choices: list[TechChoiceOut] = Field(min_length=1, max_length=14)
    decisions: list[Decision] = Field(default_factory=list, max_length=6)
    unknowns: list[str] = Field(default_factory=list, max_length=8, description="What the tech lead must answer")


Prototype.model_rebuild()
