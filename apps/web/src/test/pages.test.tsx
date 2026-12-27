import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Approval, RunDetail, Stage, StageDetail } from "../api/client";
import { InboxPage } from "../pages/InboxPage";
import { NewRunPage } from "../pages/NewRunPage";
import { BacklogPage, SettingsPage } from "../pages/PlatformPages";
import { RunDetailPage } from "../pages/RunDetailPage";
import { RunsPage } from "../pages/RunsPage";
import { STAGES } from "../stages";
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
  renderWith(<RunDetailPage />, { api, roles, path: "/runs/r1", route: "/runs/:runId" });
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
    expect(screen.getByText(/PRD · 1 of 13/)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filter runs" })).toHaveTextContent("Needs a person1");
  });

  it("shows API errors", async () => {
    const api = fakeApi({ listRuns: vi.fn().mockRejectedValue(new Error("unauthorized")) });
    renderWith(<RunsPage />, { api });
    expect(await screen.findByRole("alert")).toHaveTextContent("unauthorized");
  });
});

describe("New run", () => {
  const GOALS = [
    { id: "trust", title: "Merchants trust us with their money", why: "" },
    { id: "cost", title: "Cut run cost", why: "" },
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
    expect(start).toBeDisabled();
    expect(screen.getByRole("button", { name: /A feature/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Straight to the PRD/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.type(screen.getByLabelText("Title"), "Receipts");
    await userEvent.type(screen.getByLabelText("The idea"), "Merchants can't send receipts for payments.");
    await userEvent.click(start);
    expect(api.createRun).toHaveBeenCalledWith({ title: "Receipts", start_from: "brief", mode: "review", kind: "feature", brief: "Merchants can't send receipts for payments." });
    expect(await screen.findByText("navigated")).toBeInTheDocument();
  });

  it("an initiative suggests market research first, with the goal and markets it serves", async () => {
    const api = open();
    await userEvent.click(screen.getByRole("button", { name: /An initiative/ }));
    const research = screen.getByRole("button", { name: /Research the market first/ });
    expect(research).toHaveAttribute("aria-pressed", "true");
    expect(within(research).getByText(/Suggested for an initiative/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Title"), "Sports programmes");
    await userEvent.type(screen.getByLabelText("The idea"), "Offer sports programmes to people who play sports.");
    await userEvent.selectOptions(await screen.findByLabelText(/Which company goal/), "trust");
    await userEvent.type(screen.getByLabelText(/Which markets/), "India, UK; india");
    expect(within(screen.getByLabelText("Markets")).getAllByText(/India|UK/)).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ kind: "initiative", start_from: "idea", goal_id: "trust", markets: ["India", "UK"] }));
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
    expect(screen.getByRole("button", { name: "Start run" })).toBeDisabled();
    await userEvent.clear(prd);
    await userEvent.type(prd, "# PRD: Receipts");
    await userEvent.click(screen.getByRole("button", { name: /Autopilot/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith({ title: "Receipts", start_from: "prd", mode: "autopilot", kind: "feature", prd: "# PRD: Receipts" });
  });

  it("custom mode sends the chosen pauses", async () => {
    const api = open();
    await userEvent.type(screen.getByLabelText("Title"), "Receipts");
    await userEvent.type(screen.getByLabelText("The idea"), "Merchants can't send receipts for payments.");
    await userEvent.click(screen.getByRole("button", { name: /Research the market first/ }));
    await userEvent.click(screen.getByRole("button", { name: /Custom/ }));
    const grid = screen.getByRole("group", { name: "Pause after these stages" });
    await userEvent.click(within(grid).getByLabelText("0 · MRD"));
    await userEvent.click(within(grid).getByLabelText("7 · Build"));
    await userEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(api.createRun).toHaveBeenCalledWith(expect.objectContaining({ mode: "custom", pause_after: [1, 2, 3, 6, 7, 11, 12] }));
  });

  it("refuses without the pm role", () => {
    renderWith(<NewRunPage />, { roles: ["viewer"] });
    expect(screen.getByText(/needs the product manager/)).toBeInTheDocument();
  });
});

describe("Run detail and stage page", () => {
  it("shows 14 stages and the PRD review", async () => {
    renderRun(stageDetail());
    const rail = await screen.findByRole("navigation", { name: "Pipeline stages" });
    expect(within(rail).getAllByRole("button")).toHaveLength(14);
    expect(within(rail).getByRole("button", { name: /^Stage 1, PRD:/ })).toHaveAttribute("aria-current", "step");
    expect(await screen.findByText("Which formats?")).toBeInTheDocument();
    expect(screen.getByText("Not ready yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Review/ })).toHaveAttribute("aria-pressed", "true");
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

  it("requests a change", async () => {
    const api = renderRun(stageDetail());
    await userEvent.type(await screen.findByLabelText(/What should change/), "Drop the SMS requirement");
    await userEvent.click(screen.getByRole("button", { name: "Send change request" }));
    expect(api.stageEvent).toHaveBeenCalledWith("r1", 1, { kind: "change", text: "Drop the SMS requirement" });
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
    await userEvent.click(screen.getByRole("button", { name: /^Next$/ }));
    await userEvent.click(screen.getByRole("button", { name: /Accept the risk instead/ }));
    await userEvent.type(screen.getByLabelText("Why it's fine to go on without: Another thing"), "Not needed for research");
    await userEvent.click(screen.getByRole("button", { name: /Send 2 answers/ }));
    expect(api.stageEvent).toHaveBeenCalledWith("r1", 0, {
      kind: "resolve",
      answers: [{ item_id: "brief.specific", answer: "Online merchants" }],
      accepted_risks: [{ item_id: "x.other", reason: "Not needed for research" }],
    });
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  });

  it("asks a question about the stage", async () => {
    const api = renderRun(stageDetail());
    await userEvent.click(await screen.findByRole("button", { name: "Ask" }));
    await userEvent.type(screen.getByLabelText(/Ask about this stage/), "Why is format blocking?");
    await userEvent.click(screen.getByRole("button", { name: "Send question" }));
    expect(api.ask).toHaveBeenCalledWith("r1", 1, "Why is format blocking?", "");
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

describe("Inbox", () => {
  it("approves", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([approval]), decide: vi.fn().mockResolvedValue({ ...approval, status: "approved" }) });
    renderWith(<InboxPage />, { api });
    await userEvent.click(await screen.findByRole("button", { name: /^Approve/ }));
    expect(api.decide).toHaveBeenCalledWith("a1", { decision: "approve" });
    expect(await screen.findByRole("status")).toHaveTextContent(/Approved PRD/);
  });

  it("needs a reason to reject", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([approval]), decide: vi.fn().mockResolvedValue(approval) });
    renderWith(<InboxPage />, { api });
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const reject = screen.getByRole("button", { name: "Reject" });
    expect(reject).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Why are you rejecting it/), "No formats defined");
    await userEvent.click(reject);
    expect(api.decide).toHaveBeenCalledWith("a1", { decision: "reject", reason: "No formats defined" });
  });

  it("sends needs-input items to the stage to answer", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([{ ...approval, kind: "needs_input", stage: 0 }]) });
    renderWith(<InboxPage />, { api });
    expect(await screen.findByRole("link", { name: /Answer the agent/ })).toHaveAttribute("href", "/runs/r1?stage=0");
    expect(screen.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
  });

  it("shows no decision buttons without the item's role", async () => {
    const api = fakeApi({ inbox: vi.fn().mockResolvedValue([{ ...approval, role: "tech-lead", stage: 2 }]) });
    renderWith(<InboxPage />, { api, roles: ["pm"] });
    expect(await screen.findByText(/Nothing is waiting on you/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Everyone" }));
    expect(await screen.findByText("Waiting on someone with the tech-lead role.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
  });

  it("shows an empty inbox", async () => {
    renderWith(<InboxPage />);
    expect(await screen.findByText(/Nothing is waiting/)).toBeInTheDocument();
  });
});

describe("Per-story stages", () => {
  it("merges a story's pull request from the dock, as the service owner", async () => {
    const ci = {
      pr: { number: 41, title: "Send receipts", url: "https://github.com/x/nova-payments-service/pull/41", repo: "nova-payments-service", branch: "s1", status: "open", additions: 10, deletions: 2, files: 3 },
      checks: [{ name: "test", status: "passed", seconds: 40 }],
      workflow_added: false,
      merge: { state: "ready" },
    };
    const d = stageDetail({
      ...stage(11, { story_id: "S1", status: "waiting", agent: "devops-agent", current_version: 1 }),
      output: ci,
      approvals: [{ ...approval, id: "m1", stage: 11, story_id: "S1", kind: "merge", role: "service-owner" }],
    });
    const run = runDetail({ current_stage: 11, stages: [...runDetail().stages.filter((s) => s.number < 5), ...STAGES.filter((s) => s.perStory).map((s) => stage(s.number, { story_id: "S1", status: s.number < 11 ? "done" : s.number === 11 ? "waiting" : "pending" }))] });
    const api = fakeApi({ getRun: vi.fn().mockResolvedValue(run), getStage: vi.fn().mockResolvedValue(d), decide: vi.fn().mockResolvedValue({}) });
    renderWith(<RunDetailPage />, { api, roles: ["service-owner"], path: "/runs/r1?stage=11&story=S1", route: "/runs/:runId" });
    expect(await screen.findByText(/Ready to merge/)).toBeInTheDocument();
    expect(api.getStage).toHaveBeenCalledWith("r1", 11, "S1");
    const rail = screen.getByRole("navigation", { name: "Pipeline stages" });
    expect(within(rail).getByRole("button", { name: /^Stage 11, CI and merge: Awaiting approval/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Merge #41/ }));
    expect(api.decide).toHaveBeenCalledWith("m1", { decision: "approve" });
  });
});

describe("Platform pages", () => {
  const settings = {
    providers: [{ name: "Groq", models: ["gpt-oss-120b"], status: "connected", secret: "agentready-groq", latency_ms: 400 }],
    github: { connected: true, account: "someone", repos: ["someone/nova-payments-service"], scopes: ["contents: write"], secret: "agentready-github" },
    defaults: { mode: "review", autopilot_promotes: false, autopilot_merges: true, budget_usd: 5, sandbox_minutes: 20 },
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
    renderWith(<BacklogPage />, { api: fakeApi({ listStories: vi.fn().mockResolvedValue([item("S1", 5, "pending"), item("S2", 7, "running"), item("S3", 13, "done")]) }) });
    expect(within(await screen.findByRole("region", { name: "Planned" })).getByText("Story S1")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Building" })).getByText("Story S2")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Delivered" })).getByText("Story S3")).toBeInTheDocument();
  });
});
