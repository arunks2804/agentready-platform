"""The PRD's sections: the shape each must have, the checks that catch skipped or thin content, and product readiness.

templates/prd.json says the order and what each section must contain, in words for the agent. This module holds the
matching rules in code: each section is checked on its own and against the sections already written and the MRD, so
a small model that leaves something out is caught and asked again. The PRD says what to build and why; stories, epics
and technical detail come later, at Breakdown.
"""

from __future__ import annotations

import json
import re
from functools import cache
from typing import Literal

from pydantic import BaseModel, Field, ValidationError, model_validator

from .mrd_sections import clean_sources, templates_dir, write_order

Short = Field(min_length=2, max_length=300)
Text = Field(min_length=3, max_length=1500)


class Section(BaseModel):
    # What the agent assumed rather than knew; the reviewer asks about these.
    assumptions: list[str] = Field(default_factory=list, max_length=10)


class Evidence(BaseModel):
    text: str = Field(min_length=10, max_length=600)
    sources: list[str] = Field(default_factory=list, max_length=8)


class Problem(Section):
    statement: str = Field(min_length=20, max_length=800)
    who: str = Field(min_length=10, max_length=400)
    evidence: list[Evidence] = Field(min_length=2, max_length=8)
    cost_today: str = Field(min_length=5, max_length=600)


class Capability(BaseModel):
    id: str = Field(pattern=r"^C\d{1,2}$")
    name: str = Short
    description: str = Field(min_length=10, max_length=500)


class Alternative(BaseModel):
    option: str = Short
    why_not: str = Field(min_length=10, max_length=500)


class Solution(Section):
    idea: str = Field(min_length=20, max_length=800)
    value_proposition: list[str] = Field(min_length=2, max_length=6)
    capabilities: list[Capability] = Field(min_length=2, max_length=12)
    alternatives: list[Alternative] = Field(min_length=1, max_length=5)


class Goal(BaseModel):
    goal: str = Short
    metric: str = Field(min_length=5, max_length=300)
    baseline: str = Field(min_length=1, max_length=120)
    target: str = Field(min_length=1, max_length=120)
    by: str = Field(min_length=3, max_length=120)


class Goals(Section):
    initiative: str = Field(min_length=5, max_length=400)
    company_goal: str = Field(default="", max_length=200)
    goals: list[Goal] = Field(min_length=2, max_length=8)


class PersonaUse(BaseModel):
    name: str = Short
    role: str = Short
    primary: bool
    needs: str = Field(min_length=5, max_length=400)


class Role(BaseModel):
    role: str = Short
    can: list[str] = Field(min_length=1, max_length=12)
    cannot: list[str] = Field(default_factory=list, max_length=12)


class Users(Section):
    personas: list[PersonaUse] = Field(min_length=1, max_length=12)
    roles: list[Role] = Field(min_length=1, max_length=10)

    @model_validator(mode="after")
    def _primary(self) -> Users:
        if not any(p.primary for p in self.personas):
            raise ValueError("mark at least one persona as primary")
        return self


class NonGoal(BaseModel):
    text: str = Short
    why: str = Field(min_length=5, max_length=400)


class NonGoals(Section):
    items: list[NonGoal] = Field(min_length=2, max_length=10)


class Step(BaseModel):
    actor: str = Short
    action: str = Field(min_length=5, max_length=400)
    response: str = Field(min_length=5, max_length=400)


class EdgeCase(BaseModel):
    case: str = Field(min_length=5, max_length=300)
    behaviour: str = Field(min_length=5, max_length=400)


class Journey(Section):
    entry_point: str = Field(min_length=5, max_length=300)
    steps: list[Step] = Field(min_length=3, max_length=20)
    outcome: str = Field(min_length=5, max_length=400)
    edge_cases: list[EdgeCase] = Field(min_length=2, max_length=15)


class Requirement(BaseModel):
    id: str = Field(pattern=r"^FR-\d{2,3}$")
    text: str = Field(min_length=15, max_length=600)
    priority: Literal["P1", "P2", "P3"]
    capability: str = Field(pattern=r"^C\d{1,2}$")
    acceptance: list[str] = Field(min_length=1, max_length=3)


class Requirements(Section):
    items: list[Requirement] = Field(min_length=3, max_length=40)

    @model_validator(mode="after")
    def _ids(self) -> Requirements:
        ids = [r.id for r in self.items]
        if len(set(ids)) != len(ids):
            raise ValueError("requirement ids must be unique")
        if not any(r.priority == "P1" for r in self.items):
            raise ValueError("at least one requirement must be P1 (must have)")
        return self


class Info(BaseModel):
    name: str = Short
    description: str = Field(min_length=5, max_length=400)
    source: str = Short
    sensitive: bool
    retention: str = Field(min_length=2, max_length=200)


class Information(Section):
    items: list[Info] = Field(min_length=2, max_length=20)


NFR_CATEGORIES = (
    "performance",
    "availability",
    "security",
    "privacy",
    "accessibility",
    "scale",
    "localisation",
    "compatibility",
)


class Nfr(BaseModel):
    category: Literal[NFR_CATEGORIES]  # type: ignore[valid-type]
    requirement: str = Field("", max_length=500)
    target: str = Field("", max_length=200)
    not_applicable_why: str = Field("", max_length=400)

    @model_validator(mode="after")
    def _target_or_reason(self) -> Nfr:
        if not self.target.strip() and len(self.not_applicable_why.strip()) < 10:
            raise ValueError(
                f"{self.category}: give a measurable target, or say in not_applicable_why why it doesn't apply"
            )
        if self.target.strip() and len(self.requirement.strip()) < 5:
            raise ValueError(f"{self.category}: say what the requirement is")
        return self


class Nfrs(Section):
    items: list[Nfr] = Field(min_length=1, max_length=16)

    @model_validator(mode="after")
    def _all_categories(self) -> Nfrs:
        missing = [c for c in NFR_CATEGORIES if c not in {i.category for i in self.items}]
        if missing:
            raise ValueError("add an item for each category; missing: " + ", ".join(missing))
        return self


class Dependency(BaseModel):
    name: str = Short
    kind: Literal["internal", "external", "team", "other_work"]
    provides: str = Field(min_length=5, max_length=400)
    status: Literal["exists", "needs_change", "new", "unknown"]


class Integrations(Section):
    items: list[Dependency] = Field(min_length=1, max_length=15)
    services_touched: list[str] = Field(min_length=1, max_length=15)


class Event(BaseModel):
    name: str = Field(pattern=r"^[a-z][a-z0-9_.]{2,60}$")
    when: str = Field(min_length=5, max_length=300)
    properties: list[str] = Field(default_factory=list, max_length=12)
    measures_goal: str = Short


class Analytics(Section):
    events: list[Event] = Field(min_length=2, max_length=20)


class ComplianceItem(BaseModel):
    rule: str = Short
    requirement: str = Field(min_length=10, max_length=600)
    requirement_ids: list[str] = Field(default_factory=list, max_length=12)


class Compliance(Section):
    relevant: bool
    items: list[ComplianceItem] = Field(default_factory=list, max_length=12)
    not_relevant_why: str = Field("", max_length=600)

    @model_validator(mode="after")
    def _items_or_reason(self) -> Compliance:
        if self.relevant and not self.items:
            raise ValueError("relevant is true: list the rules and what they require")
        if not self.relevant and len(self.not_relevant_why.strip()) < 10:
            raise ValueError("relevant is false: say in not_relevant_why why no rules apply")
        return self


Level = Literal["low", "medium", "high"]


class Risk(BaseModel):
    risk: str = Field(min_length=10, max_length=400)
    likelihood: Level
    impact: Level
    mitigation: str = Field(min_length=10, max_length=600)


class Question(BaseModel):
    question: str = Field(min_length=10, max_length=400)
    owner: str = Short
    needed_by: str = Short


class RisksQuestions(Section):
    risks: list[Risk] = Field(min_length=2, max_length=10)
    questions: list[Question] = Field(min_length=1, max_length=10)


class Summary(BaseModel):
    text: str = Field(min_length=80, max_length=2000)


MODELS: dict[str, type[BaseModel]] = {
    "problem": Problem,
    "solution": Solution,
    "goals": Goals,
    "users": Users,
    "non_goals": NonGoals,
    "journey": Journey,
    "requirements": Requirements,
    "information": Information,
    "nfr": Nfrs,
    "integrations": Integrations,
    "analytics": Analytics,
    "compliance": Compliance,
    "risks_questions": RisksQuestions,
    "summary": Summary,
}


@cache
def load_prd_template() -> dict:
    t = json.loads((templates_dir() / "prd.json").read_text())
    keys = [s["key"] for s in t["sections"]]
    unknown = [k for k in keys if k not in MODELS]
    if unknown or len(set(keys)) != len(keys) or set(keys) != set(MODELS):
        raise ValueError(f"template prd: unknown, repeated or missing sections {unknown}")
    return t


def prd_write_order() -> list[dict]:
    return write_order(load_prd_template())


# ---------- checks ----------

# Words that mean nothing to a tester unless a number says how much.
VAGUE = re.compile(
    r"\b(fast|quick(ly)?|easy|easily|simple|user[- ]friendly|intuitive|appropriate(ly)?|relevant|properly|"
    r"seamless(ly)?|robust|efficient(ly)?|as needed|etc)\b",
    re.I,
)


def vague(text: str) -> str | None:
    """The vague word in a sentence that has no number to make it testable, or None."""
    m = VAGUE.search(text)
    return m.group(0) if m and not re.search(r"\d", text) else None


def _norm(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", str(s).lower()))


def _mentions(name: str, texts: set[str]) -> bool:
    n = _norm(name)
    return any(n and (n in t or t in n) for t in texts if t)


def mrd_of(mrd_output: dict | None) -> dict:
    """The templated MRD's sections, or {} when the run has no templated MRD (a pasted PRD, an older run)."""
    m = (mrd_output or {}).get("mrd") if isinstance(mrd_output, dict) else None
    return m if isinstance(m, dict) and "personas" in m else {}


def check_section(
    key: str,
    raw: dict,
    done: dict,
    mrd: dict,
    source_ids: set[str],
    *,
    goals: list[str] | None = None,
    from_idea: bool = False,
) -> tuple[dict | None, list[str]]:
    """Validates one section and checks it against the sections already written and the MRD.

    goals are the company goal titles the PRD may name (the chosen one, or the options); from_idea means there's no
    MRD or supplied PRD, so the users are inferred from the idea and must be listed as assumptions.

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
    clean_sources(sec, source_ids)

    if key == "goals":
        for g in sec["goals"]:
            if not re.search(r"\d", g["target"]):
                problems.append(
                    f"Goal {g['goal']!r}: the target must be a number (for example 'under 15 minutes', '30%')."
                )
    if key == "goals" and goals:
        named = _norm(sec.get("company_goal", ""))
        if named not in {_norm(g) for g in goals}:
            if len(goals) == 1:
                problems.append(f"Set company_goal to the company goal this serves, exactly: {goals[0]!r}.")
            else:
                problems.append(
                    "Set company_goal to the one company goal this serves most, exactly as written: "
                    + ", ".join(repr(g) for g in goals)
                    + "."
                )
    if key == "users" and from_idea and not sec.get("assumptions"):
        problems.append(
            "There's no MRD, so these users come from the idea: list each persona you inferred in assumptions "
            "(for example 'Lena, a shop owner, is assumed from the idea'), so the PM can confirm them."
        )
    if key == "users" and mrd:
        names = {_norm(p["name"]) for p in sec["personas"]}
        for p in mrd.get("personas", {}).get("personas", []):
            if _norm(p["name"]) not in names:
                problems.append(f"Add the MRD's persona {p['name']!r} ({p['role']}).")
    if key == "requirements":
        caps = {c["id"]: c["name"] for c in done.get("solution", {}).get("capabilities", [])}
        used = set()
        for r in sec["items"]:
            if caps and r["capability"] not in caps:
                problems.append(
                    f"{r['id']} names capability {r['capability']}, which isn't in the solution ({', '.join(caps)})."
                )
            used.add(r["capability"])
            for t in [r["text"], *r["acceptance"]]:
                if w := vague(t):
                    problems.append(f"{r['id']}: {w!r} isn't testable; say how much with a number: {t!r}")
        for cid, name in caps.items():
            if cid not in used:
                problems.append(f"Capability {cid} ({name}) has no requirement; add one.")
    if key == "nfr":
        for n in sec["items"]:
            if n["target"] and (w := vague(n["target"])):
                problems.append(f"{n['category']}: {w!r} isn't measurable; give a number.")
        # Markets the MRD planned an entry for carry into the PRD: localisation names each one.
        entry = [
            str(m.get("market", "")) for m in (mrd.get("market_entry") or {}).get("markets", []) if m.get("market")
        ]
        loc = next((n for n in sec["items"] if n["category"] == "localisation"), None)
        loc_text = " ".join([loc["requirement"], loc["target"], loc["not_applicable_why"]]).lower() if loc else ""
        for m in entry:
            if m.lower() not in loc_text:
                problems.append(f"localisation: cover the MRD's market {m!r} (languages, formats, payments there).")
        acc = next((n for n in sec["items"] if n["category"] == "accessibility"), None)
        if acc and acc["target"] and not re.search(r"\bAA\b|\bAAA\b|WCAG", acc["target"]):
            problems.append("accessibility: name the level, for example 'WCAG 2.2 AA'.")
    if key == "analytics":
        goals = [g["goal"] for g in done.get("goals", {}).get("goals", [])]
        measured = {_norm(e["measures_goal"]) for e in sec["events"]}
        for g in goals:
            if _norm(g) not in measured:
                problems.append(
                    f"Add an event that measures the goal {g!r} (measures_goal must be the goal's exact name)."
                )
    if key == "compliance":
        reg = mrd.get("regulation") or {}
        rules = {_norm(i["rule"]) for i in sec["items"]}
        for item in reg.get("items", []) if reg.get("relevant") else []:
            if not _mentions(item["rule"], rules):
                problems.append(f"Cover the MRD's rule {item['rule']!r}: what it requires of this product.")
        ids = {r["id"] for r in done.get("requirements", {}).get("items", [])}
        for i in sec["items"]:
            bad = [x for x in i["requirement_ids"] if ids and x not in ids]
            if bad:
                problems.append(f"{i['rule']}: {', '.join(bad)} aren't requirements.")
    return sec, problems


def missing_sections(done: dict) -> list[str]:
    return [s["title"] for s in load_prd_template()["sections"] if s["key"] not in done]


def assumptions(sections: dict) -> list[str]:
    return [a for s in sections.values() if isinstance(s, dict) for a in s.get("assumptions") or []]


# ---------- product readiness ----------


def readiness(sections: dict, mrd: dict, review: dict | None) -> dict:
    """Product readiness: can design start from this PRD? Code checks plus the reviewer's blocking questions.

    Verdict: ready (everything passes), proceed_with_gaps (only non-blocking gaps), gaps_first (blocking gaps)."""
    s = sections
    caps = {c["id"] for c in s.get("solution", {}).get("capabilities", [])}
    reqs = s.get("requirements", {}).get("items", [])
    goals = s.get("goals", {}).get("goals", [])
    events = {_norm(e["measures_goal"]) for e in s.get("analytics", {}).get("events", [])}
    personas = {_norm(p["name"]) for p in s.get("users", {}).get("personas", [])}
    mrd_personas = [p["name"] for p in mrd.get("personas", {}).get("personas", [])]
    rules = {_norm(i["rule"]) for i in s.get("compliance", {}).get("items", [])}
    reg = mrd.get("regulation") or {}
    mrd_rules = [i["rule"] for i in reg.get("items", [])] if reg.get("relevant") else []
    qs = (review or {}).get("questions") or []
    blocking = [q for q in qs if q.get("blocking")]

    def chk(id_: str, title: str, ok: bool, note: str, blocks: bool = True) -> dict:
        return {"id": id_, "title": title, "ok": ok, "note": note, "blocking": blocks}

    missing_p = [n for n in mrd_personas if _norm(n) not in personas]
    missing_r = [r for r in mrd_rules if not _mentions(r, rules)]
    no_req = sorted(caps - {r["capability"] for r in reqs})
    untested = [r["id"] for r in reqs if not r.get("acceptance")]
    vague_ids = sorted({r["id"] for r in reqs for t in [r["text"], *r.get("acceptance", [])] if vague(t)})
    unmeasured = [g["goal"] for g in goals if _norm(g["goal"]) not in events]
    no_owner = [q["question"] for q in s.get("risks_questions", {}).get("questions", []) if not q.get("owner")]
    checks = [
        chk(
            "sections", "Every section is written", not missing_sections(s), ", ".join(missing_sections(s)) or "All 14."
        ),
        chk(
            "evidence",
            "The problem has evidence",
            len(s.get("problem", {}).get("evidence", [])) >= 2,
            "At least 2 pieces.",
        ),
        chk(
            "goals",
            "Goals are measurable",
            bool(goals) and all(re.search(r"\d", g["target"]) for g in goals),
            f"{len(goals)} goals with numeric targets.",
        ),
        chk(
            "personas",
            "Every MRD persona is covered",
            not missing_p,
            ("Missing: " + ", ".join(missing_p)) if missing_p else f"{len(personas)} personas.",
        ),
        chk(
            "trace",
            "Every capability has a requirement",
            not no_req,
            ("No requirement for " + ", ".join(no_req))
            if no_req
            else f"{len(caps)} capabilities, {len(reqs)} requirements.",
        ),
        chk(
            "acceptance",
            "Every requirement has a priority and testable acceptance",
            not untested and not vague_ids,
            ("Vague: " + ", ".join(vague_ids))
            if vague_ids
            else ("Missing: " + ", ".join(untested) if untested else "All of them."),
        ),
        chk(
            "journey",
            "The journey covers edge cases",
            len(s.get("journey", {}).get("edge_cases", [])) >= 2,
            f"{len(s.get('journey', {}).get('edge_cases', []))} edge cases.",
        ),
        chk(
            "analytics",
            "Every goal has an analytics event",
            not unmeasured,
            ("Not measured: " + ", ".join(unmeasured)) if unmeasured else "All goals.",
            blocks=False,
        ),
        chk(
            "compliance",
            "Every MRD rule is covered",
            not missing_r,
            ("Missing: " + ", ".join(missing_r)) if missing_r else f"{len(rules)} rules.",
        ),
        chk(
            "owners",
            "Open questions have an owner",
            not no_owner,
            "All have one." if not no_owner else "Some don't.",
            False,
        ),
        chk(
            "review",
            "No blocking review questions",
            not blocking,
            f"{len(blocking)} blocking question{'s' if len(blocking) != 1 else ''}." if blocking else "None.",
        ),
    ]
    passed = sum(c["ok"] for c in checks)
    score = round(100 * passed / len(checks))
    if passed == len(checks):
        verdict = "ready"
    elif any(not c["ok"] and c["blocking"] for c in checks):
        verdict = "gaps_first"
    else:
        verdict = "proceed_with_gaps"
    return {"verdict": verdict, "score": score, "checks": checks, "assumptions": len(assumptions(s))}


# ---------- the PRD as text, for agents and people downstream ----------


def _table(head: list[str], rows: list[list[str]]) -> str:
    esc = [[str(c).replace("|", "\\|").replace("\n", " ") for c in r] for r in rows]
    return "\n".join(
        ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)] + ["| " + " | ".join(r) + " |" for r in esc]
    )


def render_markdown(title: str, s: dict) -> str:
    """The PRD as Markdown, built from its sections: what the Design stage and people read."""
    out = [f"# PRD: {title}", "", s.get("summary", {}).get("text", ""), ""]
    if p := s.get("problem"):
        out += ["## Problem", p["statement"], "", f"**Who:** {p['who']}", ""]
        out += [f"- {e['text']}" + (f" ({', '.join(e['sources'])})" if e.get("sources") else "") for e in p["evidence"]]
        out += ["", f"**Cost today:** {p['cost_today']}", ""]
    if v := s.get("solution"):
        out += ["## Proposed solution", v["idea"], "", "**Value:**"] + [f"- {x}" for x in v["value_proposition"]]
        out += ["", "**Capabilities:**"] + [f"- {c['id']} {c['name']}: {c['description']}" for c in v["capabilities"]]
        out += ["", "**Alternatives considered:**"] + [f"- {a['option']}: {a['why_not']}" for a in v["alternatives"]]
        out += [""]
    if g := s.get("goals"):
        out += ["## Initiative and goals", f"**Initiative:** {g['initiative']}", ""]
        if g.get("company_goal"):
            out += [f"**Company goal:** {g['company_goal']}", ""]
        out += [
            _table(
                ["Goal", "Metric", "Baseline", "Target", "By"],
                [[x["goal"], x["metric"], x["baseline"], x["target"], x["by"]] for x in g["goals"]],
            ),
            "",
        ]
    if u := s.get("users"):
        out += ["## Users and roles"]
        out += [
            f"- **{p['name']}**, {p['role']}{' (primary)' if p['primary'] else ''}: {p['needs']}" for p in u["personas"]
        ]
        out += [
            "",
            _table(
                ["Role", "Can", "Can't"],
                [[r["role"], ", ".join(r["can"]), ", ".join(r["cannot"]) or "-"] for r in u["roles"]],
            ),
            "",
        ]
    if n := s.get("non_goals"):
        out += ["## Non-goals"] + [f"- {x['text']}: {x['why']}" for x in n["items"]] + [""]
    if j := s.get("journey"):
        out += ["## User journey", f"**Starts at:** {j['entry_point']}", ""]
        out += [
            f"{i}. {st['actor']} {st['action'][0].lower() + st['action'][1:]} → {st['response']}"
            for i, st in enumerate(j["steps"], 1)
        ]
        out += ["", f"**Outcome:** {j['outcome']}", "", "**Edge cases:**"] + [
            f"- {e['case']}: {e['behaviour']}" for e in j["edge_cases"]
        ]
        out += [""]
    if r := s.get("requirements"):
        out += ["## Requirements"]
        for x in r["items"]:
            out += [f"- **{x['id']}** ({x['priority']}, {x['capability']}) {x['text']}"] + [
                f"  - Acceptance: {a}" for a in x["acceptance"]
            ]
        out += [""]
    if i := s.get("information"):
        out += [
            "## Information involved",
            _table(
                ["Information", "What", "From", "Sensitive", "Kept"],
                [
                    [x["name"], x["description"], x["source"], "yes" if x["sensitive"] else "no", x["retention"]]
                    for x in i["items"]
                ],
            ),
            "",
        ]
    if f := s.get("nfr"):
        out += [
            "## Non-functional requirements",
            _table(
                ["Category", "Requirement", "Target"],
                [
                    [
                        x["category"],
                        x["requirement"] or "-",
                        x["target"] or f"Not applicable: {x['not_applicable_why']}",
                    ]
                    for x in f["items"]
                ],
            ),
            "",
        ]
    if d := s.get("integrations"):
        out += [
            "## Integrations and dependencies",
            _table(
                ["Depends on", "Kind", "Provides", "Status"],
                [[x["name"], x["kind"], x["provides"], x["status"]] for x in d["items"]],
            ),
        ]
        out += ["", "**Services touched:** " + ", ".join(d["services_touched"]), ""]
    if a := s.get("analytics"):
        out += [
            "## Analytics",
            _table(
                ["Event", "When", "Details", "Measures"],
                [[x["name"], x["when"], ", ".join(x["properties"]) or "-", x["measures_goal"]] for x in a["events"]],
            ),
            "",
        ]
    if c := s.get("compliance"):
        out += ["## Compliance"]
        out += (
            [
                f"- **{x['rule']}**: {x['requirement']}"
                + (f" ({', '.join(x['requirement_ids'])})" if x["requirement_ids"] else "")
                for x in c["items"]
            ]
            if c["relevant"]
            else [c["not_relevant_why"]]
        )
        out += [""]
    if q := s.get("risks_questions"):
        out += [
            "## Risks",
            _table(
                ["Risk", "Likelihood", "Impact", "Mitigation"],
                [[x["risk"], x["likelihood"], x["impact"], x["mitigation"]] for x in q["risks"]],
            ),
        ]
        out += (
            ["", "## Open questions"]
            + [f"- {x['question']} ({x['owner']}, by {x['needed_by']})" for x in q["questions"]]
            + [""]
        )
    if a := assumptions(s):
        out += ["## Assumptions"] + [f"- {x}" for x in a] + [""]
    return "\n".join(out).strip() + "\n"


def prd_markdown(stage_output: dict | None) -> str:
    """The PRD text from a PRD stage's output: rebuilt from its sections when it has them (so a person's edits count),
    else its Markdown."""
    o = stage_output if isinstance(stage_output, dict) else {}
    secs = o.get("sections")
    if isinstance(secs, dict) and secs:
        return render_markdown(str(o.get("title") or "Untitled"), secs)
    return str(o.get("prd") or "")
