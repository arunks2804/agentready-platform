"""Stage 2: the UX Designer builds a prototype from the approved PRD with the product's combined design system."""

import json

from temporalio.testing import ActivityEnvironment
from test_activities import Gw, acts
from test_design_lint import reference

from agent_runtime.activities import RunStageInput

PRD = "# PRD: Receipts\n\n## Problem\nMerchants re-send receipts by hand.\n\n## Requirements\n1. Send receipts."
BRAND = {"primary": "#0f766e", "neutral": "slate", "font_heading": "system", "font_body": "system",
         "radius": "soft", "density": "comfortable", "logo_text": "N"}  # fmt: skip
LOOK = {
    "design_system": {"id": "nova-merchant", "name": "Nova Merchant", "version": 3},
    "brand": BRAND,
    "voice": {"use": [{"avoid": "transaction", "say": "payment"}]},
    "rules": [{"id": "r1", "text": "One primary action per screen."}],
    "components": [
        {"id": "table", "name": "Data table", "family": "core", "source": {"kind": "main", "name": "Nova Merchant"}},
        {"id": "map", "name": "Map", "family": "maps", "source": {"kind": "addon", "name": "Nova Ops"}},
    ],
    "styles": {"table": {"density": "compact", "nonsense": "x"}, "unknown_thing": {"a": "b"}},
    "maps": [{"id": "depot", "name": "Depot", "use": "site", "kind": "builtin", "source": {"kind": "addon"}}],
}


def design(**over):
    return {**reference(), "doc": "# Design: Receipts\n\nA consumer sends a receipt on payment.settled.", **over}


def stage_input(look=LOOK, previous=None, requests=None):
    product = {"id": "merchant", "name": "Merchant Dashboard", "kind": "existing", "repos": ["payments"]}
    if look:
        product["look"] = look
    inputs = {"prd": "", "stages": {"1": {"prd": PRD}}, "product": json.dumps(product)}
    return RunStageInput("r1", 2, "ux-designer", inputs, previous, requests or [])


async def run(gw, inp):
    return await ActivityEnvironment().run(acts(gw).run_stage, inp)


async def test_design_uses_the_approved_prd_and_the_products_look():
    gw = Gw({"ux-designer": design()})
    out = await run(gw, stage_input())
    sent = gw.sent["ux-designer"][0]
    assert "Merchants re-send receipts by hand." in sent, "the approved PRD from stage 1"
    assert "<design_system>" in sent and "Nova Merchant v3" in sent and '"from": "Nova Ops"' in sent
    assert "<product>" in sent
    proto = out["output"]["prototype"]
    assert proto["theme"] == BRAND, "the brand is copied from the look, not the model"
    assert proto["component_styles"] == {"table": {"density": "compact"}}, "only what the catalog can draw"
    assert proto["map_sources"] == [{"id": "depot", "name": "Depot", "use": "site", "kind": "builtin"}]
    assert out["output"]["doc"].startswith("# Design: Receipts")
    assert "doc" not in proto
    assert out["output"]["lint"]["ok"] is True
    assert proto["critique"]["score"] > 80
    assert "Nova Merchant v3" in out["summary"]
    assert len(gw.sent["ux-designer"]) == 1


async def test_the_model_cannot_pick_its_own_brand():
    gw = Gw({"ux-designer": design(theme={**BRAND, "primary": "#ff0000"})})
    out = await run(gw, stage_input())
    assert out["output"]["prototype"]["theme"]["primary"] == "#0f766e"


async def test_a_serious_lint_issue_goes_back_once_with_the_reasons():
    bad = design(app_js=reference()["app_js"] + "\nfetch('/api/receipts');")

    class Twice(Gw):
        async def chat(self, **kw):
            if kw["agent"] == "ux-designer" and self.sent.get("ux-designer"):
                self.replies["ux-designer"] = design()
            return await super().chat(**kw)

    gw = Twice({"ux-designer": bad})
    out = await run(gw, stage_input())
    assert len(gw.sent["ux-designer"]) == 2
    assert "<lint_failures>" in gw.sent["ux-designer"][1] and "fetch" in gw.sent["ux-designer"][1]
    assert out["output"]["lint"]["ok"] is True
    assert "fixed after one round of checks" in out["summary"]


async def test_still_failing_after_the_retry_is_reported_not_hidden():
    bad = design(app_js=reference()["app_js"] + "\nfetch('/api/receipts');")
    gw = Gw({"ux-designer": bad})
    out = await run(gw, stage_input())
    assert len(gw.sent["ux-designer"]) == 2, "only one retry"
    assert out["output"]["lint"]["ok"] is False
    assert any(i["rule"] == "Sandbox" for i in out["output"]["prototype"]["critique"]["issues"])
    assert "still failing" in out["summary"]


async def test_components_the_design_system_lacks_are_flagged():
    app = reference()["app_js"] + '\nconst chart = html`<${LineChart} label="Receipts" labels=${[]} series=${[]} />`;'
    gw = Gw({"ux-designer": design(app_js=app)})
    out = await run(gw, stage_input())
    issues = out["output"]["lint"]["issues"]
    assert any(i["rule"] == "Design system" and "line_chart" in i["detail"] for i in issues)


async def test_words_the_design_system_avoids_are_flagged():
    app = reference()["app_js"] + "\nconst t = html`<p>Every transaction gets a receipt.</p>`;"
    gw = Gw({"ux-designer": design(app_js=app)})
    out = await run(gw, stage_input())
    words = [i for i in out["output"]["lint"]["issues"] if i["rule"] == "Words"]
    assert words and '"transaction" (say "payment")' in words[0]["detail"]


async def test_a_product_without_a_design_system_gets_no_theme():
    gw = Gw({"ux-designer": design()})
    out = await run(gw, stage_input(look=None))
    proto = out["output"]["prototype"]
    assert proto.get("theme") is None and "<design_system>" not in gw.sent["ux-designer"][0]


async def test_change_requests_and_previous_screens_are_sent():
    gw = Gw({"ux-designer": design()})
    prev = {"prototype": {"screens": [{"id": "overview", "title": "Overview"}]}}
    reqs = [{"type": "change_request", "text": "Add a resend button on Receipts", "user": "priya"}]
    await run(gw, stage_input(previous=prev, requests=reqs))
    sent = gw.sent["ux-designer"][0]
    assert "<previous_screens>" in sent and "Add a resend button on Receipts" in sent
