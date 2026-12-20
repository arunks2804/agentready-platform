// Typed client for platform-api. Types are generated from contracts/openapi/platform-api.yaml (npm run gen:api).
import type { components } from "./schema";
import type { AgentInfo, Insights, ServiceInfo, Settings, StoryItem } from "./outputs";

export type Run = components["schemas"]["Run"];
export type RunDetail = components["schemas"]["RunDetail"];
export type Stage = components["schemas"]["Stage"];
export type Approval = components["schemas"]["Approval"];
export type CreateRun = components["schemas"]["CreateRun"];
export type Decision = components["schemas"]["Decision"];
export type Mode = components["schemas"]["Mode"];
export type Control = components["schemas"]["Control"];
export type StageDetail = components["schemas"]["StageDetail"];
export type Version = components["schemas"]["Version"];
export type VersionMeta = components["schemas"]["VersionMeta"];
export type Readiness = components["schemas"]["Readiness"];
export type ReadinessItem = components["schemas"]["ReadinessItem"];
export type StageEvent = components["schemas"]["StageEvent"];
export type StageEventIn = components["schemas"]["StageEventIn"];

export class ApiError extends Error {
  status: number;
  title: string;
  detail?: string;
  constructor(status: number, title: string, detail?: string) {
    super(detail ? `${title}: ${detail}` : title);
    this.status = status;
    this.title = title;
    this.detail = detail;
  }
}

export type TokenSource = () => Promise<string>;

const q = (story: string) => (story ? `?story_id=${encodeURIComponent(story)}` : "");

export function createApi(getToken: TokenSource, base = "/api") {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${await getToken()}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let title = res.statusText || "Request failed";
      let detail: string | undefined;
      try {
        const p = await res.json();
        title = p.title ?? title;
        detail = p.detail;
      } catch {
        /* not JSON */
      }
      throw new ApiError(res.status, title, detail);
    }
    return (await res.json()) as T;
  }
  return {
    listRuns: () => call<Run[]>("GET", "/v1/runs"),
    getRun: (id: string) => call<RunDetail>("GET", `/v1/runs/${encodeURIComponent(id)}`),
    createRun: (body: CreateRun) => call<Run>("POST", "/v1/runs", body),
    inbox: () => call<Approval[]>("GET", "/v1/inbox"),
    decide: (id: string, body: Decision) => call<Approval>("POST", `/v1/approvals/${encodeURIComponent(id)}`, body),
    control: (id: string, body: Control) => call<StageEvent>("POST", `/v1/runs/${encodeURIComponent(id)}/control`, body),
    getStage: (id: string, n: number, story = "") => call<StageDetail>("GET", `/v1/runs/${encodeURIComponent(id)}/stages/${n}${q(story)}`),
    getVersion: (id: string, n: number, v: number, story = "") =>
      call<Version>("GET", `/v1/runs/${encodeURIComponent(id)}/stages/${n}/versions/${v}${q(story)}`),
    stageEvent: (id: string, n: number, body: StageEventIn) => call<StageEvent>("POST", `/v1/runs/${encodeURIComponent(id)}/stages/${n}/events`, body),
    ask: (id: string, n: number, question: string, story = "") =>
      call<StageEvent>("POST", `/v1/runs/${encodeURIComponent(id)}/stages/${n}/ask`, story ? { question, story_id: story } : { question }),
    // Platform pages (contract to follow, from apps/web/src/api/outputs.ts).
    listStories: () => call<StoryItem[]>("GET", "/v1/stories"),
    listServices: () => call<ServiceInfo[]>("GET", "/v1/services"),
    listAgents: () => call<AgentInfo[]>("GET", "/v1/agents"),
    insights: () => call<Insights>("GET", "/v1/insights"),
    getSettings: () => call<Settings>("GET", "/v1/settings"),
    updateSettings: (body: Partial<Settings["defaults"]>) => call<Settings>("PATCH", "/v1/settings", body),
  };
}

export type Api = ReturnType<typeof createApi>;

// Agent output shapes (see agents/*.md and services/agent-runtime/src/agent_runtime/schemas.py).
export interface Claim {
  text: string;
  sources: string[];
}
export interface MRDOutput {
  mrd: {
    summary: string;
    problem: Claim[];
    customers: Claim[];
    market: Claim[];
    competitors: { name: string; offering: string; gap: string; sources: string[] }[];
    differentiation: Claim[];
    risks: Claim[];
    open_questions: string[];
  };
  sources: { id: string; title: string; url: string; excerpt: string }[];
  queries: string[];
  prd_draft: string;
  prd_title?: string;
  assumptions: string[];
  web_research: boolean;
}
export interface PRDOutput {
  prd: string;
  review: PRDReview;
  answered: { question: string; answer: string; user?: string }[];
  words?: number;
}

export interface PRDReview {
  summary: string;
  ready_for_design: boolean;
  missing_sections: string[];
  questions: { section: string; question: string; blocking: boolean; why?: string }[];
  suggested_edits: { section: string; current?: string; suggested: string; reason?: string }[];
}
