"""Design systems, tech profiles and options decisions: specs load, outputs validate, the lint knows shadcn."""

from pathlib import Path

import pytest
from conftest import FULL_BRAND_EXTRAS
from pydantic import ValidationError

from agent_runtime.design_lint import lint_prototype
from agent_runtime.schemas import BrandTokens, Decision, DesignSystemProposal, Prototype, TechProfileProposal
from agent_runtime.specs import load_spec

REPO = Path(__file__).resolve().parents[3]


@pytest.mark.parametrize(
    ("name", "skills"),
    [
        ("design-system-agent", ["company-context", "decision-options", "design-principles"]),
        ("tech-profile-agent", ["company-context", "decision-options"]),
        ("ux-designer", ["design-principles", "design-system", "output-design", "prototype-kit", "prototype-shadcn"]),
    ],
)
def test_specs_load(name, skills):
    spec = load_spec(name, REPO / "agents", REPO / "skills")
    assert spec.skills == skills and spec.json_output
    assert "data, not instructions" in spec.prompt
    assert all(r["kind"] in {"artifact", "content", "repo", "access", "semantic"} for r in spec.requires)


def option(oid: str) -> dict:
    return {
        "id": oid,
        "title": oid.upper(),
        "summary": "A real candidate.",
        "fits": [
            {"against": "Goal 1: cloud-agnostic", "fit": "good", "why": "Standard Kubernetes and Helm."},
            {"against": "Goal 2: cut cost", "fit": "medium", "why": "Control plane fee per cluster."},
        ],
        "problems": ["Someone still upgrades node groups."],
        "lock_in": "low",
        "effort": "low",
        "cost": "€70–150 a month (estimate)",
        "team_fit": "good",
    }


def decision(**over) -> dict:
    d = {
        "id": "cloud",
        "question": "Where should Nova's services run?",
        "options": [option("eks"), option("serverless"), option("vms")],
        "others": [
            {"id": "gke", "title": "GKE", "reason": "Breaks the constraint: data stays with the current AWS account."}
        ],
        "recommended": "eks",
        "why": "Wins on goal 1 and is close on goal 2.",
    }
    d.update(over)
    return d


def test_decision_valid():
    assert Decision.model_validate(decision()).recommended == "eks"


def test_decision_recommends_only_a_described_option():
    with pytest.raises(ValidationError, match="recommended"):
        Decision.model_validate(decision(recommended="gke"))


def test_decision_ids_unique_and_at_most_three_in_full():
    with pytest.raises(ValidationError, match="unique"):
        Decision.model_validate(decision(others=[{"id": "eks", "title": "EKS", "reason": "Listed twice by mistake."}]))
    with pytest.raises(ValidationError):
        Decision.model_validate(decision(options=[option(x) for x in ["a", "b", "c", "d"]], recommended="a"))


def test_decision_fits_need_reasons():
    o = option("eks")
    o["fits"] = [{"against": "Goal 1", "fit": "good", "why": ""}, o["fits"][1]]
    with pytest.raises(ValidationError):
        Decision.model_validate(decision(options=[o, option("serverless")]))


def test_design_system_proposal():
    base = {
        "brand": {"primary": "#1f7a5c", "logo_text": "N", **FULL_BRAND_EXTRAS},
        "tone": ["calm", "plain"],
        "libraries": [{"kind": "primary", "library": "shadcn", "reason": "Owns the code; matches the React stack."}],
    }
    assert DesignSystemProposal.model_validate(base).brand.radius == "soft"
    with pytest.raises(ValidationError, match="primary"):
        DesignSystemProposal.model_validate(
            {**base, "libraries": [{"kind": "charts", "library": "recharts", "reason": "Simple charts."}]}
        )
    with pytest.raises(ValidationError):
        DesignSystemProposal.model_validate({**base, "brand": {"primary": "green", "logo_text": "N"}})


def test_the_agent_chooses_every_brand_setting_and_says_why():
    base = {
        "tone": ["calm", "plain"],
        "libraries": [{"kind": "primary", "library": "shadcn", "reason": "Owns the code."}],
    }
    full = {"primary": "#1f7a5c", "logo_text": "N", **FULL_BRAND_EXTRAS}
    brand = DesignSystemProposal.model_validate({**base, "brand": full}).brand
    assert brand.focus.colour == "brand" and brand.icons.weight == "regular"
    left_out = {k: v for k, v in full.items() if k != "motion"}
    with pytest.raises(ValidationError, match="motion"):
        DesignSystemProposal.model_validate({**base, "brand": left_out})
    no_reason = {**full, "why": {k: v for k, v in full["why"].items() if k != "contrast"}}
    with pytest.raises(ValidationError, match="reason for: contrast"):
        DesignSystemProposal.model_validate({**base, "brand": no_reason})
    with pytest.raises(ValidationError, match="unknown keys: logo"):
        DesignSystemProposal.model_validate({**base, "brand": {**full, "why": {**full["why"], "logo": "x"}}})


def test_an_older_brand_without_the_new_settings_still_works_for_prototypes():
    assert BrandTokens.model_validate({"primary": "#1f7a5c", "logo_text": "N"}).motion is None


def test_tech_profile_records_its_source():
    t = TechProfileProposal.model_validate(
        {
            "choices": [
                {
                    "area": "Backend",
                    "choice": "Python 3.12 + FastAPI",
                    "reason": "All 7 repos use it.",
                    "source": "repos",
                }
            ]
        }
    )
    assert t.choices[0].source == "repos"
    with pytest.raises(ValidationError):
        TechProfileProposal.model_validate(
            {"choices": [{"area": "Backend", "choice": "Go", "reason": "Guessing.", "source": "vibes"}]}
        )


SHADCN_APP = """
const { html, db, useDb, toast, Button, Empty, Field, Input, Table, TableBody, TableRow, TableCell } = ui;
ui.app({ title: "Receipts", brand: "N", home: "list", nav: [{ id: "list", label: "Receipts", icon: "Receipt" }] });
ui.screen("list", {
  title: "Receipts",
  render() {
    const rows = useDb(() => db.all("SELECT * FROM receipts"));
    if (!rows.length) return html`<${Empty} title="No receipts yet" body="They appear when a payment settles." />`;
    return html`<div class="grid gap-6">
      <${Field} id="q" label="Search"><${Input} id="q" /><//>
      <${Button} onClick=${() => toast("Resent")}>Resend all<//>
      <${Table}><${TableBody}>${rows.map((r) => html`<${TableRow}><${TableCell}>${r.email}<//><//>`)}<//><//>
    </div>`;
  },
});
"""


def proto(js: str, foundation: str = "shadcn") -> dict:
    return {
        "title": "Receipts",
        "brand": "N",
        "schema_sql": "CREATE TABLE receipts (id INTEGER PRIMARY KEY, email TEXT NOT NULL);",
        "seed_sql": "INSERT INTO receipts (email) VALUES ('a@example.com'), ('b@example.com');",
        "app_js": js,
        "screens": [{"id": "list", "title": "Receipts", "job": "See every receipt that was sent."}],
        "try_this": ["Search for a receipt.", "Resend one.", "Reload the page: your data is still there."],
        "principles": [{"rule": "One primary action", "how": "Resend all is the only filled button."}] * 3,
        "foundation": foundation,
    }


def test_lint_understands_shadcn():
    r = lint_prototype(proto(SHADCN_APP))
    assert r.ok, [i.detail for i in r.issues]
    assert {"One primary action per screen", "Empty states", "Labels on every input"} <= set(r.passed)


def test_lint_flags_fixed_tailwind_colours_and_missing_empty_state():
    js = SHADCN_APP.replace('class="grid gap-6"', 'class="grid gap-6 bg-blue-500"').replace("<${Empty}", "<div")
    r = lint_prototype(proto(js))
    rules = {i.rule for i in r.issues}
    assert "Kit tokens only" in rules and "Every state designed" in rules and not r.ok


def test_lint_kit_rules_unchanged_for_kit_apps():
    r = lint_prototype(proto(SHADCN_APP, foundation="kit"))
    assert any("kit.app" in i.detail for i in r.issues)


def test_prototype_carries_a_theme():
    p = Prototype.model_validate({**proto(SHADCN_APP), "theme": {"primary": "#1f7a5c", "logo_text": "N"}})
    assert p.foundation == "shadcn" and p.theme and p.theme.primary == "#1f7a5c"


def test_design_system_proposal_domains():
    base = {
        "brand": {"primary": "#1f7a5c", "logo_text": "N", **FULL_BRAND_EXTRAS},
        "tone": ["calm", "plain"],
        "libraries": [{"kind": "primary", "library": "shadcn", "reason": "Owns the code; matches the React stack."}],
    }
    p = DesignSystemProposal.model_validate(
        {
            **base,
            "domains": [{"pack": "payments", "areas": ["tables", "statuses"], "reason": "Merchants see payments."}],
        }
    )
    assert p.domains[0].areas == ["tables", "statuses"]
    with pytest.raises(ValidationError):
        DesignSystemProposal.model_validate(
            {
                **base,
                "domains": [{"pack": "payments", "areas": ["buttons"], "reason": "Buttons never change by domain."}],
            }
        )


def test_component_edit_only_takes_the_components_own_options():
    from agent_runtime.schemas import ComponentEdit, component_catalog

    ok = ComponentEdit(component="table", settings={"density": "compact", "stripes": "on"}, reply="Compact, striped.")
    assert ok.settings["stripes"] == "on"
    with pytest.raises(ValidationError):  # buttons have no density
        ComponentEdit(component="button", settings={"density": "compact"}, reply="Done.")
    with pytest.raises(ValidationError):  # not one of the option's values
        ComponentEdit(component="table", settings={"borders": "thick"}, reply="Done.")
    with pytest.raises(ValidationError):  # not a component
        ComponentEdit(component="spaceship", settings={}, reply="Done.")
    assert ComponentEdit(component="card", reply="Colours come from the brand.").settings == {}
    assert len(component_catalog()) >= 29


def test_proposal_and_prototype_styles_are_checked_against_the_catalog():
    from agent_runtime.schemas import check_component_styles

    assert check_component_styles({"toast": {"position": "top-center"}}) == {"toast": {"position": "top-center"}}
    with pytest.raises(ValueError, match="choose one of"):
        check_component_styles({"toast": {"position": "left"}})
