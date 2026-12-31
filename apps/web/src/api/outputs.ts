import type { BrandTokens, ComponentStyles, MapSource } from "./standards";
// Output shapes for stages 2 to 14, and the platform-wide pages (services, agents, insights, settings).
// The UI is designed first; agents/*.md schemas and contracts/openapi follow these shapes.

export interface PR {
  number: number;
  title: string;
  url: string;
  repo: string;
  branch: string;
  status: "draft" | "open" | "merged" | "closed";
  checks: "passing" | "failing" | "pending";
  additions: number;
  deletions: number;
  files: number;
}

/** One step of an agent's tool loop, for the Trace tab. */
export interface TraceStep {
  t: number; // seconds since the agent started
  tool: string; // read_file, search, write_file, run, plan, think…
  input: string;
  result: string;
  ok: boolean;
}

export interface StoryRef {
  id: string;
  title: string;
  service: string;
}

// ---------- 2 Design ----------
export interface ArchNode {
  id: string;
  label: string;
  kind: "client" | "service" | "store" | "external" | "queue";
  change: "new" | "changed" | "same";
  note?: string;
}
/** A working prototype built from the prototype kit, with its own SQLite database. */
export interface Prototype {
  foundation?: "kit" | "shadcn"; // which component library renders it; "kit" is the built-in stand-in
  theme?: BrandTokens;
  theme_mode?: "light" | "dark"; // previews only: show the dark-mode colours
  component_styles?: ComponentStyles; // the design system's component styles, applied on top of the theme // the design system's brand; omitted means the platform's default look
  map_sources?: MapSource[]; // what the prototype's maps and floor plans are drawn on (the design system's map sources)
  title: string; // the product's name in the prototype's navigation
  brand: string; // one or two letters for the logo mark
  accent?: string; // one of the kit swatches
  schema_sql: string; // CREATE TABLE statements
  seed_sql: string; // realistic sample data
  app_js: string; // registers screens and actions with the kit: function body that receives `kit`
  screens: { id: string; title: string; job: string }[]; // each screen's one primary job
  try_this: string[]; // 3-5 steps a reviewer follows to see the top tasks work
  principles: { rule: string; how: string }[]; // how the design applies design-principles
  critique?: { score: number; passed: string[]; issues: { rule: string; detail: string; severity: "high" | "medium" | "low" }[] };
}

type Source = "prd" | "mrd" | "brief" | "product" | "evidence" | "guess";
export interface MeasuredCheck { check: string; ok: boolean; detail: string; severity: "high" | "medium" | "low" }
/** The design process's output besides the prototype (docs/plans/design-process.md). */
export interface DesignPack {
  quick: boolean; // a change run: research, personas and hand-off skipped
  understand?: {
    jobs: { job: string; source: Source }[];
    context: { devices: string[]; places: string[]; frequency: string; expertise: string; source: Source };
    comparables: { name: string; learn: string }[];
    assumptions: { text: string; risk: "low" | "medium" | "high"; source: Source }[];
    measures: { name: string; target: string; how: string }[];
  } | null;
  define?: {
    personas: { name: string; role: string; goals: string[]; pains: string[]; device: string; situation: string; accessibility: string[]; source: Source }[];
    top_tasks: string[];
    journeys: { task: string; persona: string; entry: string; steps: { step: string; feeling?: string; pain?: string }[]; success: string; failures: { what: string; recovery: string }[] }[];
    problem: string;
    principles: { rule: string; why: string }[];
    priorities: { id: string; moscow: "must" | "should" | "could" | "wont" }[];
    concepts: { name: string; idea: string; pros?: string; cons?: string }[];
    chosen: string;
    why_chosen: string;
  } | null;
  structure: {
    nav: string[];
    screens: { id: string; title: string; job: string; nav: boolean; covers: string[] }[];
    objects: { name: string; fields: string[]; relations: string[]; states: string[] }[];
    flows: { task: string; steps: { step: string; screen: string }[] }[];
    interactions: { pattern: string; screen: string; how: string }[];
  };
  screens: {
    id: string;
    title: string;
    job: string;
    notes: { purpose: string; persona?: string; journey_steps: string[]; rules: { rule: string; applied: boolean; how: string }[]; tradeoffs: string[] } | null;
    checks: MeasuredCheck[];
  }[];
  contrast: MeasuredCheck[];
  targets: { large_text: boolean; tap_px: number; contrast: string };
  review?: {
    score: number;
    summary: string;
    heuristics: { id: number; name: string; score: number; note?: string }[];
    laws: { law: string; ok: boolean; note?: string }[];
    walkthroughs: { task: string; passes: boolean; breaks_at?: string }[];
    issues: { screen: string; rule: string; severity: "high" | "medium" | "low"; problem: string; fix: string }[];
  } | null;
  handoff?: {
    decisions: { decision: string; options: string[]; chosen: string; why: string }[];
    dev_notes: string[];
    components: { component: string; where: string; note?: string }[];
    ds_gaps: { need: string; why: string }[];
    test_plan: { task: string; persona?: string; success: string; measure?: string }[];
    analytics: { event: string; when: string; measure: string }[];
  } | null;
  trace: { id: string; priority: string; text: string; screens: string[]; journeys: string[]; tests: string[] }[];
}

export interface DesignOutput {
  prototype?: Prototype;
  /** Research, personas, journeys, structure, screen notes, review and hand-off (step-by-step runs). */
  pack?: DesignPack;
  /** The product's design system the prototype was designed with (real runs). */
  design_system?: { id?: string; design_system?: string; name: string; version: number } | null;
  /** The automatic design checks (real runs). */
  lint?: { ok: boolean; passed: string[]; issues: { rule: string; detail: string; severity: "high" | "medium" | "low" }[] };
  doc: string; // Markdown: approach, scope, risks. Edited in the WYSIWYG editor.
  /** Design readiness, checked before any screen is written (step-by-step runs). */
  readiness?: { verdict: "ready" | "ready_with_gaps" | "not_ready"; checks: { check: string; ok: boolean; note?: string }[] };
  /** Which PRD requirements each screen supports; code checks every one has a screen or a reason. */
  requirement_map?: { screen: string; id: string; covers: string[] }[];
  not_on_screen?: { id: string; why: string }[];
  architecture: { nodes: ArchNode[]; edges: { from: string; to: string; label?: string; change?: "new" | "same" }[] };
  decisions: { id: string; title: string; status: "proposed" | "accepted"; context: string; decision: string; consequences: string[] }[];
  api_changes: { service: string; method: string; path: string; summary: string; change: "new" | "changed" | "removed" }[];
  ux: {
    screens: {
      id: string;
      title: string;
      purpose: string;
      device: "desktop" | "mobile" | "email";
      elements: { kind: "heading" | "text" | "field" | "button" | "toggle" | "table" | "image" | "list"; label: string }[];
    }[];
    flow: { from: string; to: string; label?: string }[];
  };
}

// ---------- 3 Architecture ----------
export interface ArchitectureOutput extends Pick<DesignOutput, "architecture" | "decisions" | "api_changes"> {
  doc: string; // Markdown: overview, main flows, risks
  runtime: "node" | "python" | "go"; // what the code is built with; the sandboxes use it
  data_model: { name: string; change: "new" | "changed"; fields: string[]; note?: string }[];
  goal_map: { goal: string; covered_by: string[] }[];
  /** Problems the checks still found after one retry (arrows to nothing, ids used twice). */
  problems?: string[];
  /** Lean flow: the contract files every story builds against, and why each part beyond the simplest shape is there. */
  flow?: "lean";
  contracts?: { schema_sql: string; openapi_yaml: string; migration: string; story_endpoints: { story: string; endpoints: string[] }[] };
  additions?: { part: string; nfr: string; why: string }[];
  flows?: { story: string; parts: string[] }[];
  cost?: { monthly_usd: number; note: string };
}

/** Every stage's output may say why it waits for a person even in autopilot (tests fail, a security blocker). */
export interface StopNote {
  stop?: string;
}

// ---------- 4 Breakdown ----------
export interface Story {
  id: string;
  title: string;
  user_story: string;
  acceptance: string[];
  size: "S" | "M" | "L";
  requirement_refs: string[];
  depends_on: string[];
  /** Lean flow: what the story builds, from the contract files. */
  kind?: "database" | "api" | "screens" | "tests" | "full";
  endpoints?: string[];
  tables?: string[];
}
export interface BreakdownOutput {
  stories: Story[];
  notes?: string;
  /** Build order: a story comes after the ones it depends on. */
  order?: string[];
  /** Lean flow: how many of the spec's acceptance criteria the stories cover (all, once the checks pass). */
  coverage?: { criteria: number; covered: number };
}

// ---------- 4 Service discovery ----------
export interface ServiceCard {
  name: string;
  repo: string;
  owner: string;
  language: string;
  description: string;
  readiness: number;
  has_openapi: boolean;
  has_agents_md: boolean;
}
export interface DiscoveryOutput {
  services: ServiceCard[];
  mapping: { story_id: string; services: string[]; reason: string; confidence: "high" | "medium" | "low" }[];
  issues: { story_id: string; service: string; number: number; url: string }[];
  /** Real runs: the repository the stories go to, and whether Shipyard creates it. */
  repo?: string;
  new_repo?: boolean;
  runtime?: string;
}

// ---------- 5 Readiness (per story) ----------
export interface RepoCheck {
  id: string;
  title: string;
  category: "docs" | "tests" | "api" | "ci" | "security" | "structure";
  kind: "script" | "semantic";
  status: "pass" | "fail" | "warn";
  evidence: string;
  fixable: boolean;
  blocking: boolean;
}
export interface RepoReadinessOutput {
  story: StoryRef;
  repo: string;
  score: number;
  previous?: number;
  checks: RepoCheck[];
}

// ---------- 6 Fix gaps ----------
export interface FixOutput {
  story: StoryRef;
  prs: (PR & { fixes: string[] })[];
  before: number;
  after: number;
  rechecked: { id: string; title: string; status: "pass" | "fail" | "warn" }[];
  trace: TraceStep[];
  /** Lean flow: the files of the fixed starting point written by code, and the CI file a person adds once. */
  template?: string[];
  ci?: { path: string; content: string; note: string } | null;
}

// ---------- 7 Build ----------
export interface BuildOutput {
  story: StoryRef;
  pr: PR;
  plan: string[];
  files: { path: string; status: "added" | "modified" | "deleted"; additions: number; deletions: number }[];
  diff: string; // unified diff of the most important file
  trace: TraceStep[];
  /** Lean flow: Code as steps: the low-level design, the handlers generated from openapi.yaml, and the quick checks. */
  lld?: { files: { path: string; change: string; why: string }[]; flow: string[]; failures: string[]; tests: { file: string; proves: string }[] } | null;
  generated?: string[];
  checks?: { check: string; ok: boolean; tail: string }[];
  /** A bug story: the test that reproduced the bug before it was fixed. */
  reproduction?: { test_path: string; expected_failure: string } | null;
}

// ---------- 8 Unit tests ----------
export interface TestsOutput {
  story: StoryRef;
  pr: PR;
  added: { file: string; name: string; status: "passed" | "failed" | "skipped" }[];
  totals: { passed: number; failed: number; skipped: number; seconds: number };
  /** measured false: the sandbox couldn't measure coverage, so pct means nothing. */
  coverage: { pct: number; threshold: number; covered: number; changed: number; files: { path: string; pct: number }[]; measured?: boolean };
  trace: TraceStep[];
}

// ---------- 9 QA ----------
export interface QAOutput {
  story: StoryRef;
  preview: { url: string; namespace: string; image: string; ready: boolean };
  checks: { criterion: string; test: string; status: "passed" | "failed"; ms: number; evidence: string }[];
  trace: TraceStep[];
}

// ---------- 10 Security and review ----------
export interface SecurityOutput {
  story: StoryRef;
  pr: PR;
  scanners: { name: string; what: string; status: "clean" | "findings"; findings: { severity: "high" | "medium" | "low"; rule: string; file: string; line: number; message: string }[] }[];
  review: { verdict: "approve" | "request_changes" | "comment"; summary: string; comments: { file: string; line: number; body: string; severity: "blocker" | "suggestion" | "nit" }[] };
  blocking: boolean;
}

// ---------- 11 CI and merge ----------
export interface CIOutput {
  story: StoryRef;
  pr: PR;
  checks: { name: string; status: "passed" | "failed" | "running" | "queued"; seconds: number }[];
  workflow_added: boolean;
  merge: { state: "ready" | "blocked" | "merged"; sha?: string; by?: string; at?: string };
  /** Real runs: false when GitHub isn't connected; the change is then kept with the run. */
  github?: boolean;
  note?: string;
  change_files?: { path: string; content?: string; deleted?: boolean; hidden_lines?: number }[];
}

// ---------- 12 Deploy ----------
export interface DeployOutput {
  story: StoryRef;
  release: { name: string; chart: string; image: string; version: string };
  envs: { name: "staging" | "preview" | "production"; status: "deployed" | "awaiting_approval" | "deploying" | "failed" | "not_started"; revision?: number; at?: string; url: string; replicas: { ready: number; total: number }; where?: string; why?: string }[];
  changes: string[];
  log?: string;
}

// ---------- 13 Verify and operate ----------
export interface VerifyOutput {
  story: StoryRef;
  verdict: "healthy" | "degraded" | "rolled_back";
  smoke: { name: string; status: "passed" | "failed"; ms: number }[];
  window_minutes: number;
  series: { label: string; unit: string; values: number[]; baseline: number; threshold: number; better: "lower" | "higher" }[];
  findings: string[];
  rollback?: { from: string; to: string; at: string; reason: string };
}

// ---------- platform pages ----------
export interface StoryItem {
  id: string;
  run_id: string;
  run_title: string;
  title: string;
  service: string;
  size: "S" | "M" | "L";
  stage: number;
  status: string;
  pr?: { number: number; url: string };
  updated_at: string;
}

export interface ServiceInfo extends ServiceCard {
  system: string;
  lifecycle: string;
  checks: RepoCheck[];
  history: number[]; // readiness score, oldest first
  open_prs: { number: number; title: string; url: string; by: string }[];
  deploys: { env: "staging" | "production"; version: string; at: string; status: "healthy" | "rolled_back" }[];
  stories_in_flight: number;
}

export interface AgentInfo {
  name: string;
  title: string;
  stage: number;
  description: string;
  model: string;
  fallback: string[];
  tools: string[];
  requires: { id: string; title: string; kind: string; blocking: boolean }[];
  stats: { runs: number; ok: number; blocked: number; failed: number; avg_cost: number; avg_seconds: number };
  blockers: { item: string; count: number }[];
}

export interface Insights {
  kpis: { label: string; value: string; delta: string; good: boolean; hint: string }[];
  runs_per_day: { day: string; completed: number; running: number; blocked: number }[];
  time_by_stage: { stage: number; agent_minutes: number; waiting_minutes: number }[];
  blockers: { item: string; agent: string; count: number; owner: string }[];
  cost_by_model: { model: string; usd: number }[];
  readiness_trend: { week: string; avg: number }[];
}

export interface Settings {
  providers: { name: string; models: string[]; status: "connected" | "missing" | "degraded"; secret: string; latency_ms?: number }[];
  github: { connected: boolean; account: string; repos: string[]; scopes: string[]; secret: string };
  defaults: { mode: "review" | "autopilot" | "custom"; autopilot_promotes: boolean; autopilot_merges: boolean; sandbox_minutes: number };
  people: { name: string; email: string; roles: string[] }[];
}

/** Lean flow, Idea: the one-page brief (docs/plans/lean-flow.md). */
export interface LeanBriefOutput {
  title: string;
  fields: { title: string; problem: string; who: string; why_now: string; alternatives: string[]; success: string; riskiest_assumption: string; guesses: string[] };
  brief: string; // Markdown
  slides: string; // Markdown slides, --- between them
  guesses: string[];
}

export interface UserStory {
  id: string;
  epic?: string | null;
  as_a: string;
  i_can: string;
  so_that: string;
  priority: "must" | "should" | "could";
  goals: string[];
  criteria: { given: string; when: string; then: string }[];
}

/** Lean flow, Spec: the one-page PRD. `requirements` is what Design and Architecture read. */
export interface LeanSpecOutput {
  flow: "lean";
  title: string;
  users: { name: string; need: string }[];
  goals: { id: string; text: string; measure: string; target: string }[];
  epics: { id: string; title: string }[];
  stories: UserStory[];
  nfr: { users_at_launch: number; users_in_a_year: number; peak_requests_per_second: number; data_sensitivity: string; uptime_percent: number; regions: string[]; other: string[]; guesses: string[] };
  scope: { out_of_scope: string[]; open_questions: string[]; risks: string[] };
  requirements: { id: string; priority: string; text: string }[];
  prd: string; // Markdown, one page
  words: number;
}

export const isLeanBrief = (o: unknown): o is LeanBriefOutput => !!o && typeof o === "object" && "fields" in o && "brief" in o;
export const isLeanSpec = (o: unknown): o is LeanSpecOutput => !!o && typeof o === "object" && (o as { flow?: string }).flow === "lean";
