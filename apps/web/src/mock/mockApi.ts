// An in-memory platform for designing and demoing the UI without the cluster (npm run dev:mock).
// Agents are simulated: each stage checks readiness, "works" for a few seconds, then pauses or moves on
// according to the run mode, just like RunWorkflow. Nothing here ships in the production bundle.
import type {
  Api,
  Approval,
  Control,
  CreateRun,
  Decision,
  Readiness,
  ReadinessItem,
  RunDetail,
  StageDetail,
  StageEvent,
  StageEventIn,
  Version,
} from "../api/client";
import { STAGES } from "../stages";

type Sim = { stage: number; step: "check" | "run"; until: number; reason?: string };
interface MockRun {
  run: RunDetail;
  stages: StageDetail[];
  outputs: Record<number, Version[]>;
  sim: Sim | null;
}

const LIVE_STAGES = 2; // stages 0 and 1 run today; later stages show what comes next.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const latency = () => sleep(120 + Math.random() * 180);
const iso = (minsAgo = 0) => new Date(Date.now() - minsAgo * 60_000).toISOString();
let seq = 1;
const uid = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;
const clone = <T,>(v: T): T => structuredClone(v);

export function createMockApi(currentUser: () => string): Api {
  const runs: MockRun[] = [];
  const approvals: Approval[] = [];

  // ---------- output generators ----------
  function mrdFor(title: string, brief: string) {
    const topic = title.toLowerCase();
    return {
      mrd: {
        summary: `${brief.split(".")[0]}. Merchants expect ${topic} to work out of the box; today the gap costs support time and customer trust.`,
        problem: [
          { text: "Support teams spend hours a week re-sending payment documents by hand.", sources: ["S1"] },
          { text: "Customers who don't get a receipt contact the merchant, not the payment provider.", sources: ["S2", "S3"] },
        ],
        customers: [
          { text: "Online merchants with 50–5,000 card payments a month, mostly in retail and services.", sources: ["S3"] },
          { text: "Finance staff who reconcile payments at month end.", sources: [] },
        ],
        market: [{ text: "Digital receipts are now the default in most EU card markets; paper is the exception.", sources: ["S4"] }],
        competitors: [
          { name: "Stripe", offering: "Automatic email receipts with branding", gap: "No ledger link for reconciliation", sources: ["S5"] },
          { name: "Adyen", offering: "Receipts through the merchant's own systems", gap: "Needs integration work", sources: ["S6"] },
          { name: "Mollie", offering: "Simple receipts for small merchants", gap: "Limited languages", sources: [] },
        ],
        differentiation: [{ text: "Receipts tied to the ledger entry, so finance can reconcile from the receipt itself.", sources: [] }],
        risks: [{ text: "Email deliverability; receipts landing in spam erodes trust.", sources: ["S2"] }],
        open_questions: ["Should receipts be sent automatically, or on request?", "Which languages are required at launch?"],
      },
      sources: [
        { id: "S1", title: "The hidden cost of manual receipts", url: "https://example.org/manual-receipts", excerpt: "Support teams report that receipt requests are among the most common tickets…" },
        { id: "S2", title: "Email deliverability for transactional mail", url: "https://example.org/deliverability", excerpt: "Transactional emails such as receipts have different deliverability needs…" },
        { id: "S3", title: "Small merchant payments survey 2026", url: "https://example.org/survey-2026", excerpt: "Of 1,200 merchants surveyed, most process between 50 and 5,000 payments…" },
        { id: "S4", title: "Digital receipts in Europe", url: "https://example.org/eu-receipts", excerpt: "Across the EU, digital receipts are increasingly the default…" },
        { id: "S5", title: "Stripe: email receipts", url: "https://docs.stripe.com/receipts", excerpt: "Stripe can automatically send email receipts to your customers…" },
        { id: "S6", title: "Adyen: receipts", url: "https://docs.adyen.com/receipts", excerpt: "Generate receipts from your own system using payment data…" },
      ],
      queries: [`${topic} merchants problem`, `${topic} software competitors`, `digital ${topic} market Europe`],
      prd_draft: prdText(title, 1),
      prd_title: title,
      assumptions: ["Receipts are email only at launch", "English, German and French at launch"],
      web_research: true,
    };
  }

  function prdText(title: string, v: number) {
    return `# PRD: ${title}

## Problem
Merchants on Nova can't send customers a document for a payment, so support re-sends them by hand: about 40 tickets a week.

## Users
- Online merchants, in the Nova dashboard.
- Merchant finance staff, who reconcile payments.

## Goals
| Goal | Metric | Baseline | Target | By |
|---|---|---|---|---|
| Fewer manual re-sends | Tickets tagged "receipt" per week | 40 | 5 | 60 days after launch |
| Merchants turn it on | Merchants with receipts enabled | 0% | 60% | 90 days after launch |

## Non-goals
- Paper receipts and printing.
- SMS delivery.

## Requirements
1. A receipt is emailed to the customer when a card payment succeeds.
   - Acceptance: Given a successful payment with a customer email, when it settles, then the customer gets a receipt within 1 minute.
2. Merchants can turn receipts on or off and add their logo.
   - Acceptance: Given receipts are off, when a payment succeeds, then no email is sent.
3. Receipts link to the ledger entry.${v > 1 ? "\n4. Receipts are available in English, German and French.\n   - Acceptance: Given a customer locale of de, when a receipt is sent, then it is in German." : ""}

## Constraints
- Card numbers are never shown beyond the last 4 digits.
- GDPR: customer emails are kept only as long as the payment record.

## Open questions
- ${v > 1 ? "None blocking." : "Which languages are required at launch?"}`;
  }

  function prdOutput(title: string, v: number, answered: { question: string; answer: string; user?: string }[]) {
    const questions =
      v > 1
        ? [{ section: "Requirements", question: "Should merchants be able to resend a receipt from the dashboard?", blocking: false, why: "Support may still need it for lost emails." }]
        : [
            { section: "Requirements", question: "Which languages are required at launch?", blocking: true, why: "Templates and translation work depend on it." },
            { section: "Requirements", question: "Is requirement 3 (ledger link) a link the customer sees, or only finance?", blocking: true, why: "It changes what data leaves the platform." },
            { section: "Goals", question: "Is 60% adoption in 90 days realistic for small merchants?", blocking: false, why: "Opt-in features usually adopt slower." },
          ];
    return {
      prd: prdText(title, v),
      review: {
        summary: v > 1 ? "Clear, short and testable. One optional question left; ready for design." : "A clear problem with measurable goals, but two decisions block design.",
        ready_for_design: v > 1,
        missing_sections: [],
        questions,
        suggested_edits:
          v > 1
            ? []
            : [{ section: "Requirements", current: "Receipts link to the ledger entry.", suggested: "Finance staff can open the ledger entry from a receipt in the dashboard.", reason: "Says who and where; testable." }],
      },
      answered,
      words: v > 1 ? 236 : 214,
    };
  }

  // ---------- helpers ----------
  const find = (id: string) => {
    const r = runs.find((x) => x.run.id === id);
    if (!r) throw Object.assign(new Error("Not found: the run doesn't exist."), { status: 404 });
    return r;
  };
  const stageOf = (m: MockRun, n: number) => m.stages[n];
  const syncRun = (m: MockRun) => {
    m.run.stages = m.stages.map(({ versions: _v, readiness: _r, events: _e, approvals: _a, ...s }) => s);
    m.run.cost_usd = Number(m.stages.reduce((t, s) => t + s.cost_usd, 0).toFixed(4));
  };
  const addEvent = (s: StageDetail, kind: StageEvent["kind"], text?: string, payload?: Record<string, unknown>, actor = currentUser()): StageEvent => {
    const e: StageEvent = { id: seq++, kind, text, payload, actor, created_at: iso() };
    s.events.push(e);
    return e;
  };
  const openApproval = (m: MockRun, n: number, kind: Approval["kind"], summary: string) => {
    const s = stageOf(m, n);
    const a: Approval = {
      id: uid(), run_id: m.run.id, run_title: m.run.title, story_id: "", stage: n, kind, role: STAGES[n].role,
      version: s.current_version, status: "waiting", summary, created_at: iso(),
    };
    approvals.unshift(a);
    s.approvals.unshift(a);
  };
  const closeApprovals = (m: MockRun, n: number, status: Approval["status"], by?: string, reason?: string) => {
    for (const a of approvals.filter((x) => x.run_id === m.run.id && x.stage === n && x.status === "waiting")) {
      a.status = status;
      a.decided_by = by;
      a.reason = reason;
      a.decided_at = iso();
    }
  };

  function startStage(m: MockRun, n: number, reason?: string) {
    const s = stageOf(m, n);
    s.status = "checking";
    s.error = undefined;
    m.run.current_stage = n;
    m.run.status = "running";
    m.sim = { stage: n, step: "check", until: Date.now() + 1600, reason };
    syncRun(m);
  }

  function readinessFor(m: MockRun, n: number): Readiness {
    const s = stageOf(m, n);
    const resolved = s.events.filter((e) => e.kind === "resolve");
    const answeredIds = new Set(resolved.flatMap((e) => ((e.payload?.answers as { item_id: string }[]) ?? []).map((a) => a.item_id)));
    const accepted = new Set(resolved.flatMap((e) => ((e.payload?.accepted_risks as { item_id: string }[]) ?? []).map((a) => a.item_id)));
    const items: ReadinessItem[] =
      n === 0
        ? [
            { id: "brief.present", kind: "content", title: "A brief describing the idea", status: "pass", blocking: true, owner_role: "pm", evidence: `Brief is ${m.run.brief.length} characters.` },
            { id: "gateway.models", kind: "access", title: "A model provider is available", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "3 providers healthy." },
            { id: "web.search", kind: "access", title: "Web research is available", status: "pass", blocking: false, owner_role: "platform-admin", evidence: "Search answered in 0.8 s." },
            m.run.brief.length < 60
              ? { id: "brief.specific", kind: "semantic", title: "The brief says who has the problem and what it is", status: "fail", blocking: true, owner_role: "pm", evidence: "The brief names a feature but not who needs it or why.", question: "Who has this problem, and what does it cost them today?", resolutions: ["answer"] }
              : { id: "brief.specific", kind: "semantic", title: "The brief says who has the problem and what it is", status: "pass", blocking: true, owner_role: "pm", evidence: "Names merchants and the manual work it causes." },
          ]
        : [
            { id: "prd.present", kind: "artifact", title: "A PRD to review", status: "pass", blocking: true, owner_role: "pm", evidence: "PRD has 214 words." },
            { id: "gateway.models", kind: "access", title: "A model provider is available", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "3 providers healthy." },
            { id: "prd.length", kind: "content", title: "Short enough for agents (under 2,000 words)", status: "pass", blocking: false, owner_role: "pm", evidence: "214 words." },
          ];
    for (const i of items) {
      if (i.status !== "fail") continue;
      if (answeredIds.has(i.id)) {
        i.status = "resolved";
        i.answer = ((resolved.at(-1)?.payload?.answers as { item_id: string; answer: string }[]) ?? []).find((a) => a.item_id === i.id)?.answer;
      } else if (accepted.has(i.id)) i.status = "accepted";
    }
    return { id: uid(), agent: STAGES[n].number === 0 ? "research-agent" : "prd-reviewer", ready: !items.some((i) => i.blocking && i.status === "fail"), items, cost_usd: n === 0 ? 0.0002 : 0, created_at: iso() };
  }

  function tick() {
    const now = Date.now();
    for (const m of runs) {
      if (!m.sim || m.run.paused || now < m.sim.until) continue;
      const { stage: n, step, reason } = m.sim;
      const s = stageOf(m, n);
      if (step === "check") {
        const rep = readinessFor(m, n);
        s.readiness.unshift(rep);
        if (!rep.ready) {
          s.status = "needs_input";
          m.run.status = "needs_input";
          m.sim = null;
          openApproval(m, n, "needs_input", `${rep.items.filter((i) => i.blocking && i.status === "fail").length} thing missing before the agent can start`);
        } else {
          s.status = "running";
          s.agent = rep.agent;
          s.started_at = iso();
          m.sim = { stage: n, step: "run", until: now + (n === 0 ? 7000 : 5000), reason };
        }
      } else {
        const v = s.current_version + 1;
        const prevAnswered = ((m.outputs[1]?.at(-1)?.output as { answered?: [] })?.answered ?? []) as { question: string; answer: string }[];
        const newAnswers = s.events.filter((e) => e.kind === "answer").flatMap((e) => ((e.payload?.answers as { question: string; answer: string }[]) ?? []).map((a) => ({ ...a, user: e.actor })));
        const output = n === 0 ? mrdFor(m.run.title, m.run.brief) : prdOutput(m.run.title, v, n === 1 ? [...prevAnswered.filter((p) => !newAnswers.some((a) => a.question === p.question)), ...newAnswers] : []);
        const summary = n === 0 ? "MRD from 6 web sources, 3 competitors, 5 cited claims; PRD drafted" : v > 1 ? "1 question (0 blocking), 0 suggested edits" : "3 questions (2 blocking), 1 suggested edit";
        const cost = n === 0 ? 0.0121 : 0.0043;
        const model = n === 0 ? "gpt-oss-120b" : "nemotron-super-120b";
        const ver: Version = { version: v, source: "agent", summary, agent: s.agent, model, cost_usd: cost, latency_ms: 5200, reason, created_by: s.agent ?? "agent", created_at: iso(), output: output as unknown as Record<string, unknown>, input_versions: {} };
        (m.outputs[n] ??= []).push(ver);
        const { output: _o, input_versions: _i, ...meta } = ver;
        s.versions.push(meta);
        s.current_version = v;
        s.output = ver.output;
        s.summary = summary;
        s.model = model;
        s.cost_usd = Number((s.cost_usd + cost).toFixed(4));
        s.finished_at = iso();
        m.sim = null;
        checkpoint(m, n);
      }
      syncRun(m);
    }
  }
  setInterval(tick, 400);

  function checkpoint(m: MockRun, n: number) {
    const s = stageOf(m, n);
    const pause = m.run.mode === "review" || (m.run.mode === "custom" && m.run.pause_after.includes(n));
    if (pause) {
      s.status = "waiting";
      m.run.status = "waiting";
      openApproval(m, n, "approval", s.summary ?? "");
    } else approveStage(m, n, "autopilot");
  }

  function approveStage(m: MockRun, n: number, by: string) {
    const s = stageOf(m, n);
    s.status = "done";
    s.approved_version = s.current_version;
    closeApprovals(m, n, "approved", by);
    if (by !== "autopilot") addEvent(s, "approve", undefined, { version: s.current_version }, by);
    if (n + 1 >= LIVE_STAGES) {
      m.run.status = "completed";
      m.run.current_stage = n;
    } else startStage(m, n + 1);
    syncRun(m);
  }

  // ---------- seed ----------
  function newRun(input: CreateRun & { created_by?: string; minsAgo?: number }): MockRun {
    const id = uid();
    const idea = input.start_from === "idea";
    const run: RunDetail = {
      id, title: input.title, status: "running", current_stage: idea ? 0 : 1, start_from: idea ? "idea" : "prd",
      mode: input.mode ?? "review", pause_after: input.pause_after ?? [], paused: false, created_by: input.created_by ?? currentUser(),
      created_at: iso(input.minsAgo ?? 0), cost_usd: 0, prd: input.prd ?? "", brief: input.brief ?? "", stages: [],
    };
    const stages: StageDetail[] = STAGES.map((d) => ({
      number: d.number, story_id: "", name: d.name, status: d.number === 0 && !idea ? "skipped" : "pending",
      current_version: 0, approved_version: 0, cost_usd: 0, versions: [], readiness: [], events: [], approvals: [],
    }));
    const m: MockRun = { run, stages, outputs: {}, sim: null };
    runs.unshift(m);
    syncRun(m);
    return m;
  }
  function fastForward(m: MockRun, until: (m: MockRun) => boolean) {
    for (let i = 0; i < 40 && !until(m); i++) {
      if (m.sim) m.sim.until = 0;
      tick();
    }
  }

  const brief = "Online merchants on Nova can't send customers a receipt for a card payment, so support staff re-send receipts by hand.";
  const done = newRun({ title: "Partial refunds", start_from: "idea", brief, created_by: "priya", minsAgo: 60 * 26 });
  startStage(done, 0);
  fastForward(done, (m) => m.run.status === "waiting");
  approveStage(done, 0, "priya");
  fastForward(done, (m) => m.run.status === "waiting");
  approveStage(done, 1, "priya");

  const rej = newRun({ title: "Dispute evidence upload", start_from: "prd", prd: prdText("Dispute evidence upload", 1), created_by: "priya", minsAgo: 60 * 50 });
  startStage(rej, 1);
  fastForward(rej, (m) => m.run.status === "waiting");
  closeApprovals(rej, 1, "rejected", "priya", "Legal hasn't approved storing evidence files yet.");
  rej.stages[1].status = "rejected";
  rej.run.status = "rejected";
  addEvent(rej.stages[1], "reject", "Legal hasn't approved storing evidence files yet.", undefined, "priya");
  syncRun(rej);

  const busy = newRun({ title: "Refund webhooks", start_from: "prd", prd: prdText("Refund webhooks", 1), mode: "autopilot", created_by: "tom", minsAgo: 3 });
  startStage(busy, 1);
  busy.sim = { stage: 1, step: "run", until: Date.now() + 60_000 * 60 };
  busy.stages[1].status = "running";
  busy.stages[1].agent = "prd-reviewer";
  busy.stages[1].readiness.unshift(readinessFor(busy, 1));
  syncRun(busy);

  const blocked = newRun({ title: "Payout schedule", start_from: "idea", brief: "Better payout schedules.", created_by: "priya", minsAgo: 12 });
  startStage(blocked, 0);
  fastForward(blocked, (m) => m.run.status === "needs_input");

  const waiting = newRun({ title: "Receipts for payments", start_from: "idea", brief, created_by: "priya", minsAgo: 34 });
  startStage(waiting, 0);
  fastForward(waiting, (m) => m.run.status === "waiting");
  approveStage(waiting, 0, "priya");
  fastForward(waiting, (m) => m.run.status === "waiting");

  // ---------- the API ----------
  const ok = async <T,>(v: T) => {
    await latency();
    return clone(v);
  };

  return {
    listRuns: () => ok(runs.map(({ run: { stages: _s, prd: _p, brief: _b, ...r } }) => r)),
    getRun: async (id) => ok(find(id).run),
    createRun: async (body) => {
      if (!body.title?.trim()) throw new Error("A title is required.");
      const m = newRun(body);
      startStage(m, body.start_from === "idea" ? 0 : 1);
      return ok(m.run);
    },
    inbox: () => ok(approvals.filter((a) => a.status === "waiting")),
    decide: async (id, d: Decision) => {
      const a = approvals.find((x) => x.id === id);
      if (!a || a.status !== "waiting") throw new Error("This item was already decided.");
      const m = find(a.run_id);
      if (d.decision === "approve") approveStage(m, a.stage, currentUser());
      else {
        closeApprovals(m, a.stage, "rejected", currentUser(), d.reason);
        m.stages[a.stage].status = "rejected";
        m.run.status = "rejected";
        addEvent(m.stages[a.stage], "reject", d.reason);
        syncRun(m);
      }
      return ok(a);
    },
    control: async (id, c: Control) => {
      const m = find(id);
      const s = m.stages[m.run.current_stage];
      let e: StageEvent;
      if (c.action === "pause") {
        m.run.paused = true;
        e = addEvent(s, "pause");
      } else if (c.action === "resume") {
        m.run.paused = false;
        e = addEvent(s, "resume");
      } else {
        m.run.mode = c.mode ?? m.run.mode;
        if (c.pause_after) m.run.pause_after = c.pause_after;
        e = addEvent(s, "mode", undefined, { mode: m.run.mode });
        const open = approvals.find((a) => a.run_id === id && a.status === "waiting" && a.kind === "approval");
        if (m.run.mode === "autopilot" && open) approveStage(m, open.stage, "autopilot");
      }
      syncRun(m);
      return ok(e);
    },
    getStage: async (id, n) => ok(find(id).stages[n]),
    getVersion: async (id, n, v) => {
      const ver = find(id).outputs[n]?.find((x) => x.version === v);
      if (!ver) throw new Error("That version doesn't exist.");
      return ok(ver);
    },
    stageEvent: async (id, n, body: StageEventIn) => {
      const m = find(id);
      const s = m.stages[n];
      if (["completed", "rejected", "failed"].includes(m.run.status)) throw new Error(`This run is ${m.run.status}; start a new run to change it.`);
      const e = addEvent(s, body.kind, body.text, { answers: body.answers, accepted_risks: body.accepted_risks });
      if (body.kind === "edit" && body.output) {
        const v = s.current_version + 1;
        const ver: Version = { version: v, source: "human", summary: body.text || "Edited by hand", cost_usd: 0, latency_ms: 0, created_by: currentUser(), created_at: iso(), output: body.output, input_versions: {}, reason: body.text };
        (m.outputs[n] ??= []).push(ver);
        const { output: _o, input_versions: _i, ...meta } = ver;
        s.versions.push(meta);
        s.current_version = v;
        s.output = body.output;
        closeApprovals(m, n, "superseded");
        checkpoint(m, n);
      } else {
        closeApprovals(m, n, body.kind === "resolve" ? "resolved" : "superseded");
        for (const later of m.stages.slice(n + 1)) if (later.status === "done") later.status = "stale";
        startStage(m, n, body.kind === "change" ? body.text : body.kind === "answer" ? "Answers from the PM" : undefined);
      }
      syncRun(m);
      return ok(e);
    },
    ask: async (id, n, question) => {
      const s = find(id).stages[n];
      await sleep(1400);
      const e = addEvent(s, "ask", question, {
        answer:
          n === 1
            ? "Languages block design because the receipt templates, the translation workflow and the locale field on the payment all depend on it. If you answer “English only for now”, design can start today."
            : "The competitor list comes from sources S5 and S6. Mollie has no source, so treat its gap as unverified.",
        model: "gpt-oss-120b",
      });
      return ok(e);
    },
  };
}
