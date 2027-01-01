// An in-memory platform for designing and demoing the UI without the cluster (npm run dev:mock).
// Agents are simulated: each stage checks readiness, "works" for a few seconds, then pauses or moves on
// according to the run mode and the stage's gate, like RunWorkflow. Stages 6 to 14 run once per story,
// one story at a time (one sandbox). Nothing here ships in the production bundle.
import type {
  Api,
  Approval,
  Budget,
  BudgetIn,
  ChatEntry,
  ChatThread,
  Control,
  CreateRun,
  Decision,
  Readiness,
  ReadinessItem,
  RunDetail,
  RunScope,
  RunSpend,
  Stage,
  StageDetail,
  StageEvent,
  StageEventIn,
  Version,
} from "../api/client";
import { isRequirements, type ArchitectureOutput, type BreakdownOutput, type BugKind, type BugTriage, type BuildOutput, type CIOutput, type DeployOutput, type FixOutput, type LeanBriefOutput, type Story, type StoryItem, type StoryRef } from "../api/outputs";
import type { NFRs } from "../standards/nfr";
import { recheckRequirements, unconfirmed } from "../standards/requirements";
import type { Look } from "../api/standards";
import { titleFromPrd } from "../prdTemplate";
import { isLive, STAGES, stagesFor } from "../stages";
import * as C from "./content";
import { MRD_STEPS } from "./mrdTemplated";
import type { TemplatedPRD } from "../api/prd";
import { PRD_STEPS } from "./prdTemplated";
import { createStandardsApi } from "./standardsApi";
import { mockReply } from "./mockChat";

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
  // A chat change plan's later stages: what each must do when its turn comes.
  pending?: Map<string, { reason: string; deviation?: Deviation; parts?: string[] }>;
}
type Deviation = { what: string; reason?: string; styles?: Record<string, Record<string, string>>; brand?: Record<string, string>; by?: string };

const ROLE_USER: Record<string, string> = { pm: "priya", "design-lead": "dana", "tech-lead": "tom", "service-owner": "olga", sre: "sara", "platform-admin": "ada" };
const USER_ROLES: Record<string, string[]> = { priya: ["pm"], tom: ["tech-lead"], olga: ["service-owner"], sara: ["sre"], dana: ["design-lead"], ada: ["pm", "design-lead", "tech-lead", "service-owner", "sre", "platform-admin"], val: ["viewer"] };
const MODEL = ["gpt-oss-120b", "nemotron-super-120b", "claude-sonnet-5-5", "nemotron-super-120b", "gpt-oss-120b", "gpt-oss-120b", "nemotron-super-120b", "claude-sonnet-5-5", "claude-sonnet-5-5", "gpt-oss-120b", "gpt-oss-120b", "claude-sonnet-5-5", "gpt-oss-120b", "—", "gpt-oss-120b"];
const COST = [0.0121, 0.0043, 0.031, 0.024, 0.006, 0.003, 0.008, 0.044, 0.082, 0.019, 0.015, 0.021, 0.004, 0, 0.003];
// The lean flow's Research and Requirements steps (docs/plans/lean-flow.md), as the workflow runs them.
const LEAN_BRIEF_STEPS = [{ key: "research", title: "Reading the idea and researching the market" }, { key: "brief", title: "Problem, who has it and why now" }, { key: "market", title: "Market, regions and competitors" }, { key: "finish", title: "Putting the research together" }];
const LEAN_SPEC_STEPS = [
  { key: "research", title: "Requirements readiness" },
  { key: "goals", title: "Goals and personas" },
  { key: "areas", title: "Feature areas and requirements" },
  { key: "journeys", title: "Key journeys" },
  { key: "nfr", title: "How well it must work (NFRs)" },
  { key: "scope", title: "Scope, open questions and risks" },
  { key: "finish", title: "Putting the Requirements doc together" },
];

const LEAN_PLAN_STEPS = [
  { key: "research", title: "Build readiness" },
  { key: "shape", title: "Light architecture" },
  { key: "contracts", title: "Contracts: schema.sql and openapi.yaml" },
  { key: "finish", title: "Putting the architecture and contract files together" },
];
const LEAN_TECH_STEPS = [
  { key: "research", title: "Checking the contracts" },
  { key: "stories", title: "Milestones and technical stories" },
  { key: "finish", title: "Putting the stories in build order" },
];

const LEAN_CODE_STEPS = [
  { key: "research", title: "Code readiness" },
  { key: "lld", title: "Low-level design" },
  { key: "generate", title: "Code from the contract" },
  { key: "logic", title: "Logic, with build, lint and tests" },
  { key: "finish", title: "Putting the change together" },
];

const RUN_MS = [16000, 14000, 9000, 4000, 3500, 2500, 3000, 4000, 6000, 3500, 4000, 3000, 3500, 3000, 3500];

// The demo's paid models: everything else is a free tier. Budget limits count only these.
export const PAID = (model?: string) => !!model && model.startsWith("claude-");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const latency = () => sleep(120 + Math.random() * 180);
let skew = 0; // minutes; seeding moves the clock back so seeded history looks real
const iso = (minsAgo = 0) => new Date(Date.now() - (skew + minsAgo) * 60_000).toISOString();
let seq = 1;
const uid = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;
const clone = <T,>(v: T): T => structuredClone(v);
const K = (n: number, story = "") => `${n}:${story}`;

/** Where a story is, for the chat: merged (or its run finished), being built, or not started. */
function storyStateOf(m: MockRun, id: string): "merged" | "building" | "not_started" {
  if ((m.stages.get(K(12, id))?.approved_version ?? 0) > 0) return "merged";
  if (!m.order.some((k) => parse(k).story === id && (m.stages.get(k)?.status ?? "pending") !== "pending")) return "not_started";
  return ["completed", "rejected", "failed"].includes(m.run.status) ? "merged" : "building"; // a finished run's stories are done
}
const parse = (key: string) => {
  const [n, story] = key.split(":");
  return { n: Number(n), story };
};
const fail = (status: number, msg: string) => Object.assign(new Error(msg), { status });

export function createMockApi(currentUser: () => string): Api {
  const budget: BudgetIn & { updated_by?: string; updated_at?: string } = { run_cap_usd: 2, monthly_usd: 30, at_limit: "free_only" };
  const extra = new Map<string, number>();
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

  function newStage(n: number, story = "", status: StageDetail["status"] = "pending", flow?: string | null): StageDetail {
    return { number: n, story_id: story, name: stagesFor(flow)[n].name, status, current_version: 0, approved_version: 0, cost_usd: 0, versions: [], readiness: [], events: [], approvals: [] };
  }

  /** Stages 0–5 once per run; 6–14 once per story (placeholders until the stories exist). */
  function rebuildOrder(m: MockRun) {
    const old = m.stages;
    const keys = [0, 1, 2, 3, 4, 5].map((n) => K(n));
    if (m.stories.length) for (const s of m.stories) for (let n = 6; n <= 14; n++) keys.push(K(n, s.id));
    else for (let n = 6; n <= 14; n++) keys.push(K(n));
    m.stages = new Map(keys.map((k) => [k, old.get(k) ?? newStage(parse(k).n, parse(k).story, "pending", m.run.flow)]));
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
      id: uid(), run_id: m.run.id, run_title: m.run.title, run_flow: m.run.flow, story_id: story, stage: n, kind, role: role ?? STAGES[n].role,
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
    reason = reason ?? m.pending?.get(key)?.reason;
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
    return { id: uid(), agent: stagesFor(m.run.flow)[n].agent, ready: !items.some((i) => i.blocking && i.status === "fail"), items, cost_usd: items.some((i) => i.kind === "semantic") ? 0.0002 : 0, created_at: iso() };
  }

  function produce(m: MockRun, key: string, v: number): { output: object; summary: string } {
    const { n, story } = parse(key);
    const s = st(m, key);
    const ref = story ? storyRef(m, story) : undefined;
    switch (n) {
      case 0: {
        if (m.run.flow === "lean") {
          const out = C.leanResearchFor(m.run.title, m.run.brief);
          return { output: out, summary: `Research: ${out.title}, ${out.market?.competitors?.length ?? 0} competitors, ${out.sources?.length ?? 0} web sources` };
        }
        // The intake, as the real MRD stage works it out: markets the run names that the product doesn't serve yet.
        const prod = (m.run.product ?? {}) as { markets?: string[]; personas?: { name: string }[] };
        const known = (prod.markets ?? []).map((x) => x.toLowerCase());
        const fresh = (m.run.scope?.markets ?? []).filter((x) => !known.includes(x.toLowerCase()));
        const summary = `MRD: all ${14 + (fresh.length ? 1 : 0)} sections from 8 web sources, 2 segments, 3 personas, 4 competitors, 24 cited points${fresh.length ? `; entry plans for ${fresh.join(", ")}` : ""}`;
        return { output: C.mrdFor(m.run.title, m.run.brief, fresh, (prod.personas ?? []).map((p) => p.name)), summary };
      }
      case 1: {
        if (m.run.flow === "lean") {
          const research = m.outputs.get(K(0))?.at(-1)?.output as unknown as LeanBriefOutput | undefined;
          const out = C.leanRequirementsFor(m.run.title, v, ((m.run.product ?? {}) as { nfrs?: NFRs }).nfrs ?? {}, research && "fields" in research ? research : undefined);
          const first = out.requirements.filter((r) => r.release === "first").length;
          const todo = unconfirmed(out).length;
          return { output: out, summary: `Requirements: ${out.goals.length} goals, ${out.areas.length} feature areas, ${out.requirements.length} requirements (${first} in the first release), ${out.journeys.length} journeys${todo ? `, ${todo} NFR defaults to confirm` : ""}` };
        }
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
        const out = C.designFor(m.run.title, v) as ReturnType<typeof C.designFor> & { deviations?: Deviation[] };
        // The architecture is its own stage now (3): Design delivers the prototype and the design note.
        out.architecture = { nodes: [], edges: [] };
        out.decisions = [];
        out.api_changes = [];
        // The design process's evidence: research, personas, journeys, structure, screen notes, review, hand-off.
        out.pack = C.designPackFor(m.run.title);
        if (m.run.flow === "lean") {
          // Lean: Design takes the Requirements' journeys and NFRs, and says how fast each journey is and how it meets the NFRs.
          const reqs = latest(m, K(1))?.output;
          if (isRequirements(reqs)) Object.assign(out.pack, C.leanDesignNfrs(reqs));
        }
        const look = (m.run.product as { look?: Look } | undefined)?.look;
        // Deviations from the design system approved for this run: the last version's, plus a new one from the chat.
        const devs: Deviation[] = [...(((latest(m, key)?.output as { deviations?: Deviation[] })?.deviations) ?? [])];
        const fresh = m.pending?.get(key)?.deviation;
        if (fresh) devs.push(fresh);
        m.pending?.delete(key);
        if (look && out.prototype) {
          // As in real runs: the product's combined look goes on the prototype, not the agent's own choices.
          const styles = structuredClone(look.styles ?? {}) as Record<string, Record<string, string>>;
          const brand = { ...look.brand } as Record<string, unknown>;
          for (const d of devs) {
            for (const [c, o] of Object.entries(d.styles ?? {})) styles[c] = { ...styles[c], ...o };
            for (const [k, val] of Object.entries(d.brand ?? {})) if (k in brand) brand[k] = val;
          }
          out.prototype = { ...out.prototype, theme: brand as unknown as typeof look.brand, component_styles: styles, map_sources: look.maps.length ? look.maps : undefined };
          out.design_system = { ...look.design_system };
        }
        if (devs.length) out.deviations = devs;
        // As the step-by-step Design does: each screen lists the PRD requirements it supports.
        const reqs = (((latest(m, K(1))?.output as { sections?: { requirements?: { items?: { id: string }[] } } })?.sections?.requirements?.items) ?? []).map((r) => r.id);
        const screens = out.prototype?.screens ?? [];
        if (reqs.length && screens.length) {
          out.requirement_map = screens.map((x, i) => ({ screen: x.title, id: x.id, covers: reqs.filter((_, j) => j % screens.length === i) }));
          out.readiness = { verdict: look ? "ready" : "ready_with_gaps", checks: [{ check: "An approved PRD", ok: true }, { check: "Requirements with priorities to design for", ok: true }, { check: "A design system to design with", ok: !!look, ...(look ? {} : { note: "No design system: the agent follows the product's screens or the defaults." }) }] };
        }
        return { output: out, summary: (reqs.length ? `${screens.length} screens covering ${reqs.length} requirements, ` : "") + "3 screens" + (look ? `, with ${look.design_system.name} v${look.design_system.version}` : "") + (devs.length ? `, ${devs.length} approved deviation${devs.length > 1 ? "s" : ""}` : "") };
      }
      case 3: {
        if (m.run.flow === "lean") {
          const o = C.leanArchitectureFor(m.run.title);
          return { output: o, summary: `Light architecture, one service and one database; ${o.api_changes.length} endpoints and ${o.data_model.length} tables as contract files; about $${o.cost!.monthly_usd} a month` };
        }
        const o = C.architectureFor(m.run.title, v);
        return { output: o, summary: `${o.architecture.nodes.length} parts, ${o.decisions.length} decisions, ${o.api_changes.length} API changes; built with ${o.runtime}` };
      }
      case 4: {
        if (m.run.start_from === "bug") {
          // A bug run plans only the fix again, keeping where the triage said it is.
          const prev = (latest(m, K(4))?.output ?? {}) as unknown as BreakdownOutput;
          const o = { ...prev, plan: C.techPlanOf((latest(m, K(3))?.output ?? C.leanArchitectureFor(m.run.title)) as unknown as ArchitectureOutput) };
          return { output: o, summary: "Tech plan: 1 milestone, 1 story for the bug's fix" };
        }
        if (m.run.flow === "lean") {
          const o = C.leanStoriesFor();
          // The NFR table and the diagrams, drawn from the plan and the Requirements' NFRs and journeys.
          const reqs = latest(m, K(1))?.output;
          o.plan = { ...o.plan, ...C.leanTechExtrasFor(isRequirements(reqs) ? reqs : undefined) };
          return { output: o, summary: `Tech plan: ${o.milestones!.length} milestones, ${o.stories.length} stories covering all ${o.coverage!.criteria} acceptance criteria` };
        }
        const o = C.breakdownFor(m.run.title);
        return { output: o, summary: `${o.stories.length} stories, each one pull request` };
      }
      case 5: {
        const stories = (latest(m, K(4))?.output as unknown as BreakdownOutput)?.stories ?? [];
        const o = C.discoveryFor(stories);
        return { output: o, summary: `${stories.length} stories mapped to ${o.services.length} services; ${o.issues.length} issues opened` };
      }
      case 6: {
        const o = C.repoReadinessFor(ref!);
        const gaps = o.checks.filter((c) => c.status === "fail");
        return { output: o, summary: `${o.repo} scores ${o.score}/100: ${gaps.length} gaps, ${gaps.filter((c) => c.fixable).length} fixable` };
      }
      case 7: {
        if (m.run.flow === "lean") {
          const first = story === m.stories[0]?.id;
          const o: FixOutput = { ...C.fixFor(ref!), prs: [], before: first ? 0 : 92, after: 92, ...(first ? { template: ["package.json", "src/app.js", "src/server.js", "src/routes.js", "test/health.test.js", "README.md", "AGENTS.md", ".gitignore", "openapi.yaml", "db/schema.sql"], ci: { path: ".github/workflows/ci.yml", content: "name: ci\non:\n  pull_request:\n  push:\n    branches: [main]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci || npm install\n      - run: npm run lint\n      - run: npm test\n", note: "Add this file to the repository yourself, once: Shipyard doesn't commit CI files." } } : {}) };
          return { output: o, summary: first ? `node starting point (${o.template!.length} files); readiness 0 \u2192 92` : "nothing to add; readiness 92 \u2192 92" };
        }
        const o = C.fixFor(ref!);
        return { output: o, summary: o.prs.length ? `${o.prs.length} fix pull requests; readiness ${o.before} \u2192 ${o.after}` : "Nothing to fix" };
      }
      case 8: {
        if (m.run.flow === "lean") {
          const st = (m.stories.find((x) => x.id === story) ?? {}) as Story;
          const ep = st.endpoints ?? [];
          const o: BuildOutput = {
            ...C.buildFor(ref!),
            generated: ep.map((e) => `src/handlers/${e.split(" ")[0].toLowerCase()}${e.split(" ")[1].split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("")}.js`),
            checks: [{ check: "build", ok: true, tail: "" }, { check: "lint", ok: true, tail: "" }, { check: "tests", ok: true, tail: "" }],
            lld: { files: [{ path: "src/routes.js", change: "modify", why: "Register the story's endpoints" }], flow: ["Read the request", "Save or read the workouts", "Answer with the result"], failures: ["Bad input answers 400"], tests: (st.acceptance ?? []).map((a, i) => ({ file: `test/${(story || "s").toLowerCase()}.test.js`, proves: a.split(":")[0] || `criterion ${i + 1}` })) },
          };
          return { output: o, summary: `${o.files.length} files; build, lint and tests pass; ${o.generated!.length} handlers generated from the contract` };
        }
        const o = C.buildFor(ref!);
        return { output: o, summary: `PR #${o.pr.number}: ${o.files.length} files, +${o.files.reduce((t, f) => t + f.additions, 0)} \u2212${o.files.reduce((t, f) => t + f.deletions, 0)}` };
      }
      case 9: {
        const o = C.testsFor(ref!);
        const nfr = runNfr(m);
        if (m.run.flow === "lean" && nfr.response_ms_p95) {
          o.nfr_checks = C.leanTimingChecks(nfr);
          return { output: o, summary: "6 tests added; 91% of changed lines covered; endpoints within the response-time NFR" };
        }
        return { output: o, summary: "6 tests added; 91% of changed lines covered" };
      }
      case 10: {
        const acc = m.stories.find((x) => x.id === story)?.acceptance ?? [];
        return { output: C.qaFor(ref!, acc), summary: `${acc.length} of ${acc.length} acceptance criteria pass on the preview` };
      }
      case 11: {
        const o = C.securityFor(ref!);
        if (m.run.flow === "lean") {
          const rows = C.leanDataChecks(runNfr(m));
          if (rows.length) o.nfr_checks = rows;
        }
        return { output: o, summary: "No high-severity findings; the review approves" };
      }
      case 12: {
        const o = C.ciFor(ref!);
        if (m.run.flow === "lean") return { output: o, summary: `Pull request #${o.pr.number} is open with its description written from the results; merge it on GitHub and Shipyard moves on within a few minutes` };
        return { output: o, summary: "4 checks passed; ready to merge" };
      }
      case 13: {
        const o = C.deployFor(ref!);
        if (m.run.flow === "lean") {
          o.envs = o.envs.map((e) => (e.name === "staging" ? { ...e, name: "preview" } : e.name === "production" ? { ...e, status: "not_started", why: "Not connected: no production cluster is connected yet, so approving here records the decision only." } : e));
          const rows = C.leanLoadChecks(runNfr(m));
          if (rows.length) {
            o.nfr_checks = rows;
            o.nfr_note = "The sandbox isn't production hardware: a first check, not proof.";
          }
          return { output: o, summary: "Preview runs in the sandbox; production isn't connected" + (rows.some((r) => r.status === "passed") ? "; the load test at peak passed" : "") };
        }
        return { output: o, summary: "Staging deployed; production awaits promotion" };
      }
      default:
        return { output: C.verifyFor(ref!), summary: "Healthy for 2 minutes; smoke tests pass" };
    }
  }

  /** The run's NFRs, from its Requirements doc. */
  function runNfr(m: MockRun): Partial<NFRs> {
    const r = latest(m, K(1))?.output;
    return isRequirements(r) ? (r.nfr as Partial<NFRs>) : {};
  }

  function tick() {
    const now = Date.now();
    for (const m of runs) {
      const sn = m.sim ? parse(m.sim.key).n : -1;
      const leanPlan = m.run.flow === "lean" && (sn === 3 || sn === 4 || sn === 8);
      if (m.sim?.step === "run" && (sn === 0 || sn === 1 || sn === 2 || leanPlan) && !m.run.paused) {
        // The MRD, PRD and Design run as steps: show each one written and checked, as the workflow would.
        const done = Math.min(1, 1 - (m.sim.until - now) / RUN_MS[sn]);
        const s = st(m, m.sim.key);
        const lean = m.run.flow === "lean";
        if (leanPlan) s.steps = stepsAt(sn === 3 ? LEAN_PLAN_STEPS : sn === 4 ? LEAN_TECH_STEPS : LEAN_CODE_STEPS, done);
        else s.steps = sn === 0 ? (lean ? stepsAt(LEAN_BRIEF_STEPS, done) : mrdSteps(done)) : sn === 1 ? (lean ? stepsAt(LEAN_SPEC_STEPS, done) : prdSteps(done, s.current_version > 0, m.run.start_from)) : designSteps(done, m);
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
        } else if (PAID(MODEL[n]) && overBudget(m, COST[n])) {
          // As in the gateway: a paid model won't start a call that breaks a limit; a person adds money and retries.
          s.status = "failed";
          s.agent = rep.agent;
          s.error = overBudget(m, COST[n]);
          s.finished_at = iso();
          m.run.status = "waiting";
          m.sim = null;
          openApproval(m, key, "failed", "Agent failed: " + s.error);
        } else {
          s.status = "running";
          s.error = undefined;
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

  const money = (v: number) => `$${v.toFixed(2)}`;
  const runSpent = (m: MockRun) =>
    [...m.outputs.values()].flat().reduce((t, v) => t + (PAID(v.model) ? v.cost_usd : 0), 0);
  const monthSpent = () => runs.reduce((t, m) => t + runSpent(m), 0);
  function overBudget(m: MockRun, cost: number): string {
    const month = monthSpent();
    if (budget.at_limit === "pause" && month > 0 && month >= budget.monthly_usd)
      return `model-gateway 402: Budget reached: ${money(month)} of this month's ${money(budget.monthly_usd)} is used, and runs pause at the limit. A platform admin can raise the monthly budget in Settings.`;
    if (month + cost > budget.monthly_usd)
      return `model-gateway 402: Budget reached: ${money(month)} of this month's ${money(budget.monthly_usd)} is used, so paid models are off until next month. A platform admin can raise the monthly budget in Settings.`;
    const cap = budget.run_cap_usd + (extra.get(m.run.id) ?? 0);
    const spent = runSpent(m);
    if (spent + cost > cap) return `model-gateway 402: Budget reached: this run has used ${money(spent)} of its ${money(cap)} cap. Add money to this run to let paid models continue.`;
    return "";
  }
  const spendOf = (m: MockRun): RunSpend => {
    const e = extra.get(m.run.id) ?? 0;
    return { run_id: m.run.id, spent_usd: Number(runSpent(m).toFixed(6)), cap_usd: budget.run_cap_usd + e, extra_usd: e };
  };
  const budgetView = (): Budget => {
    const counted = runs.filter((m) => m.outputs.size > 0);
    return {
      ...budget,
      warn_at: 0.8,
      month_spent_usd: Number(monthSpent().toFixed(6)),
      month_start: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString(),
      paid_models: ["claude-sonnet-5-5"],
      typical_run_usd: counted.length ? Number((counted.reduce((t, m) => t + runSpent(m), 0) / counted.length).toFixed(6)) : 0,
      runs_counted: counted.length,
    };
  };

  /** The MRD's steps at a point in its run (0 to 1). Personas is redone once, the way a real check sends a section back. */
  /** A simple step list at a point in its run: done, writing, then pending. */
  function stepsAt(list: { key: string; title: string }[], progress: number): Stage["steps"] {
    const at = progress * list.length;
    return list.map((x, i) => ({ key: x.key, title: x.title, status: at >= i + 1 ? ("done" as const) : at >= i ? ("writing" as const) : ("pending" as const), ...(at >= i ? { attempts: 1 } : {}) }));
  }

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

  /** The Design's steps at a point in its run, the way a designer works: readiness, understand, define, structure,
   * the database, one step per screen, review, hand off, then put it together. A change pointed at one screen keeps
   * the structure, database and other screens, and has no understand, define or hand-off steps (it carries the last
   * version's research and personas forward), as the real engine does. The second screen is redone once, the way a real check sends back a screen with two primary buttons. */
  function designSteps(progress: number, m: MockRun): Stage["steps"] {
    const screens = C.designFor(m.run.title, 1).prototype?.screens ?? [];
    const pointed = m.pending?.get(K(2))?.parts ?? [];
    const keep = (title: string) => pointed.length > 0 && !pointed.includes(title);
    const all = [
      { key: "research", title: "Design readiness" },
      { key: "understand", title: "Understand: jobs, context and measures" },
      { key: "define", title: "Define: personas, journeys and concept" },
      { key: "structure", title: "Structure: screens, sitemap and flows" },
      { key: "database", title: "Database and sample data" },
      ...screens.map((x) => ({ key: `screen.${x.id}`, title: `Screen: ${x.title}`, screen: x.title })),
      { key: "review", title: "Review: heuristics, laws and journeys" },
      { key: "handoff", title: "Hand off: decisions, test plan and analytics" },
      { key: "finish", title: "Putting it together and writing the design document" },
    ];
    const skipped = new Set(["understand", "define", "handoff"]);
    const list = pointed.length ? all.filter((x) => !skipped.has(x.key)) : all;
    const kept = new Set(["structure", "database"]);
    const redone = `screen.${screens[1]?.id}`;
    const at = progress * (list.length + 1);
    let slot = 0;
    return list.map((x) => {
      if (pointed.length && kept.has(x.key)) return { key: x.key, title: x.title, status: "kept" as const };
      if ("screen" in x && keep(x.screen as string)) return { key: x.key, title: x.title, status: "kept" as const };
      const span = !pointed.length && x.key === redone ? 2 : 1;
      const start = slot;
      slot += span;
      if (at >= slot) return { key: x.key, title: x.title, status: "done" as const, attempts: span };
      if (at < start) return { key: x.key, title: x.title, status: "pending" as const };
      if (span === 2 && at >= start + 1) return { key: x.key, title: x.title, status: "redoing" as const, attempts: 2, problems: ["One primary action: the screen has 2 filled buttons; keep one for its job."] };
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
    const gate = stagesFor(m.run.flow)[n].gate;
    let pause: boolean;
    if (m.run.mode === "review") pause = gate !== "auto";
    else if (m.run.mode === "custom") pause = m.run.pause_after.includes(n) || (gate === "promote" && !defaults.autopilot_promotes);
    else pause = (gate === "promote" && !defaults.autopilot_promotes) || (gate === "merge" && !defaults.autopilot_merges);
    if (n === 7 && !(s.output as unknown as FixOutput)?.prs?.length) pause = false;
    if (!pause) return approveStage(m, key, "autopilot");
    s.status = "waiting";
    m.run.status = "waiting";
    const kind = gate === "merge" ? "merge" : gate === "promote" ? "promote" : "approval";
    const summary =
      n === 7
        ? `Merge ${(s.output as unknown as FixOutput).prs.length} fix pull requests`
        : n === 12
          ? `Merge #${(s.output as unknown as CIOutput).pr.number} into main`
          : n === 13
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
    if (n === 4) {
      m.stories = clone((s.output as unknown as BreakdownOutput).stories);
      rebuildOrder(m);
    } else if (n === 7) {
      const o = s.output as unknown as FixOutput;
      setOutput(m, key, { ...o, prs: o.prs.map((p) => ({ ...p, status: "merged" })) });
    } else if (n === 12) {
      setOutput(m, key, C.ciFor(storyRef(m, story), true, by === "autopilot" ? "devops-agent" : by));
    } else if (n === 13) {
      setOutput(m, key, C.deployFor(storyRef(m, story), true));
    }
    s.status = "done";
    s.approved_version = s.current_version;
    closeApprovals(m, key, "approved", by);
    if (by !== "autopilot") addEvent(s, "approve", undefined, { version: s.current_version }, by);
    // As on the real platform, a run finishes after the last stage that's built; the later ones are coming soon.
    const next = nextKey(m, key);
    if (next && isLive(parse(next).n)) startStage(m, next);
    else {
      m.run.status = "completed";
      m.run.current_stage = n;
      m.sim = null;
    }
    syncRun(m);
  }

  // ---------- bug runs ----------
  /** The demo's triage agent: it guesses from the report's words (the real one reads the spec, design and architecture). */
  function guessTriage(text: string, has: (n: number) => boolean): { kind: BugKind; why: string } {
    const t = text.toLowerCase();
    if (has(2) && /\b(screen|button|hidden|layout|page|tap|visible|mobile|phone|keyboard|scroll)\b/.test(t)) return { kind: "design", why: "The report is about what people see on the screen, so the design changes first." };
    if (has(1) && /\b(should also|new rule|manager|permission|allow)\b/.test(t)) return { kind: "spec", why: "The report asks for behaviour the spec never said, so the spec changes first." };
    if (/\b(slow|timeout|lost|queue|scale|load|kafka)\b/.test(t)) return { kind: "architecture", why: "The report points at how the parts handle the load, so the architecture changes first." };
    return { kind: "code", why: "The spec and design say what should happen; the code doesn't do it." };
  }

  const BUG_START: Record<string, number> = { spec: 1, design: 2, architecture: 3 };

  /** Start a bug run's fix where it belongs: the bug story for code, else that stage (later ones are brought up to date). */
  function fixBug(m: MockRun, kind: BugKind) {
    let n = BUG_START[kind];
    if (n !== undefined && st(m, K(n)).status === "skipped") n = 3;
    if (n === undefined) {
      m.run.current_stage = 6;
      startStage(m, K(6, "B-1"));
      return;
    }
    for (let k = n + 1; k <= 4; k++) st(m, K(k)).status = "stale";
    startStage(m, K(n), `Fix this bug, changing only what the fix needs and keeping everything else:\n${m.run.brief}`);
  }

  /** A bug run waiting for a person to confirm (or change) where the triage agent says the fix is. */
  function triageWaiting(m: MockRun): BugTriage | undefined {
    if (m.run.start_from !== "bug") return undefined;
    const t = (st(m, K(4)).output as unknown as BreakdownOutput | undefined)?.triage;
    return t && !t.confirmed ? t : undefined;
  }

  function settleTriage(m: MockRun, kind: BugKind, by: string, why: string) {
    const s = st(m, K(4));
    const out = { ...(s.output as unknown as BreakdownOutput), triage: { kind, why, by: by === "agent" ? ("agent" as const) : ("person" as const), confirmed: true } };
    const v = s.current_version + 1;
    const ver: Version = { version: v, source: "human", summary: `Triage: a ${kind} fix, confirmed by ${currentUser()}`, created_by: currentUser(), created_at: iso(), output: out as unknown as Record<string, unknown>, input_versions: {}, cost_usd: 0, latency_ms: 0 };
    m.outputs.get(K(4))!.push(ver);
    const { output: _o, input_versions: _i, ...meta } = ver;
    Object.assign(s, { versions: [...s.versions, meta], current_version: v, approved_version: v, output: ver.output, summary: ver.summary, status: "done" });
    closeApprovals(m, K(4), "approved", currentUser());
    fixBug(m, kind);
  }

  // ---------- seeding ----------
  function newRun(input: CreateRun & { created_by?: string; minsAgo?: number }): MockRun {
    const idea = input.start_from === "idea";
    const run: RunDetail = {
      flow: input.flow ?? "full",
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

  // Runs finish after Design for now (the later stages are coming soon), so the seeded runs are all at or before it.
  const finished = prdRun("Multi-currency refunds", "priya", 60 * 9);
  drive(finished, (m) => m.run.status === "completed", 60 * 9);

  const auto = prdRun("Refund webhooks", "tom", 60 * 6, "autopilot");
  drive(auto, (m) => m.run.status === "completed", 60 * 6);

  const links = prdRun("Payment links expiry", "priya", 60 * 5);
  drive(links, waitingAt(2), 60 * 5);

  const design = prdRun("Branded payment receipts", "priya", 60 * 3);
  drive(design, waitingAt(2), 60 * 3);

  const busy = prdRun("Settlement CSV export", "tom", 50, "autopilot");
  drive(busy, (m) => m.stages.get(K(2))?.status === "running", 50);
  if (busy.sim) busy.sim.until = Date.now() + 60 * 60_000;

  const blocked = newRun({ title: "Payout schedule", start_from: "idea", brief: "Better payout schedules.", created_by: "priya", minsAgo: 12 });
  start(blocked);
  drive(blocked, (m) => m.run.status === "needs_input", 12);

  const waiting = newRun({ title: "Receipts for payments", start_from: "idea", brief, created_by: "priya", minsAgo: 34 });
  start(waiting);
  drive(waiting, waitingAt(1), 34);

  // A lean run (the default for new runs), waiting for the PM to approve its one-page spec.
  const lean = newRun({ title: "Workout streaks", start_from: "idea", flow: "lean", brief: "Gym-goers lose motivation after a few weeks. Show their streak and nudge them back after a missed session.", created_by: "priya", minsAgo: 20 });
  start(lean);
  drive(lean, waitingAt(1), 20);

  // ---------- the API ----------
  const standards = createStandardsApi(() => USER_ROLES[currentUser()] ?? [], currentUser);

  /** What a new run is and serves, the way platform-api works it out: the kind follows the product unless chosen,
   * a chosen goal is copied in, otherwise the company's goals are kept for the agent to pick from. */
  async function scopeFor(body: CreateRun, product?: Record<string, unknown>): Promise<RunScope> {
    const kind = body.kind ?? (product?.kind === "new" ? "product" : "feature");
    if (!["product", "initiative", "feature", "change"].includes(kind)) throw fail(400, "kind must be product, initiative, feature or change");
    const all = (await standards.getCompany()).goals;
    const goals = all.filter((g) => g.category !== "engineering").map(({ id, title, why }) => ({ id, title, why }));
    const principles = all.filter((g) => g.category === "engineering").map(({ title, why, measure, target }) => ({ title, why, measure, target }));
    const scope: RunScope = { kind };
    if (kind === "change") scope.feature = body.feature;
    if (principles.length) scope.principles = principles;
    const typed = (body.goals ?? []).filter((g) => g.text.trim());
    if (typed.filter((g) => g.main).length > 1) throw fail(400, "only one goal can be the main goal");
    if (typed.length) {
      scope.goals = typed;
      const main = typed.find((g) => g.main);
      if (main) scope.goal = { title: main.text, category: main.category };
    } else if (body.goal_id) {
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
  /** The first sentence of an idea, cut at a word, as a run's title. */
  const titleFrom = (idea: string) => {
    const first = idea.trim().split(/[.!?\n]/)[0] ?? "";
    let out = "";
    for (const w of first.split(/\s+/).filter(Boolean)) {
      if (out.length + w.length + 1 > 60) break;
      out = `${out} ${w}`.trim();
    }
    return out ? out[0].toUpperCase() + out.slice(1) : "";
  };
  const ok = async <T,>(v: T) => {
    await latency();
    return clone(v);
  };
  const keyFor = (n: number, story?: string) => K(n, STAGES[n]?.perStory ? (story ?? "") : "");

  // Bloomwell's sample run: an idea for the Bloomwell app, waiting for Design approval, with the product's look on the
  // prototype. Seeded after the standards so the run carries the product and its combined look, like real runs.
  // The Nova runs above are features of the Merchant Dashboard, so its page lists them and they can be changed.
  for (const m of runs) {
    if (m.run.product_id) continue;
    m.run.product_id = "merchant-dashboard";
    m.run.product = { id: "merchant-dashboard", name: "Merchant Dashboard", description: "Where merchants see payments, payouts and settings.", kind: "existing", repos: ["nova-merchant-web", "nova-payments-service"] };
  }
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
        const keys = Array.from({ length: 9 }, (_, i) => K(6 + i, s.id));
        const cur = keys.find((k) => st(m, k).status !== "done") ?? keys.at(-1)!;
        const stage = st(m, cur);
        const build = latest(m, K(8, s.id))?.output as { pr?: { number: number; url: string } } | undefined;
        const delivered = keys.every((k) => st(m, k).status === "done");
        return {
          id: s.id, run_id: m.run.id, run_title: m.run.title, title: s.title, service: C.STORY_SERVICE[s.id] ?? "payments-service", size: s.size,
          stage: stage.number, status: delivered ? "done" : m.run.status === "rejected" ? "rejected" : stage.status,
          pr: build?.pr ? { number: build.pr.number, url: build.pr.url } : undefined, updated_at: stage.finished_at ?? stage.started_at ?? m.run.created_at,
        };
      }),
    );
  }

  // ---------- the chat ----------
  const threads = new Map<string, ChatThread>();
  const threadOf = (id: string) => {
    const key = id === "new-run" || id === "general" ? `${id}.${currentUser()}` : id;
    if (!threads.has(key)) threads.set(key, { id: key, messages: [] });
    return threads.get(key)!;
  };
  const entryOf = (thread: string, msg: string) => threadOf(thread).messages.find((x) => x.id === msg) ?? (() => { throw fail(404, "There's no such message in this chat."); })();
  const canChangeStage = (n: number) => {
    const roles = USER_ROLES[currentUser()] ?? [];
    return roles.includes("pm") || roles.includes(STAGES[n].role);
  };
  const runOfThread = (thread: string) => (thread.startsWith("run.") ? find(thread.slice(4)) : null);

  const self: Api = {
    listRuns: () => ok(runs.map(({ run: { stages: _s, prd: _p, brief: _b, ...r } }) => r)),
    getRun: async (id) => ok(find(id).run),
    createRun: async (input) => {
      const body = { ...input };
      if (body.kind === "change") {
        // A change revises a built feature's approved PRD; in the demo the simulated PRD agent writes the revision.
        const f = runs.find((r) => r.run.id === body.feature);
        if (!f || (f.run.current_stage ?? 0) < 2) throw fail(400, "that feature has no approved PRD to change");
        if (!body.brief?.trim()) throw fail(400, "say what should change in the feature");
        body.start_from = "brief";
        body.title ||= `Change to ${f.run.title}`.slice(0, 200);
      }
      body.flow ??= "lean"; // like platform-api: new runs are lean unless they ask for full
      body.title = body.title?.trim() || titleFrom(body.brief ?? "") || titleFromPrd(body.prd ?? "");
      if (!body.title) throw fail(400, "Give a title, or an idea to name the run from.");
      let product: Record<string, unknown> | undefined;
      if (body.product_id) {
        const p = await standards.getProduct(body.product_id).catch(() => null);
        if (!p) throw fail(404, "Not found: that product doesn't exist.");
        const look = p.design_system ? await standards.productLook(p.id).catch(() => null) : null;
        product = { id: p.id, name: p.name, description: p.description, kind: p.kind, repos: p.repos, ...(p.markets?.length ? { markets: p.markets } : {}), ...(p.personas?.length ? { personas: p.personas } : {}), ...(look ? { look } : {}) };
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
    reportBug: async (id, b) => {
      // Like platform-api: a lean run built on the feature's approved stages. Like the worker: the bug is triaged
      // (by the reporter, or by the triage agent with a person confirming anything but code), then the run changes
      // the stage where the fix belongs, or goes straight to the bug story for a code fix.
      const f = find(id);
      const done = (n: number) => (st(f, K(n)).approved_version > 0 ? latest(f, K(n)) : undefined);
      const arch = done(3), repo = done(5);
      if (!arch || !repo) throw fail(409, `"${f.run.title}" has no approved architecture and repository yet, so there's no code to fix`);
      const title = b.title.trim(), happened = b.what_happened.trim(), expected = b.expected.trim();
      if (!title || happened.length < 5 || expected.length < 5) throw fail(400, "say what happened and what you expected");
      const kind = b.kind && b.kind !== "unsure" ? b.kind : undefined;
      const lean = f.run.flow === "lean";
      if ((kind === "spec" || kind === "design") && !(lean && done(kind === "spec" ? 1 : 2))) throw fail(409, `"${f.run.title}" has no approved lean ${kind} to change: report it as a code or architecture bug`);
      const report = `What happened: ${happened}\nExpected: ${expected}${b.steps?.trim() ? `\nSteps: ${b.steps.trim()}` : ""}`;
      const m = newRun({ title: `Bug: ${title}`.slice(0, 200), start_from: "brief", brief: report, flow: "lean", mode: "review" });
      m.run.start_from = "bug";
      m.run.product_id = f.run.product_id;
      m.run.product = f.run.product;
      m.run.scope = { kind: "bug", feature: f.run.id, origin: { run_id: f.run.id, note: `Bug reported in ${f.run.title}` } } as RunDetail["scope"];
      const plan: BreakdownOutput = {
        flow: "lean",
        stories: [{ id: "B-1", title: `Fix: ${title}`.slice(0, 120), user_story: report.slice(0, 400), acceptance: [`Given the steps in the report, when they are followed, then ${expected[0].toLowerCase()}${expected.slice(1)}`], size: "S", requirement_refs: [], depends_on: [], kind: "full", endpoints: [], tables: [] }],
        order: ["B-1"],
        milestones: [{ id: "M-1", title: "The fix", goal: `Fixed: ${title}`.slice(0, 200), stories: ["B-1"] }],
        risks: [],
        triage: kind ? { kind, why: `Reported as a ${kind} bug by ${currentUser()}.`, by: "reporter", confirmed: true } : null,
      };
      const seed = (n: number, output: object, summary: string) => {
        const s = st(m, K(n));
        const ver: Version = { version: 1, source: "human", summary, created_by: currentUser(), created_at: iso(), output: output as Record<string, unknown>, input_versions: {}, cost_usd: 0, latency_ms: 0 };
        m.outputs.set(K(n), [ver]);
        const { output: _o, input_versions: _i, ...meta } = ver;
        Object.assign(s, { versions: [meta], current_version: 1, approved_version: 1, output: ver.output, summary, status: "done", finished_at: iso() });
      };
      for (const n of [0, 1, 2]) {
        const o = lean ? done(n) : undefined;
        if (o) seed(n, o.output, `From ${f.run.title}`);
        else st(m, K(n)).status = "skipped";
      }
      seed(3, arch.output, `From ${f.run.title}`);
      seed(4, plan, "The bug, as one story that's reproduced first");
      seed(5, { ...repo.output, new_repo: false }, "The feature's repository");
      m.stories = clone(plan.stories);
      rebuildOrder(m);
      if (kind) fixBug(m, kind);
      else {
        // The triage agent's guess, from the report's words (the real one reads the spec, design and architecture).
        const t = guessTriage(`${title} ${happened} ${expected}`, (n) => st(m, K(n)).status !== "skipped");
        const s = st(m, K(4));
        const out = { ...plan, triage: { ...t, by: "agent" as const, confirmed: t.kind === "code" } };
        const ver: Version = { version: 2, source: "agent", summary: `Triage: a ${t.kind} fix`, created_by: "bug-triage", created_at: iso(), output: out as unknown as Record<string, unknown>, input_versions: {}, cost_usd: 0.0004, latency_ms: 900, agent: "bug-triage", model: "gpt-oss-120b" };
        m.outputs.get(K(4))!.push(ver);
        const { output: _o, input_versions: _i, ...meta } = ver;
        Object.assign(s, { versions: [...s.versions, meta], current_version: 2, output: ver.output, summary: ver.summary });
        if (t.kind === "code") {
          s.approved_version = 2;
          fixBug(m, "code");
        } else {
          s.status = "waiting";
          m.run.status = "waiting";
          m.run.current_stage = 4;
          openApproval(m, K(4), "approval", `Bug triage: fix it in the ${t.kind} first? ${t.why}`.slice(0, 300));
        }
      }
      syncRun(m);
      return ok(m.run);
    },
    inbox: () => ok(approvals.filter((a) => a.status === "waiting")),
    decide: async (id, d: Decision) => {
      const a = approvals.find((x) => x.id === id);
      if (!a || a.status !== "waiting") throw fail(409, "This item was already decided.");
      const m = find(a.run_id);
      const key = K(a.stage, a.story_id);
      const t = a.stage === 4 && !a.story_id ? triageWaiting(m) : undefined;
      const doc = a.stage === 1 && !a.story_id ? st(m, key).output : undefined;
      if (d.decision === "approve" && isRequirements(doc)) {
        if (doc.problems?.blocking.length) throw fail(409, `Not ready to approve: fix this first: ${doc.problems.blocking[0]}`);
        const left = unconfirmed(doc);
        if (left.length) throw fail(409, `Not ready to approve: confirm the ${left.length} NFR number(s) the agent guessed first: ${[...left].sort().join(", ")}`);
      }
      if (t && d.decision === "approve") settleTriage(m, t.kind, t.by, t.why);
      else if (d.decision === "approve") approveStage(m, key, currentUser());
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
      const picked = body.answers?.find((a) => a.item_id === "triage.kind")?.answer as BugKind | undefined;
      if (n === 4 && !body.story_id && triageWaiting(m) && picked && ["code", "design", "architecture", "spec"].includes(picked)) {
        settleTriage(m, picked, "person", body.text || `Changed to a ${picked} fix by ${currentUser()}.`);
        syncRun(m);
        return ok(e);
      }
      if (body.kind === "resolve") m.blocks.delete(key);
      if (body.kind === "edit" && body.output) {
        if (n === 1 && !body.story_id && isRequirements(body.output)) body.output = recheckRequirements(body.output) as unknown as Record<string, unknown>;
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
        const merged = (id: string) => st(m, K(12, id)).approved_version > 0;
        const later = m.order.slice(m.order.indexOf(key) + 1).filter((k) => (story ? parse(k).story === story : !parse(k).story || !merged(parse(k).story)));
        for (const k of later) {
          // As in the workflow: going back to an earlier stage supersedes later stages' open approvals.
          if (["done", "waiting"].includes(st(m, k).status)) {
            st(m, k).status = "stale";
            closeApprovals(m, k, "superseded");
          }
        }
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
    getBudget: async () => ok(budgetView()),
    updateBudget: async (b) => {
      if (!USER_ROLES[currentUser()]?.includes("platform-admin")) throw fail(403, "Forbidden: changing the budget needs the platform-admin role.");
      const okMoney = (v: number, hi: number) => Number.isFinite(v) && v >= 0 && v <= hi;
      if (!okMoney(b.run_cap_usd, 1000)) throw fail(400, "The cap per run is $0 to $1000.");
      if (!okMoney(b.monthly_usd, 100000)) throw fail(400, "The monthly budget is $0 to $100000.");
      if (!["free_only", "pause"].includes(b.at_limit)) throw fail(400, "at_limit must be free_only or pause");
      Object.assign(budget, { run_cap_usd: b.run_cap_usd, monthly_usd: b.monthly_usd, at_limit: b.at_limit, updated_by: currentUser(), updated_at: iso() });
      return ok(budgetView());
    },
    getRunBudget: async (id) => ok(spendOf(find(id))),
    addRunBudget: async (id, usd) => {
      const roles = USER_ROLES[currentUser()] ?? [];
      if (!roles.includes("pm") && !roles.includes("platform-admin")) throw fail(403, "Forbidden: adding money to a run needs the pm or platform-admin role.");
      const m = find(id);
      if (["completed", "rejected", "failed"].includes(m.run.status)) throw fail(409, `This run is ${m.run.status}.`);
      if (!(usd >= 0.01 && usd <= 100)) throw fail(400, "Add $0.01 to $100 at a time.");
      if ((extra.get(id) ?? 0) + usd > 1000) throw fail(400, "a run can get at most $1,000 extra");
      extra.set(id, (extra.get(id) ?? 0) + usd);
      return ok(spendOf(m));
    },
    getSettings: () => ok({ ...C.settings(), defaults }),
    ...standards,
    updateSettings: async (patch) => {
      if (!USER_ROLES[currentUser()]?.includes("platform-admin")) throw fail(403, "Forbidden: changing settings needs the platform-admin role.");
      Object.assign(defaults, patch);
      return ok({ ...C.settings(), defaults });
    },
    getChat: async (thread) => ok(threadOf(thread)),
    sendChat: async (thread, body) => {
      const t = threadOf(thread);
      const m = runOfThread(thread);
      const viewer = (USER_ROLES[currentUser()] ?? []).every((r) => r === "viewer");
      const mode = viewer ? "ask" : body.mode ?? "auto";
      if (m && (body.stage === undefined || body.stage < 0 || body.stage > 14)) throw fail(400, "Say which stage (0 to 14) you're looking at.");
      if (m && (body.stage! >= 6) !== !!body.story) throw fail(400, "Stages 6 to 14 belong to a story: say which one.");
      await sleep(1100);
      const look = (m?.run.product as { look?: Look } | undefined)?.look;
      const design = m ? (latest(m, K(2))?.output as { prototype?: { screens?: { title: string }[] } } | undefined) : undefined;
      const page = thread.startsWith("run.") ? "stage" : thread.startsWith("product.") ? "product" : thread.startsWith("design-system.") ? "design_system" : thread === "general" ? "general" : "new_run";
      const product = page === "product" ? (await standards.getProduct(thread.slice(8)).catch(() => null)) : null;
      const reply = mockReply({
        message: body.message, mode, page, stage: body.stage, story: body.story, storyState: m && body.story ? storyStateOf(m, body.story) : undefined, flow: m?.run.flow ?? undefined, pointed: body.pointed_at ?? [],
        have: m ? [0, 1, 2, 3, 4].filter((n) => st(m, K(n)).current_version > 0) : [],
        screens: design?.prototype?.screens?.map((x) => x.title) ?? [],
        styles: (look?.styles ?? {}) as Record<string, Record<string, string>>,
        brand: (look?.brand ?? {}) as unknown as Record<string, string>,
        hasLook: !!look,
        productName: product?.name,
        runs: page === "general" ? runs.map((x) => ({ id: x.run.id, title: x.run.title, status: x.run.status, stage: x.run.current_stage })) : undefined,
        dsName: page === "design_system" ? ((await standards.getDesignSystem(thread.slice(14)).catch(() => null))?.name ?? "the design system") : (look?.design_system.name ?? "the design system"),
      });
      const e: ChatEntry = { id: uid(), user: currentUser(), text: body.message, mode, pointed_at: body.pointed_at ?? [], stage: m ? body.stage : undefined, story: m ? body.story : undefined, reply, model: "gpt-oss-120b", at: iso(), status: reply.kind === "change" && reply.changes.length ? "proposed" : undefined };
      t.messages.push(e);
      return ok(e);
    },
    applyChat: async (thread, msg, body) => {
      const e = entryOf(thread, msg);
      const m = runOfThread(thread);
      if (!m) throw fail(409, "Changes are made in a run.");
      if (e.status !== "proposed") throw fail(409, `This change is ${e.status}.`);
      const choice = body.choice ?? "all";
      let changes = [...e.reply.changes].map((c) => ({ ...c, story: c.stage >= 6 ? c.story || e.story || "" : "" })).sort((a, b) => a.stage - b.stage);
      if (choice === "here") changes = changes.filter((c) => c.stage === e.stage && c.story === (e.story ?? ""));
      const d = e.reply.design;
      if (d?.route === "design_system" && choice !== "just_this_run" && changes.some((c) => c.stage === 2)) throw fail(409, "This changes the design system's look: choose just this run, or change the design system.");
      const blocked = changes.filter((c) => !canChangeStage(c.stage));
      if (blocked.length) throw fail(403, `${blocked.map((c) => `${c.name} needs the pm or ${STAGES[c.stage].role} role`).join("; ")}. Ask them to make the change from this chat.`);
      // A story's change goes to that story; a merged one gets a fix run; one that hasn't started can't change yet.
      const storyState = (id: string) => storyStateOf(m, id);
      const waiting = changes.find((c) => c.story && storyState(c.story) === "not_started");
      if (waiting) throw fail(409, `${waiting.story} hasn't started yet: change the Tech plan, or ask again once it's being built.`);
      const fixRuns: string[] = [];
      const stories: string[] = [];
      for (const c of changes.filter((x) => x.story)) {
        if (storyState(c.story) === "merged") {
          const fix = await self.reportBug(m.run.id, { kind: "code", title: `${c.story}: ${c.summary}`.slice(0, 120), what_happened: `Asked in the chat for ${c.story}, which is already merged: ${c.request}`, expected: c.request });
          fixRuns.push(fix.id);
        } else {
          await self.stageEvent(m.run.id, c.stage, { kind: "change", text: c.request, story_id: c.story });
          stories.push(c.story);
        }
      }
      changes = changes.filter((c) => !c.story);
      const before: Record<number, number> = {};
      for (const c of changes) before[c.stage] = st(m, K(c.stage)).current_version;
      if (changes.length) {
        m.pending ??= new Map();
        const deviation = d && d.route !== "none" ? { what: d.what, reason: body.reason, styles: d.styles, brand: d.brand, by: currentUser() } : undefined;
        for (const c of changes.slice(1)) m.pending.set(K(c.stage), { reason: c.request, deviation: c.stage === 2 ? deviation : undefined, parts: c.parts });
        const first = changes[0];
        if (first.stage === 2 && (deviation || first.parts.length)) m.pending.set(K(2), { reason: first.request, deviation, parts: first.parts });
        await self.stageEvent(m.run.id, first.stage, { kind: "change", text: first.request });
      }
      e.status = "applied";
      e.choice = choice;
      e.reason = body.reason;
      e.applied = { by: currentUser(), at: iso(), stages: changes.map((c) => c.stage), before, ...(stories.length ? { stories } : {}), ...(fixRuns.length ? { fix_runs: fixRuns } : {}) };
      return ok(e);
    },
    declineChat: async (thread, msg) => {
      const e = entryOf(thread, msg);
      if (e.status !== "proposed") throw fail(409, `This change is ${e.status}.`);
      e.status = "declined";
      return ok(e);
    },
    undoChat: async (thread, msg, body) => {
      const e = entryOf(thread, msg);
      const m = runOfThread(thread);
      if (!m || !e.applied || !["applied", "partly_undone"].includes(e.status ?? "")) throw fail(409, "This change wasn't applied.");
      if (!e.applied.stages.length) throw fail(409, "A change to a story's code isn't undone: ask for another change instead.");
      const stages = body.stage !== undefined ? [body.stage] : e.applied.stages;
      for (const n of stages) await self.restoreVersion(m.run.id, n, { version: e.applied.before[n], part: body.part });
      e.undone = [...(e.undone ?? []), ...stages.map((n) => ({ stage: n, part: body.part, by: currentUser(), at: iso() }))];
      e.status = body.stage === undefined && !body.part ? "undone" : "partly_undone";
      return ok(e);
    },
    restoreVersion: async (id, n, body) => {
      const m = find(id);
      if (!canChangeStage(n)) throw fail(403, `Changes to ${STAGES[n].name} need the pm or ${STAGES[n].role} role.`);
      const key = K(n);
      const old = m.outputs.get(key)?.find((x) => x.version === body.version);
      if (!old) throw fail(404, "There's no such version.");
      let output = clone(old.output);
      if (body.part) {
        const field = n === 0 ? "mrd" : n === 1 ? "sections" : "";
        if (!field) throw fail(400, "Design is undone as a whole.");
        const sec = /^NFR-?\d+$/i.test(body.part) ? "nfr" : /^FR-?\d+$/i.test(body.part) ? "requirements" : /^C\d+$/i.test(body.part) ? "solution" : body.part;
        const cur = clone(st(m, key).output ?? {}) as Record<string, Record<string, unknown>>;
        const was = (old.output as Record<string, Record<string, unknown>>)[field] ?? {};
        cur[field] = { ...cur[field], [sec]: was[sec] };
        output = cur;
      }
      const note = body.part ? `Restored ${body.part} from v${body.version}` : `Restored v${body.version}`;
      await self.stageEvent(id, n, { kind: "edit", output, text: note });
      return undefined as unknown as void;
    },
  };
  return self;
}
