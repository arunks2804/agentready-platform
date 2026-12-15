// Typed client for platform-api. Types are generated from contracts/openapi/platform-api.yaml (npm run gen:api).
import type { components } from "./schema";

export type Run = components["schemas"]["Run"];
export type RunDetail = components["schemas"]["RunDetail"];
export type Stage = components["schemas"]["Stage"];
export type Approval = components["schemas"]["Approval"];
export type CreateRun = components["schemas"]["CreateRun"];
export type Decision = components["schemas"]["Decision"];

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
  };
}

export type Api = ReturnType<typeof createApi>;

// Shape of the PRD Reviewer's output (agents/prd-reviewer.md).
export interface PRDReview {
  summary: string;
  ready_for_design: boolean;
  missing_sections: string[];
  questions: { section: string; question: string; blocking: boolean; why?: string }[];
  suggested_edits: { section: string; current?: string; suggested: string; reason?: string }[];
}
