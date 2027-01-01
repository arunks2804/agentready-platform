// Company-wide standards: company goals, products, design systems and technology profiles.
// Contract to follow in contracts/openapi/platform-api.yaml; the demo platform (src/mock) implements it today.
import type { NFRs } from "../standards/nfr";

/** How far an item has got: an agent suggested it, a person approved it as guidance, or code exists in a repo. */
export type ItemStatus = "proposed" | "guidance" | "implemented";

// ---------- Company goals and context (shared by every standard and agent) ----------
export type GoalCategory = "business" | "customers" | "operations" | "trust" | "engineering";
export const GOAL_CATEGORIES: { key: GoalCategory; label: string; hint: string }[] = [
  { key: "business", label: "Business growth", hint: "Revenue, new customers, new markets" },
  { key: "customers", label: "Customers", hint: "What customers feel: fewer tickets, coming back" },
  { key: "operations", label: "Operations", hint: "Less manual work, faster processes" },
  { key: "trust", label: "Trust and compliance", hint: "Security, privacy, regulation, reputation" },
  { key: "engineering", label: "Engineering quality", hint: "Principles every run meets, such as cost or portability" },
];
export interface Goal {
  id: string;
  title: string; // "Stay cloud-agnostic"
  why: string;
  category?: GoalCategory; // engineering goals are principles: the bar every run meets, not a goal to pick
  measure?: string; // "Weekly active merchants"
  target?: string; // "60% of merchants"
}
export interface CompanyContext {
  name: string;
  north_star?: string; // one sentence every product must serve, above the goals
  goals: Goal[]; // ranked: index 0 matters most
  constraints: string[]; // "EU data residency", "PCI DSS"
  team: string[]; // "Python and React", "No dedicated platform team"
  scale: string; // "40k merchants, 2M payments a day"
  updated_by?: string;
  updated_at?: string;
}

// ---------- Options: the one format every decision uses ----------
export type Fit = "good" | "medium" | "poor";
export interface OptionFit {
  goal: string; // goal id, or a requirement id like "R3"
  label: string; // what it is, in words
  fit: Fit;
  reason: string;
}
export interface DecisionOption {
  id: string;
  title: string;
  summary: string;
  fits: OptionFit[]; // against company goals and product requirements
  problems: string[];
  lock_in: string;
  effort: string;
  cost: string; // always an estimate, labelled as one
  team_fit: string;
  changes_if?: string; // what would make this the better choice
}
export interface DecisionRecord {
  id: string;
  question: string; // "Where should the Loyalty service run?"
  options: DecisionOption[];
  others: { id: string; title: string; reason: string }[]; // every other candidate the agent checked, and why it wasn't shortlisted
  recommended: string; // option id
  why: string;
  status: "proposed" | "decided";
  chosen?: string;
  decided_by?: string;
  model?: string; // the configured model that proposed it
  assumptions: string[];
}

// ---------- Component-library catalog ----------
export type LibraryKind = "primary" | "tables" | "charts" | "editor" | "diagrams" | "headless" | "maps" | "spatial";
export type Support = "live" | "guidance";
export interface LibraryEntry {
  id: string;
  name: string;
  kind: LibraryKind;
  url: string;
  summary: string;
  frameworks: string[]; // "React", "Vue", "Any"
  styling: string; // "Tailwind", "CSS-in-JS", "CSS"
  license: string; // "MIT"; paid tiers named in notes
  notes: string[]; // headless, paid tiers, compatibility
  support: Support; // live: prototypes render with the real library
}

// ---------- Component styles: how each component looks, set per design system ----------
/** Component id -> option key -> value (see prototype/componentCatalog.ts for the options). Missing means default. */
export type ComponentStyles = Record<string, Record<string, string>>;

// ---------- Domain packs ----------
/** The component groups a domain can change. Basic elements (buttons, inputs, dialogs) never change by domain. */
export type DomainArea = "tables" | "forms" | "statuses" | "charts" | "components" | "rules";
export type Tone = "default" | "secondary" | "outline" | "success" | "warning" | "destructive";
export interface ColumnType { id: string; name: string; align: "left" | "right"; format: string; samples: string[]; mono?: boolean }
export interface DomainField { id: string; label: string; kind: "text" | "number" | "money" | "select" | "secure"; placeholder?: string; hint: string; options?: string[]; prefix?: string }
export interface DomainStatus { id: string; label: string; tone: Tone; meaning: string }
export interface DomainChart { id: string; name: string; unit: string; labels: string[]; values: number[] }
export interface DomainComponent {
  id: string;
  name: string;
  purpose: string;
  layout: "row" | "timeline" | "summary" | "header" | "meter" | "card"; // built from the foundation's basic components
  data: Record<string, unknown>;
}
export interface DomainPack {
  id: string;
  name: string;
  icon: string;
  summary: string;
  tables: ColumnType[];
  forms: DomainField[];
  statuses: DomainStatus[];
  charts: DomainChart[];
  components: DomainComponent[];
  rules: string[];
  words: { say: string; avoid: string }[];
}
/** The designer's changes to a domain's items, kept apart from the pack so "Reset" can bring the original back. */
export interface DomainEdits {
  tables?: Record<string, { name?: string; hidden?: boolean }>;
  forms?: Record<string, { label?: string; hint?: string; prefix?: string; hidden?: boolean }>;
  statuses?: Record<string, { label?: string; tone?: Tone; meaning?: string; hidden?: boolean }>;
  components?: Record<string, { hidden?: boolean }>;
}
/** A domain added to a design system, and which component groups it applies to. */
export interface DSDomain {
  pack: string;
  areas: Record<DomainArea, boolean>;
  status: ItemStatus;
  reason: string;
  edits?: DomainEdits;
}

// ---------- Design systems ----------
export type BrandReason = "primary" | "neutral" | "fonts" | "radius" | "density" | "shadow" | "motion" | "text_size" | "contrast" | "tap" | "border" | "icons" | "focus" | "imagery";
export interface BrandFont {
  name: string; // the file name, for people
  data: string; // base64 data: URL of a woff2 file
}
export interface BrandTokens {
  primary: string; // hex; accessible shades are derived from it
  accent?: string;
  neutral: "slate" | "stone" | "zinc";
  font_heading: string;
  font_body: string;
  radius: "square" | "soft" | "round";
  density: "compact" | "comfortable" | "spacious";
  logo_text: string; // initials until a logo is uploaded
  logo_data?: string; // the logo, a base64 data: URL (PNG, SVG, WebP or JPEG)
  logo_dark?: string; // the logo for dark backgrounds
  app_icon?: string; // square app icon / favicon
  /** The company's own font files (woff2, base64 data: URLs); the built-in styles above are the fallback. */
  fonts?: { heading?: BrandFont; body?: BrandFont; licensed?: boolean };
  icons?: { style?: "outline" | "filled"; weight?: "thin" | "regular" | "bold" };
  shadow?: "flat" | "subtle" | "raised"; // depth of cards, menus and dialogs
  motion?: "none" | "subtle" | "lively"; // always "none" when the device asks to reduce motion
  text_size?: "small" | "regular" | "large";
  imagery?: { kind?: "photos" | "illustrations" | "none"; note?: string }; // guidance for agents
  contrast?: "AA" | "AAA"; // the contrast the colour checks aim for
  tap?: "standard" | "large"; // smallest tap target: 44 px on touch screens, or 48 px everywhere
  focus?: { colour?: "brand" | "high"; width?: "thin" | "thick" };
  border?: "hairline" | "regular";
  /** The Design System agent's one-sentence reason for each choice. A reason is dropped when someone changes that setting. */
  why?: Partial<Record<BrandReason, string>>;
  /** Colours the design lead set by hand; anything left out is suggested from the brand colour and greys. */
  colours?: Partial<Record<"accent" | "background" | "foreground" | "muted" | "border" | "success" | "warning" | "destructive" | "info", string>>;
  /** Dark mode colours set by hand, including the brand colour; the rest are worked out from the light ones. */
  dark?: Partial<Record<"primary" | "accent" | "background" | "foreground" | "muted" | "border" | "success" | "warning" | "destructive" | "info", string>>;
  /** Chart series colours in order, set by hand; gaps are suggested (the first follows the brand colour). */
  chart?: string[];
}
export interface Voice {
  tone: string[]; // "clear", "warm"
  use: { say: string; avoid: string; why?: string }[];
}
export interface DSRule {
  id: string;
  text: string;
  source: "platform" | "company";
  status: ItemStatus;
}
export interface DSLibraryChoice {
  kind: LibraryKind;
  library: string; // catalog id, "agent", "company", "none", or "other:<name>"
  status: ItemStatus;
  reason: string;
  agent_pick?: string; // what the agent suggested, kept once a person changes it
  agent_reason?: string;
}
/** Where a component is in its life: wanted but not yet planned, planned, a spec drafted, approved, built in code. */
export type ComponentStage = "later" | "planned" | "proposed" | "approved" | "built";
/** What a new component is, drafted by the Design System agent from the team's description. */
export interface ComponentSpec {
  purpose: string;
  parts: string[];
  states: string[];
  data: string[];
  interactions: string[];
  accessibility: string[];
  mobile: string[];
  options: { name: string; values: string[] }[];
  similar?: string; // a catalog component it builds on
  notes?: string;
}
export interface DSComponent {
  id: string; // a catalog id, or "custom-<name>" for the team's own
  name: string;
  from: string; // library id or "custom"
  status: ItemStatus;
  note?: string;
  family?: string; // core or an optional family (see FAMILY_IDS)
  stage?: ComponentStage; // missing: follows `status`
  products?: string[]; // product ids that need it
  custom?: boolean; // the team's own, not in the catalog
  about?: string;
  spec?: ComponentSpec;
  model?: string; // the model that drafted the spec
  why?: string; // why it's in this design system, in plain words ("Phone app, so bottom tabs")
  added_by?: string; // "agent" or the person who added it
}

// ---------- Map sources: what maps and floor plans are drawn on ----------
export interface MapSource {
  id: string;
  name: string;
  kind: "builtin" | "upload" | "provider";
  use: "map" | "floor";
  builtin?: "world" | "sample_site" | "sample_floor";
  provider?: string; // a map provider id; the platform fetches its tiles
  attribution?: string;
  /** An uploaded site map, floor plan or GeoJSON. Images need where they sit: map bounds, or a floor's size in metres. */
  upload?: { type: "image" | "geojson"; data: string; bounds?: [number, number, number, number]; width_m?: number; height_m?: number; file?: string };
  status: ItemStatus;
}
/** A map-tile provider the platform can fetch from. Keys live in the Keychain and the cluster, never here. */
export interface MapProvider {
  id: string;
  name: string;
  kind: "streets" | "satellite" | "light";
  needs_key: boolean;
  ready: boolean; // the key is set, or none is needed
  keychain?: string; // the Keychain entry that holds its key
  attribution: string;
  note?: string;
}
/** A key the platform uses. Keys are write-only: the API never returns one. */
export interface Connection {
  id: string;
  name: string;
  group: "models" | "search" | "maps" | "code";
  used_by: string;
  keychain: string;
  get_key: string;
  free: string;
  source: "app" | "keychain" | "none";
  set_by?: string;
  set_at?: string;
  check?: { ok: boolean; checked: boolean; note: string; at: string };
}
export interface ConnectionLog {
  at: string;
  by: string;
  action: "added" | "replaced" | "removed";
  connection: string;
  note?: string;
}
export interface Connections {
  connections: Connection[];
  log: ConnectionLog[];
  can_change: boolean;
  managed: boolean; // false outside the cluster: keys come only from the Keychain
}
/** The agent's check of a design system against its products: components they need that it doesn't have. */
export interface ComponentGap {
  component?: string; // a catalog id
  custom?: { name: string; family: string; about: string };
  products: string[];
  why: string;
  when: "now" | "later";
}
export interface GapCheck {
  summary: string;
  gaps: ComponentGap[];
  model?: string;
}
export interface SpecRequest {
  name: string;
  family: string;
  about: string;
  products: string[];
}
export interface DesignSystemVersion {
  version: number;
  state: "draft" | "published";
  published_at?: string;
  published_by?: string;
  changelog: string[];
  brand: BrandTokens;
  voice: Voice;
  libraries: DSLibraryChoice[];
  components: DSComponent[];
  rules: DSRule[];
  domains: DSDomain[];
  styles: ComponentStyles;
  maps?: MapSource[];
}
export interface DesignSystem {
  id: string;
  name: string;
  description: string;
  owner: string;
  source: "agent" | "imported" | "manual" | `copy:${string}`; // copy:<id> when started from a copy of another
  current: number; // latest published version
  versions: DesignSystemVersion[]; // includes a draft if one exists
  decisions: DecisionRecord[];
  used_by: { product: string; name: string; version: number }[];
  requests?: ProductRequest[]; // components products using it asked its design team for
  brief?: SavedBrief; // what the design lead agreed with the agent before it was created
  job?: DesignSystemJob; // the agent creating it in the background; absent once it has finished
  product_brief?: ProductBrief; // what the apps using it are for
  agent_draft?: DesignSystemVersion; // the agent's first draft as it made it, to tell its picks from people's changes
}
export interface DesignSystemJob {
  state: "creating" | "failed";
  error?: string;
  started_at: string;
}
/** A design lead's unfinished talk with the Design System agent, saved on the server as it goes. */
export interface SavedTalk {
  key: string;
  name: string;
  description: string;
  state?: Record<string, unknown>;
  updated_at: string;
}

// ---------- Design brief: the conversation with the agent before a design system is created ----------
export type BriefArea = "direction" | "libraries" | "brand" | "forms" | "tables" | "domain" | "words";
export interface BriefQuestion {
  id: string;
  area: string; // users, devices, feel, accessibility, content, forms, languages, constraints, other
  text: string;
  why?: string;
  options: string[];
  multi?: boolean;
}
export interface BriefChoice {
  id: string;
  label: string;
  summary?: string;
}
export interface BriefSuggestion {
  area: BriefArea;
  title: string;
  bullets: string[];
  why: string;
  choices: BriefChoice[];
  recommended: string;
}
export interface BriefFit {
  status: "fits" | "unclear" | "conflict";
  note: string;
  options?: string[];
}
/** One turn of the agent's side of the conversation. */
export interface DesignBrief {
  understanding: string;
  fit: BriefFit;
  questions: BriefQuestion[];
  suggestions: BriefSuggestion[];
  reply?: string;
  model?: string;
}
export interface BriefAnswer {
  question: string;
  answer: string;
}
/** The design lead's pick for one area: one of the agent's choices, or their own words. */
export interface BriefPick {
  label?: string;
  custom?: string;
  title?: string; // the agent's suggestion, kept so the saved brief explains itself
  why?: string;
  bullets?: string[];
}
export interface ChatMessage {
  role: "user" | "agent";
  text: string;
}
export interface BriefTurn {
  name: string;
  description: string;
  answers: BriefAnswer[];
  choices: Partial<Record<BriefArea, BriefPick>>;
  chat: ChatMessage[];
  product_brief?: ProductBrief;
}
/** Who a design system serves: just itself (the default), a division or group of products, or the whole company. */
export type BriefScope = "system" | "group" | "company";
/**
 * The design system brief (kept as `product_brief` in the API): who the screens are for, how they should feel, the apps,
 * must-haves and what to avoid. Every line is optional.
 */
export interface ProductBrief {
  who: string; // who uses the screens made with it
  feel: string; // how they should feel
  apps: string; // the apps it covers
  must: string; // must-haves: accessibility level, brand rules
  avoid: string; // what it should avoid
  promise?: string; // older briefs only
  focus?: string; // older briefs only
  scope?: BriefScope; // missing: just this design system
  use_company?: boolean; // true when scope is "company"
}
export type ProductBriefLine = "who" | "feel" | "apps" | "must" | "avoid";
export interface ProductBriefDraft extends Pick<ProductBrief, ProductBriefLine> {
  assumed: ProductBriefLine[]; // lines the agent had to guess
}
/** Saved with the design system when it's created from a brief. */
export interface SavedBrief {
  understanding: string;
  fit?: BriefFit;
  answers: BriefAnswer[];
  choices: Partial<Record<BriefArea, BriefPick>>;
  chat: ChatMessage[];
  model?: string;
}

// ---------- Technology profiles ----------
export interface TechChoice {
  area: string; // "Cloud", "Runtime", "Data", "CI/CD", "Observability", "Security"
  choice: string;
  status: ItemStatus;
  reason: string;
}
export interface TechProfileVersion {
  version: number;
  state: "draft" | "published";
  published_at?: string;
  changelog: string[];
  choices: TechChoice[];
}
export interface TechProfile {
  id: string;
  name: string;
  description: string;
  owner: string;
  current: number;
  versions: TechProfileVersion[];
  decisions: DecisionRecord[];
  used_by: { product: string; name: string; version: number }[];
}

// ---------- Products ----------
export interface Pin {
  id: string;
  version: number;
}
export interface Product {
  id: string;
  name: string;
  description: string;
  kind: "existing" | "new";
  repos: string[];
  design_system: Pin | null; // optional: agents use repo conventions or propose
  tech_profile: Pin | null; // optional: agents read repos or propose options
  stack: { source: "profile" | "repos" | "company" | "decision" | "none"; items: string[]; note: string };
  decisions: DecisionRecord[];
  runs: number;
  addons?: Addon[]; // component families from other design systems
  adjustments?: Adjustment[]; // small per-product changes to component options
  requests?: ComponentRequest[]; // components asked of the design team
  markets?: string[]; // where it's sold today; the next MRD plans entry only for markets beyond these
  personas?: ProductPersona[]; // its personas so far; the next MRD reuses those that fit
  nfrs?: NFRs; // how well it must work; every run starts from these
}
export interface ProductPersona { name: string; segment: string; summary?: string }

// ---------- A product's combined look ----------
export type Family = "core" | "charts" | "maps" | "live" | "media" | "content" | "navigation" | "input" | "booking" | "account" | "commerce" | "social" | "ai";
/** Brings some component families from another design system. Brand, rules and words stay the main one's. */
export interface NewProduct {
  name: string;
  description: string;
  kind: "new" | "existing";
  repos: string[];
}
export interface Addon { id: string; version: number; families: Family[] }
/** A per-product change to one component's options. Reaches prototypes once a design lead approves it. */
export interface Adjustment { component: string; options: Record<string, string>; why: string; by?: string; at?: string; approved_by?: string }
/** A component a product asked its design team for. */
export interface ComponentRequest { id: string; component?: string; name: string; about: string; by: string; at: string }
export interface ProductRequest extends ComponentRequest { product: string; product_name: string }
/** Where a part of a product's look comes from. */
export interface LookSource { kind: "main" | "addon" | "adjusted"; design_system: string; name: string; version: number }
/** A product's combined design system: what its prototypes are designed with. */
export interface Look {
  product: string;
  product_name: string;
  design_system: LookSource;
  brand: BrandTokens;
  voice: Voice;
  libraries: DSLibraryChoice[];
  rules: DSRule[];
  domains: DSDomain[];
  components: (DSComponent & { source: LookSource })[]; // "needed later" ones are left out
  styles: ComponentStyles;
  style_sources: Record<string, LookSource>;
  maps: (MapSource & { source: LookSource })[];
  addons: Addon[];
  pending: Adjustment[];
}

/** The Design System agent's answer to "Ask about this component": that component's new settings, previewed first. */
export interface ComponentAnswer {
  settings: Record<string, string>;
  reply: string;
  /** the request needs more than this component: ask in the design system chat */
  beyond?: boolean;
  model?: string;
}
/** One earlier question and answer about the same component, so a follow-up ("a bit smaller") makes sense. */
export interface ComponentTurn {
  question: string;
  reply: string;
}

/** What a person can change on a design system draft. */
export type DesignSystemDraft = Partial<Pick<DesignSystemVersion, "brand" | "voice" | "libraries" | "rules" | "components" | "domains" | "styles" | "maps">>;
export interface NewDesignSystem {
  name: string;
  description: string;
  start: "agent" | "import" | "manual" | "copy";
  from?: string; // for "copy": the design system to copy
  guidelines?: string; // pasted brand guidelines or a website address, for "import"
  preferences?: { library?: string; feel?: string }; // for "agent"
  domains?: string[]; // domain pack ids, or ["agent"] to let the agent pick from the company context
  brief?: SavedBrief; // agreed with the agent first (agent start only)
  product_brief?: ProductBrief;
}
