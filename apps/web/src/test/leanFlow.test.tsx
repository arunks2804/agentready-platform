import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { isLeanBrief, isLeanSpec, isTechPlan } from "../api/outputs";
import { Rail } from "../components/ui";
import { BriefView, SpecView, TechPlanView } from "../components/views/LeanViews";
import { architectureFor, leanArchitectureFor, leanBriefFor, leanSpecFor, leanStoriesFor, prdOutput } from "../mock/content";
import { ArchitectureView } from "../components/views/ArchitectureView";
import { BreakdownView } from "../components/views/PlanViews";
import { doneLabelIn, groupsFor, stageNameIn, stagesFor } from "../stages";
import type { Stage } from "../api/client";

describe("the lean flow", () => {
  it("shows 6 stages people see and asks 5 times: requirements, design, tech plan, merge and production", () => {
    expect(groupsFor("lean").map((g) => g.label)).toEqual(["Research", "Requirements", "Design", "Tech plan", "Build", "Ship"]);
    const covered = groupsFor("lean").flatMap((g) => Array.from({ length: g.span }, (_, i) => g.from + i));
    expect(covered).toEqual(Array.from({ length: 15 }, (_, i) => i)); // every stage is in exactly one group
    const asks = stagesFor("lean").filter((s) => s.gate !== "auto").map((s) => s.number);
    expect(asks).toEqual([1, 2, 4, 12, 13]);
    expect(stageNameIn("lean", 0)).toBe("Research");
    expect(stageNameIn("lean", 1)).toBe("Requirements");
    expect(stageNameIn("full", 0)).toBe("MRD");
    expect(stageNameIn(undefined, 1)).toBe("PRD"); // runs from before flows follow full
  });

  it("labels an automatic lean stage without an approval", () => {
    expect(doneLabelIn("lean", 3, true, {})).toBeUndefined();
    expect(doneLabelIn("lean", 1, true, {})).toBe("Approved");
    expect(doneLabelIn("lean", 12, true, {})).toBe("Merged");
  });

  it("the stage strip is grouped Research, Requirements, Design, Tech plan, Build, Ship for a lean run", () => {
    const stages = Array.from({ length: 15 }, (_, n) => ({ number: n, story_id: "", name: "", status: n < 2 ? "done" : "pending", current_version: 0, approved_version: 0, cost_usd: 0 })) as Stage[];
    render(<Rail flow="lean" stages={stages} />);
    for (const g of ["Research", "Requirements", "Design", "Tech plan", "Build", "Ship"]) expect(screen.getByText(g, { selector: ".rail-group" })).toBeTruthy();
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

  it("an older run's one-page spec still shows goals, stories with criteria, NFR defaults and scope", () => {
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
  it("the tech plan shows what people approve, with the stories folded away", () => {
    const out = leanStoriesFor();
    expect(isTechPlan(out)).toBe(true);
    const asked: string[] = [];
    render(<TechPlanView out={out} details={<p>the stories</p>} onChangeArchitecture={(t) => asked.push(t)} />);
    const plan = screen.getByLabelText("Tech plan");
    for (const h of ["The app's parts", "Key choices", "APIs", "Milestones, in build order", "Risks"]) expect(within(plan).getByText(h)).toBeTruthy();
    expect(within(plan).getByText("Streaks and nudges")).toBeTruthy();
    expect(within(plan).getByText("Show the current streak · Nudge after a missed usual day")).toBeTruthy();
    expect(within(plan).getByText(/Show details: the 3 stories/)).toBeTruthy();
    fireEvent.click(within(plan).getByRole("button", { name: "change the architecture" }));
    fireEvent.change(within(plan).getByLabelText(/What should change in the architecture/), { target: { value: "Use NATS instead of Kafka" } });
    fireEvent.click(within(plan).getByRole("button", { name: "Change the architecture" }));
    expect(asked).toEqual(["Use NATS instead of Kafka"]);
  });
  it("a bug run's tech plan asks a person to confirm where the triage says the fix is", () => {
    const out = { ...leanStoriesFor(), triage: { kind: "design" as const, why: "The button is covered on small screens.", by: "agent" as const, confirmed: false } };
    const picked: string[] = [];
    render(<TechPlanView out={out} onTriage={(k) => picked.push(k)} />);
    expect(screen.getByText("The triage says: a design fix.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Design" })).toBeNull(); // it's the one being confirmed
    fireEvent.click(screen.getByRole("button", { name: "Code" }));
    expect(picked).toEqual(["code"]);
  });
});
