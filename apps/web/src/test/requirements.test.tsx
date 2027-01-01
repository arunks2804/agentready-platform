import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { isLeanSpec, isRequirements } from "../api/outputs";
import { NfrTable } from "../components/NfrTable";
import { MarketView, RequirementsEditor, RequirementsView } from "../components/views/RequirementsView";
import { deployFor, leanLoadChecks, leanTimingChecks, testsFor, designPackFor, leanDesignNfrs, leanStoriesFor, leanTechExtrasFor, leanRequirementsFor, leanResearchFor } from "../mock/content";
import { DesignPackView } from "../components/views/DesignPackView";
import { TechPlanView } from "../components/views/LeanViews";
import { DeployView, TestsView } from "../components/views/BuildViews";
import { checkNfrs, nfrMeaning } from "../standards/nfr";
import { confirmNfrs, recheckRequirements, unconfirmed } from "../standards/requirements";

const research = leanResearchFor("Workout streaks", "Gym-goers lose motivation after a few weeks.");

describe("the Requirements doc", () => {
  it("has three pages, no user stories, and marks where each NFR number came from", () => {
    const out = leanRequirementsFor("Workout streaks", 1, { data_sensitivity: "health", hosting_regions: ["UK (London)"] }, research);
    expect(isRequirements(out)).toBe(true);
    expect(isLeanSpec(out)).toBe(false);
    render(<RequirementsView out={out} onConfirm={vi.fn()} />);
    for (const p of ["Page 1: Why", "Page 2: What", "Page 3: How well"]) expect(screen.getByRole("region", { name: p })).toBeTruthy();
    expect(screen.queryByText(/^As /)).toBeNull();
    expect(screen.getAllByText("Log a workout in a few taps").length).toBeGreaterThan(0);
    expect(screen.getByRole("table", { name: "Market size" })).toHaveTextContent("10.7M gym members");
    const nfrs = screen.getByRole("table", { name: "NFRs" });
    expect(within(within(nfrs).getByRole("row", { name: /^Data/ })).getByText("from the product")).toBeTruthy();
    expect(within(within(nfrs).getByRole("row", { name: /^Uptime/ })).getByText("default: confirm it")).toBeTruthy();
    // later-release requirements need no screen yet
    expect(out.requirements.find((r) => r.id === "R-2")?.priority).toBe("P4");
  });

  it("asks to confirm each guessed number, one at a time or all at once", () => {
    const out = leanRequirementsFor("Workout streaks", 1, {}, research);
    const todo = unconfirmed(out);
    expect(todo.length).toBe(4);
    const onConfirm = vi.fn();
    render(<RequirementsView out={out} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm uptime" }));
    expect(onConfirm).toHaveBeenLastCalledWith(["uptime_percent"]);
    fireEvent.click(screen.getByRole("button", { name: "Confirm all 4" }));
    expect(onConfirm).toHaveBeenLastCalledWith(todo);
    expect(unconfirmed(confirmNfrs(out, todo))).toEqual([]);
  });

  it("a hand edit is rebuilt and checked; breaking it blocks the approval", () => {
    const out = leanRequirementsFor("Workout streaks", 1, {}, research);
    const edited = structuredClone(out);
    edited.areas[0].requirements[0].text = "Log a workout in one tap";
    const again = recheckRequirements(edited);
    expect(again.prd).toContain("Log a workout in one tap");
    expect(again.problems?.blocking).toEqual([]);
    const broken = structuredClone(out);
    broken.areas[1].requirements[0].id = "R-1";
    expect(recheckRequirements(broken).problems?.blocking).toEqual(["Requirement ids repeat: R-1."]);
  });

  it("the editor changes requirements and NFR numbers, and a typed number counts as confirmed", async () => {
    const out = leanRequirementsFor("Workout streaks", 1, {}, research);
    let value = out;
    const onChange = vi.fn((v) => (value = v));
    const { rerender } = render(<RequirementsEditor value={value} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("R-1 text"), { target: { value: "Log a workout in one tap" } });
    rerender(<RequirementsEditor value={value} onChange={onChange} />);
    expect(value.areas[0].requirements[0].text).toBe("Log a workout in one tap");
    fireEvent.change(screen.getByLabelText("Uptime (%)"), { target: { value: "99.9" } });
    expect(value.nfr.uptime_percent).toBe(99.9);
    expect(value.nfr_sources.uptime_percent).toBe("run");
    await userEvent.click(screen.getAllByRole("button", { name: /Add a requirement/ })[0]);
    expect(value.areas[0].requirements.at(-1)?.id).toBe("R-7");
  });

  it("an internal tool shows who uses it instead of a market size", () => {
    render(<MarketView m={{ kind: "internal", industry: "Payments", regions: ["UK"], internal: { teams: ["Support"], people: 60, today: "A spreadsheet" } }} />);
    expect(screen.getByText(/Who uses it:/).parentElement).toHaveTextContent("Support, about 60 people");
    expect(screen.queryByRole("table", { name: "Market size" })).toBeNull();
  });
});

describe("NFRs in plain words", () => {
  it("say what each number means and what it costs", () => {
    expect(nfrMeaning("uptime_percent", 99.9)).toBe("Down at most about 9 hours a year.");
    expect(nfrMeaning("uptime_percent", 99)).toBe("Down at most about 4 days a year.");
    render(<NfrTable value={{ uptime_percent: 99.9, data_sensitivity: "financial" }} />);
    expect(screen.getByText(/Two copies of everything/)).toBeTruthy();
    expect(screen.getByText(/never store card numbers/)).toBeTruthy();
  });

  it("refuse numbers out of range", () => {
    expect(checkNfrs({ uptime_percent: 100 })[0]).toMatch(/^Uptime must be from 90 to /);
    expect(checkNfrs({ users_at_launch: 500, users_in_a_year: 10 })).toContain("Users in a year can't be fewer than at launch.");
    expect(checkNfrs({ response_ms_p95: 800, data_sensitivity: "health" })).toEqual([]);
  });

  it("the product page form saves only valid numbers", async () => {
    const onSave = vi.fn();
    render(<NfrTable value={{}} onSave={onSave} />);
    await userEvent.click(screen.getByRole("button", { name: /Edit NFRs/ }));
    fireEvent.change(screen.getByLabelText("Uptime (%)"), { target: { value: "120" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Uptime must be from 90");
    expect(screen.getByRole("button", { name: /Save/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Uptime (%)"), { target: { value: "99.9" } });
    await userEvent.click(screen.getByRole("button", { name: /Save/ }));
    expect(onSave).toHaveBeenCalledWith({ uptime_percent: 99.9 });
  });
});

describe("Design in the lean flow", () => {
  it("opens on how the design meets the requirements: fast journeys and the NFR statements", () => {
    const reqs = leanRequirementsFor("Workout streaks", 1, { data_sensitivity: "financial" }, research);
    const pack = { ...designPackFor("Workout streaks"), ...leanDesignNfrs(reqs) };
    render(<DesignPackView pack={pack} doc="# Design" title="Workout streaks" />);
    expect(screen.getByRole("tab", { name: /Requirements met/ })).toHaveAttribute("aria-selected", "true");
    const fast = screen.getByRole("table", { name: "Fast to the answer" });
    expect(within(fast).getAllByRole("row")).toHaveLength(reqs.journeys.length + 1);
    expect(within(fast).getByText(/behind the Stats tab/)).toBeTruthy();
    expect(screen.getByRole("list", { name: "How the design meets the NFRs" })).toHaveTextContent("Card numbers are masked except the last 4");
  });

  it("a full-flow design has no such tab", () => {
    render(<DesignPackView pack={designPackFor("Receipts")} doc="# Design" title="Receipts" />);
    expect(screen.queryByRole("tab", { name: /Requirements met/ })).toBeNull();
  });
});

describe("the Tech plan in the lean flow", () => {
  it("shows how each NFR is met first, then the diagrams drawn from the plan", async () => {
    const reqs = leanRequirementsFor("Workout streaks", 1, { data_sensitivity: "health", uptime_percent: 99.9, hosting_regions: ["UK (London)"] }, research);
    const out = leanStoriesFor();
    out.plan = { ...out.plan, ...leanTechExtrasFor(reqs) };
    render(<TechPlanView out={out} />);
    const table = screen.getByRole("table", { name: "How each NFR is met" });
    expect(within(table).getByRole("row", { name: /^Data/ })).toHaveTextContent("Security checks");
    expect(within(table).getByRole("row", { name: /^Uptime/ })).toHaveTextContent("Checked after production");
    expect(screen.getByRole("img", { name: /architecture/i })).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: /System flow/ }));
    expect(screen.getAllByRole("img", { name: /^System flow:/ })).toHaveLength(reqs.journeys.length);
    await userEvent.click(screen.getByRole("tab", { name: /Data model/ }));
    expect(screen.getByLabelText("Data model")).toHaveTextContent("workouts");
    await userEvent.click(screen.getByRole("tab", { name: /Deployment/ }));
    expect(within(screen.getByRole("table", { name: "Deployment" })).getByRole("row", { name: /API service/ })).toHaveTextContent("2");
    await userEvent.click(screen.getByRole("tab", { name: /Sensitive data/ }));
    expect(screen.getByRole("list", { name: "Sensitive data hops" })).toHaveTextContent("TLS in transit");
  });
});

describe("Build and Ship test the NFRs", () => {
  const ref = { id: "S-1", title: "Log a workout", service: "api" };
  it("the tests stage shows each endpoint's p95 against the target, and what it couldn't call", () => {
    const o = { ...testsFor(ref), nfr_checks: leanTimingChecks({ response_ms_p95: 500 }) };
    render(<TestsView out={o} />);
    const t = screen.getByRole("table", { name: "NFR checks" });
    expect(within(t).getByRole("row", { name: /GET \/streak/ })).toHaveTextContent("120 ms");
    expect(within(t).getByRole("row", { name: /GET \/workouts\/\{id\}/ })).toHaveTextContent("Not measured");
  });

  it("the preview shows the load test, says it isn't proof, and that uptime waits for production", () => {
    const o = { ...deployFor(ref), nfr_checks: leanLoadChecks({ peak_requests_per_second: 200, uptime_percent: 99.9 }), nfr_note: "The sandbox isn't production hardware: a first check, not proof." };
    render(<DeployView out={o} />);
    const t = screen.getByRole("table", { name: "NFR checks" });
    expect(within(t).getByRole("row", { name: /Peak load/ })).toHaveTextContent("capped at 20 in the sandbox");
    expect(within(t).getByRole("row", { name: /Uptime/ })).toHaveTextContent("After production");
    expect(screen.getByText(/not proof/)).toBeTruthy();
  });
});

describe("the market on the Research page", () => {
  const sources = [
    { id: "S1", title: "Running in India", url: "https://example.org/running" },
    { id: "S2", title: "Bad link", url: "javascript:alert(1)" },
  ];
  const m = {
    industry: "Consumer fitness",
    regions: ["India"],
    competitors: [{ name: "Zyber", does_well: "Pace-matched runners nearby (S1, S2)", falls_short: "No social feed" }],
    size: {
      tam: { value: "10M", how: "Runners in India (S1)", basis: "source", sources: ["S1"] },
      sam: { value: "1M", how: "City runners", basis: "estimate", sources: [] },
      som: { value: "100k", how: "10% of SAM", basis: "estimate", sources: [] },
    },
  } as unknown as Parameters<typeof MarketView>[0]["m"];

  it("says what each part is: market size, competitors in a table, and the sources it read", () => {
    render(<MarketView m={m} sources={sources} />);
    expect(screen.getByRole("heading", { name: "Market size" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Competitors and what people use today" })).toBeTruthy();
    const row = within(screen.getByRole("table", { name: "Competitors" })).getByRole("row", { name: /Zyber/ });
    expect(row).toHaveTextContent("Pace-matched runners nearby");
    expect(row).toHaveTextContent("No social feed");
    expect(screen.getByRole("list", { name: "Sources" })).toHaveTextContent("Running in India");
  });

  it("turns source ids in the text into links, and never a javascript: link", () => {
    render(<MarketView m={m} sources={sources} />);
    const row = within(screen.getByRole("table", { name: "Competitors" })).getByRole("row", { name: /Zyber/ });
    expect(within(row).getByRole("link", { name: "S1" })).toHaveAttribute("href", "https://example.org/running");
    expect(within(row).queryByRole("link", { name: "S2" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Bad link" })).toBeNull();
  });
});

describe("the hand-edit recheck catches what the agent checks catch", () => {
  it("flags users in a year below a goal's user number, goals under other NFRs, and a persona with no journey", () => {
    const out = leanRequirementsFor("Workout streaks", 1, {}, research);
    const edited = {
      ...out,
      goals: [{ id: "G-1", text: "Grow", measure: "Weekly active users", target: "10,000 in 6 months" }],
      nfr: { ...out.nfr, users_in_a_year: 5000, other: ["2,000 buddy runs completed per week by month 6", "Usable on slow 3G"] },
      journeys: [],
    };
    const w = recheckRequirements(edited).problems?.warnings ?? [];
    expect(w).toContain("Users in a year (5,000) is below goal G-1 (10,000): raise users in a year, or lower the goal.");
    expect(w.some((x) => x.startsWith("'2,000 buddy runs") && x.includes("is a goal"))).toBe(true);
    expect(w.some((x) => x.startsWith("'Usable on slow 3G"))).toBe(false);
    expect(w.some((x) => x.includes("first-release must-haves but no journey"))).toBe(true);
  });
});

describe("goalUsers", () => {
  it("doesn't count a year as people", async () => {
    const { goalUsers } = await import("../standards/requirements");
    expect(goalUsers({ text: "", measure: "Weekly active users", target: "500 users by 2026" })).toBe(500);
    expect(goalUsers({ text: "", measure: "Runners signed up", target: "2k runners by 2027" })).toBe(2000);
  });
});
