// An in-memory platform for designing and demoing the UI without the cluster (npm run dev:mock).
// Agents are simulated: each stage checks readiness, "works" for a few seconds, then pauses or moves on
// according to the run mode and the stage's gate, like RunWorkflow. Stages 5 to 13 run once per story,
// one story at a time (one sandbox). Nothing here ships in the production bundle.
import type {
  Api,
  Approval,
  Control,
  CreateRun,
  Decision,
  Readiness,
  ReadinessItem,
  RunDetail,
  RunScope,
  Stage,
  StageDetail,
  StageEvent,
  StageEventIn,
  Version,
} from "../api/client";
import type { BreakdownOutput, CIOutput, DeployOutput, FixOutput, Story, StoryItem, StoryRef } from "../api/outputs";
import type { Look } from "../api/standards";
import { STAGES } from "../stages";
import * as C from "./content";
import { MRD_STEPS } from "./mrdTemplated";
import type { TemplatedPRD } from "../api/prd";
import { PRD_STEPS } from "./prdTemplated";
import { createStandardsApi } from "./standardsApi";

type Sim = { key: string; step: "check" | "run"; until: number; reason?: string };
type Block = { id: string; evidence: string; question: string };
interface MockRun {
  run: RunDetail;
  order: string[];
  stages: Map<string, StageDetail>;
  outputs: Map<string, Version[]>;
  stories: Story[];
  sim: Sim | null;
  blocks: Map<string, Block[]>;
}

const ROLE_USER: Record<string, string> = { pm: "priya", "tech-lead": "tom", "service-owner": "olga", sre: "sara", "platform-admin": "ada" };
const USER_ROLES: Record<string, string[]> = { priya: ["pm"], tom: ["tech-lead"], olga: ["service-owner"], sara: ["sre"], dana: ["design-lead"], ada: ["pm", "tech-lead", "service-owner", "sre", "platform-admin"], val: ["viewer"] };
const MODEL = ["gpt-oss-120b", "nemotron-super-120b", "claude-sonnet-5-5", "gpt-oss-120b", "gpt-oss-120b", "nemotron-super-120b", "claude-sonnet-5-5", "claude-sonnet-5-5", "gpt-oss-120b", "gpt-oss-120b", "claude-sonnet-5-5", "gpt-oss-120b", "—", "gpt-oss-120b"];
const COST = [0.0121, 0.0043, 0.031, 0.006, 0.003, 0.008, 0.044, 0.082, 0.019, 0.015, 0.021, 0.004, 0, 0.003];
const RUN_MS = [16000, 14000, 5500, 3500, 2500, 3000, 4000, 6000, 3500, 4000, 3000, 3500, 3000, 3500];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const latency = () => sleep(120 + Math.random() * 180);
let skew = 0; // minutes; seeding moves the clock back so seeded history looks real
const iso = (minsAgo = 0) => new Date(Date.now() - (skew + minsAgo) * 60_000).toISOString();
let seq = 1;
const uid = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;
const clone = <T,>(v: T): T => structuredClone(v);
const K = (n: number, story = "") => `${n}:${story}`;
const parse = (key: string) => {
  const [n, story] = key.split(":");
  return { n: Number(n), story };
};
const fail = (status: number, msg: string) => Object.assign(new Error(msg), { status });

export function createMockApi(currentUser: () => string): Api {
  const runs: MockRun[] = [];
  const approvals: Approval[] = [];
  const defaults = C.settings().defaults;

  // ---------- helpers ----------
  const find = (id: string) => runs.find((x) => x.run.id === id) ?? (() => { throw fail(404, "Not found: the run doesn't exist."); })();
  const st = (m: MockRun, key: string) => m.stages.get(key) ?? (() => { throw fail(404, "Not found: that stage doesn't exist."); })();
  const storyRef = (m: MockRun, id: string): StoryRef => {
    const s = m.stories.find((x) => x.id === id);
    return { id, title: s?.title ?? id, service: C.STORY_SERVICE[id] ?? "payments-service" };
  };
  const latest = (m: MockRun, key: string) => m.outputs.get(key)?.at(-1);
  const setOutput = (m: MockRun, key: string, output: object) => {
    const s = st(m, key);
    s.output = output as Record<string, unknown>;
    const v = latest(m, key);
    if (v) v.output = s.output;
  };

  function newStage(n: number, story = "", status: StageDetail["status"] = "pending"): StageDetail {
    return { number: n, story_id: story, name: STAGES[n].name, status, current_version: 0, approved_version: 0, cost_usd: 0, versions: [], readiness: [], events: [], approvals: [] };
  }

  /** Stages 0–4 once per run; 5–13 once per story (placeholders until the stories exist). */
  function rebuildOrder(m: MockRun) {
    const old = m.stages;
    const keys = [0, 1, 2, 3, 4].map((n) => K(n));
    if (m.stories.length) for (const s of m.stories) for (let n = 5; n <= 13; n++) keys.push(K(n, s.id));
    else for (let n = 5; n <= 13; n++) keys.push(K(n));
    m.stages = new Map(keys.map((k) => [k, old.get(k) ?? newStage(parse(k).n, parse(k).story)]));
    m.order = keys;
  }

  const syncRun = (m: MockRun) => {
    m.run.stages = m.order.map((k) => {
      const { versions: _v, readiness: _r, events: _e, approvals: _a, ...s } = st(m, k);
      return s;
    });
    m.run.cost_usd = Number([...m.stages.values()].reduce((t, s) => t + s.cost_usd, 0).toFixed(4));
  };

  const addEvent = (s: StageDetail, kind: StageEvent["kind"], text?: string, payload?: Record<string, unknown>, actor = currentUser()): StageEvent => {
    const e: StageEvent = { id: seq++, kind, text, payload, actor, created_at: iso() };
    s.events.push(e);
    return e;
  };

  const openApproval = (m: MockRun, key: string, kind: Approval["kind"], summary: string, role?: string) => {
    const s = st(m, key);
    const { n, story } = parse(key);
    const a: Approval = {
      id: uid(), run_id: m.run.id, run_title: m.run.title, story_id: story, stage: n, kind, role: role ?? STAGES[n].role,
      version: s.current_version, status: "waiting", summary, created_at: iso(),
    };
    approvals.unshift(a);
    s.approvals.unshift(a);
  };
  const closeApprovals = (m: MockRun, key: string, status: Approval["status"], by?: string, reason?: string) => {
    const { n, story } = parse(key);
    for (const a of approvals.filter((x) => x.run_id === m.run.id && x.stage === n && x.story_id === story && x.status === "waiting")) {
      a.status = status;
      a.decided_by = by;
      a.reason = reason;
      a.decided_at = iso();
    }
  };

  function startStage(m: MockRun, key: string, reason?: string) {
    const s = st(m, key);
    s.status = "checking";
    s.error = undefined;
    m.run.current_stage = s.number;
    m.run.status = "running";
    m.sim = { key, step: "check", until: Date.now() + 1300, reason };
    syncRun(m);
  }

  function readinessFor(m: MockRun, key: string): Readiness {
    const s = st(m, key);
    const { n, story } = parse(key);
    const items: ReadinessItem[] = C.preflightItems(n, { brief: m.run.brief, story: story ? storyRef(m, story) : undefined });
    for (const b of m.blocks.get(key) ?? []) {
      const i = items.find((x) => x.id === b.id);
      if (i) Object.assign(i, { status: "fail", evidence: b.evidence, question: b.question, resolutions: ["answer", "accept_risk"] });
    }
    const resolved = s.events.filter((e) => e.kind === "resolve");
    const answers = resolved.flatMap((e) => (e.payload?.answers as { item_id: string; answer: string }[]) ?? []);
    const accepted = new Set(resolved.flatMap((e) => ((e.payload?.accepted_risks as { item_id: string }[]) ?? []).map((a) => a.item_id)));
    for (const i of items) {
      if (i.status !== "fail") continue;
      const a = answers.findLast((x) => x.item_id === i.id);
      if (a) Object.assign(i, { status: "resolved", answer: a.answer });
      else if (accepted.has(i.id)) i.status = "accepted";
    }
    return { id: uid(), agent: STAGES[n].agent, ready: !items.some((i) => i.blocking && i.status === "fail"), items, cost_usd: items.some((i) => i.kind === "semantic") ? 0.0002 : 0, created_at: iso() };
  }

  function produce(m: MockRun, key: string, v: number): { output: object; summary: string } {
    const { n, story } = parse(key);
    const s = st(m, key);
    const ref = story ? storyRef(m, story) : undefined;
    switch (n) {
      case 0:
        return { output: C.mrdFor(m.run.title, m.run.brief), summary: "MRD: all 14 sections from 8 web sources, 2 segments, 3 personas, 4 competitors, 24 cited points" };
      case 1: {
        const prev = ((latest(m, key)?.output as { answered?: [] })?.answered ?? []) as { question: string; answer: string }[];
        const fresh = s.events.filter((e) => e.kind === "answer").flatMap((e) => ((e.payload?.answers as { question: string; answer: string }[]) ?? []).map((a) => ({ ...a, user: e.actor })));
        const answered = [...prev.filter((p) => !fresh.some((a) => a.question === p.question)), ...fresh];
        const out = C.prdOutput(m.run.title, v, answered);
        const goal = m.run.scope?.goal?.title ?? m.run.scope?.goal_options?.[0]?.title;
        if (goal && "sections" in out) (out as TemplatedPRD).sections.goals.company_goal = goal;
        if (m.run.start_from === "brief" && "sections" in out) {
          const t = out as TemplatedPRD;
          t.from = "idea";
          t.sections.users.assumptions = [...t.sections.users.assumptions, "There's no MRD: Lena, Tom and Amira are assumed from the idea and the product. Confirm them."];
          t.assumptions = [...t.assumptions, t.sections.users.assumptions.at(-1)!];
        }
        return {
          output: out,
          summary:
            v > 1
              ? `PRD: revised 3 of 14 sections, 9 requirements (5 P1), 4 capabilities; readiness 100%, ready for design; 1 question (0 blocking)`
              : "PRD: all 14 sections, 9 requirements (5 P1), 4 capabilities; readiness 91%, gaps first; 3 questions (2 blocking)",
        };
      }
      case 2: {
        const out = C.designFor(m.run.title, v);
        const look = (m.run.product as { look?: Look } | undefined)?.look;
        if (look && out.prototype) {
          // As in real runs: the product's combined look goes on the prototype, not the agent's own choices.
          out.prototype = { ...out.prototype, theme: look.brand, component_styles: look.styles, map_sources: look.maps.length ? look.maps : undefined };
          out.design_system = { ...look.design_system };
        }
        return { output: out, summary: "6 parts, 3 decisions, 4 API changes, 3 screens" + (look ? `, with ${look.design_system.name} v${look.design_system.version}` : "") };
      }
      case 3: {
        const o = C.breakdownFor(m.run.title);
        return { output: o, summary: `${o.stories.length} stories, each one pull request` };
      }
      case 4: {
        const stories = (latest(m, K(3))?.output as unknown as BreakdownOutput)?.stories ?? [];
        const o = C.discoveryFor(stories);
        return { output: o, summary: `${stories.length} stories mapped to ${o.services.length} services; ${o.issues.length} issues opened` };
      }
      case 5: {
        const o = C.repoReadinessFor(ref!);
        const gaps = o.checks.filter((c) => c.status === "fail");
        return { output: o, summary: `${o.repo} scores ${o.score}/100: ${gaps.length} gaps, ${gaps.filter((c) => c.fixable).length} fixable` };
      }
      case 6: {
        const o = C.fixFor(ref!);
        return { output: o, summary: o.prs.length ? `${o.prs.length} fix pull requests; readiness ${o.before} \u2192 ${o.after}` : "Nothing to fix" };
      }
      case 7: {
        const o = C.buildFor(ref!);
        return { output: o, summary: `PR #${o.pr.number}: ${o.files.length} files, +${o.files.reduce((t, f) => t + f.additions, 0)} \u2212${o.files.reduce((t, f) => t + f.deletions, 0)}` };
      }
      case 8:
        return { output: C.testsFor(ref!), summary: "6 tests added; 91% of changed lines covered" };
      case 9: {
        const acc = m.stories.find((x) => x.id === story)?.acceptance ?? [];
        return { output: C.qaFor(ref!, acc), summary: `${acc.length} of ${acc.length} acceptance criteria pass on the preview` };
      }
      case 10:
        return { output: C.securityFor(ref!), summary: "No high-severity findings; the review approves" };
      case 11:
        return { output: C.ciFor(ref!), summary: "4 checks passed; ready to merge" };
      case 12:
        return { output: C.deployFor(ref!), summary: "Staging deployed; production awaits promotion" };
      default:
        return { output: C.verifyFor(ref!), summary: "Healthy for 2 minutes; smoke tests pass" };
    }
  }

  function tick() {
    const now = Date.now();
    for (const m of runs) {
      const sn = m.sim ? parse(m.sim.key).n : -1;
      if (m.sim?.step === "run" && (sn === 0 || sn === 1) && !m.run.paused) {
        // The MRD and PRD run as template steps: show each section written and checked, as the workflow would.
        const done = Math.min(1, 1 - (m.sim.until - now) / RUN_MS[sn]);
        const s = st(m, m.sim.key);
        s.steps = sn === 0 ? mrdSteps(done) : prdSteps(done, s.current_version > 0, m.run.start_from);
      }
      if (!m.sim || m.run.paused || now < m.sim.until) continue;
      const { key, step, reason } = m.sim;
      const s = st(m, key);
      const { n } = parse(key);
      if (step === "check") {
        const rep = readinessFor(m, key);
        s.readiness.unshift(rep);
        if (!rep.ready) {
          const missing = rep.items.filter((i) => i.blocking && i.status === "fail");
          s.status = "needs_input";
          m.run.status = "needs_input";
          m.sim = null;
          openApproval(m, key, "needs_input", missing.length === 1 ? missing[0].title : `${missing.length} things missing before the agent can start`, missing[0].owner_role);
        } else {
          s.status = "running";
          s.agent = rep.agent;
          s.started_at = iso();
          m.sim = { key, step: "run", until: now + RUN_MS[n], reason };
        }
      } else {
        const v = s.current_version + 1;
        const { output, summary } = produce(m, key, v);
        const ver: Version = { version: v, source: "agent", summary, agent: s.agent, model: MODEL[n], cost_usd: COST[n], latency_ms: RUN_MS[n], reason, created_by: s.agent ?? "agent", created_at: iso(), output: output as Record<string, unknown>, input_versions: {} };
        if (!m.outputs.has(key)) m.outputs.set(key, []);
        m.outputs.get(key)!.push(ver);
        const { output: _o, input_versions: _i, ...meta } = ver;
        s.versions.push(meta);
        s.current_version = v;
        s.output = ver.output;
        s.summary = summary;
        s.model = MODEL[n];
        s.cost_usd = Number((s.cost_usd + COST[n]).toFixed(4));
        s.finished_at = iso();
        m.sim = null;
        checkpoint(m, key);
      }
      syncRun(m);
    }
  }
  setInterval(tick, 400);

  /** The MRD's steps at a point in its run (0 to 1). Personas is redone once, the way a real check sends a section back. */
  function mrdSteps(progress: number): Stage["steps"] {
    const slots = MRD_STEPS.length + 1; // personas takes two slots: the first try and the redo
    const at = progress * slots;
    let slot = 0;
    return MRD_STEPS.map((x) => {
      const span = x.key === "personas" ? 2 : 1;
      const start = slot;
      slot += span;
      if (at >= slot) return { key: x.key, title: x.title, status: "done" as const, attempts: span };
      if (at < start) return { key: x.key, title: x.title, status: "pending" as const };
      if (x.key === "personas" && at >= start + 1) {
        return { key: x.key, title: x.title, status: "redoing" as const, attempts: 2, problems: ["Segment 'Growing online shops' is B2B: add both the buyer and the user."] };
      }
      return { key: x.key, title: x.title, status: "writing" as const, attempts: 1 };
    });
  }

  /** The PRD's steps at a point in its run. A revision from answers keeps the sections the answers don't touch;
   * the first version redoes Requirements once, the way a real check sends a vague requirement back. */
  function prdSteps(progress: number, revision: boolean, from: RunDetail["start_from"] = "idea"): Stage["steps"] {
    const reading = from === "brief" ? "Reading the idea" : from === "prd" ? "Reading your PRD" : "Reading the MRD";
    const redo = new Set(["goals", "requirements", "summary"]);
    const work = PRD_STEPS.filter((x) => !revision || redo.has(x.key) || x.key === "research" || x.key === "finish");
    const slots = work.length + (revision ? 0 : 1);
    const at = progress * slots;
    let slot = 0;
    const state = new Map<string, NonNullable<Stage["steps"]>[number]>();
    for (const x of work) {
      const span = !revision && x.key === "requirements" ? 2 : 1;
      const start = slot;
      slot += span;
      if (at >= slot) state.set(x.key, { key: x.key, title: x.title, status: "done", attempts: span });
      else if (at < start) state.set(x.key, { key: x.key, title: x.title, status: "pending" });
      else if (span === 2 && at >= start + 1) state.set(x.key, { key: x.key, title: x.title, status: "redoing", attempts: 2, problems: ["FR-03: 'fast' isn't testable; say how much with a number: 'Receipts arrive fast'"] });
      else state.set(x.key, { key: x.key, title: x.title, status: "writing", attempts: 1 });
    }
    return PRD_STEPS.map((x) => state.get(x.key) ?? { key: x.key, title: x.title, status: "kept" as const }).map((x) => (x.key === "research" ? { ...x, title: reading } : x));
  }

  function checkpoint(m: MockRun, key: string) {
    const s = st(m, key);
    const { n } = parse(key);
    const gate = STAGES[n].gate;
    let pause: boolean;
    if (m.run.mode === "review") pause = gate !== "auto";
    else if (m.run.mode === "custom") pause = m.run.pause_after.includes(n) || (gate === "promote" && !defaults.autopilot_promotes);
    else pause = (gate === "promote" && !defaults.autopilot_promotes) || (gate === "merge" && !defaults.autopilot_merges);
    if (n === 6 && !(s.output as unknown as FixOutput)?.prs?.length) pause = false;
    if (!pause) return approveStage(m, key, "autopilot");
    s.status = "waiting";
    m.run.status = "waiting";
    const kind = gate === "merge" ? "merge" : gate === "promote" ? "promote" : "approval";
    const summary =
      n === 6
        ? `Merge ${(s.output as unknown as FixOutput).prs.length} fix pull requests`
        : n === 11
          ? `Merge #${(s.output as unknown as CIOutput).pr.number} into main`
          : n === 12
            ? `Promote ${(s.output as unknown as DeployOutput).release.version} to production`
            : (s.summary ?? "");
    openApproval(m, key, kind, summary);
  }

  function nextKey(m: MockRun, key: string) {
    const i = m.order.indexOf(key);
    return m.order.slice(i + 1).find((k) => !["done", "skipped"].includes(st(m, k).status));
  }

  function approveStage(m: MockRun, key: string, by: string) {
    const s = st(m, key);
    const { n, story } = parse(key);
    // What approving does, beyond "approved": merges, promotions, and the stories themselves.
    if (n === 3) {
      m.stories = clone((s.output as unknown as BreakdownOutput).stories);
      rebuildOrder(m);
    } else if (n === 6) {
      const o = s.output as unknown as FixOutput;
      setOutput(m, key, { ...o, prs: o.prs.map((p) => ({ ...p, status: "merged" })) });
    } else if (n === 11) {
      setOutput(m, key, C.ciFor(storyRef(m, story), true, by === "autopilot" ? "devops-agent" : by));
    } else if (n === 12) {
      setOutput(m, key, C.deployFor(storyRef(m, story), true));
    }
    s.status = "done";
    s.approved_version = s.current_version;
    closeApprovals(m, key, "approved", by);
    if (by !== "autopilot") addEvent(s, "approve", undefined, { version: s.current_version }, by);
    const next = nextKey(m, key);
    if (next) startStage(m, next);
    else {
      m.run.status = "completed";
      m.run.current_stage = 13;
      m.sim = null;
    }
    syncRun(m);
  }

  // ---------- seeding ----------
  function newRun(input: CreateRun & { created_by?: string; minsAgo?: number }): MockRun {
    const idea = input.start_from === "idea";
    const run: RunDetail = {
      id: uid(), title: input.title, status: "running", current_stage: idea ? 0 : 1, start_from: input.start_from ?? "prd",
      mode: input.mode ?? "review", pause_after: input.pause_after ?? [], paused: false, created_by: input.created_by ?? currentUser(),
      created_at: iso(input.minsAgo ?? 0), cost_usd: 0, prd: input.prd ?? "", brief: input.brief ?? "", stages: [],
    };
    const m: MockRun = { run, order: [], stages: new Map(), outputs: new Map(), stories: [], sim: null, blocks: new Map() };
    rebuildOrder(m);
    if (!idea) st(m, K(0)).status = "skipped";
    runs.unshift(m);
    syncRun(m);
    return m;
  }

  /** Runs a seeded run forward instantly, approving as each gate's owner, until `until` holds. */
  function drive(m: MockRun, until: (m: MockRun) => boolean, minsAgo: number) {
    skew = minsAgo;
    const step = Math.max(1, Math.floor(minsAgo / 60));
    for (let i = 0; i < 600 && !until(m); i++) {
      if (m.sim) {
        m.sim.until = 0;
        tick();
        skew = Math.max(0, skew - step);
        continue;
      }
      const open = approvals.find((a) => a.run_id === m.run.id && a.status === "waiting");
      if (!open || open.kind === "needs_input") break;
      approveStage(m, K(open.stage, open.story_id), ROLE_USER[open.role] ?? "priya");
      skew = Math.max(0, skew - step * 3);
    }
    skew = 0;
  }
  const waitingAt = (n: number, kind?: Approval["kind"]) => (m: MockRun) => approvals.some((a) => a.run_id === m.run.id && a.status === "waiting" && a.stage === n && (!kind || a.kind === kind));
  const start = (m: MockRun) => startStage(m, m.run.start_from === "idea" ? K(0) : K(1));

  const brief = "Online merchants on Nova can't send customers a receipt for a card payment, so support staff re-send receipts by hand.";
  const prdRun = (title: string, by: string, minsAgo: number, mode: CreateRun["mode"] = "review") => {
    const m = newRun({ title, start_from: "prd", prd: C.prdText(title, 1), created_by: by, minsAgo, mode });
    start(m);
    return m;
  };

  const done = newRun({ title: "Partial refunds", start_from: "idea", brief, created_by: "priya", minsAgo: 60 * 50 });
  start(done);
  drive(done, (m) => m.run.status === "completed", 60 * 50);

  const rej = prdRun("Dispute evidence upload", "priya", 60 * 30);
  drive(rej, waitingAt(1), 60 * 30);
  closeApprovals(rej, K(1), "rejected", "priya", "Legal hasn't approved storing evidence files yet.");
  st(rej, K(1)).status = "rejected";
  rej.run.status = "rejected";
  addEvent(st(rej, K(1)), "reject", "Legal hasn't approved storing evidence files yet.", undefined, "priya");
  syncRun(rej);

  const promote = prdRun("Multi-currency refunds", "priya", 60 * 9);
  drive(promote, waitingAt(12, "promote"), 60 * 9);

  const blockedCode = prdRun("Refund webhooks", "tom", 60 * 6, "autopilot");
  blockedCode.blocks.set(K(7, "S2"), [{ id: "repo.test_command", evidence: "No test command in README, AGENTS.md, Makefile or pyproject.toml of nova-payments-service.", question: "What command runs the tests for nova-payments-service, and does it need any services running?" }]);
  drive(blockedCode, (m) => m.run.status === "needs_input", 60 * 6);

  const merge = prdRun("Payment links expiry", "priya", 60 * 5);
  drive(merge, waitingAt(6, "merge"), 60 * 5);

  const design = prdRun("Branded payment receipts", "priya", 60 * 3);
  drive(design, waitingAt(2), 60 * 3);

  const busy = prdRun("Settlement CSV export", "tom", 50, "autopilot");
  drive(busy, (m) => m.stages.get(K(7, "S1"))?.status === "running", 50);
  if (busy.sim) busy.sim.until = Date.now() + 60 * 60_000;

  const blocked = newRun({ title: "Payout schedule", start_from: "idea", brief: "Better payout schedules.", created_by: "priya", minsAgo: 12 });
  start(blocked);
  drive(blocked, (m) => m.run.status === "needs_input", 12);

  const waiting = newRun({ title: "Receipts for payments", start_from: "idea", brief, created_by: "priya", minsAgo: 34 });
  start(waiting);
  drive(waiting, waitingAt(1), 34);

  // ---------- the API ----------
  const standards = createStandardsApi(() => USER_ROLES[currentUser()] ?? [], currentUser);

  /** What a new run is and serves, the way platform-api works it out: the kind follows the product unless chosen,
   * a chosen goal is copied in, otherwise the company's goals are kept for the agent to pick from. */
  async function scopeFor(body: CreateRun, product?: Record<string, unknown>): Promise<RunScope> {
    const kind = body.kind ?? (product?.kind === "new" ? "product" : "feature");
    if (!["product", "initiative", "feature"].includes(kind)) throw fail(400, "kind must be product, initiative or feature");
    const goals = (await standards.getCompany()).goals.map(({ id, title, why }) => ({ id, title, why }));
    const scope: RunScope = { kind };
    if (body.goal_id) {
      const g = goals.find((x) => x.id === body.goal_id);
      if (!g) throw fail(400, "that company goal doesn't exist");
      scope.goal = g;
    } else if (goals.length) scope.goal_options = goals;
    const markets: string[] = [];
    for (const raw of body.markets ?? []) {
      const t = raw.trim();
      if (t && !markets.some((x) => x.toLowerCase() === t.toLowerCase())) markets.push(t);
    }
    if (markets.length > 10) throw fail(400, "at most 10 markets");
    if (markets.length) scope.markets = markets;
    if (body.origin?.run_id || body.origin?.note) scope.origin = body.origin;
    return scope;
  }
  const ok = async <T,>(v: T) => {
    await latency();
    return clone(v);
  };
  const keyFor = (n: number, story?: string) => K(n, STAGES[n]?.perStory ? (story ?? "") : "");

  // Bloomwell's sample run: an idea for the Bloomwell app, waiting for Design approval, with the product's look on the
  // prototype. Seeded after the standards so the run carries the product and its combined look, like real runs.
  void (async () => {
    const look = await standards.productLook("bloomwell-app").catch(() => null);
    const m = newRun({ title: "Daily routine check-in", start_from: "idea", brief: "Busy women want to tick off a small healthy routine each day (water, a walk, a stretch, sleep on time) in under a minute, privately, and see their week build up.", created_by: "priya", minsAgo: 90 });
    m.run.product_id = "bloomwell-app";
    m.run.product = { id: "bloomwell-app", name: "Bloomwell app", description: "A private wellness companion for women on their phone.", kind: "new", repos: [], ...(look ? { look } : {}) };
    start(m);
    drive(m, waitingAt(2), 90);
    // Newest first, as the other seeded runs: this one sits after the busier Nova runs.
    runs.splice(runs.indexOf(m), 1);
    runs.splice(Math.min(3, runs.length), 0, m);
  })();

  function stories(): StoryItem[] {
    return runs.flatMap((m) =>
      m.stories.map((s) => {
        const keys = Array.from({ length: 9 }, (_, i) => K(5 + i, s.id));
        const cur = keys.find((k) => st(m, k).status !== "done") ?? keys.at(-1)!;
        const stage = st(m, cur);
        const build = latest(m, K(7, s.id))?.output as { pr?: { number: number; url: string } } | undefined;
        const delivered = keys.every((k) => st(m, k).status === "done");
        return {
          id: s.id, run_id: m.run.id, run_title: m.run.title, title: s.title, service: C.STORY_SERVICE[s.id] ?? "payments-service", size: s.size,
          stage: stage.number, status: delivered ? "done" : m.run.status === "rejected" ? "rejected" : stage.status,
          pr: build?.pr ? { number: build.pr.number, url: build.pr.url } : undefined, updated_at: stage.finished_at ?? stage.started_at ?? m.run.created_at,
        };
      }),
    );
  }

  return {
    listRuns: () => ok(runs.map(({ run: { stages: _s, prd: _p, brief: _b, ...r } }) => r)),
    getRun: async (id) => ok(find(id).run),
    createRun: async (body) => {
      if (!body.title?.trim()) throw fail(400, "A title is required.");
      let product: Record<string, unknown> | undefined;
      if (body.product_id) {
        const p = await standards.getProduct(body.product_id).catch(() => null);
        if (!p) throw fail(404, "Not found: that product doesn't exist.");
        const look = p.design_system ? await standards.productLook(p.id).catch(() => null) : null;
        product = { id: p.id, name: p.name, description: p.description, kind: p.kind, repos: p.repos, ...(look ? { look } : {}) };
      }
      const m = newRun(body);
      if (product) {
        m.run.product_id = body.product_id;
        m.run.product = product;
      }
      m.run.scope = await scopeFor(body, product);
      start(m);
      return ok(m.run);
    },
    inbox: () => ok(approvals.filter((a) => a.status === "waiting")),
    decide: async (id, d: Decision) => {
      const a = approvals.find((x) => x.id === id);
      if (!a || a.status !== "waiting") throw fail(409, "This item was already decided.");
      const m = find(a.run_id);
      const key = K(a.stage, a.story_id);
      if (d.decision === "approve") approveStage(m, key, currentUser());
      else {
        closeApprovals(m, key, "rejected", currentUser(), d.reason);
        st(m, key).status = "rejected";
        m.run.status = "rejected";
        m.sim = null;
        addEvent(st(m, key), "reject", d.reason);
        syncRun(m);
      }
      return ok(a);
    },
    control: async (id, c: Control) => {
      const m = find(id);
      const key = m.sim?.key ?? m.order.find((k) => !["done", "skipped"].includes(st(m, k).status)) ?? m.order.at(-1)!;
      const s = st(m, key);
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
        if (m.run.mode === "autopilot" && open) approveStage(m, K(open.stage, open.story_id), "autopilot");
      }
      syncRun(m);
      return ok(e);
    },
    getStage: async (id, n, story) => ok(st(find(id), keyFor(n, story))),
    getVersion: async (id, n, v, story) => {
      const ver = find(id).outputs.get(keyFor(n, story))?.find((x) => x.version === v);
      if (!ver) throw fail(404, "That version doesn't exist.");
      return ok(ver);
    },
    stageEvent: async (id, n, body: StageEventIn) => {
      const m = find(id);
      const key = keyFor(n, body.story_id);
      const s = st(m, key);
      if (["completed", "rejected", "failed"].includes(m.run.status)) throw fail(409, `This run is ${m.run.status}; start a new run to change it.`);
      const e = addEvent(s, body.kind, body.text, { answers: body.answers, accepted_risks: body.accepted_risks });
      if (body.kind === "resolve") m.blocks.delete(key);
      if (body.kind === "edit" && body.output) {
        const v = s.current_version + 1;
        const ver: Version = { version: v, source: "human", summary: body.text || "Edited by hand", cost_usd: 0, latency_ms: 0, created_by: currentUser(), created_at: iso(), output: body.output, input_versions: {}, reason: body.text };
        if (!m.outputs.has(key)) m.outputs.set(key, []);
        m.outputs.get(key)!.push(ver);
        const { output: _o, input_versions: _i, ...meta } = ver;
        s.versions.push(meta);
        s.current_version = v;
        s.output = body.output;
        closeApprovals(m, key, "superseded");
        checkpoint(m, key);
      } else {
        closeApprovals(m, key, body.kind === "resolve" ? "resolved" : "superseded");
        const { story } = parse(key);
        const later = m.order.slice(m.order.indexOf(key) + 1).filter((k) => !story || parse(k).story === story);
        for (const k of later) if (st(m, k).status === "done") st(m, k).status = "stale";
        startStage(m, key, body.kind === "change" ? body.text : body.kind === "answer" ? "Answers from the PM" : undefined);
      }
      syncRun(m);
      return ok(e);
    },
    ask: async (id, n, question, story) => {
      const s = st(find(id), keyFor(n, story));
      await sleep(1400);
      return ok(addEvent(s, "ask", question, { answer: C.askAnswer(n), model: "gpt-oss-120b" }));
    },
    listStories: () => ok(stories()),
    listServices: () => ok(C.servicesInfo()),
    listAgents: () => ok(C.agentsInfo()),
    insights: () => ok(C.insights()),
    getSettings: () => ok({ ...C.settings(), defaults }),
    ...standards,
    updateSettings: async (patch) => {
      if (!USER_ROLES[currentUser()]?.includes("platform-admin")) throw fail(403, "Forbidden: changing settings needs the platform-admin role.");
      Object.assign(defaults, patch);
      return ok({ ...C.settings(), defaults });
    },
  };
}
