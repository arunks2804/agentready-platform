"""The readiness check that runs before every agent.

Each agent spec lists what it needs in `requires:`. Before the agent runs, every item is checked:
script checks first (cheap, deterministic), then semantic checks judged by a model. The result is a report:
ready, or blocked with the items that are missing, who owns each one, and how it can be resolved.

People resolve a blocked item by answering it, or by accepting the risk with a reason. Answers are passed
on to the agent, so it works from what the person said instead of guessing.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass, field

from ..gateway import BudgetReached, GatewayClient, GatewayError
from ..prd_sections import mrd_of, prd_markdown
from ..runner import AgentOutputError, run_json_agent
from ..schemas import Judgement
from ..specs import Spec, SpecError, load_spec

MAX_CONTENT = 30_000


@dataclass
class Item:
    id: str
    kind: str
    title: str
    status: str  # pass | fail | warn | resolved | accepted
    blocking: bool
    owner_role: str
    evidence: str = ""
    question: str = ""
    resolutions: list[str] = field(default_factory=list)
    answer: str = ""


@dataclass
class Report:
    ready: bool
    items: list[Item]
    summary: str
    owner_role: str
    cost_usd: float = 0.0

    def to_dict(self) -> dict:
        return {
            "ready": self.ready,
            "items": [asdict(i) for i in self.items],
            "summary": self.summary,
            "owner_role": self.owner_role,
            "cost_usd": round(self.cost_usd, 8),
        }


@dataclass
class Context:
    run_id: str
    stage: int
    agent: str
    inputs: dict
    resolutions: list[dict]
    gateway: GatewayClient
    probes: dict[str, Callable[[], Awaitable[bool]]] = field(default_factory=dict)

    def stage_output(self, n: int) -> dict | None:
        stages = self.inputs.get("stages") or {}
        out = stages.get(str(n), stages.get(n))
        return out if isinstance(out, dict) else None

    def prd_text(self) -> str:
        """The PRD the run works from: the reviewed PRD, the drafted PRD, or the one the PM supplied."""
        reviewed = self.stage_output(1)
        if reviewed and (text := prd_markdown(reviewed)):
            return text
        mrd = self.stage_output(0)
        if mrd and isinstance(mrd.get("prd_draft"), str) and mrd["prd_draft"].strip():
            return mrd["prd_draft"]
        return str(self.inputs.get("prd") or "")

    def content(self, on: str) -> str:
        if on == "brief":
            return str(self.inputs.get("brief") or "")
        if on == "prd":
            return self.prd_text()
        if on.startswith("stage:"):
            out = self.stage_output(int(on.split(":", 1)[1]))
            return json.dumps(out, indent=1)[:MAX_CONTENT] if out else ""
        return ""

    def notes(self) -> str:
        """Everything people have told the pipeline while resolving earlier blocks for this stage."""
        lines = []
        for r in self.resolutions:
            user = r.get("user", "someone")
            if r.get("text"):
                lines.append(f"- {user}: {r['text']}")
            for a in _list(r.get("answers")):
                if isinstance(a, dict) and a.get("answer"):
                    lines.append(f"- {user} ({a.get('item_id') or a.get('question', '')}): {a['answer']}")
        return "\n".join(lines)

    def answered(self, item_id: str) -> str:
        for r in self.resolutions:
            for a in _list(r.get("answers")):
                if isinstance(a, dict) and a.get("item_id") == item_id and str(a.get("answer", "")).strip():
                    return str(a["answer"])
        return ""

    def accepted(self, item_id: str) -> str:
        for r in self.resolutions:
            for a in _list(r.get("accepted_risks")):
                if isinstance(a, dict) and a.get("item_id") == item_id and str(a.get("reason", "")).strip():
                    return str(a["reason"])
        return ""


def _list(v) -> list:
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            return []
    return v if isinstance(v, list) else []


Check = Callable[[Context, dict], Awaitable[tuple[bool, str]]]
CHECKS: dict[str, Check] = {}


def check(id_: str):
    def deco(fn: Check) -> Check:
        CHECKS[id_] = fn
        return fn

    return deco


@check("brief.present")
async def _brief_present(ctx: Context, _req: dict) -> tuple[bool, str]:
    b = str(ctx.inputs.get("brief") or "").strip()
    return len(b) >= 10, f"Brief is {len(b)} characters." if b else "No brief was given."


@check("prd.present")
async def _prd_present(ctx: Context, _req: dict) -> tuple[bool, str]:
    p = ctx.prd_text().strip()
    if not p and ctx.stage == 1 and mrd_of(ctx.stage_output(0)):
        return True, "The PRD will be written from the MRD."
    if (
        not p
        and ctx.stage == 1
        and ctx.inputs.get("start_from") == "brief"
        and str(ctx.inputs.get("brief") or "").strip()
    ):
        return True, "The PRD will be written straight from the idea."
    return bool(
        p
    ), f"PRD has {len(p.split())} words." if p else "There is no PRD: none was supplied and none was drafted."


@check("prd.length")
async def _prd_length(ctx: Context, _req: dict) -> tuple[bool, str]:
    words = len(ctx.prd_text().split())
    if words > 2000:
        return (
            False,
            f"The PRD is {words} words. Agents work best from a short PRD (about one page, under 1,000 words).",
        )
    return True, f"{words} words."


@check("prd.sections")
async def _prd_sections(ctx: Context, _req: dict) -> tuple[bool, str]:
    text = ctx.prd_text().lower()
    needed = ["problem", "users", "goals", "requirements"]
    missing = [s for s in needed if f"# {s}" not in text and f"## {s}" not in text and f"**{s}" not in text]
    if missing:
        return False, "Missing sections: " + ", ".join(missing) + "."
    return True, "Problem, Users, Goals and Requirements are present."


@check("prd.no_blocking_questions")
async def _prd_no_blocking(ctx: Context, _req: dict) -> tuple[bool, str]:
    out = ctx.stage_output(1) or {}
    review = out.get("review") or {}
    open_qs = [q for q in review.get("questions", []) if q.get("blocking")]
    if open_qs:
        return False, f"{len(open_qs)} blocking question(s) from the PRD review are unanswered: " + "; ".join(
            q.get("question", "") for q in open_qs[:3]
        )
    return True, "No blocking questions remain."


@check("gateway.models")
async def _gateway_models(ctx: Context, _req: dict) -> tuple[bool, str]:
    probe = ctx.probes.get("gateway")
    ok = await probe() if probe else True
    return ok, "A model provider is available." if ok else "No model provider is configured or reachable."


@check("web.search")
async def _web_search(ctx: Context, _req: dict) -> tuple[bool, str]:
    probe = ctx.probes.get("web")
    ok = await probe() if probe else False
    return ok, "Web research is available." if ok else "Web research is unavailable; the MRD will have no web sources."


def _artifact_check(n: int) -> Check:
    async def fn(ctx: Context, _req: dict) -> tuple[bool, str]:
        return (ctx.stage_output(n) is not None), (
            f"Stage {n} has an approved output." if ctx.stage_output(n) else f"Stage {n} has no approved output yet."
        )

    return fn


async def _semantic(ctx: Context, req: dict, judge: Spec) -> tuple[bool, str, str, float]:
    """Ask a model whether the input is good enough for the agent. Returns ok, evidence, question, cost."""
    content = ctx.content(req["on"])
    if not content.strip():
        return False, f"There is no {req['on']} to check.", req["check"], 0.0
    notes = ctx.notes()
    user = (
        f"<check>{req['check']}</check>\n"
        f'<content name="{req["on"]}">\n{content[:MAX_CONTENT].replace("</content>", "&lt;/content&gt;")}\n</content>'
    )
    if notes:
        user += f"\n<notes>\nPeople added this information:\n{notes[:5000]}\n</notes>"
    res = await run_json_agent(judge, Judgement, user, gateway=ctx.gateway, run_id=ctx.run_id)
    j = res.output
    return bool(j["ok"]), j.get("evidence", ""), j.get("question", ""), res.cost_usd


async def preflight(spec: Spec, ctx: Context) -> Report:
    items: list[Item] = []
    cost = 0.0
    judge: Spec | None = None
    # Script checks first, so a missing artifact blocks before any model is called.
    ordered = sorted(spec.requires, key=lambda r: r["kind"] == "semantic")
    for req in ordered:
        item = Item(
            id=req["id"],
            kind=req["kind"],
            title=req["title"],
            status="pass",
            blocking=req["blocking"],
            owner_role=req["owner"],
            resolutions=req["resolutions"],
        )
        if reason := ctx.accepted(req["id"]):
            item.status, item.evidence = "accepted", f"Risk accepted: {reason}"
            items.append(item)
            continue
        if answer := ctx.answered(req["id"]):
            item.status, item.evidence, item.answer = "resolved", "Answered by a person.", answer
            items.append(item)
            continue
        try:
            if req["kind"] == "semantic":
                if any(i.status == "fail" and i.blocking for i in items):
                    item.status, item.evidence = "warn", "Not checked: an earlier blocking item failed."
                    item.blocking = False
                    items.append(item)
                    continue
                judge = judge or load_spec("readiness-judge")
                ok, evidence, question, c = await _semantic(ctx, req, judge)
                cost += c
                item.evidence, item.question = evidence, question if not ok else ""
            else:
                fn = CHECKS.get(req["id"])
                if fn is None and req["id"].startswith("stage.") and req["id"].endswith(".approved"):
                    fn = _artifact_check(int(req["id"].split(".")[1]))
                if fn is None:
                    raise SpecError(f"no readiness check named {req['id']}")
                ok, item.evidence = await fn(ctx, req)
        except BudgetReached:
            raise  # a spending limit stops the stage; it isn't a gap in the inputs
        except (GatewayError, AgentOutputError) as e:
            ok, item.evidence = False, f"Could not check: {e}"
        if not ok:
            item.status = "fail" if item.blocking else "warn"
            if not item.question:
                item.question = item.title
        items.append(item)

    blockers = [i for i in items if i.status == "fail" and i.blocking]
    owner = blockers[0].owner_role if blockers else ""
    if blockers:
        summary = f"{len(blockers)} blocking: " + "; ".join(i.title for i in blockers[:3])
    else:
        warns = [i for i in items if i.status == "warn"]
        summary = f"Ready ({len(warns)} warning{'s' if len(warns) != 1 else ''})" if warns else "Ready"
    return Report(ready=not blockers, items=items, summary=summary, owner_role=owner, cost_usd=cost)
