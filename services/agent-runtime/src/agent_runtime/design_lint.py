"""Automatic checks on a functional prototype, run before a person sees it.

The UX Designer agent writes SQL and a kit app (skills/prototype-kit.md). This lint catches what a
script can: SQL that doesn't run, code that tries to reach the network or escape the kit, and
design-principles rules that are visible in source (one primary action, empty states, labels).
A `high` issue sends the prototype back to the agent with the reasons; the rest are shown to reviewers.
"""

from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass, field

# Things a prototype must never do. It runs sandboxed with a CSP that blocks these anyway;
# the lint gives the agent a clear reason instead of a silently broken page.
_BANNED: list[tuple[str, str]] = [
    (r"\bfetch\s*\(", "calls fetch(): prototypes have no network; keep all data in SQLite"),
    (r"\bXMLHttpRequest\b", "uses XMLHttpRequest: prototypes have no network"),
    (r"\bWebSocket\b|\bEventSource\b", "opens a socket: prototypes have no network"),
    (r"^\s*import\s|\bimport\s*\(", "imports a module: use only the kit"),
    (r"\brequire\s*\(", "calls require(): use only the kit"),
    (r"\beval\s*\(|\bnew\s+Function\b", "evaluates code from strings"),
    (r"<script\b", "adds a <script> tag"),
    (
        r"\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie",
        "uses browser storage: kit.db saves automatically",
    ),
    (r"\bwindow\.(top|parent|opener)\b|\bpostMessage\s*\(", "talks to the host page"),
    (r"<link\b|@import\b|https?://", "loads something from outside (fonts, styles, images)"),
]
_HEX = re.compile(r"#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b")
_SCREEN = re.compile(r"kit\.screen\(\s*[\"'`]([a-z][\w-]*)[\"'`]")


@dataclass
class LintIssue:
    rule: str
    detail: str
    severity: str  # high | medium | low


@dataclass
class LintResult:
    issues: list[LintIssue] = field(default_factory=list)
    passed: list[str] = field(default_factory=list)
    tables: dict[str, int] = field(default_factory=dict)  # table -> seeded rows

    @property
    def ok(self) -> bool:
        return not any(i.severity == "high" for i in self.issues)

    def add(self, rule: str, detail: str, severity: str) -> None:
        self.issues.append(LintIssue(rule, detail, severity))

    def as_dict(self) -> dict:
        return {
            "ok": self.ok,
            "passed": self.passed,
            "issues": [i.__dict__ for i in self.issues],
            "tables": self.tables,
        }


def _strip_comments(js: str) -> str:
    js = re.sub(r"/\*[\s\S]*?\*/", "", js)
    return re.sub(r"(^|[^:\\])//[^\n]*", r"\1", js)


def _check_sql(schema: str, seed: str, r: LintResult) -> None:
    con = sqlite3.connect(":memory:")
    try:
        try:
            con.executescript(schema)
        except sqlite3.Error as e:
            r.add("Real data", f"The schema doesn't run in SQLite: {e}", "high")
            return
        tables = [
            t for (t,) in con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        ]
        if not tables:
            r.add("Real data", "The schema creates no tables.", "high")
            return
        if seed.strip():
            try:
                con.executescript(seed)
            except sqlite3.Error as e:
                r.add("Real data", f"The seed data doesn't load: {e}", "high")
                return

        # Table names come from agent-written SQL: quote them as identifiers (a throwaway in-memory database).
        def count(t: str) -> int:
            ident = '"' + t.replace('"', '""') + '"'
            return con.execute(f"SELECT COUNT(*) FROM {ident}").fetchone()[0]  # noqa: S608

        r.tables = {t: count(t) for t in tables}
        empty = [t for t, n in r.tables.items() if n == 0]
        if len(empty) == len(tables):
            r.add(
                "Every state designed",
                "No seed data: reviewers start on empty screens and can't see the main states.",
                "medium",
            )
        r.passed.append("SQL schema and seed run")
    finally:
        con.close()


def _screen_blocks(js: str) -> dict[str, str]:
    """Split the app into kit.screen(...) blocks (source text up to the next screen or top-level call)."""
    marks = [(m.start(), m.group(1)) for m in _SCREEN.finditer(js)]
    out: dict[str, str] = {}
    for i, (start, sid) in enumerate(marks):
        end = marks[i + 1][0] if i + 1 < len(marks) else len(js)
        out[sid] = js[start:end]
    return out


def lint_prototype(p: dict) -> LintResult:
    """Lint a Prototype dict (see schemas.Prototype). Never raises on bad content: it reports it."""
    r = LintResult()
    js = _strip_comments(str(p.get("app_js", "")))
    _check_sql(str(p.get("schema_sql", "")), str(p.get("seed_sql", "")), r)

    # Safety and the kit contract.
    banned = [why for pat, why in _BANNED if re.search(pat, js, re.M)]
    for why in banned:
        r.add("Sandbox", f"The app {why}.", "high")
    if not banned:
        r.passed.append("Runs offline in the sandbox")
    if "kit.app(" not in js:
        r.add("Kit", "The app never calls kit.app(...), so there's no navigation.", "high")

    hexes = sorted(set(_HEX.findall(js)))
    if hexes:
        r.add(
            "Kit tokens only",
            f"Hard-coded colours {', '.join(hexes[:4])}: "
            "use kit classes or var(--sw-*) so the design stays consistent.",
            "medium",
        )
    elif re.search(r"style=\"[^\"]*(color|background)\s*:(?!\s*var\()", js):
        r.add("Kit tokens only", "Inline colour styles: use kit classes (badge, banner, btn) instead.", "low")
    else:
        r.passed.append("Kit tokens only")

    # Screens: what the agent says it built must be what it built.
    blocks = _screen_blocks(js)
    declared = [s.get("id") for s in p.get("screens", []) if isinstance(s, dict)]
    missing = [s for s in declared if s not in blocks]
    if missing:
        r.add("Pareto", f"Screens listed but not built: {', '.join(missing)}.", "high")
    if not blocks:
        r.add("Pareto", "The app defines no screens with kit.screen(...).", "high")

    # One primary action per screen (conditional branches can hold more than one in source).
    crowded = {sid: n for sid, b in blocks.items() if (n := len(re.findall(r"btn primary\b", b))) > 2}
    if crowded:
        r.add(
            "One primary action",
            "; ".join(f"{sid} has {n} primary buttons in its source" for sid, n in crowded.items())
            + ". Only one may show at a time: make the rest secondary.",
            "medium",
        )
    elif blocks:
        r.passed.append("One primary action per screen")

    # Every list needs an empty state.
    lists = [sid for sid, b in blocks.items() if "db.all(" in b or re.search(r"\.map\(", b)]
    if lists and "kit.empty(" not in js:
        r.add("Every state designed", f"Lists on {', '.join(lists)} have no empty state (kit.empty).", "high")
    elif lists:
        r.passed.append("Empty states")
    if "kit.invalid(" not in js and "data-submit" in js:
        r.add(
            "Every state designed",
            "Forms never show an inline error (kit.invalid): say how to fix bad input.",
            "medium",
        )
    if "kit.toast(" not in js and "data-act" in js:
        r.add("Every state designed", "Actions never confirm what happened (kit.toast).", "low")

    # Labels: every visible input needs a label or an aria-label.
    unlabeled = 0
    for m in re.finditer(r"<(input|select|textarea)\b([^>]*)>", js):
        attrs = m.group(2)
        if re.search(r"type=[\"']hidden", attrs) or re.search(r"\b(id|aria-label|aria-labelledby)=", attrs):
            continue
        if "<label" in js[max(0, m.start() - 120) : m.start()]:
            continue
        unlabeled += 1
    if unlabeled:
        r.add("Accessibility", f"{unlabeled} input(s) without a label: add <label for> or aria-label.", "medium")
    else:
        r.passed.append("Labels on every input")
    if 'class="link' in js and "tabindex" not in js:
        r.add("Accessibility", 'Clickable rows can\'t be reached by keyboard: add tabindex="0".', "low")

    # Words: placeholder copy is never acceptable.
    if re.search(r"lorem ipsum|\bTODO\b|\bfoo\b|\bbar\b|Item \d\b", js, re.I):
        r.add("Words", "Placeholder copy (lorem ipsum, TODO, foo, Item 1): use real words.", "medium")

    tries = " ".join(str(t) for t in p.get("try_this", []))
    if tries and not re.search(r"reload|refresh", tries, re.I):
        r.add(
            "Real data",
            "The Try this script never asks the reviewer to reload, which is how they see the data is real.",
            "low",
        )
    return r
