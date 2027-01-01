import { agentFailure } from "../format";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Approval, RunDetail, Stage, StageDetail } from "../api/client";
import { ChatPanelProvider } from "../components/ChatPanel";
import { WaitingBell } from "../components/WaitingBell";
import { HomePage } from "../pages/HomePage";
import { NewRunPage } from "../pages/NewRunPage";
import { BacklogPage, SettingsPage } from "../pages/PlatformPages";
import { RunDetailPage } from "../pages/RunDetailPage";
import { RunsPage } from "../pages/RunsPage";
import { STAGES } from "../stages";
import { architectureFor, designFor, designPackFor, prdOutput } from "../mock/content";
import type { TemplatedPRD } from "../api/prd";
import { fakeApi, renderWith } from "./render";

// TipTap needs a real browser; in jsdom the editor is a plain Markdown textarea with the same contract.
vi.mock("../components/DocEditor", () => ({
  default: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <textarea aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />,
}));

const now = new Date().toISOString();

function stage(n: number, over: Partial<Stage> = {}): Stage {
  return { number: n, story_id: "", name: STAGES[n].name, status: "pending", current_version: 0, approved_version: 0, cost_usd: 0, ...over };
}

function runDetail(over: Partial<RunDetail> = {}): RunDetail {
  return {
    id: "r1", title: "Receipts", status: "waiting", current_stage: 1, start_from: "prd", mode: "review", pause_after: [], paused: false,
    created_by: "priya", created_at: now, cost_usd: 0.0045, prd: "# PRD", brief: "",
    stages: STAGES.map((s) => stage(s.number, { status: s.number === 0 ? "skipped" : "pending" })),
    ...over,
  };
}

const REVIEW = {
  summary: "Receipts for payments.", ready_for_design: false, missing_sections: ["Non-goals"],
  questions: [{ section: "Goals", question: "Which formats?", blocking: true, why: "Design depends on it." }],
  suggested_edits: [{ section: "Goals", current: "More often.", suggested: "40% weekly active in 60 days.", reason: "Not measurable." }],
};

const approval: Approval = {
  id: "a1", run_id: "r1", run_title: "Receipts", story_id: "", stage: 1, kind: "approval", role: "pm", version: 1, status: "waiting",
  summary: "1 question (1 blocking), 1 suggested edit", created_at: now,
};

function stageDetail(over: Partial<StageDetail> = {}): StageDetail {
  return {
    ...stage(1, { status: "waiting", agent: "prd-reviewer", model: "gpt-oss-120b", current_version: 1, summary: "1 question (1 blocking)" }),
    output: { prd: "# PRD: Receipts\n\n## Problem\nx", review: REVIEW, answered: [], words: 120 },
    versions: [{ version: 1, source: "agent", agent: "prd-reviewer", cost_usd: 0.001, latency_ms: 900, created_by: "agent", created_at: now }],
    readiness: [{
      id: "rr1", agent: "prd-reviewer", ready: true, cost_usd: 0, created_at: now,
      items: [{ id: "prd.present", kind: "artifact", title: "A PRD to review", status: "pass", blocking: true, owner_role: "pm", evidence: "PRD has 120 words." }],
    }],
    events: [],
    approvals: [approval],
    ...over,
  };
}

function renderRun(detail: StageDetail, run = runDetail(), roles = ["pm"]) {
  const api = fakeApi({
    getRun: vi.fn().mockResolvedValue(run),
    getStage: vi.fn().mockResolvedValue(detail),
    stageEvent: vi.fn().mockResolvedValue({ id: 1, kind: "change", actor: "priya", created_at: now }),
    decide: vi.fn().mockResolvedValue({ ...approval, status: "approved" }),
    control: vi.fn().mockResolvedValue({ id: 2, kind: "pause", actor: "priya", created_at: now }),
    ask: vi.fn().mockResolvedValue({ id: 3, kind: "ask", actor: "priya", created_at: now }),
  });
  renderWith(<ChatPanelProvider><RunDetailPage /></ChatPanelProvider>, { api, roles, path: "/runs/r1", route: "/runs/:runId" });
  return api;
}

describe("Runs", () => {
  it("shows an empty state and the new-run action for a PM", async () => {
    renderWith(<RunsPage />);
    expect(await screen.findByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New run" })).toBeInTheDocument();
  });

  it("hides the new-run action from a viewer", async () => {
    renderWith(<RunsPage />, { roles: ["viewer"] });
    expect(await screen.findByText("A product manager starts runs.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /New run/ })).not.toBeInTheDocument();
  });

  it("lists runs with status as text", async () => {
    const api = fakeApi({ listRuns: vi.fn().mockResolvedValue([runDetail()]) });
    renderWith(<RunsPage />, { api });
    expect(await screen.findByText("Receipts")).toBeInTheDocument();
    expect(screen.getByText("Awaiting approval")).toBeInTheDocument();
    expect(screen.getByText(/PRD · 2 of 15/)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filter runs" })).toHaveTextContent("Needs a person1");
  });

  it("shows what kind of run each one is", async () => {
    const api = fakeApi({ listRuns: vi.fn().mockResolvedValue([runDetail({ scope: { kind: "change" } } as never), runDetail({ id: "r2", title: "Old run" } as never)]) });
    renderWith(<RunsPage />, { api });
    expect(await screen.findByText("Change")).toBeInTheDocument();
    expect(screen.getByText("Feature")).toBeInTheDocument(); // runs from before scope read as features
  });

  it("shows API errors", async () => {
    const api = fakeApi({ listRuns: vi.fn().mockRejectedValue(new Error("unauthorized")) });
    renderWith(<RunsPage />, { api });
    expect(await screen.findByRole("alert")).toHaveTextContent("unauthorized");
  });
});

describe("New run", () => {
  const GOALS = [
    { id: "trust", category: "trust", title: "Merchants trust us with their money", why: "" },
    { id: "cost", category: "engineering", title: "Cut run cost", why: "" },
  ];
  const open = (path = "/runs/new") => {
    const api = fakeApi({
      createRun: vi.fn().mockResolvedValue({ id: "r9" }),
      getCompany: vi.fn().mockResolvedValue({ name: "Nova", goals: GOALS, constraints: [], team: [], scale: "" }),
      getRun: vi.fn().mockResolvedValue({ id: "r1", title: "Payment receipts" }),
    });
    renderWith(<NewRunPage />, { api, path, route: "/runs/new" });
    return api;
  };

  it("a feature goes straight to the PRD in review mode by default", async () => {
    const api = open();
    const start = screen.getByRole("button", { name: "Start run" });
    expect(start).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /A feature/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /^Full/ }));
    expect(screen.getByRole("button", { name: /Straight to the PRD/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.type(screen.getByLabelText("Title"), "Receipts");
    await userEvent.type(screen.getByLabelText("The idea"), "Merchants can't send receipts for payments.");
    await userEvent.click(start);
    expect(api.createRun).toHaveBeenCalledWith({ title: "Receipts", start_from: "brief", mode: "review", kind: "feature", flow: "full", brief: "Merchants can't send receipts for payments." });
    expect(await screen.findByText("navigated")).toBeInTheDocument();
  });

  it("an initiative suggests market research first, with the goal and markets it serves", async () => {
    const api = open();
    await userEvent.click(screen.getByRole("button", { name: /An initiative/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Full/ }));
    const research = screen.getByRole("button", { name: /Research the market first/ });
    expect(research).toHaveAttribute("aria-pressed", "true");
    expect(within(research).getByText(/Suggested for an initiative/)).toBeInTheDocument();
    expect(screen.getByText(/Left empty, the run is named from the idea/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("The idea"), "Offer sports programmes to people who play sports.");
    // A company goal is one click; the first goal added is the main one. Engineering goals aren't offered: they're the bar.
    await userEvent.click(await screen.findByRole("button", { name: /Merchants trust us with their money/ }));
    expect(screen.queryByRole("button", { name: /Cut run cost/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Every run also meets the engineering principles/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add a goal" }));
    await userEvent.selectOptions(screen.getByLabelText("Goal 2 category"), "customers");
    await userEvent.type(screen.getByLabelText("Goal 2"), "People book a second session");
    await userEvent.type(screen.getByLabelText(/Which markets/), "India, UK; india");
    expect(within(screen.getByLabelText("Markets")).getAllByText(/India|UK/)).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    const body = vi.mocked(api.createRun).mock.calls[0][0];
    expect(body).toEqual(expect.objectContaining({ kind: "initiative", start_from: "idea", markets: ["India", "UK"] }));
    expect(body.title).toBeUndefined(); // the server names it from the idea
    expect(body.goals).toEqual([
      { category: "trust", text: "Merchants trust us with their money", main: true },
      { category: "customers", text: "People book a second session" },
    ]);
  });

  it("changes a built feature: pick it, say what changes, no new PRD to write", async () => {
    const api = open("/runs/new?kind=change&feature=r1");
    expect(screen.getByRole("button", { name: /A change to a feature/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("group", { name: "How it starts" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("What should change?"), "Show the receipt number");
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ kind: "change", feature: "r1", brief: "Show the receipt number" }));
  });

  it("opens filled in from a link, such as a chat suggesting a new feature", async () => {
    const api = open("/runs/new?kind=feature&from=brief&title=WhatsApp%20receipts&idea=Send%20receipts%20by%20WhatsApp%20too&markets=India&origin_run=r1&origin_note=Suggested%20in%20a%20chat");
    expect(screen.getByLabelText("Title")).toHaveValue("WhatsApp receipts");
    expect(screen.getByLabelText("The idea")).toHaveValue("Send receipts by WhatsApp too");
    expect(screen.getByText(/Suggested in a chat/)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Payment receipts" })).toHaveAttribute("href", "/runs/r1");
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ start_from: "brief", markets: ["India"], origin: { run_id: "r1", note: "Suggested in a chat" } }));
  });

  it("starts from a PRD; the untouched template is refused", async () => {
    const api = open();
    await userEvent.click(screen.getByRole("button", { name: /I have a PRD/ }));
    await userEvent.type(screen.getByLabelText("Title"), "Receipts");
    const prd = screen.getByLabelText("PRD (Markdown)") as HTMLTextAreaElement;
    expect(prd.value).toContain("## Requirements");
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Fill in the PRD.");
    expect(prd).toHaveAttribute("aria-invalid", "true");
    await userEvent.clear(prd);
    await userEvent.type(prd, "# PRD: Receipts");
    await userEvent.click(screen.getByRole("button", { name: /Autopilot/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith({ title: "Receipts", start_from: "prd", mode: "autopilot", kind: "feature", flow: "lean", prd: "# PRD: Receipts" });
  });

  it("custom mode sends the chosen pauses", async () => {
    const api = open();
    await userEvent.type(screen.getByLabelText("Title"), "Receipts");
    await userEvent.type(screen.getByLabelText("The idea"), "Merchants can't send receipts for payments.");
    await userEvent.click(screen.getByRole("button", { name: /^Full/ }));
    await userEvent.click(screen.getByRole("button", { name: /Research the market first/ }));
    await userEvent.click(screen.getByRole("button", { name: /Custom/ }));
    const grid = screen.getByRole("group", { name: "Pause after these stages" });
    await userEvent.click(within(grid).getByLabelText("0 · MRD"));
    await userEvent.click(within(grid).getByLabelText("2 · Design"));
    await userEvent.click(within(grid).getByLabelText("8 · Code"));
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ mode: "custom", pause_after: [1, 3, 4, 7, 8, 12, 13] }));
  });

  it("is lean by default: research, the Requirements doc, and 5 approvals", async () => {
    const api = open();
    expect(screen.getByRole("button", { name: /^Lean/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Research the idea first/ })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Title"), "Receipts");
    await userEvent.type(screen.getByLabelText("The idea"), "Merchants can't send receipts for payments.");
    await userEvent.click(screen.getByRole("button", { name: /Custom/ }));
    const grid = screen.getByRole("group", { name: "Pause after these stages" });
    expect(within(grid).getByLabelText("1 · Requirements")).toBeChecked();
    expect(within(grid).queryByRole("checkbox", { name: "0 · Research", checked: true })).toBeNull(); // research moves on by itself
    expect(within(grid).getByLabelText("3 · Architecture")).not.toBeChecked(); // lean builds without asking
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ flow: "lean", mode: "custom", pause_after: [1, 2, 4, 12, 13] }));
  });

  it("says what's missing at the field when Start run is clicked", async () => {
    const api = fakeApi({ listProducts: vi.fn().mockResolvedValue([{ id: "dash", name: "Merchant Dashboard", kind: "existing" }]) });
    renderWith(<NewRunPage />, { api, path: "/runs/new", route: "/runs/new" });
    await screen.findByRole("option", { name: "Merchant Dashboard" });
    await userEvent.type(screen.getByLabelText("The idea"), "Merchants can't send receipts for payments.");
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Pick the product this is for.");
    expect(screen.getByLabelText("Which product is it for?")).toHaveFocus();
  });

  it("a new product is named here and created when the run starts", async () => {
    const api = fakeApi({
      listProducts: vi.fn().mockResolvedValue([{ id: "dash", name: "Merchant Dashboard", kind: "existing" }]),
      createProduct: vi.fn().mockResolvedValue({ id: "fitness-freak", name: "Fitness freak" }),
      createRun: vi.fn().mockResolvedValue({ id: "r9", title: "Fitness freak" }),
    });
    renderWith(<NewRunPage />, { api, path: "/runs/new", route: "/runs/new" });
    await userEvent.click(screen.getByRole("button", { name: /A new product/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Name the new product.");
    await userEvent.type(screen.getByLabelText("Title"), "Fitness freak");
    expect(screen.getByLabelText("Name the new product")).toHaveValue("Fitness freak"); // follows the title
    await userEvent.type(screen.getByLabelText("The idea"), "An app for bodybuilders and joggers who love to share workouts.");
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => expect(api.createRun).toHaveBeenCalled());
    expect(api.createProduct).toHaveBeenCalledWith({ name: "Fitness freak", description: "An app for bodybuilders and joggers who love to share workouts.", kind: "new", repos: [] });
    expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ kind: "product", product_id: "fitness-freak", start_from: "idea" }));
  });

  it("a new product with the name of one already set up uses that one", async () => {
    const api = fakeApi({
      listProducts: vi.fn().mockResolvedValue([{ id: "dash", name: "Merchant Dashboard", kind: "existing" }]),
      createProduct: vi.fn(),
      createRun: vi.fn().mockResolvedValue({ id: "r9", title: "x" }),
    });
    renderWith(<NewRunPage />, { api, path: "/runs/new", route: "/runs/new" });
    await screen.findByRole("option", { name: "Merchant Dashboard" });
    await userEvent.click(screen.getByRole("button", { name: /A new product/ }));
    await userEvent.type(screen.getByLabelText("Name the new product"), "merchant dashboard");
    expect(screen.getByText(/is already a product/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("The idea"), "Merchants can't send receipts for payments.");
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ product_id: "dash" })));
    expect(api.createProduct).not.toHaveBeenCalled();
  });

  it("refuses without the pm role", () => {
    renderWith(<NewRunPage />, { roles: ["viewer"] });
    expect(screen.getByText(/needs the product manager/)).toBeInTheDocument();
  });
});

describe("Run detail and stage page", () => {
  beforeEach(() => sessionStorage.clear());
  it("shows 15 stages and the PRD review", async () => {
    renderRun(stageDetail());
    const rail = await screen.findByRole("navigation", { name: "Pipeline stages" });
    expect(within(rail).getAllByRole("button")).toHaveLength(15);
    expect(within(rail).getByRole("button", { name: /^Stage 1, PRD:/ })).toHaveAttribute("aria-current", "step");
    expect(await screen.findByText("Which formats?")).toBeInTheDocument();
    expect(screen.getByText("Not ready yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Review/ })).toHaveAttribute("aria-pressed", "true");
    // The chat is in the side panel, opened at the reviewer's questions; there's no Chat tab any more.
    expect(screen.queryByRole("tab", { name: /Chat/ })).not.toBeInTheDocument();
    const side = await screen.findByRole("dialog", { name: "Run chat" });
    expect(within(side).getByRole("region", { name: "The agent's questions" })).toHaveTextContent("Which formats?");
    expect(within(side).getByLabelText(/Message the chat about the PRD/)).toBeInTheDocument();
  });

  it("approves the open checkpoint", async () => {
    const api = renderRun(stageDetail());
    await userEvent.click(await screen.findByRole("button", { name: /Approve v1/ }));
    expect(api.decide).toHaveBeenCalledWith("a1", { decision: "approve" });
  });

  it("answers the review's questions inline", async () => {
    const api = renderRun(stageDetail());
    await userEvent.type(await screen.findByLabelText("Answer: Which formats?"), "PDF and email");
    await userEvent.click(screen.getByRole("button", { name: /Send 1 answer/ }));
    expect(api.stageEvent).toHaveBeenCalledWith("r1", 1, { kind: "answer", answers: [{ question: "Which formats?", answer: "PDF and email" }] });
  });

  it("sends a chat message with Enter, and Shift+Enter adds a new line", async () => {
    const api = renderRun(stageDetail());
    const box = await screen.findByLabelText(/Message the chat about the PRD/);
    await userEvent.type(box, "Drop the SMS requirement{Shift>}{Enter}{/Shift}and its tests{Enter}");
    await waitFor(() =>
      expect(api.sendChat).toHaveBeenCalledWith("run.r1", { message: "Drop the SMS requirement\nand its tests", mode: "auto", pointed_at: [], stage: 1 }),
    );
    expect(api.stageEvent).not.toHaveBeenCalled();
  });

  it("asks in Ask mode, and points at a part with @", async () => {
    const d = stageDetail({ output: { ...(prdOutput("Receipts", 1, []) as TemplatedPRD), review: REVIEW } as never });
    const api = renderRun(d);
    await userEvent.click(await screen.findByRole("button", { name: /^Ask$/ }));
    const box = screen.getByLabelText(/Message the chat about the PRD/);
    await userEvent.type(box, "Why @FR-0");
    await userEvent.click(await screen.findByRole("option", { name: "@FR-01" }));
    await userEvent.type(box, "is it P1?{Enter}");
    await waitFor(() => expect(api.sendChat).toHaveBeenCalledWith("run.r1", { message: "Why is it P1?", mode: "ask", pointed_at: ["FR-01"], stage: 1 }));
  });

  it("shows a proposed change, and changes nothing until you make it", async () => {
    const entry = {
      id: "m1", user: "priya", text: "Make FR-02 a P2", mode: "auto", pointed_at: [], stage: 1, at: now, status: "proposed",
      reply: { kind: "change", answer: "Here's the change.", plan: false, goto: null, design: null, new_run: null, why: "",
        changes: [{ stage: 1, name: "PRD", parts: ["FR-02"], summary: "FR-02 becomes P2", request: "Make FR-02 a P2" }] },
    };
    const api = renderRun(stageDetail());
    vi.mocked(api.getChat).mockResolvedValue({ id: "run.r1", messages: [entry] } as never);
    vi.mocked(api.sendChat).mockResolvedValue(entry as never);
    vi.mocked(api.applyChat).mockResolvedValue({ ...entry, status: "applied" } as never);
    await userEvent.type(await screen.findByLabelText(/Message the chat about the PRD/), "Make FR-02 a P2{Enter}");
    expect(await screen.findByText("FR-02 becomes P2")).toBeInTheDocument();
    expect(screen.getByText(/only FR-02; the rest is kept/)).toBeInTheDocument();
    expect(api.stageEvent).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Make the change/ }));
    expect(api.applyChat).toHaveBeenCalledWith("run.r1", "m1", { choice: "all", reason: undefined });
  });

  it("offers just this run or the design system for a change to the look", async () => {
    // The prototype measures its frame; jsdom has no ResizeObserver.
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
    const entry = {
      id: "m2", user: "tom", text: "Pill buttons everywhere", mode: "auto", pointed_at: [], stage: 2, at: now, status: "proposed",
      reply: { kind: "change", answer: "That changes the look.", plan: false, goto: null, new_run: null, why: "",
        design: { route: "design_system", touches: "component", what: "pill buttons", components: ["button"], everywhere: true, styles: { button: { shape: "pill" } }, brand: {} },
        changes: [{ stage: 2, name: "Design", parts: [], summary: "Pill buttons on every screen", request: "pill" }] },
    };
    const d = { ...stageDetail(), number: 2, name: "Design", output: designFor("Receipts", 1) } as unknown as StageDetail;
    const api = renderRun(d, runDetail({ product: { look: { design_system: { design_system: "nova-merchant", name: "Nova Merchant" } } } } as never), ["design-lead"]);
    vi.mocked(api.getChat).mockResolvedValue({ id: "run.r1", messages: [entry] } as never);
    vi.mocked(api.applyChat).mockResolvedValue({ ...entry, status: "applied" } as never);
    await userEvent.click(await screen.findByRole("button", { name: /^Chat/ }));
    expect(await screen.findByText(/This changes the look for every screen/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Nova Merchant to change it" })).toHaveAttribute("href", "/design-systems/nova-merchant");
    expect(screen.getByRole("link", { name: "Create a new design system" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Why deviate/), "older users");
    await userEvent.click(screen.getByRole("button", { name: /just this run/ }));
    expect(api.applyChat).toHaveBeenCalledWith("run.r1", "m2", { choice: "just_this_run", reason: "older users" });
  });

  it("edits the PRD as a new version", async () => {
    const api = renderRun(stageDetail());
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const box = await screen.findByLabelText("PRD");
    await userEvent.clear(box);
    await userEvent.type(box, "# PRD v2");
    await userEvent.click(screen.getByRole("button", { name: "Save as v2" }));
    expect(api.stageEvent).toHaveBeenCalledWith("r1", 1, expect.objectContaining({ kind: "edit", output: expect.objectContaining({ prd: "# PRD v2", review: REVIEW }) }));
  });

  it("resolves a readiness block by answering and by accepting a risk", async () => {
    const d = stageDetail({
      ...stage(0, { status: "needs_input", agent: "research-agent" }),
      output: undefined,
      versions: [],
      approvals: [{ ...approval, stage: 0, kind: "needs_input", version: 0 }],
      readiness: [{
        id: "rr2", agent: "research-agent", ready: false, cost_usd: 0.0002, created_at: now,
        items: [
          { id: "brief.specific", kind: "semantic", title: "The brief says who has the problem", status: "fail", blocking: true, owner_role: "pm", question: "Who has the problem?" },
          { id: "web.search", kind: "access", title: "Web research is available", status: "warn", blocking: false, owner_role: "platform-admin" },
          { id: "x.other", kind: "content", title: "Another thing", status: "fail", blocking: true, owner_role: "pm" },
        ],
      }],
    });
    const api = renderRun(d, runDetail({ start_from: "idea", current_stage: 0, status: "needs_input" }));
    expect(await screen.findByText(/needs information before it can start/)).toBeInTheDocument();
    expect(screen.getByText(/needs 2 answers before it can start/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Answer: Who has the problem?"), "Online merchants");
    await userEvent.click(screen.getAllByRole("button", { name: /Accept the risk instead/ })[1]);
    await userEvent.type(screen.getByLabelText("Why it's fine to go on without: Another thing"), "Not needed for research");
    await userEvent.click(screen.getByRole("button", { name: /Send 2 answers/ }));
    expect(api.stageEvent).toHaveBeenCalledWith("r1", 0, {
      kind: "resolve",
      answers: [{ item_id: "brief.specific", answer: "Online merchants" }],
      accepted_risks: [{ item_id: "x.other", reason: "Not needed for research" }],
    });
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  });

  it("offers Try again, not a question box, when the readiness check itself broke", async () => {
    const d = stageDetail({
      ...stage(1, { status: "needs_input", agent: "req-goals" }),
      output: undefined,
      versions: [],
      approvals: [{ ...approval, stage: 1, kind: "needs_input", version: 0, role: "platform-admin" }],
      readiness: [{
        id: "rr3", agent: "req-goals", ready: false, cost_usd: 0, created_at: now,
        items: [{ id: "preflight.error", kind: "access", title: "The readiness check could not run", status: "fail", blocking: true, owner_role: "platform-admin",
          evidence: "activity error (type: preflight, scheduledEventID: 244): agent spec not found: spec-writer (type: SpecError, retryable: false)" }],
      }],
    });
    const api = renderRun(d, runDetail({ current_stage: 1, status: "needs_input" }));
    expect(await screen.findByText("The check before this stage couldn't run.")).toBeInTheDocument();
    expect(screen.getByText(/not a question for you/)).toBeInTheDocument();
    expect(screen.queryByText(/needs 1 answer before it can start/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Answer:/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(api.stageEvent).toHaveBeenCalledWith("r1", 1, { kind: "retry" });
  });

  it("says in plain words which step still had problems after its tries", () => {
    const f = agentFailure('Requirements section "Key journeys" still fails its checks after 3 attempts: R-2 is a must-have', (a) => a);
    expect(f.what).toBe('"Key journeys" still had problems after 3 tries.');
    expect(f.next).toMatch(/^Retry/);
  });

  it("retries a failed agent", async () => {
    const d = stageDetail({ status: "failed", error: "all providers rate limited", approvals: [{ ...approval, kind: "failed" }] });
    const api = renderRun(d, runDetail({ status: "needs_input" }));
    expect(await screen.findByText(/all providers rate limited/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(api.stageEvent).toHaveBeenCalledWith("r1", 1, { kind: "retry" });
  });

  it("pauses and switches to autopilot", async () => {
    const api = renderRun(stageDetail());
    await userEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(api.control).toHaveBeenCalledWith("r1", { action: "pause" });
    await userEvent.click(screen.getByRole("button", { name: /Autopilot/ }));
    expect(api.control).toHaveBeenCalledWith("r1", { action: "mode", mode: "autopilot", pause_after: [] });
  });

  it("a viewer sees the stage but can't change it", async () => {
    renderRun(stageDetail(), runDetail(), ["viewer"]);
    expect(await screen.findByText("Not ready yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Request change/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/What should change/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Answer: Which formats?")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeInTheDocument();
    expect(screen.getByText("Waiting on the pm role")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("shows the MRD with citations", async () => {
    const d = stageDetail({
      ...stage(0, { status: "waiting", current_version: 1 }),
      output: {
        mrd: { summary: "Merchants need receipts.", problem: [{ text: "Support re-sends receipts.", sources: ["S1"] }], customers: [], market: [], competitors: [], differentiation: [], risks: [], open_questions: [] },
        sources: [{ id: "S1", title: "Receipts guide", url: "https://a.example/r", excerpt: "x" }],
        queries: ["receipts"], prd_draft: "# PRD: Receipts", assumptions: [], web_research: true,
      },
      approvals: [{ ...approval, stage: 0 }],
    });
    renderRun(d, runDetail({ start_from: "idea", current_stage: 0 }));
    expect(await screen.findByText(/Support re-sends receipts/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "S1" })[0]).toHaveAttribute("href", "https://a.example/r");
    expect(screen.getByText("Receipts guide")).toBeInTheDocument();
  });
});

describe("Needs you on Home", () => {
  it("approves", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([approval]), decide: vi.fn().mockResolvedValue({ ...approval, status: "approved" }) });
    renderWith(<HomePage />, { api });
    await userEvent.click(await screen.findByRole("button", { name: /^Approve/ }));
    expect(api.decide).toHaveBeenCalledWith("a1", { decision: "approve" });
    expect(await screen.findByRole("status")).toHaveTextContent(/Approved PRD/);
  });

  it("sends needs-input items to the stage to answer", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([{ ...approval, kind: "needs_input", stage: 0 }]) });
    renderWith(<HomePage />, { api });
    expect(await screen.findByRole("link", { name: /Answer/ })).toHaveAttribute("href", "/runs/r1?stage=0");
    expect(screen.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
  });

  it("shows other roles' items only under Everyone, without decision buttons", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([{ ...approval, role: "tech-lead", stage: 2 }]) });
    renderWith(<HomePage />, { api, roles: ["pm"] });
    expect(await screen.findByText(/You're all caught up/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Everyone" }));
    expect(await screen.findByText("For tech-lead")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
  });
});

describe("Waiting bell", () => {
  it("counts what waits on you and lets you approve from it", async () => {
    const api = fakeApi({
      inbox: vi.fn().mockResolvedValue([approval, { ...approval, id: "a2", role: "tech-lead" }]),
      decide: vi.fn().mockResolvedValue({ ...approval, status: "approved" }),
    });
    renderWith(<WaitingBell />, { api, roles: ["pm"] });
    const bell = await screen.findByRole("button", { name: "1 waiting for you" });
    await userEvent.click(bell);
    const pop = screen.getByRole("dialog", { name: "Waiting for you" });
    expect(within(pop).getByText("Receipts")).toBeInTheDocument();
    await userEvent.click(within(pop).getByRole("button", { name: /^Approve/ }));
    expect(api.decide).toHaveBeenCalledWith("a1", { decision: "approve" });
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says when nothing is waiting", async () => {
    renderWith(<WaitingBell />);
    await userEvent.click(await screen.findByRole("button", { name: "Nothing waiting for you" }));
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
  });
});

describe("Stages 3 to 14", () => {
  it("opens every stage: none is greyed out", async () => {
    renderRun(stageDetail());
    const rail = await screen.findByRole("navigation", { name: "Pipeline stages" });
    for (const n of [3, 8, 12, 14]) {
      const b = within(rail).getByRole("button", { name: new RegExp(`^Stage ${n}, `) });
      expect(b).toBeEnabled();
      expect(b.getAttribute("aria-label") ?? b.textContent).not.toMatch(/coming soon/);
    }
  });

  const open = (n: number, output: unknown, story = "") => {
    const detail = stageDetail({ ...stage(n, { status: "waiting", agent: "a", current_version: 1, summary: "s", story_id: story }), output: output as StageDetail["output"], approvals: [] });
    const api = fakeApi({ getRun: vi.fn().mockResolvedValue(runDetail({ current_stage: n })), getStage: vi.fn().mockResolvedValue(detail) });
    renderWith(<ChatPanelProvider><RunDetailPage /></ChatPanelProvider>, { api, path: `/runs/r1?stage=${n}${story ? `&story=${story}` : ""}`, route: "/runs/:runId" });
  };

  it("shows the architecture: runtime, parts, decisions and data", async () => {
    open(3, architectureFor("Receipts", 1));
    expect(await screen.findByText("Python")).toBeInTheDocument();
    expect(screen.getByText("Send after settlement, not at authorisation")).toBeInTheDocument();
    expect(screen.getByText("receipt_settings")).toBeInTheDocument();
    expect(screen.getByText(/Merchants can check and resend/)).toBeInTheDocument();
  });

  it("shows the design document: research, personas, screen notes with measured checks, review and hand-off", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} }); // the prototype measures its frame
    const d = { ...designFor("Receipts", 1), architecture: { nodes: [], edges: [] }, decisions: [], api_changes: [], pack: designPackFor("Receipts") };
    open(2, d);
    const user = userEvent.setup();
    expect(await screen.findByRole("tab", { name: /Research/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("UX success measures")).toBeInTheDocument();
    expect(screen.getAllByText("guess").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: /Personas/ }));
    expect(screen.getByText("Lena, Owner of a small bakery chain")).toBeInTheDocument();
    expect(screen.getByText("Journey: Fix a failed receipt (Lena)")).toBeInTheDocument();
    expect(screen.getByText("Status board (chosen)")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Screens/ }));
    expect(screen.getByText(/Large text is required/)).toBeInTheDocument();
    expect(screen.getAllByText("fitts").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Measured in the code, not taken from the notes/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: /Review/ }));
    expect(screen.getByText("Review: 84/100")).toBeInTheDocument();
    expect(screen.getByText("Help and documentation")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Hand off/ }));
    expect(screen.getByText("receipt_resent")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Structure/ }));
    expect(screen.getByText("Traceability")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download document/ })).toBeInTheDocument();
  });

  it("says when the design has no architecture without a coming-soon box", async () => {
    const d = { ...designFor("Receipts", 1), architecture: { nodes: [], edges: [] }, decisions: [], api_changes: [] };
    open(2, d);
    expect(await screen.findByText(/Approving the design lets the Architect/)).toBeInTheDocument();
    expect(screen.queryByText(/Not produced yet/)).not.toBeInTheDocument();
  });

  const story = { id: "S-1", title: "List", service: "fitness" };
  const pr = { number: 0, title: "S-1: change", url: "", repo: "fitness", branch: "shipyard/s-1", status: "draft", checks: "pending", additions: 3, deletions: 0, files: 1 };

  it("without GitHub, CI says so and shows the change kept with the run", async () => {
    open(12, {
      story, pr, checks: [{ name: "Unit tests", status: "passed", seconds: 0 }], workflow_added: false, merge: { state: "blocked" },
      github: false, note: "GitHub isn't connected, so the code stays with this run.", change_files: [{ path: "src/list.js", content: "export const list = []\n" }, { path: "src/db.js", content: "\u2026 (line hidden)", hidden_lines: 1 }],
    }, "S-1");
    expect(await screen.findByText("Not on GitHub.")).toBeInTheDocument();
    expect(screen.getByText(/pull request not opened yet/)).toBeInTheDocument();
    expect(screen.queryByText(/#0/)).not.toBeInTheDocument();
    expect(screen.getByText("src/list.js")).toBeInTheDocument();
    expect(screen.getByText(/1 line hidden: looks like a key or password/)).toBeInTheDocument();
  });

  it("says coverage isn't measured, and why a stage waits for a person", async () => {
    open(9, {
      story, pr, added: [{ file: "test/list.test.js", name: "lists items", status: "failed" }], totals: { passed: 0, failed: 1, skipped: 0, seconds: 2 },
      coverage: { pct: 0, threshold: 0, covered: 0, changed: 1, files: [], measured: false }, trace: [], stop: "Tests fail in the sandbox.",
    }, "S-1");
    expect(await screen.findByText("Not measured")).toBeInTheDocument();
    expect(screen.getByText("Waiting for a person.")).toBeInTheDocument();
    expect(screen.getByText(/Tests fail in the sandbox/)).toBeInTheDocument();
  });
});

describe("Platform pages", () => {
  const settings = {
    providers: [{ name: "Groq", models: ["gpt-oss-120b"], status: "connected", secret: "agentready-groq", latency_ms: 400 }],
    github: { connected: true, account: "someone", repos: ["someone/nova-payments-service"], scopes: ["contents: write"], secret: "agentready-github" },
    defaults: { mode: "review", autopilot_promotes: false, autopilot_merges: true, sandbox_minutes: 20 },
    people: [{ name: "ada", email: "ada@nova.test", roles: ["platform-admin"] }],
  };

  const conns = (can_change: boolean) => ({
    connections: [{ id: "groq", name: "Groq", group: "models", used_by: "model-gateway", keychain: "agentready-groq", get_key: "https://console.groq.com/keys", free: "Free plan", source: "keychain" }],
    log: [],
    can_change,
    managed: true,
  });

  it("settings show where each key comes from, and only admins get a key field", async () => {
    renderWith(<SettingsPage />, { api: fakeApi({ getSettings: vi.fn().mockResolvedValue(settings), listConnections: vi.fn().mockResolvedValue(conns(false)) }), roles: ["pm"] });
    expect(await screen.findByText("Key from Keychain")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add key|Replace/ })).not.toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Use the Keychain" }));
    expect(screen.getByText(/agentready-groq/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Autopilot promotes/ })).toBeDisabled();
  });

  it("a platform admin adds a key, and the field is cleared", async () => {
    const setConnection = vi.fn().mockResolvedValue(conns(true));
    renderWith(<SettingsPage />, { api: fakeApi({ getSettings: vi.fn().mockResolvedValue(settings), listConnections: vi.fn().mockResolvedValue(conns(true)), setConnection }), roles: ["platform-admin"] });
    await userEvent.click(await screen.findByRole("button", { name: "Add key" }));
    const field = screen.getByLabelText("Groq key");
    expect(field).toHaveAttribute("type", "password");
    await userEvent.type(field, "gsk-test-0123456789");
    await userEvent.click(screen.getByRole("button", { name: "Check and save" }));
    expect(setConnection).toHaveBeenCalledWith("groq", "gsk-test-0123456789");
    expect(screen.queryByLabelText("Groq key")).not.toBeInTheDocument();
  });

  it("a platform admin changes run defaults", async () => {
    const api = fakeApi({ getSettings: vi.fn().mockResolvedValue(settings), updateSettings: vi.fn().mockResolvedValue(settings) });
    renderWith(<SettingsPage />, { api, roles: ["platform-admin"] });
    await userEvent.click(await screen.findByRole("checkbox", { name: /Autopilot promotes/ }));
    expect(api.updateSettings).toHaveBeenCalledWith({ autopilot_promotes: true });
  });

  it("the backlog puts each story in its column", async () => {
    const item = (id: string, stage: number, status: string) => ({ id, run_id: "r1", run_title: "Receipts", title: `Story ${id}`, service: "payments-service", size: "S", stage, status, updated_at: now });
    renderWith(<BacklogPage />, { api: fakeApi({ listStories: vi.fn().mockResolvedValue([item("S1", 6, "pending"), item("S2", 8, "running"), item("S3", 14, "done")]) }) });
    expect(within(await screen.findByRole("region", { name: "Planned" })).getByText("Story S1")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Coding" })).getByText("Story S2")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Delivered" })).getByText("Story S3")).toBeInTheDocument();
  });
});
