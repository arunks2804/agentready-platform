// Typed client for platform-api. Types are generated from contracts/openapi/platform-api.yaml (npm run gen:api).
import type { components } from "./schema";
import type { NFRs } from "../standards/nfr";
import type { AgentInfo, Insights, ServiceInfo, Settings, StoryItem } from "./outputs";
import type { BriefTurn, CompanyContext, ComponentAnswer, ComponentTurn, ComponentSpec, DesignBrief, DesignSystem, DSComponent, DesignSystemDraft, DomainPack, GapCheck, LibraryEntry, Connections, MapProvider, NewDesignSystem, NewProduct, Pin, ProductBrief, ProductBriefDraft, SavedTalk, Product, ProductPersona, Addon, Adjustment, Look, SpecRequest, TechChoice, TechProfile } from "./standards";

export type Run = components["schemas"]["Run"];
export type RunDetail = components["schemas"]["RunDetail"];
export type Stage = components["schemas"]["Stage"];
export type Approval = components["schemas"]["Approval"];
export type CreateRun = components["schemas"]["CreateRun"];
/** kind has a default (unsure), so it may be left out. */
export type BugReport = Omit<components["schemas"]["BugReport"], "kind"> & Partial<Pick<components["schemas"]["BugReport"], "kind">>;
export type Decision = components["schemas"]["Decision"];
export type Mode = components["schemas"]["Mode"];
export type RunKind = components["schemas"]["RunKind"];
export type RunScope = components["schemas"]["RunScope"];
export type StartFrom = NonNullable<CreateRun["start_from"]>;
export type Control = components["schemas"]["Control"];
export type StageDetail = components["schemas"]["StageDetail"];
export type Version = components["schemas"]["Version"];
export type VersionMeta = components["schemas"]["VersionMeta"];
export type Readiness = components["schemas"]["Readiness"];
export type ReadinessItem = components["schemas"]["ReadinessItem"];
export type StageEvent = components["schemas"]["StageEvent"];
export type StageEventIn = components["schemas"]["StageEventIn"];
export type Budget = components["schemas"]["Budget"];
export type BudgetIn = components["schemas"]["BudgetIn"];
export type RunSpend = components["schemas"]["RunSpend"];
export type ChatThread = components["schemas"]["ChatThread"];
export type ChatEntry = components["schemas"]["ChatEntry"];
export type ChatReply = components["schemas"]["ChatReply"];
export type ChatMode = ChatEntry["mode"];
export type ChatChoice = "all" | "here" | "just_this_run";
export interface ChatSend {
  message: string;
  mode?: ChatMode;
  pointed_at?: string[];
  stage?: number;
  story?: string; // stages 6 to 14 belong to a story
}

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
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }
  /** A map tile the platform fetched from a provider, as a data: URL for the sandboxed preview; null if it can't. */
  async function mapTile(provider: string, z: number, x: number, y: number): Promise<string | null> {
    try {
      const res = await fetch(`${base}/v1/map-tiles/${encodeURIComponent(provider)}/${z}/${x}/${y}`, { headers: { Authorization: `Bearer ${await getToken()}` } });
      if (!res.ok) return null;
      const b = await res.blob();
      if (!/^image\/(png|jpeg|webp)$/.test(b.type) || b.size > 1 << 20) return null;
      return await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
        r.onerror = () => resolve(null);
        r.readAsDataURL(b);
      });
    } catch {
      return null;
    }
  }
  return {
    mapTile,
    listRuns: () => call<Run[]>("GET", "/v1/runs"),
    getRun: (id: string) => call<RunDetail>("GET", `/v1/runs/${encodeURIComponent(id)}`),
    createRun: (body: CreateRun) => call<Run>("POST", "/v1/runs", body),
    inbox: () => call<Approval[]>("GET", "/v1/inbox"),
    decide: (id: string, body: Decision) => call<Approval>("POST", `/v1/approvals/${encodeURIComponent(id)}`, body),
    reportBug: (id: string, body: BugReport) => call<Run>("POST", `/v1/runs/${encodeURIComponent(id)}/bugs`, body),
    control: (id: string, body: Control) => call<StageEvent>("POST", `/v1/runs/${encodeURIComponent(id)}/control`, body),
    getStage: (id: string, n: number, story = "") => call<StageDetail>("GET", `/v1/runs/${encodeURIComponent(id)}/stages/${n}${q(story)}`),
    getVersion: (id: string, n: number, v: number, story = "") =>
      call<Version>("GET", `/v1/runs/${encodeURIComponent(id)}/stages/${n}/versions/${v}${q(story)}`),
    stageEvent: (id: string, n: number, body: StageEventIn) => call<StageEvent>("POST", `/v1/runs/${encodeURIComponent(id)}/stages/${n}/events`, body),
    ask: (id: string, n: number, question: string, story = "") =>
      call<StageEvent>("POST", `/v1/runs/${encodeURIComponent(id)}/stages/${n}/ask`, story ? { question, story_id: story } : { question }),
    // The chat on every page. thread: run.<id>, product.<id>, design-system.<id> or new-run.
    getChat: (thread: string) => call<ChatThread>("GET", `/v1/chat/${encodeURIComponent(thread)}`),
    sendChat: (thread: string, body: ChatSend) => call<ChatEntry>("POST", `/v1/chat/${encodeURIComponent(thread)}`, body),
    applyChat: (thread: string, msg: string, body: { choice?: ChatChoice; reason?: string }) =>
      call<ChatEntry>("POST", `/v1/chat/${encodeURIComponent(thread)}/${encodeURIComponent(msg)}/apply`, body),
    declineChat: (thread: string, msg: string) => call<ChatEntry>("POST", `/v1/chat/${encodeURIComponent(thread)}/${encodeURIComponent(msg)}/decline`),
    undoChat: (thread: string, msg: string, body: { stage?: number; part?: string }) =>
      call<ChatEntry>("POST", `/v1/chat/${encodeURIComponent(thread)}/${encodeURIComponent(msg)}/undo`, body),
    restoreVersion: (id: string, n: number, body: { version: number; part?: string }) =>
      call<void>("POST", `/v1/runs/${encodeURIComponent(id)}/stages/${n}/restore`, body),
    // Platform pages (contract to follow, from apps/web/src/api/outputs.ts).
    listStories: () => call<StoryItem[]>("GET", "/v1/stories"),
    listServices: () => call<ServiceInfo[]>("GET", "/v1/services"),
    listAgents: () => call<AgentInfo[]>("GET", "/v1/agents"),
    insights: () => call<Insights>("GET", "/v1/insights"),
    // Spending limits on paid models (kept and enforced by the model gateway).
    getBudget: () => call<Budget>("GET", "/v1/budget"),
    updateBudget: (body: BudgetIn) => call<Budget>("PUT", "/v1/budget", body),
    getRunBudget: (id: string) => call<RunSpend>("GET", `/v1/runs/${encodeURIComponent(id)}/budget`),
    addRunBudget: (id: string, extra_usd: number) => call<RunSpend>("POST", `/v1/runs/${encodeURIComponent(id)}/budget`, { extra_usd }),
    getSettings: () => call<Settings>("GET", "/v1/settings"),
    updateSettings: (body: Partial<Settings["defaults"]>) => call<Settings>("PATCH", "/v1/settings", body),
    // Company standards: goals, design systems, tech profiles, products (contract to follow, from api/standards.ts).
    getCompany: () => call<CompanyContext>("GET", "/v1/company"),
    updateCompany: (body: Partial<CompanyContext>) => call<CompanyContext>("PATCH", "/v1/company", body),
    libraryCatalog: () => call<LibraryEntry[]>("GET", "/v1/libraries"),
    domainPacks: () => call<DomainPack[]>("GET", "/v1/domain-packs"),
    listDesignSystems: () => call<DesignSystem[]>("GET", "/v1/design-systems"),
    getDesignSystem: (id: string) => call<DesignSystem>("GET", `/v1/design-systems/${encodeURIComponent(id)}`),
    createDesignSystem: (body: NewDesignSystem) => call<DesignSystem>("POST", "/v1/design-systems", body),
    designBrief: (body: BriefTurn) => call<DesignBrief>("POST", "/v1/design-systems/brief", body),
    draftProductBrief: (body: { name: string; description: string; product_brief?: ProductBrief }) => call<ProductBriefDraft>("POST", "/v1/design-systems/product-brief", body),
    retryDesignSystem: (id: string) => call<DesignSystem>("POST", `/v1/design-systems/${encodeURIComponent(id)}/retry`),
    listTalks: () => call<SavedTalk[]>("GET", "/v1/design-system-talks"),
    getTalk: (key: string) => call<SavedTalk>("GET", `/v1/design-system-talks/${encodeURIComponent(key)}`),
    saveTalk: (key: string, body: Pick<SavedTalk, "name" | "description" | "state">) => call<SavedTalk>("PUT", `/v1/design-system-talks/${encodeURIComponent(key)}`, body),
    deleteTalk: (key: string) => call<void>("DELETE", `/v1/design-system-talks/${encodeURIComponent(key)}`),
    saveDesignSystemDraft: (id: string, body: DesignSystemDraft) => call<DesignSystem>("PATCH", `/v1/design-systems/${encodeURIComponent(id)}/draft`, body),
    discardDesignSystemDraft: (id: string) => call<DesignSystem>("DELETE", `/v1/design-systems/${encodeURIComponent(id)}/draft`),
    publishDesignSystem: (id: string, changelog: string[]) => call<DesignSystem>("POST", `/v1/design-systems/${encodeURIComponent(id)}/publish`, { changelog }),
    decideDesignSystem: (id: string, decision: string, option: string) =>
      call<DesignSystem>("POST", `/v1/design-systems/${encodeURIComponent(id)}/decisions/${encodeURIComponent(decision)}`, { option }),
    mapProviders: () => call<MapProvider[]>("GET", "/v1/map-providers"),
    listConnections: () => call<Connections>("GET", "/v1/connections"),
    setConnection: (id: string, key: string) => call<Connections>("PUT", `/v1/connections/${encodeURIComponent(id)}`, { key }),
    removeConnection: (id: string) => call<Connections>("DELETE", `/v1/connections/${encodeURIComponent(id)}`),
    componentSpec: (id: string, body: SpecRequest) => call<ComponentSpec & { model?: string }>("POST", `/v1/design-systems/${encodeURIComponent(id)}/components/spec`, body),
    gapCheck: (id: string, components: DSComponent[]) =>
      call<GapCheck>("POST", `/v1/design-systems/${encodeURIComponent(id)}/gap-check`, {
        components: components.map((c) => ({ id: c.id, name: c.name, stage: c.stage ?? c.status, custom: !!c.custom, family: c.family ?? "", about: (c.about ?? "").slice(0, 300) })),
      }),
    askComponent: (id: string, component: string, question: string, settings: Record<string, string>, history: ComponentTurn[] = []) =>
      call<ComponentAnswer>("POST", `/v1/design-systems/${encodeURIComponent(id)}/components/${encodeURIComponent(component)}/ask`, { question, settings, history: history.slice(-6) }),
    listTechProfiles: () => call<TechProfile[]>("GET", "/v1/tech-profiles"),
    getTechProfile: (id: string) => call<TechProfile>("GET", `/v1/tech-profiles/${encodeURIComponent(id)}`),
    saveTechProfileDraft: (id: string, choices: TechChoice[]) => call<TechProfile>("PATCH", `/v1/tech-profiles/${encodeURIComponent(id)}/draft`, { choices }),
    publishTechProfile: (id: string, changelog: string[]) => call<TechProfile>("POST", `/v1/tech-profiles/${encodeURIComponent(id)}/publish`, { changelog }),
    listProducts: () => call<Product[]>("GET", "/v1/products"),
    createProduct: (body: NewProduct) => call<Product>("POST", "/v1/products", body),
    getProduct: (id: string) => call<Product>("GET", `/v1/products/${encodeURIComponent(id)}`),
    setProductStandards: (id: string, body: { design_system?: Pin | null; tech_profile?: Pin | null; addons?: Addon[]; adjustments?: Adjustment[]; markets?: string[]; personas?: ProductPersona[]; nfrs?: NFRs | null }) =>
      call<Product>("PATCH", `/v1/products/${encodeURIComponent(id)}`, body),
    productLook: (id: string) => call<Look>("GET", `/v1/products/${encodeURIComponent(id)}/look`),
    approveAdjustment: (id: string, component: string) =>
      call<Product>("POST", `/v1/products/${encodeURIComponent(id)}/adjustments/${encodeURIComponent(component)}/approve`),
    addComponentRequest: (id: string, body: { component?: string; name: string; about: string }) =>
      call<Product>("POST", `/v1/products/${encodeURIComponent(id)}/requests`, body),
    removeComponentRequest: (id: string, request: string) =>
      call<Product>("DELETE", `/v1/products/${encodeURIComponent(id)}/requests/${encodeURIComponent(request)}`),
    decideProduct: (id: string, decision: string, option: string) =>
      call<Product>("POST", `/v1/products/${encodeURIComponent(id)}/decisions/${encodeURIComponent(decision)}`, { option }),
  };
}

export type Api = ReturnType<typeof createApi>;

// Agent output shapes (see agents/*.md and services/agent-runtime/src/agent_runtime/schemas.py).
export interface Claim {
  text: string;
  sources: string[];
}
export interface MRDOutput {
  /** Set when the MRD was written from a template, one checked section at a time; `mrd` is then a TemplatedMRD. */
  template?: { id: string; version: number };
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
  /** Older runs only: the MRD stage drafted the PRD. Templated runs write it in the PRD stage. */
  prd_draft?: string;
  prd_title?: string;
  assumptions?: string[];
  web_research: boolean;
}
export interface PRDOutput {
  /** Markdown. A templated PRD builds it from `sections`, which are what people edit. */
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
