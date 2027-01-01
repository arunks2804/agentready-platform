"""The design pack and the design document, put together in code from the design steps (no model call)."""

# ruff: noqa: E501  (the document is long Markdown lines, built from f-strings)

from __future__ import annotations

from .design_checks import HEURISTICS, contrast, measure_screen, norm, review_score


def trace(reqs: list[dict], plan: dict, handoff: dict | None) -> list[dict]:
    """Requirement → screens → journeys (whose flow passes those screens) → usability test tasks."""
    flows = plan.get("flows") or []
    tests = (handoff or {}).get("test_plan") or []
    titles = {s["id"]: s["title"] for s in plan["screens"]}
    rows = []
    for r in reqs:
        screens = [s["id"] for s in plan["screens"] if r["id"] in s["covers"]]
        journeys = [f["task"] for f in flows if any(st["screen"] in screens for st in f["steps"])]
        tasks = {norm(j) for j in journeys}
        rows.append(
            {
                "id": r["id"],
                "priority": r.get("priority", ""),
                "text": r.get("text", ""),
                "screens": [titles[s] for s in screens],
                "journeys": journeys,
                "tests": [t["task"] for t in tests if norm(t["task"]) in tasks],
            }
        )
    return rows


def build_pack(
    *,
    plan: dict,
    screens: dict[str, tuple[str, dict | None]],
    look: dict,
    reqs: list[dict],
    understand: dict | None,
    define: dict | None,
    review: dict | None,
    handoff: dict | None,
    targets: dict,
    quick: bool,
) -> dict:
    """Everything the Design page shows besides the prototype."""
    cards = []
    for s in plan["screens"]:
        code, notes = screens.get(s["id"], ("", None))
        cards.append({"id": s["id"], "title": s["title"], "job": s["job"], "notes": notes,
                      "checks": measure_screen(code, s, targets)})  # fmt: skip
    rev = dict(review) if review else None
    if rev:
        rev["score"] = review_score(rev)
    return {
        "quick": quick,
        "understand": understand,
        "define": define,
        "structure": {
            "nav": [s["title"] for s in plan["screens"] if s.get("nav", True)],
            "screens": [
                {"id": s["id"], "title": s["title"], "job": s["job"], "nav": s.get("nav", True), "covers": s["covers"]}
                for s in plan["screens"]
            ],  # fmt: skip
            "objects": plan.get("objects") or [],
            "flows": plan.get("flows") or [],
            "interactions": plan.get("interactions") or [],
        },
        "screens": cards,
        "contrast": contrast(look.get("brand") or {}) if look else [],
        "targets": targets,
        "review": rev,
        "handoff": handoff,
        "trace": trace(reqs, plan, handoff),
    }


def _bullets(items) -> str:
    return "\n".join(f"- {x}" for x in items) or "- None"


def _cell(text: str) -> str:
    """A Markdown table cell: pipes escaped and on one line, so text from the PRD can't break the table."""
    return " ".join(str(text).replace("|", "\\|").split()) or "—"


def document(title: str, plan: dict, pack: dict) -> str:
    """The whole design as one Markdown document, to read on the page or download."""
    out = [f"# Design: {title}", ""]
    if pack["quick"]:
        out += [
            "_Quick design (a change run): research and personas are carried over from the last version; hand-off was skipped._",
            "",
        ]
    if u := pack.get("understand"):
        out += [
            "## 1. Understand",
            "",
            "**Jobs to be done**",
            _bullets(f"{j['job']} _({j['source']})_" for j in u["jobs"]),
        ]
        c = u["context"]
        out += ["", f"**Context of use** _({c['source']})_: {', '.join(c['devices'])}; {', '.join(c['places'])}; "
                f"{c['frequency']}; {c['expertise']}."]  # fmt: skip
        if u.get("comparables"):
            out += ["", "**Comparables**", _bullets(f"{x['name']}: {x['learn']}" for x in u["comparables"])]
        out += [
            "",
            "**Assumptions and risks**",
            _bullets(f"{a['text']} ({a['risk']} risk, {a['source']})" for a in u["assumptions"]),
        ]
        out += [
            "",
            "**UX success measures**",
            _bullets(f"{m['name']}: {m['target']} ({m['how']})" for m in u["measures"]),
            "",
        ]
    if d := pack.get("define"):
        out += ["## 2. Define", "", f"**Problem:** {d['problem']}", "", "**Personas**"]
        for p in d["personas"]:
            acc = f" Accessibility: {', '.join(p['accessibility'])}." if p.get("accessibility") else ""
            out.append(f"- **{p['name']}**, {p['role']} _({p['source']})_: goals {', '.join(p['goals'])}; pains "
                       f"{', '.join(p['pains'])}; {p['device']}, {p['situation']}.{acc}")  # fmt: skip
        out += ["", "**Top tasks (Pareto):** " + "; ".join(d["top_tasks"]), "", "**Journeys**"]
        for j in d["journeys"]:
            out.append(f"- **{j['task']}** ({j['persona']}): {j['entry']} → " + " → ".join(s["step"] for s in j["steps"])
                       + f" → {j['success']}. If it goes wrong: " + "; ".join(f"{f['what']} ({f['recovery']})" for f in j["failures"]))  # fmt: skip
        out += ["", "**Principles**", _bullets(f"{p['rule']}: {p['why']}" for p in d["principles"])]
        out += ["", "**Concepts**", _bullets(f"{c['name']}: {c['idea']}" for c in d["concepts"]),
                f"Chosen: **{d['chosen']}**, because {d['why_chosen']}", ""]  # fmt: skip
    st = pack["structure"]
    out += ["## 3. Structure", "", "**Navigation:** " + ", ".join(st["nav"]), "", "**Screens**",
            _bullets(f"{s['title']}: {s['job']} (covers {', '.join(s['covers']) or 'none'})" for s in st["screens"])]  # fmt: skip
    if st["objects"]:
        out += ["", "**Objects**", _bullets(f"{o['name']}: {', '.join(o['fields'])}" + (f"; states {' → '.join(o['states'])}" if o["states"] else "") for o in st["objects"])]  # fmt: skip
    if st["flows"]:
        out += ["", "**Flows**", _bullets(f"{f['task']}: " + " → ".join(f"{x['step']} [{x['screen']}]" for x in f["steps"]) for f in st["flows"])]  # fmt: skip
    if st["interactions"]:
        out += [
            "",
            "**Interactions**",
            _bullets(f"{i['pattern']} on {i['screen']}: {i['how']}" for i in st["interactions"]),
        ]
    if plan.get("doc"):
        out += ["", "**Approach**", "", plan["doc"].replace("\n# ", "\n### ").lstrip("# ")]
    out += ["", "## 4. Screens and design notes", ""]
    for c in pack["screens"]:
        out += [f"### {c['title']}", f"_{c['job']}_", ""]
        n = c.get("notes") or {}
        if n:
            out.append(f"Purpose: {n.get('purpose', '')}" + (f" · For: {n['persona']}" if n.get("persona") else ""))
            for r in n.get("rules") or []:
                out.append(f"- **{r['rule']}** {'✓' if r['applied'] else '— n/a'}: {r['how']}")
            if n.get("tradeoffs"):
                out.append("Trade-offs: " + "; ".join(n["tradeoffs"]))
        out.append(
            "Measured: " + "; ".join(f"{x['check']} {'✓' if x['ok'] else '✗'} ({x['detail']})" for x in c["checks"])
        )
        out.append("")
    if pack["contrast"]:
        out += [
            "**Contrast (WCAG)**",
            _bullets(f"{x['check']}: {x['detail']} {'✓' if x['ok'] else '✗'}" for x in pack["contrast"]),
            "",
        ]
    if r := pack.get("review"):
        out += [f"## 5. Review (score {r['score']}/100)", "", r["summary"], "", "**Nielsen's heuristics**"]
        names = dict(enumerate(HEURISTICS, 1))
        out += [
            f"- {names.get(h['id'], h['name'])}: {h['score']}/5 {h['note']}"
            for h in sorted(r["heuristics"], key=lambda h: h["id"])
        ]
        if r.get("walkthroughs"):
            out += ["", "**Journey walkthroughs**", _bullets(f"{w['task']}: {'passes' if w['passes'] else 'breaks at ' + w['breaks_at']}" for w in r["walkthroughs"])]  # fmt: skip
        if r.get("issues"):
            out += ["", "**Issues**", _bullets(f"[{i['severity']}] {i['screen']}, {i['rule']}: {i['problem']} Fix: {i['fix']}" for i in r["issues"])]  # fmt: skip
        out.append("")
    if h := pack.get("handoff"):
        out += ["## 6. Hand off", "", "**Decisions**", _bullets(f"{d['decision']}: chose {d['chosen']} over {', '.join(o for o in d['options'] if o != d['chosen'])}, because {d['why']}" for d in h["decisions"])]  # fmt: skip
        out += ["", "**Developer notes**", _bullets(h["dev_notes"])]
        if h.get("components"):
            out += [
                "",
                "**Components**",
                _bullets(f"{c['component']}: {c['where']} {c['note']}".strip() for c in h["components"]),
            ]
        if h.get("ds_gaps"):
            out += ["", "**Design system gaps**", _bullets(f"{g['need']}: {g['why']}" for g in h["ds_gaps"])]
        out += [
            "",
            "**Usability test plan**",
            _bullets(f"{t['task']} ({t['persona']}): {t['success']} [{t['measure']}]" for t in h["test_plan"]),
        ]
        out += [
            "",
            "**Analytics events**",
            _bullets(f"`{e['event']}` when {e['when']} → {e['measure']}" for e in h["analytics"]),
            "",
        ]
    if pack.get("fast_path"):
        out += ["## Fast to the answer", "", "| Journey | Steps | Notes |", "|---|---|---|"]
        out += [
            f"| {_cell(f['task'])} | {f['steps']} | {_cell(' '.join(f['notes']) or 'OK')} |" for f in pack["fast_path"]
        ]
        out.append("")
    if pack.get("meets_nfrs"):
        out += ["## How the design meets the NFRs", "", _bullets(s["statement"] + (f" ({', '.join(s['screens'])})" if s.get("screens") else "") for s in pack["meets_nfrs"]), ""]  # fmt: skip
    if pack["trace"]:
        out += ["## Traceability", "", "| Requirement | Screens | Journeys | Tests |", "|---|---|---|---|"]
        out += [f"| {_cell(t['id'] + ' ' + t['priority'])} | {_cell(', '.join(t['screens']))} | {_cell(', '.join(t['journeys']))} | {_cell(', '.join(t['tests']))} |" for t in pack["trace"]]  # fmt: skip
    return "\n".join(out).strip() + "\n"
