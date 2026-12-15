import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Approval, RunDetail } from "../api/client";
import { InboxPage } from "../pages/InboxPage";
import { NewRunPage } from "../pages/NewRunPage";
import { RunDetailPage } from "../pages/RunDetailPage";
import { RunsPage } from "../pages/RunsPage";
import { fakeApi, renderWith } from "./render";

const NAMES = ["PRD review", "Design", "Breakdown", "Service discovery", "Readiness", "Fix gaps", "Build", "Unit tests", "QA", "Security and review", "CI", "Deploy", "Verify and operate"];

function runDetail(over: Partial<RunDetail> = {}): RunDetail {
  return {
    id: "r1", title: "Merchant payouts", status: "waiting", current_stage: 1, created_by: "priya",
    created_at: new Date().toISOString(), cost_usd: 0.0045, prd: "# PRD",
    stages: NAMES.map((name, i) => ({ number: i + 1, name, status: "pending" })),
    ...over,
  };
}

const approval: Approval = {
  id: "a1", run_id: "r1", run_title: "Merchant payouts", stage: 1, status: "waiting",
  summary: "4 questions (2 blocking), 2 suggested edits", created_at: new Date().toISOString(),
};

describe("Runs", () => {
  it("shows an empty state and the new-run action for a PM", async () => {
    renderWith(<RunsPage />);
    expect(await screen.findByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+ New run from PRD" })).toBeInTheDocument();
  });

  it("hides the new-run action from a viewer", async () => {
    renderWith(<RunsPage />, { roles: ["viewer"] });
    expect(await screen.findByText("A product manager starts runs.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /New run/ })).not.toBeInTheDocument();
  });

  it("lists runs with status as text", async () => {
    const api = fakeApi({ listRuns: vi.fn().mockResolvedValue([runDetail()]) });
    renderWith(<RunsPage />, { api });
    expect(await screen.findByText("Merchant payouts")).toBeInTheDocument();
    expect(screen.getByText("Waiting for approval")).toBeInTheDocument();
    expect(screen.getByText("1 of 13")).toBeInTheDocument();
  });

  it("shows API errors", async () => {
    const api = fakeApi({ listRuns: vi.fn().mockRejectedValue(new Error("unauthorized")) });
    renderWith(<RunsPage />, { api });
    expect(await screen.findByRole("alert")).toHaveTextContent("unauthorized");
  });
});

describe("New run", () => {
  it("starts a run and goes to it", async () => {
    const api = fakeApi({ createRun: vi.fn().mockResolvedValue({ id: "r9" }) });
    renderWith(<NewRunPage />, { api, path: "/runs/new", route: "/runs/new" });
    const start = screen.getByRole("button", { name: "Start run" });
    expect(start).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Title"), "Payouts");
    await userEvent.type(screen.getByLabelText("PRD (Markdown)"), "# PRD");
    await userEvent.click(start);
    expect(api.createRun).toHaveBeenCalledWith({ title: "Payouts", prd: "# PRD" });
    expect(await screen.findByText("navigated")).toBeInTheDocument();
  });

  it("refuses without the pm role", () => {
    renderWith(<NewRunPage />, { roles: ["viewer"] });
    expect(screen.getByText(/needs the product manager/)).toBeInTheDocument();
  });
});

describe("Run detail", () => {
  it("shows all 13 stages and the PRD review", async () => {
    const stages = runDetail().stages;
    stages[0] = {
      number: 1, name: "PRD review", status: "waiting", agent: "prd-reviewer", model: "nemotron-super-120b", version: "02fb6a5d0c2e",
      output: {
        summary: "Asks for a payouts page.", ready_for_design: false, missing_sections: ["Non-goals"],
        questions: [{ section: "Goals", question: "Which currencies?", blocking: true, why: "Ledger is multi-currency." }],
        suggested_edits: [{ section: "Success metrics", current: "More often.", suggested: "40% weekly active in 60 days.", reason: "Not measurable." }],
      },
    };
    const api = fakeApi({ getRun: vi.fn().mockResolvedValue(runDetail({ stages })) });
    renderWith(<RunDetailPage />, { api, path: "/runs/r1", route: "/runs/:runId" });
    const strip = await screen.findByRole("list", { name: "Pipeline stages" });
    expect(within(strip).getAllByRole("button")).toHaveLength(13);
    expect(screen.getByText("Which currencies?")).toBeInTheDocument();
    expect(screen.getByText("Blocking.")).toBeInTheDocument();
    expect(screen.getByText("Missing sections:")).toBeInTheDocument();
    expect(screen.getByText(/model nemotron-super-120b 02fb6a5d0c2e/)).toBeInTheDocument();
    expect(api.getRun).toHaveBeenCalledWith("r1");
  });

  it("shows a failed stage's error", async () => {
    const stages = runDetail().stages;
    stages[0] = { number: 1, name: "PRD review", status: "failed", error: "PRD review failed: all providers rate limited" };
    const api = fakeApi({ getRun: vi.fn().mockResolvedValue(runDetail({ status: "failed", stages })) });
    renderWith(<RunDetailPage />, { api, path: "/runs/r1", route: "/runs/:runId" });
    expect(await screen.findByText(/all providers rate limited/)).toBeInTheDocument();
  });
});

describe("Inbox", () => {
  it("approves", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([approval]), decide: vi.fn().mockResolvedValue({ ...approval, status: "approved" }) });
    renderWith(<InboxPage />, { api });
    await userEvent.click(await screen.findByRole("button", { name: "Approve" }));
    expect(api.decide).toHaveBeenCalledWith("a1", { decision: "approve" });
  });

  it("needs a reason to reject", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([approval]), decide: vi.fn().mockResolvedValue(approval) });
    renderWith(<InboxPage />, { api });
    await userEvent.click(await screen.findByRole("button", { name: "Reject with reason" }));
    const reject = screen.getByRole("button", { name: "Reject" });
    expect(reject).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Why are you rejecting it?"), "No currencies defined");
    await userEvent.click(reject);
    expect(api.decide).toHaveBeenCalledWith("a1", { decision: "reject", reason: "No currencies defined" });
  });

  it("shows no decision buttons without the stage's role", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([approval]) });
    renderWith(<InboxPage />, { api, roles: ["viewer"] });
    expect(await screen.findByText("This checkpoint needs the pm role.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("shows an empty inbox", async () => {
    renderWith(<InboxPage />);
    expect(await screen.findByText("Nothing is waiting on a decision.")).toBeInTheDocument();
  });
});
