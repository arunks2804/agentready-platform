"""Stage 1: review the PRD like a readiness check reviews a repository, then revise it from the PM's answers."""

from __future__ import annotations

import json

from ..runner import run_json_agent
from ..schemas import PRDDraft, PRDReview
from ..specs import load_spec
from . import Deps, StageInput, StageResult, data, product_block, requests_block

MAX_PRD_CHARS = 200_000


def source_prd(inp: StageInput) -> str:
    prev = inp.previous or {}
    if isinstance(prev.get("prd"), str) and prev["prd"].strip():
        return prev["prd"]
    mrd = (inp.inputs.get("stages") or {}).get("0")
    if isinstance(mrd, dict) and str(mrd.get("prd_draft", "")).strip():
        return mrd["prd_draft"]
    return str(inp.inputs.get("prd") or "")


def review_summary(review: dict) -> str:
    qs = review.get("questions", [])
    blocking = sum(1 for q in qs if q.get("blocking"))
    edits = len(review.get("suggested_edits", []))

    def n(k: int, w: str) -> str:
        return f"{k} {w}" if k == 1 else f"{k} {w}s"

    s = f"{n(len(qs), 'question')} ({blocking} blocking), {n(edits, 'suggested edit')}"
    if missing := review.get("missing_sections"):
        s += ", " + n(len(missing), "missing section")
    return s


async def run_prd(inp: StageInput, deps: Deps) -> StageResult:
    prd = source_prd(inp)[:MAX_PRD_CHARS]
    calls = []
    prev = inp.previous or {}
    answered = list(prev.get("answered") or [])
    req = requests_block(inp)

    # A revision: answers, change requests or a changed MRD. The PRD writer applies them first.
    if req and prd:
        for r in inp.requests:
            for a in r.get("answers") or []:
                if isinstance(a, dict) and a.get("answer"):
                    answered.append(
                        {"question": a.get("question", ""), "answer": a["answer"], "user": r.get("user", "")}
                    )
        writer = load_spec("prd-writer")
        body = data("prd", prd)
        if product := product_block(inp):
            body += "\n\n" + product
        if prev.get("review"):
            body += "\n\n" + data("previous_review", json.dumps(prev["review"])[:10000])
        mrd = (inp.inputs.get("stages") or {}).get("0")
        if isinstance(mrd, dict) and mrd.get("mrd"):
            body += "\n\n" + data("mrd", json.dumps(mrd["mrd"])[:10000])
        body += "\n\n" + req + "\n\nRevise the PRD: apply every answer and change request. Keep it short."
        rev = await run_json_agent(writer, PRDDraft, body, gateway=deps.gateway, run_id=inp.run_id)
        calls.append(rev)
        prd = rev.output["prd"]

    reviewer = load_spec("prd-reviewer")
    user = data("prd", prd)
    if product := product_block(inp):
        user += "\n\n" + product + "\nCheck the PRD fits this product: its users, and whether it's new or existing."
    if answered:
        user += "\n\n" + data("already_answered", json.dumps(answered)[:6000]) + "\nDon't ask these again."
    review = await run_json_agent(reviewer, PRDReview, user, gateway=deps.gateway, run_id=inp.run_id)
    calls.append(review)
    out = {"prd": prd, "review": review.output, "answered": answered, "words": len(prd.split())}
    return StageResult(out, review_summary(review.output), calls)
