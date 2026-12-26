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
}

export const STAGES: StageDef[] = [
  { number: 0, name: "MRD", short: "MRD", role: "pm", gate: "approval", agent: "research-agent", perStory: false },
  { number: 1, name: "PRD", short: "PRD", role: "pm", gate: "approval", agent: "prd-reviewer", perStory: false },
  { number: 2, name: "Design", short: "Design", role: "tech-lead", gate: "approval", agent: "architect", perStory: false },
  { number: 3, name: "Breakdown", short: "Stories", role: "pm", gate: "approval", agent: "planning-agent", perStory: false },
  { number: 4, name: "Service discovery", short: "Services", role: "tech-lead", gate: "auto", agent: "catalog-agent", perStory: false },
  { number: 5, name: "Readiness", short: "Readiness", role: "service-owner", gate: "auto", agent: "gap-agent", perStory: true },
  { number: 6, name: "Fix gaps", short: "Fix gaps", role: "service-owner", gate: "merge", agent: "fix-agent", perStory: true },
  { number: 7, name: "Build", short: "Build", role: "tech-lead", gate: "auto", agent: "coding-agent", perStory: true },
  { number: 8, name: "Unit tests", short: "Tests", role: "tech-lead", gate: "auto", agent: "test-agent", perStory: true },
  { number: 9, name: "QA", short: "QA", role: "tech-lead", gate: "auto", agent: "qa-agent", perStory: true },
  { number: 10, name: "Security and review", short: "Security", role: "tech-lead", gate: "auto", agent: "security-agent", perStory: true },
  { number: 11, name: "CI and merge", short: "Merge", role: "service-owner", gate: "merge", agent: "devops-agent", perStory: true },
  { number: 12, name: "Deploy", short: "Deploy", role: "sre", gate: "promote", agent: "deployer", perStory: true },
  { number: 13, name: "Verify and operate", short: "Verify", role: "sre", gate: "auto", agent: "ops-agent", perStory: true },
];

// What each stage does, in one line.
export const STAGE_INFO: Record<number, string> = {
  0: "Researches the market on the web and writes the MRD section by section, checking each one.",
  1: "Writes the PRD from the MRD section by section (problem, solution, goals, journey, requirements and more), checks each one, then scores product readiness and asks what's missing.",
  2: "Designs a working prototype from the approved PRD in the product's design system, plus the architecture, decisions and API changes.",
  3: "Breaks the work into stories small enough for one pull request each, with testable acceptance criteria.",
  4: "Maps each story to the services it touches, from their catalog files and API contracts, and opens an issue in each.",
  5: "Checks the story's repository has what coding agents need: tests, docs, an API contract, CI.",
  6: "Opens pull requests that fix the readiness gaps, then checks again.",
  7: "Writes the change in a sandbox and opens a pull request.",
  8: "Adds unit tests and measures coverage of the changed lines.",
  9: "Runs the acceptance criteria as tests against a preview deploy.",
  10: "Scans for secrets, vulnerable code and dependencies, and reviews the pull request.",
  11: "Waits for CI to pass, then merges after the service owner approves.",
  12: "Deploys to staging, then to production after the SRE promotes it.",
  13: "Smoke-tests and watches the release; rolls back if it misbehaves.",
};

export const AGENT_NAME: Record<string, string> = {
  "research-agent": "Research Agent",
  "prd-reviewer": "PRD Reviewer",
  "prd-writer": "PRD Writer",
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

export const stageGroup = (n: number) => (n <= 1 ? "Discover" : n <= 4 ? "Plan" : n <= 11 ? "Build" : "Ship");
export const stageRole = (n: number) => STAGES[n]?.role ?? "pm";
export const stageName = (n: number) => STAGES[n]?.name ?? `Stage ${n}`;
export const isPerStory = (n: number) => !!STAGES[n]?.perStory;
export const agentName = (a?: string) => (a ? (AGENT_NAME[a] ?? a) : "The agent");
