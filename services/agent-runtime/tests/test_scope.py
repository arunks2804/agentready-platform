"""The run's scope as the agents read it: typed goals by category, the main goal, and engineering principles."""

from agent_runtime.stages import StageInput, goal_titles, principles_of, scope_block


def _inp(scope: dict) -> StageInput:
    return StageInput("r1", 1, "prd-reviewer", {"scope": scope})


def test_typed_goals_come_first_with_the_main_goal_on_top():
    inp = _inp(
        {
            "kind": "feature",
            "goals": [
                {"category": "customers", "text": "Fewer 'where is my receipt' tickets"},
                {"category": "business", "text": "More repeat buyers", "main": True},
            ],
            "goal_options": [{"id": "x", "title": "Ignored when goals are typed"}],
        }
    )
    assert goal_titles(inp) == ["More repeat buyers", "Fewer 'where is my receipt' tickets"]
    block = scope_block(inp)
    assert "Business growth: More repeat buyers (main goal)" in block
    assert "Customers: Fewer" in block


def test_engineering_principles_are_a_bar_not_a_goal():
    inp = _inp(
        {
            "kind": "feature",
            "goal_options": [{"id": "g", "title": "Grow revenue"}],
            "principles": [{"title": "Cut run cost", "measure": "Cost per 1,000 payments", "target": "Under €0.40"}],
        }
    )
    assert goal_titles(inp) == ["Grow revenue"]
    assert principles_of(inp)[0]["title"] == "Cut run cost"
    block = scope_block(inp)
    assert "engineering principles (a bar to meet, not a goal" in block
    assert "Cut run cost (Cost per 1,000 payments: Under €0.40)" in block


def test_a_change_run_says_to_revise_the_approved_prd():
    assert "revise its approved PRD" in scope_block(_inp({"kind": "change", "feature": "abc"}))
