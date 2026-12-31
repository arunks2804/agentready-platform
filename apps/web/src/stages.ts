// The pipeline's stages, who approves each, and how each one ends
// (services/platform-api/internal/api/api.go StageRole; docs/PRD.md "The pipeline").
//
// gate: what happens when the agent finishes, in "Review each stage" mode.
//   approval: a person approves the new version.     auto: moves on by itself (a change can still be requested).
//   merge:    the service owner merges a pull request. promote: the SRE promotes to production.
export type Gate = "approval" | "auto" | "merge" | "promote";

export interface StageDef {
  number: number;
  name: string;
  short: string;
  role: string;
  gate: Gate;
  agent: string;
  perStory: boolean;
  /** False while the stage isn't built yet: it shows greyed out as "Coming soon" and runs finish before it. */
  live: boolean;
}

export const STAGES: StageDef[] = [
  { number: 0, name: "MRD", short: "MRD", role: "pm", gate: "approval", agent: "research-agent", perStory: false, live: true },
  { number: 1, name: "PRD", short: "PRD", role: "pm", gate: "approval", agent: "prd-reviewer", perStory: false, live: true },
  { number: 2, name: "Design", short: "Design", role: "design-lead", gate: "approval", agent: "ux-designer", perStory: false, live: true },
  { number: 3, name: "Architecture", short: "Architecture", role: "tech-lead", gate: "approval", agent: "architect", perStory: false, live: true },
  { number: 4, name: "Breakdown", short: "Stories", role: "pm", gate: "approval", agent: "planning-agent", perStory: false, live: true },
  { number: 5, name: "Service discovery", short: "Services", role: "tech-lead", gate: "auto", agent: "catalog-agent", perStory: false, live: true },
  { number: 6, name: "Readiness", short: "Readiness", role: "service-owner", gate: "auto", agent: "gap-agent", perStory: true, live: true },
  { number: 7, name: "Fix gaps", short: "Fix gaps", role: "service-owner", gate: "merge", agent: "fix-agent", perStory: true, live: true },
  { number: 8, name: "Code", short: "Code", role: "tech-lead", gate: "auto", agent: "coding-agent", perStory: true, live: true },
  { number: 9, name: "Unit tests", short: "Tests", role: "tech-lead", gate: "auto", agent: "test-agent", perStory: true, live: true },
  { number: 10, name: "QA", short: "QA", role: "tech-lead", gate: "auto", agent: "qa-agent", perStory: true, live: true },
  { number: 11, name: "Security and review", short: "Security", role: "tech-lead", gate: "auto", agent: "security-agent", perStory: true, live: true },
  { number: 12, name: "CI build and merge", short: "CI + merge", role: "service-owner", gate: "merge", agent: "devops-agent", perStory: true, live: true },
  { number: 13, name: "Deploy", short: "Deploy", role: "sre", gate: "promote", agent: "deployer", perStory: true, live: true },
  { number: 14, name: "Verify and operate", short: "Verify", role: "sre", gate: "auto", agent: "ops-agent", perStory: true, live: true },
];

/** The last stage that runs today; a run is complete once it's approved. */
export const LAST_LIVE = Math.max(...STAGES.filter((s) => s.live).map((s) => s.number));
export const isLive = (n: number) => !!STAGES[n]?.live;
export const COMING_SOON = "Coming soon: this stage isn't built yet.";

// What each stage does, in one line.
export const STAGE_INFO: Record<number, string> = {
  0: "Researches the market on the web and writes the MRD section by section, checking each one.",
  1: "Writes the PRD from the MRD section by section (problem, solution, goals, journey, requirements and more), checks each one, then scores product readiness and asks what's missing.",
  2: "Designs a working prototype from the approved PRD in the product's design system, following the design brief and the product's decisions.",
  3: "Designs how it's built: the components, data model, API changes and the decisions behind them (ADRs).",
  4: "Breaks the work into stories small enough for one pull request each, with testable acceptance criteria.",
  5: "Maps each story to the services it touches, from their catalog files and API contracts, and opens an issue in each.",
  6: "Checks the story's repository has what coding agents need: tests, docs, an API contract, CI.",
  7: "Opens pull requests that fix the readiness gaps, then checks again.",
  8: "Writes the code in a sandbox and opens a pull request.",
  9: "Adds unit tests and measures coverage of the changed lines.",
  10: "Runs the acceptance criteria as tests against a preview deploy.",
  11: "Scans for secrets, vulnerable code and dependencies, and reviews the pull request.",
  12: "CI builds and tests the change; it merges after the service owner approves.",
  13: "Deploys to staging, then to production after the SRE promotes it.",
  14: "Smoke-tests and watches the release; rolls back if it misbehaves.",
};

export const AGENT_NAME: Record<string, string> = {
  "research-agent": "Research Agent",
  "prd-reviewer": "PRD Reviewer",
  "prd-writer": "PRD Writer",
  "ux-designer": "UX Designer",
  architect: "Architect",
  "planning-agent": "Planning Agent",
  "catalog-agent": "Catalog Agent",
  "gap-agent": "Gap Agent",
  "fix-agent": "Fix Agent",
  "coding-agent": "Coding Agent",
  "test-agent": "Test Agent",
  "qa-agent": "QA Agent",
  "security-agent": "Security Agent",
  "devops-agent": "DevOps Agent",
  deployer: "Deployer",
  "ops-agent": "Ops Agent",
};

export const GATE_LABEL: Record<Gate, string> = {
  approval: "Approval",
  auto: "Moves on by itself",
  merge: "Service owner merges",
  promote: "SRE promotes to production",
};

export const stageGroup = (n: number) => (n <= 1 ? "Discover" : n <= 5 ? "Plan" : n <= 12 ? "Build" : "Ship");
export const stageRole = (n: number) => STAGES[n]?.role ?? "pm";
export const stageName = (n: number) => STAGES[n]?.name ?? `Stage ${n}`;
export const isPerStory = (n: number) => !!STAGES[n]?.perStory;
export const agentName = (a?: string) => (a ? (AGENT_NAME[a] ?? a) : "The agent");

/** What a finished stage says it was: merged, promoted or approved. Fix gaps merges only when it opened pull
 * requests of its own; otherwise its fixes go into the story's pull request at stage 12 and it was approved. */
export function doneLabel(number: number, approved: boolean, out: unknown): string | undefined {
  const gate = STAGES[number].gate;
  if (!approved || gate === "auto") return undefined;
  if (gate === "merge" && (number !== 7 || ((out as { prs?: unknown[] } | undefined)?.prs?.length ?? 0) > 0)) return "Merged";
  return gate === "promote" ? "Promoted" : "Approved";
}
