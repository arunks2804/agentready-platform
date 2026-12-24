from pathlib import Path

import pytest

from agent_runtime.design_lint import lint_prototype
from agent_runtime.schemas import Prototype
from agent_runtime.specs import load_spec

REPO = Path(__file__).resolve().parents[3]
REF = REPO / "apps" / "web" / "src" / "mock" / "prototypes"


def reference() -> dict:
    return {
        "title": "Nova",
        "brand": "N",
        "accent": "indigo",
        "schema_sql": (REF / "receipts.schema.sql").read_text(),
        "seed_sql": (REF / "receipts.seed.sql").read_text(),
        "app_js": (REF / "receipts.app.js").read_text(),
        "screens": [
            {"id": "overview", "title": "Overview", "job": "See whether receipts are on and working."},
            {"id": "settings", "title": "Receipt settings", "job": "Turn receipts on and brand them."},
            {"id": "receipts", "title": "Receipts", "job": "Find any receipt and spot failures."},
            {"id": "receipt", "title": "Receipt", "job": "See what the customer got and fix a failure."},
        ],
        "try_this": ["Turn on receipts.", "Settle a test payment.", "Reload the page: it's all still there."],
        "principles": [{"rule": "Pareto", "how": "Three tasks get the space."}] * 3,
    }


def test_reference_prototype_is_clean():
    p = reference()
    Prototype.model_validate(p)  # it also fits the agent's output schema
    r = lint_prototype(p)
    assert r.ok, r.as_dict()
    assert not [i for i in r.issues if i.severity != "low"], r.as_dict()
    assert r.tables["payments"] == 7 and r.tables["settings"] == 1
    assert {"SQL schema and seed run", "Runs offline in the sandbox", "Kit tokens only", "Empty states"} <= set(
        r.passed
    )


@pytest.mark.parametrize(
    "snippet,why",
    [
        ("fetch('/api/x');", "fetch"),
        ("const x = new XMLHttpRequest();", "XMLHttpRequest"),
        ("import { a } from 'b';", "imports"),
        ("eval('1+1');", "evaluates"),
        ("localStorage.setItem('a', 1);", "storage"),
        ("window.parent.postMessage('x', '*');", "host page"),
        ("const img = 'https://example.com/a.png';", "outside"),
    ],
)
def test_sandbox_escapes_are_high(snippet, why):
    p = reference()
    p["app_js"] += "\n" + snippet
    r = lint_prototype(p)
    assert not r.ok
    assert any(i.rule == "Sandbox" and why in i.detail for i in r.issues)


def test_banned_words_in_comments_are_ignored():
    p = reference()
    p["app_js"] += "\n// we never fetch() anything\n/* no eval( here */"
    assert lint_prototype(p).ok


def test_broken_sql_is_high():
    p = reference()
    p["schema_sql"] = "CREATE TABLE oops ("
    r = lint_prototype(p)
    assert not r.ok and r.issues[0].rule == "Real data"
    p = reference()
    p["seed_sql"] = "INSERT INTO nowhere VALUES (1);"
    assert not lint_prototype(p).ok


def test_design_rules():
    js = """
    const { html, db } = kit;
    kit.app({ title: "X", home: "a", nav: [{ id: "a", label: "A", icon: "home" }] });
    kit.screen("a", { title: "A", render() {
      const rows = db.all("SELECT * FROM t");
      return html`<div style="color: #ff0000"><button class="btn primary">One</button>
        <button class="btn primary">Two</button>
        <button class="btn primary">Three</button><input name="q">${rows.map((r) => html`<p>${r.name}</p>`)}</div>`;
    } });
    """
    p = {
        "schema_sql": "CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT);",
        "seed_sql": "",
        "app_js": js,
        "screens": [{"id": "a"}, {"id": "b"}],
        "try_this": ["Click it"],
    }
    r = lint_prototype(p)
    rules = {(i.rule, i.severity) for i in r.issues}
    assert ("Pareto", "high") in rules  # screen b listed but not built
    assert ("Every state designed", "high") in rules  # list with no empty state
    assert ("One primary action", "medium") in rules
    assert ("Kit tokens only", "medium") in rules
    assert ("Accessibility", "medium") in rules
    assert ("Every state designed", "medium") in rules  # no seed data
    assert not r.ok


def test_ux_designer_spec_loads_with_its_skills():
    spec = load_spec("ux-designer", REPO / "agents", REPO / "skills")
    assert spec.stage == 2 and spec.output_schema == "Prototype"
    assert spec.skills == ["design-principles", "design-system", "output-design", "prototype-kit", "prototype-shadcn"]
    assert "kit.screen" in spec.prompt and "Pareto" in spec.prompt
    assert [r["id"] for r in spec.requires][:2] == ["stage.1.approved", "gateway.models"]
