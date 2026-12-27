// The PRD written from templates/prd.json, one checked section at a time. Older runs have a Markdown PRD only.
import type { PRDOutput } from "./client";

export type Priority = "P1" | "P2" | "P3";
export interface PRDSections {
  problem: { statement: string; who: string; evidence: { text: string; sources: string[] }[]; cost_today: string; assumptions: string[] };
  solution: {
    idea: string;
    value_proposition: string[];
    capabilities: { id: string; name: string; description: string }[];
    alternatives: { option: string; why_not: string }[];
    assumptions: string[];
  };
  goals: { initiative: string; company_goal?: string; goals: { goal: string; metric: string; baseline: string; target: string; by: string }[]; assumptions: string[] };
  users: {
    personas: { name: string; role: string; primary: boolean; needs: string }[];
    roles: { role: string; can: string[]; cannot: string[] }[];
    assumptions: string[];
  };
  non_goals: { items: { text: string; why: string }[]; assumptions: string[] };
  journey: {
    entry_point: string;
    steps: { actor: string; action: string; response: string }[];
    outcome: string;
    edge_cases: { case: string; behaviour: string }[];
    assumptions: string[];
  };
  requirements: { items: { id: string; text: string; priority: Priority; capability: string; acceptance: string[] }[]; assumptions: string[] };
  information: { items: { name: string; description: string; source: string; sensitive: boolean; retention: string }[]; assumptions: string[] };
  nfr: { items: { category: string; requirement: string; target: string; not_applicable_why: string }[]; assumptions: string[] };
  integrations: {
    items: { name: string; kind: "internal" | "external" | "team" | "other_work"; provides: string; status: "exists" | "needs_change" | "new" | "unknown" }[];
    services_touched: string[];
    assumptions: string[];
  };
  analytics: { events: { name: string; when: string; properties: string[]; measures_goal: string }[]; assumptions: string[] };
  compliance: { relevant: boolean; items: { rule: string; requirement: string; requirement_ids: string[] }[]; not_relevant_why: string; assumptions: string[] };
  risks_questions: {
    risks: { risk: string; likelihood: "low" | "medium" | "high"; impact: "low" | "medium" | "high"; mitigation: string }[];
    questions: { question: string; owner: string; needed_by: string }[];
    assumptions: string[];
  };
  summary: { text: string };
}

export type Verdict = "ready" | "proceed_with_gaps" | "gaps_first";
export interface PRDReadiness {
  verdict: Verdict;
  score: number;
  checks: { id: string; title: string; ok: boolean; note: string; blocking: boolean }[];
  assumptions: number;
}

export interface TemplatedPRD extends PRDOutput {
  template: { id: string; version: number };
  title: string;
  sections: PRDSections;
  readiness: PRDReadiness;
  assumptions: string[];
  from: "mrd" | "pasted_prd" | "idea";
}

export const isTemplatedPRD = (o: unknown): o is TemplatedPRD =>
  !!o && typeof o === "object" && (o as { template?: { id?: string } }).template?.id === "prd" && !!(o as { sections?: unknown }).sections;

/** The sections in the template's order, with their titles: for the view, the editor and comments. */
export const PRD_SECTION_TITLES: [keyof PRDSections, string][] = [
  ["problem", "Problem"],
  ["solution", "Proposed solution"],
  ["goals", "Initiative and goals"],
  ["users", "Users and roles"],
  ["non_goals", "Non-goals"],
  ["journey", "User journey"],
  ["requirements", "Requirements"],
  ["information", "Information involved"],
  ["nfr", "Non-functional requirements"],
  ["integrations", "Integrations and dependencies"],
  ["analytics", "Analytics"],
  ["compliance", "Compliance"],
  ["risks_questions", "Risks and open questions"],
  ["summary", "Summary"],
];
