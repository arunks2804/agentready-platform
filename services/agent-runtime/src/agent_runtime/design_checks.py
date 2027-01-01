"""Code checks for the design process (docs/plans/design-process.md): each phase's answer, what a screen's code
actually does (measured, not taken from its notes), and the theme's contrast. A failed check sends the step back."""

from __future__ import annotations

import itertools
import re

# The rules every screen's notes cover (skills/design-laws.md), in order.
RULES = [
    "pareto",
    "one-primary-action",
    "hierarchy",
    "every-state",
    "hick",
    "fitts",
    "miller",
    "jakob",
    "von-restorff",
    "tesler",
    "doherty",
    "peak-end",
    "accessibility",
    "responsive",
    "words",
    "localization",
    "trust",
]
HEURISTICS = [
    "Visibility of system status",
    "Match with the real world",
    "User control and freedom",
    "Consistency and standards",
    "Error prevention",
    "Recognition rather than recall",
    "Flexibility and efficiency",
    "Aesthetic and minimalist design",
    "Help users recover from errors",
    "Help and documentation",
]
MAX_NAV = 7
MAX_FIELDS = 7
MAX_SENT_BACK = 4


def norm(s: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", str(s).lower()).split())


def rule_id(s: str) -> str:
    return norm(s).replace(" ", "-").replace("vonrestorff", "von-restorff")


# ---------- phases ----------


def check_understand(u: dict) -> list[str]:
    problems = []
    if not any(m.get("target") for m in u.get("measures") or []):
        problems.append("Give each UX success measure a target.")
    if all(j.get("source") == "guess" for j in u.get("jobs") or []) and u.get("context", {}).get("source") == "guess":
        problems.append("Everything is marked a guess: base the jobs or the context on the PRD, brief or product.")
    return problems


def check_define(d: dict, reqs: list[dict]) -> list[str]:
    problems = []
    names = [norm(p["name"]) for p in d["personas"]]
    if len(set(names)) != len(names):
        problems.append("Persona names must be different.")
    tasks = {norm(t) for t in d["top_tasks"]}
    covered = set()
    for j in d["journeys"]:
        if norm(j["persona"]) not in names:
            problems.append(f"The journey '{j['task']}' is for '{j['persona']}', who isn't one of your personas.")
        if norm(j["task"]) not in tasks:
            problems.append(f"The journey '{j['task']}' isn't one of the top tasks: use the top task's exact words.")
        covered.add(norm(j["task"]))
    for t in d["top_tasks"]:
        if norm(t) not in covered:
            problems.append(f"The top task '{t}' has no journey.")
    if norm(d["chosen"]) not in {norm(c["name"]) for c in d["concepts"]}:
        problems.append("`chosen` must be the exact name of one of the concepts.")
    known = {r["id"] for r in reqs}
    given = {p["id"] for p in d.get("priorities") or []}
    if known:
        if bad := sorted(given - known):
            problems.append(f"Priorities name requirements that aren't in the PRD: {', '.join(bad[:5])}.")
        if missing := sorted(known - given):
            problems.append(f"Give every requirement a MoSCoW priority; missing: {', '.join(missing[:8])}.")
    return problems


def check_structure(plan: dict, define: dict | None) -> list[str]:
    """Journeys land on real screens, every screen is reachable, the navigation stays short."""
    problems = []
    ids = {s["id"] for s in plan["screens"]}
    nav = [s for s in plan["screens"] if s.get("nav", True)]
    if len(nav) > MAX_NAV:
        problems.append(f"{len(nav)} screens in the navigation: keep it to {MAX_NAV} or fewer (Hick).")
    reached = {s["id"] for s in nav}
    flows = plan.get("flows") or []
    for f in flows:
        for st in f["steps"]:
            if st["screen"] not in ids:
                problems.append(f"Flow '{f['task']}' step '{st['step']}' is on '{st['screen']}', which isn't a screen.")
            reached.add(st["screen"])
    if define:
        have = {norm(f["task"]) for f in flows}
        for j in define.get("journeys") or []:
            if norm(j["task"]) not in have:
                problems.append(f"The journey '{j['task']}' has no flow: map each of its steps to a screen.")
    for s in plan["screens"]:
        if s["id"] not in reached:
            problems.append(f"Nothing reaches the screen '{s['id']}': put it in the navigation or in a flow.")
    for i in plan.get("interactions") or []:
        if i["screen"] not in ids:
            problems.append(f"The {i['pattern']} interaction is on '{i['screen']}', which isn't a screen.")
    return problems


def check_review(r: dict, screens: set[str]) -> list[str]:
    problems = []
    if sorted(h["id"] for h in r["heuristics"]) != list(range(1, 11)):
        problems.append("Score each of Nielsen's 10 heuristics once, ids 1 to 10.")
    for i in r.get("issues") or []:
        if i["screen"] not in screens:
            problems.append(f"An issue names the screen '{i['screen']}', which isn't one of the screens.")
    return problems


def sent_back(r: dict, screens: list[str]) -> dict[str, list[str]]:
    """The screens the review's high issues send back, with the fixes: at most MAX_SENT_BACK, in screen order."""
    out: dict[str, list[str]] = {}
    for sid in screens:
        fixes = [
            f"Review ({i['rule']}): {i['problem']} Fix: {i['fix']}"
            for i in r.get("issues") or []
            if i["severity"] == "high" and i["screen"] == sid
        ]
        if fixes:
            out[f"screen.{sid}"] = fixes
        if len(out) >= MAX_SENT_BACK:
            break
    return out


def check_handoff(h: dict, define: dict | None, understand: dict | None) -> list[str]:
    problems = []
    if define:
        tasks = {norm(j["task"]) for j in define.get("journeys") or []}
        for t in h["test_plan"]:
            if norm(t["task"]) not in tasks:
                problems.append(f"The test task '{t['task']}' isn't a journey: use a journey's exact task.")
    if understand:
        measures = {norm(m["name"]) for m in understand.get("measures") or []}
        for e in h["analytics"]:
            if norm(e["measure"]) not in measures:
                problems.append(
                    f"The event '{e['event']}' measures '{e['measure']}', which isn't a UX success measure."
                )
    return problems


def review_score(r: dict) -> int:
    hs = r.get("heuristics") or []
    return round(sum(h["score"] for h in hs) / (5 * len(hs)) * 100) if hs else 0


# ---------- what a screen's code does ----------

# One class attribute, then a word check on it: a single pattern with two open spans backtracks badly on long classes.
_CLASS_ATTR = re.compile(r"class=[\"']([^\"']*)")


def _kit_primary(m: re.Match) -> bool:
    return bool(re.search(r"\bbtn\b", m.group(1)) and re.search(r"\bprimary\b", m.group(1)))


_UI_BUTTON_OPEN = "<${Button}"


def _ui_buttons(code: str) -> list[tuple[int, int, str]]:
    """Each <${Button} …> tag as (start, end, attributes). The tag ends at the first > outside ${…} and quotes, so
    `disabled=${n > 3}` or `onClick=${() => …}` stay inside it."""
    out: list[tuple[int, int, str]] = []
    i = code.find(_UI_BUTTON_OPEN)
    while i != -1:
        j, depth, quote = i + len(_UI_BUTTON_OPEN), 0, ""
        while j < len(code):
            ch = code[j]
            if quote:
                if ch == "\\":
                    j += 1
                elif ch == quote:
                    quote = ""
            elif ch in "\"'`":
                quote = ch
            elif code.startswith("${", j):
                depth += 1
                j += 1
            elif ch == "{" and depth:
                depth += 1
            elif ch == "}" and depth:
                depth -= 1
            elif ch == ">" and depth == 0:
                break
            j += 1
        if j >= len(code):
            break
        out.append((i, j + 1, code[i + len(_UI_BUTTON_OPEN) : j]))
        i = code.find(_UI_BUTTON_OPEN, j + 1)
    return out


def _main_button(attrs: str) -> bool:
    """A Button with no variant (or variant default) that isn't an icon button: the screen's main action."""
    top = re.sub(r"\$\{[^}]*\}", "", attrs)  # a variant inside an expression isn't this button's own
    v = re.search(r"\bvariant=[\"']?([a-z]+)", top)
    return (v is None or v.group(1) == "default") and not re.search(r"size=[\"']icon", top)


_FIELD = re.compile(
    r"<(input|select|textarea)\b(?![^>]*type=[\"'](hidden|submit|button|checkbox|radio)[\"'])"
    r"|<\$\{(Input|Textarea|Select|Combobox|RadioGroup|QuantityStepper|RangeSlider|OtpInput|TagInput)\}",
    re.I,
)
# A delete is a DELETE statement, or a button or action whose own text starts with Delete or Remove.
_DELETE = re.compile(
    r"\bDELETE\s+FROM\b|<(?:button|\$\{Button\})\b(?:=>|[^>])*>\s*(?:<[^>]+>\s*)*(?:Delete|Remove)\b(?!\s+(?:filter|tag|from\s+view))"
    r"|\b(?:delete|remove)\w*\s*:\s*(?:async\s*)?(?:\(|function)",
    re.I,
)
_ASKS = re.compile(r"\bconfirm\s*\(|\$\{(Dialog|AlertDialog|ActionSheet)\}|\bundo\b", re.I)
# A way back: a go(...) navigation, a back handler, or a link or button labelled Back / named "back".
_BACK = re.compile(
    r"\b(?:kit\.)?go\s*\(|onBack\s*=|history\.back|data-act=[\"']back|aria-label=[\"']Back"
    r"|<(?:a|button|\$\{Button\})\b(?:=>|[^>])*>\s*(?:<[^>]+>\s*)*(?:←\s*)?Back\b"
)
_SMALL = re.compile(
    r"\btext-xs\b|\btext-\[(?:[0-9]|1[0-3])px\]|font-size:\s*(?:[0-9]|1[0-3])px|class=[\"'][^\"']*\btiny\b"
    r"|fontSize\s*:\s*[\"']?(?:[0-9]|1[0-3])(?:px)?\b"
)


_EMPTY = re.compile(r"\$\{Empty\}|kit\.empty\(")


def unlabeled_inputs(code: str) -> int:
    """Visible inputs with no label, id or aria-label (the same rule the prototype lint uses)."""
    n = 0
    for m in re.finditer(r"<(input|select|textarea|\$\{(?:Input|Textarea|Select)\})([^>]*)>", code):
        attrs = m.group(2)
        if re.search(r"type=[\"']hidden", attrs) or re.search(r"\b(id|aria-label|aria-labelledby)=", attrs):
            continue
        before = code[max(0, m.start() - 160) : m.start()]
        if "<label" in before or "${Field}" in before:
            continue
        n += 1
    return n


def primary_buttons(code: str) -> int:
    n = sum(1 for m in _CLASS_ATTR.finditer(code) if _kit_primary(m))
    return n + sum(1 for _, _, attrs in _ui_buttons(code) if _main_button(attrs))


def one_primary(code: str) -> str:
    """Only the first main button stays main; later ones become outline (ui) or plain btn (kit), in code. Models
    often make every button main and can't be argued out of it; which button leads is kept as they wrote it. One
    count for both kinds, so a screen mixing them still ends with one."""
    seen = 0
    parts, last = [], 0
    for start, end, attrs in _ui_buttons(code):
        if _main_button(attrs):
            seen += 1
            if seen > 1:
                attrs = re.sub(r"\s*\bvariant=[\"']?default[\"']?", "", attrs)
                parts += [code[last:start], f'<${{Button}} variant="outline"{attrs}>']
                last = end
    code = "".join(parts) + code[last:]

    def fix_kit(m: re.Match) -> str:
        nonlocal seen
        if not _kit_primary(m):
            return m.group(0)
        seen += 1
        return m.group(0) if seen == 1 else re.sub(r"\s*\bprimary\b", "", m.group(0))

    return _CLASS_ATTR.sub(fix_kit, code)


def no_small_text(code: str) -> str:
    """When large text is needed, the small sizes become the normal size, in code. Models reach for the
    smallest size for captions and dates and keep doing it when told not to; the words stay as they wrote them."""
    code = re.sub(r"\btext-xs\b|\btext-\[(?:[0-9]|1[0-3])px\]", "text-base", code)
    code = re.sub(r"font-size:\s*(?:[0-9]|1[0-3])px", "font-size: 16px", code)
    code = re.sub(
        r"(fontSize\s*:\s*[\"']?)(?:[0-9]|1[0-3])(px)?\b", lambda m: m.group(1) + "16" + (m.group(2) or ""), code
    )
    return re.sub(
        r"(class=[\"'])([^\"']*)",
        lambda m: (
            m.group(1) + " ".join(w for w in m.group(2).split(" ") if w and w != "tiny")
            if re.search(r"\btiny\b", m.group(2))
            else m.group(0)
        ),
        code,
    )


def measure_screen(code: str, screen: dict, targets: dict) -> list[dict]:
    """Facts about one screen's code, each {check, ok, detail, severity}. High ones send the screen back."""
    out = []
    n = primary_buttons(code)
    out.append({"check": "One primary button", "ok": n <= 1, "detail": f"{n} primary button(s) in the code",
                "severity": "high"})  # fmt: skip
    fields = len(_FIELD.findall(code))
    out.append({"check": f"At most {MAX_FIELDS} fields at once", "ok": fields <= MAX_FIELDS,
                "detail": f"{fields} input field(s)", "severity": "medium"})  # fmt: skip
    if not screen.get("nav", True):
        back = bool(_BACK.search(code))
        out.append({"check": "A way back", "ok": back, "detail": "found" if back else "no back, cancel or go(...)",
                    "severity": "high"})  # fmt: skip
    if _DELETE.search(code):
        asks = bool(_ASKS.search(code))
        detail = "confirm/undo found" if asks else "deletes without asking"
        out.append({"check": "Deleting asks first or can be undone", "ok": asks, "detail": detail, "severity": "high"})
    if "db.all(" in code or ".map(" in code:
        empty = bool(_EMPTY.search(code))
        detail = "empty state found" if empty else "a list with no empty state"
        out.append({"check": "Lists have an empty state", "ok": empty, "detail": detail, "severity": "high"})
    if fields:
        bare = unlabeled_inputs(code)
        detail = f"{bare} input(s) without a label" if bare else "all labelled"
        out.append({"check": "Every input has a label", "ok": bare == 0, "detail": detail, "severity": "medium"})
    if targets.get("large_text"):
        small = bool(_SMALL.search(code))
        out.append({"check": "No small text (large text needed)", "ok": not small,
                    "detail": "small text classes used" if small else "none", "severity": "high"})  # fmt: skip
    return out


def check_notes(notes: dict | None, checks: list[dict]) -> list[str]:
    """Every rule is covered, and no note claims what the measured checks contradict."""
    if not notes:
        return ["Add the screen's design notes: purpose, persona, journey steps and every rule in design-laws."]
    got = {rule_id(r["rule"]): r for r in notes.get("rules") or []}
    problems = []
    if missing := [r for r in RULES if r not in got]:
        problems.append(f"Design notes miss these rules (say how each is applied, or why not): {', '.join(missing)}.")
    failed = {c["check"] for c in checks if not c["ok"]}
    if "One primary button" in failed and got.get("one-primary-action", {}).get("applied"):
        problems.append("The notes say one primary action, but the code has more than one primary button.")
    if "No small text (large text needed)" in failed and got.get("accessibility", {}).get("applied"):
        problems.append("The notes say accessible, but the screen uses small text and large text is needed.")
    if "Every input has a label" in failed and got.get("accessibility", {}).get("applied"):
        problems.append("The notes say accessible, but some inputs have no label.")
    if "Lists have an empty state" in failed and got.get("every-state", {}).get("applied"):
        problems.append("The notes say every state is designed, but a list has no empty state.")
    return problems


# ---------- contrast ----------


def _rgb(hexs: str) -> tuple[float, float, float] | None:
    h = str(hexs or "").strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if not re.fullmatch(r"[0-9a-fA-F]{6}", h):
        return None
    return tuple(int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))  # type: ignore[return-value]


def _lum(c: tuple[float, float, float]) -> float:
    def ch(v: float) -> float:
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (ch(v) for v in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a: str, b: str) -> float | None:
    ca, cb = _rgb(a), _rgb(b)
    if ca is None or cb is None:
        return None
    hi, lo = sorted((_lum(ca), _lum(cb)), reverse=True)
    return round((hi + 0.05) / (lo + 0.05), 2)


def contrast(brand: dict) -> list[dict]:
    """WCAG contrast of the theme's text and button colours, light and dark (only colours actually set)."""
    need = 7.0 if brand.get("contrast") == "AAA" else 4.5
    light = {"background": "#ffffff", "foreground": "#0f172a", **(brand.get("colours") or {})}
    pairs = [("Text on background", light["foreground"], light["background"])]
    if brand.get("primary"):
        pairs.append(("White text on the brand colour (buttons)", "#ffffff", brand["primary"]))
        pairs.append(("Brand colour on background (links)", brand["primary"], light["background"]))
    if light.get("muted"):
        pairs.append(("Text on muted background", light["foreground"], light["muted"]))
    dark = brand.get("dark") or {}
    if dark.get("background") and dark.get("foreground"):
        pairs.append(("Dark mode: text on background", dark["foreground"], dark["background"]))
    out = []
    for name, fg, bg in pairs:
        r = ratio(fg, bg)
        if r is not None:
            out.append({"check": name, "ok": r >= need, "detail": f"{r}:1 (needs {need}:1)", "severity": "high"})
    return out


def targets_of(look: dict, define: dict | None) -> dict:
    """What the checks aim for: large text when the brand or a persona needs it, bigger taps, the contrast level."""
    brand = look.get("brand") or {}
    needs = " ".join(a for p in (define or {}).get("personas") or [] for a in p.get("accessibility") or []).lower()
    large = brand.get("text_size") == "large" or any(
        w in needs for w in ("large text", "low vision", "over 40", "older")
    )
    return {
        "large_text": large,
        "tap_px": 48 if brand.get("tap") == "large" else 44,
        "contrast": brand.get("contrast") or "AA",
    }


# ---------- Lean: the Requirements' personas, journeys and NFRs (docs/plans/lean-flow.md) ----------

MAX_FAST_STEPS = 3
SENSITIVE = {"personal", "financial", "health"}
_GO_FIND = re.compile(r"search results|list of (documents|articles|links|results)|\bresults\b|\bdocuments\b", re.I)
_ANSWER = re.compile(r"\banswer\b|\bsummary\b|\bresult:|\btotal\b", re.I)
_SPINNER = re.compile(r"spinner|loading\s*(\.\.\.|…)|kit\.loading\(", re.I)
_STREAM = re.compile(r"stream|getReader|EventSource|partial|typing", re.I)


def _words(t: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", t.lower()) if len(w) > 2}


def align_given(d: dict, given: dict) -> dict:
    """Lean: the approved personas' names and journeys' jobs, put back in code where the model reworded them.

    Copying words exactly is code's job: each given persona takes the closest-named persona, and each given journey
    the same persona's journey (or any unclaimed one) whose task shares the most words with the job."""
    if not given:
        return d
    d = {
        **d,
        "personas": [dict(p) for p in d.get("personas") or []],
        "journeys": [dict(j) for j in d.get("journeys") or []],
    }
    names = {norm(p["name"]) for p in d["personas"]}
    for gp in given.get("personas") or []:
        if norm(gp["name"]) in names:
            continue
        first = norm(gp["name"]).split(" ")[0]
        for p in d["personas"]:
            n = norm(p["name"])
            if n not in {norm(x["name"]) for x in given.get("personas") or []} and (
                first in n.split(" ") or n in norm(gp["name"])
            ):
                p["name"] = gp["name"]
                names.add(norm(gp["name"]))
                break
        else:
            # Left out: carried over from the Requirements as the PM approved it (who, job, pain, device).
            if len(d["personas"]) < 4:
                d["personas"].append({
                    "name": gp["name"], "role": str(gp.get("who") or gp["name"])[:80],
                    "goals": [str(gp.get("job") or "Get the job done")[:200]],
                    "pains": [str(gp.get("pain") or "Not stated")[:200]], "device": str(gp.get("device") or "mobile"),
                    "situation": str(gp.get("who") or gp["name"])[:200], "accessibility": [], "source": "prd",
                })  # fmt: skip
                names.add(norm(gp["name"]))
    taken: set[int] = {
        i
        for i, j in enumerate(d["journeys"])
        for g in given.get("journeys") or []
        if norm(j["task"][:160]) == norm(g["job"][:160])
    }
    # Match the reworded ones as a whole, the assignment with the most words in common (at most 4 each way, so
    # trying every order is cheap), so one journey can't take another's closest match.
    todo = [
        g
        for g in given.get("journeys") or []
        if not any(norm(j["task"][:160]) == norm(g["job"][:160]) for j in d["journeys"])
    ]
    free = [i for i in range(len(d["journeys"])) if i not in taken]

    def score(g: dict, i: int) -> float:
        want, have = _words(g["job"]), _words(d["journeys"][i]["task"])
        s = len(want & have) / max(len(want | have), 1)
        s += 1.0 if norm(d["journeys"][i].get("persona", "")) == norm(g.get("persona", "")) else 0.0
        return s if s > 0.15 else 0.0

    best: tuple[float, tuple] = (0.0, ())
    for order in itertools.permutations(free + [None] * len(todo), len(todo)):
        total = sum(score(g, i) for g, i in zip(todo, order, strict=True) if i is not None)
        if total > best[0]:
            best = (total, order)
    for g, i in zip(todo, best[1], strict=False):
        if i is not None and score(g, i) > 0:
            d["journeys"][i]["task"] = g["job"][:160]
            d["journeys"][i]["persona"] = g.get("persona") or d["journeys"][i]["persona"]
    # The top tasks are the approved journeys' jobs, word for word.
    if jobs_in_order := [g["job"][:160] for g in given.get("journeys") or [] if g.get("job")]:
        d["top_tasks"] = jobs_in_order[:4]
        # The journeys are the approved ones: the model's detail where it wrote one, the Requirements' steps where
        # it didn't; a journey of its own (an example copied from its instructions, say) is dropped.
        mine = {norm(j["task"][:160]): j for j in d["journeys"]}
        d["journeys"] = [mine.get(norm(g["job"][:160])) or _from_requirements(g) for g in given["journeys"][:4]]
    if given.get("personas"):
        keep = {norm(g["name"]) for g in given["personas"]}
        d["personas"] = [p for p in d["personas"] if norm(p["name"]) in keep] or d["personas"]
    return d


def _from_requirements(g: dict) -> dict:
    """A journey the model left out, as the PM approved it in the Requirements."""
    steps = [str(s)[:160] for s in g.get("steps") or [] if len(str(s)) >= 3][:8]
    while len(steps) < 2:
        steps.append(g["job"][:160])
    return {
        "task": g["job"][:160],
        "persona": g.get("persona") or "",
        "entry": "Opens the app",
        "steps": [{"step": s, "feeling": "", "pain": ""} for s in steps],
        "success": g["job"][:200],
        "failures": [{"what": "The connection drops part way", "recovery": "What they entered is kept; try again"}],
    }


_MOSCOW = {"P1": "must", "P2": "should", "P3": "could", "P4": "wont"}


def fill_define(d: dict, reqs: list[dict], lean: bool) -> dict:
    """What Define can have filled in code rather than asked again: `chosen` as the exact name of the concept it
    names, and (lean) a MoSCoW priority for every requirement the model left out, from the approved priority."""
    d = {**d}
    names = {norm(c["name"]): c["name"] for c in d.get("concepts") or []}
    if norm(d.get("chosen", "")) not in names:
        hit = [n for k, n in names.items() if k in norm(d.get("chosen", "")) or norm(d.get("chosen", "")) in k]
        if len(hit) == 1:
            d["chosen"] = hit[0]
    if lean and reqs:
        known = {r["id"] for r in reqs}
        pri = [p for p in d.get("priorities") or [] if p.get("id") in known]
        have = {p["id"] for p in pri}
        pri += [
            {"id": r["id"], "moscow": _MOSCOW.get(r.get("priority", ""), "could")} for r in reqs if r["id"] not in have
        ]
        d["priorities"] = pri
    return d


def check_define_given(d: dict, given: dict) -> list[str]:
    """Lean: Define keeps the Requirements' personas and journeys as they are, and adds the concept and principles."""
    problems = []
    names = {norm(p["name"]) for p in d["personas"]}
    for p in given.get("personas") or []:
        if norm(p["name"]) not in names:
            problems.append(f"Keep the persona '{p['name']}' from the Requirements, with the same name.")
    tasks = {norm(j["task"]) for j in d["journeys"]}
    for j in given.get("journeys") or []:
        if norm(j["job"]) not in tasks:
            problems.append(
                f"Keep the journey '{j['job']}' from the Requirements: use its job as the task, word for word."
            )
    return problems


def _flow_for(plan: dict, job: str) -> dict | None:
    return next((f for f in plan.get("flows") or [] if norm(f["task"]) == norm(job)), None)


def journey_steps_ok(plan: dict, journeys: list[dict]) -> list[str]:
    """Each key journey gets to the job in at most 3 steps, or in no more steps than the Requirements gave it."""
    problems = []
    for j in journeys:
        f = _flow_for(plan, j["job"])
        if f is None:
            continue
        most = max(MAX_FAST_STEPS, len(j.get("steps") or []))
        if len(f["steps"]) > most:
            problems.append(
                f"The journey '{j['job']}' takes {len(f['steps'])} steps: get it to the job in {most} or fewer "
                "(put the answer or the main action on the first screen)."
            )
    return problems


def fast_path(plan: dict, journeys: list[dict], codes: dict[str, str], nfr: dict) -> list[dict]:
    """Per key journey, worked out in code from the flows and the screens: steps to the job, and what slows it."""
    rows = []
    for j in journeys:
        f = _flow_for(plan, j["job"])
        steps = len(f["steps"]) if f else 0
        notes = []
        if not f:
            notes.append("No flow maps this journey to screens.")
        elif steps > max(MAX_FAST_STEPS, len(j.get("steps") or [])):
            notes.append(f"{steps} steps to the job: too many.")
        first = f["steps"][0]["screen"] if f else ""
        code = codes.get(first, "")
        if j.get("answer") and code and _GO_FIND.search(code) and not _ANSWER.search(code):
            notes.append("The first screen lists things to go and find instead of giving the answer.")
        if nfr.get("answer_seconds") and f:
            for st in f["steps"]:
                c = codes.get(st["screen"], "")
                if _SPINNER.search(c) and not _STREAM.search(c):
                    notes.append(
                        f"'{st['screen']}' shows a spinner while waiting: stream the answer in as it comes "
                        f"(the NFR is {nfr['answer_seconds']} s)."
                    )
                    break
        rows.append(
            {"task": j["job"], "persona": j.get("persona", ""), "steps": steps, "ok": not notes, "notes": notes}
        )
    return rows


def check_fast_path_review(r: dict, journeys: list[dict]) -> list[str]:
    """The critic says, for each key journey, how many steps it takes and whether there's a quicker path."""
    have = {norm(x["task"]) for x in r.get("fast_path") or []}
    return [
        f"Give a fast_path entry for the journey '{j['job']}' (steps now, a quicker path if any, and why)."
        for j in journeys
        if norm(j["job"]) not in have
    ]


def nfrs_to_meet(nfr: dict) -> list[str]:
    """The NFRs a design has to say how it meets: the ones that show on screen."""
    need = []
    if nfr.get("response_ms_p95"):
        need.append("response_ms_p95")
    if nfr.get("answer_seconds"):
        need.append("answer_seconds")
    if nfr.get("data_sensitivity") in SENSITIVE:
        need.append("data_sensitivity")
    return need


def check_meets_nfrs(h: dict, nfr: dict) -> list[str]:
    said = {s["nfr"] for s in h.get("meets_nfrs") or []}
    labels = {
        "response_ms_p95": "the response time (what shows at once, what loads after)",
        "answer_seconds": "the time to an answer (how it streams in)",
        "data_sensitivity": f"the {nfr.get('data_sensitivity')} data (what is masked, hidden or never shown)",
    }
    return [
        f"Add a meets_nfrs statement for {labels[k]}, tied to the screens it shows on."
        for k in nfrs_to_meet(nfr)
        if k not in said
    ]
