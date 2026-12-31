import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { isLeanBrief, isLeanSpec } from "../api/outputs";
import { Rail } from "../components/ui";
import { BriefView, SpecView } from "../components/views/LeanViews";
import { architectureFor, leanArchitectureFor, leanBriefFor, leanSpecFor, leanStoriesFor, prdOutput } from "../mock/content";
import { ArchitectureView } from "../components/views/ArchitectureView";
import { BreakdownView } from "../components/views/PlanViews";
import { doneLabelIn, groupsFor, stageNameIn, stagesFor } from "../stages";
import type { Stage } from "../api/client";

describe("the lean flow", () => {
  it("shows 5 stages people see and asks 5 times: brief, spec, design, merge and production", () => {
    expect(groupsFor("lean").map((g) => g.label)).toEqual(["Idea", "Spec", "Design", "Build", "Ship"]);
    const covered = groupsFor("lean").flatMap((g) => Array.from({ length: g.span }, (_, i) => g.from + i));
    expect(covered).toEqual(Array.from({ length: 15 }, (_, i) => i)); // every stage is in exactly one group
    const asks = stagesFor("lean").filter((s) => s.gate !== "auto").map((s) => s.number);
    expect(asks).toEqual([0, 1, 2, 12, 13]);
    expect(stageNameIn("lean", 0)).toBe("Idea");
    expect(stageNameIn("full", 0)).toBe("MRD");
    expect(stageNameIn(undefined, 1)).toBe("PRD"); // runs from before flows follow full
  });

  it("labels an automatic lean stage without an approval", () => {
    expect(doneLabelIn("lean", 3, true, {})).toBeUndefined();
    expect(doneLabelIn("lean", 1, true, {})).toBe("Approved");
    expect(doneLabelIn("lean", 12, true, {})).toBe("Merged");
  });

  it("the stage strip is grouped Idea, Spec, Design, Build, Ship for a lean run", () => {
    const stages = Array.from({ length: 15 }, (_, n) => ({ number: n, story_id: "", name: "", status: n < 2 ? "done" : "pending", current_version: 0, approved_version: 0, cost_usd: 0 })) as Stage[];
    render(<Rail flow="lean" stages={stages} />);
    for (const g of ["Idea", "Spec", "Design", "Build", "Ship"]) expect(screen.getByText(g, { selector: ".rail-group" })).toBeTruthy();
    expect(screen.queryByText("Discover")).toBeNull();
  });

  it("the brief marks every guess and can be downloaded as a brief and slides", () => {
    const out = leanBriefFor("Workout streaks", "Gym-goers lose motivation after a few weeks.");
    expect(isLeanBrief(out)).toBe(true);
    expect(out.slides.split("\n---\n")).toHaveLength(4);
    render(<BriefView out={out} />);
    const row = screen.getByRole("row", { name: /Why now/ });
    expect(within(row).getByText("guess")).toBeTruthy();
    expect(within(screen.getByRole("row", { name: /Who has it/ })).queryByText("guess")).toBeNull();
    expect(screen.getByRole("button", { name: /Slides/ })).toBeTruthy();
  });

  it("the spec shows goals, stories with criteria, NFR defaults to check and scope", () => {
    const out = leanSpecFor("Workout streaks", 1);
    expect(isLeanSpec(out)).toBe(true);
    expect(isLeanSpec(prdOutput("Receipts", 1, []))).toBe(false); // the full PRD keeps its own view
    render(<SpecView out={out} />);
    expect(screen.getByText("under 20 seconds")).toBeTruthy();
    expect(screen.getAllByText(/^Given /).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText("default")).toHaveLength(out.nfr.guesses.length);
    expect(screen.getByText(/Out of scope:/).parentElement).toHaveTextContent("Social sharing and friends");
    // what Design and Architecture read
    expect(out.requirements.map((r) => r.priority)).toEqual(["P1", "P1", "P2"]);
  });

  it("the build plan shows the cost, that nothing was added, and the contract files to download", () => {
    render(<ArchitectureView out={leanArchitectureFor("Workout streaks")} />);
    expect(within(screen.getByLabelText("Build plan")).getByText(/\$25 a month/)).toBeTruthy();
    expect(screen.getByText(/One service and one database: the NFR numbers don't need more/)).toBeTruthy();
    expect(screen.getByText("schema.sql")).toBeTruthy();
    expect(screen.getByText("openapi.yaml")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Download/ })).toHaveLength(2);
  });

  it("the full flow's architecture has no lean build plan", () => {
    render(<ArchitectureView out={architectureFor("Receipts", 1)} />);
    expect(screen.queryByLabelText("Build plan")).toBeNull();
  });

  it("technical stories show what they build and that every criterion is covered", () => {
    render(<BreakdownView out={leanStoriesFor()} />);
    expect(screen.getByText(/Covers 4 of the spec's 4 acceptance criteria/)).toBeTruthy();
    expect(screen.getByText("POST /workouts")).toBeTruthy();
    expect(screen.getByText("table nudges")).toBeTruthy();
    expect(screen.getAllByText("US-1").length).toBeGreaterThan(0);
  });
});
