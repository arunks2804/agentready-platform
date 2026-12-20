// The pipeline's stages and who approves each (services/platform-api/internal/api/api.go StageRole).
export const STAGES = [
  { number: 0, name: "MRD", role: "pm" },
  { number: 1, name: "PRD", role: "pm" },
  { number: 2, name: "Design", role: "tech-lead" },
  { number: 3, name: "Breakdown", role: "pm" },
  { number: 4, name: "Service discovery", role: "tech-lead" },
  { number: 5, name: "Readiness", role: "service-owner" },
  { number: 6, name: "Fix gaps", role: "service-owner" },
  { number: 7, name: "Build", role: "tech-lead" },
  { number: 8, name: "Unit tests", role: "tech-lead" },
  { number: 9, name: "QA", role: "tech-lead" },
  { number: 10, name: "Security and review", role: "tech-lead" },
  { number: 11, name: "CI", role: "service-owner" },
  { number: 12, name: "Deploy", role: "sre" },
  { number: 13, name: "Verify and operate", role: "sre" },
];

// What each stage does, in one line, for empty and "coming next" states.
export const STAGE_INFO: Record<number, string> = {
  0: "Researches the market on the web and writes a short MRD with sources, then drafts the PRD.",
  1: "Reviews the PRD the way AgentReady reviews a repository, asks what's missing, and revises it from your answers.",
  2: "Drafts the architecture, decisions, API changes and the UX flow.",
  3: "Breaks the work into stories small enough for one pull request each, with testable acceptance criteria.",
  4: "Maps each story to the services and repositories it touches, and opens an issue in each.",
  5: "Checks each repository has what coding agents need: tests, docs, an API contract, CI.",
  6: "Opens pull requests that fix the readiness gaps, then checks again.",
  7: "Writes the change on a branch and opens a pull request.",
  8: "Adds unit tests and measures coverage of the changed lines.",
  9: "Runs the acceptance tests against a preview deploy.",
  10: "Scans for security issues and reviews the pull request.",
  11: "Waits for CI to pass, then merges after approval.",
  12: "Deploys to staging, then to production after approval.",
  13: "Smoke-tests and watches the release; rolls back if it misbehaves.",
};

// Stages the pipeline runs today. Later stages are being built.
export const LIVE_STAGES = 2;

export const stageGroup = (n: number) => (n <= 1 ? "Discover" : n <= 4 ? "Plan" : n <= 11 ? "Build" : "Ship");

export const stageRole = (n: number) => STAGES[n]?.role ?? "pm";
export const stageName = (n: number) => STAGES[n]?.name ?? `Stage ${n}`;
