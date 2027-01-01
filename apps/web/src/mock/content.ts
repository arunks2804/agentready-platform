// Canned agent output for the demo platform (npm run dev:mock). Shapes follow src/api/outputs.ts.
import type { MRDOutput, PRDOutput, ReadinessItem } from "../api/client";
import { receiptsPrototype } from "./prototypes/receipts";
import { TEMPLATED_SOURCES_EXTRA, templatedMrd } from "./mrdTemplated";
import { templatedPrd } from "./prdTemplated";
import type { NFRs, NfrKey } from "../standards/nfr";
import { recheckRequirements } from "../standards/requirements";
import type {
  AgentInfo,
  BreakdownOutput,
  BuildOutput,
  CIOutput,
  DeployOutput,
  DesignOutput,
  DesignPack,
  LeanBriefOutput,
  LeanMarket,
  LeanRequirementsOutput,
  LeanSpecOutput,
  ReqJourney,
  ReqPersona,
  ReqPriority,
  Requirement,
  DiscoveryOutput,
  FixOutput,
  Insights,
  PR,
  QAOutput,
  RepoCheck,
  RepoReadinessOutput,
  SecurityOutput,
  ServiceInfo,
  Settings,
  Story,
  StoryRef,
  TestsOutput,
  TraceStep,
  VerifyOutput, ArchitectureOutput } from "../api/outputs";

const GH = "https://github.com/arunks2804";
const topicOf = (title: string) => title.toLowerCase();

// ---------- the Nova services (agentready/samples/nova) ----------
const CHECKS_BASE: Omit<RepoCheck, "status" | "evidence">[] = [
  { id: "docs.readme", title: "README explains what the service does", category: "docs", kind: "script", fixable: true, blocking: false },
  { id: "docs.agents_md", title: "AGENTS.md tells agents how to work here", category: "docs", kind: "script", fixable: true, blocking: true },
  { id: "tests.command", title: "A documented command runs the tests", category: "tests", kind: "script", fixable: true, blocking: true },
  { id: "tests.present", title: "Tests exist and pass", category: "tests", kind: "script", fixable: false, blocking: true },
  { id: "api.openapi", title: "An OpenAPI contract describes the API", category: "api", kind: "script", fixable: true, blocking: true },
  { id: "ci.workflow", title: "CI runs on every pull request", category: "ci", kind: "script", fixable: true, blocking: false },
  { id: "security.secrets", title: "No secrets committed", category: "security", kind: "script", fixable: false, blocking: true },
  { id: "structure.catalog", title: "catalog-info.yaml names an owner", category: "structure", kind: "script", fixable: true, blocking: false },
  { id: "semantic.domain", title: "Domain terms are explained (e.g. settlement, netting)", category: "docs", kind: "semantic", fixable: true, blocking: false },
  { id: "semantic.errors", title: "Error handling follows one pattern", category: "structure", kind: "semantic", fixable: false, blocking: false },
];

interface ServiceSeed {
  name: string;
  owner: string;
  description: string;
  system: string;
  openapi: boolean;
  agents: boolean;
  testsDoc: boolean;
  ci: boolean;
  history: number[];
}
const SERVICES: ServiceSeed[] = [
  { name: "payments-service", owner: "team-payments", description: "Core payment processing: initiation, status tracking and refunds", system: "payments", openapi: true, agents: false, testsDoc: true, ci: true, history: [52, 55, 61, 64, 70, 78] },
  { name: "ledger-service", owner: "team-finance", description: "Double-entry transaction ledger: every payment and refund recorded", system: "finance", openapi: false, agents: true, testsDoc: false, ci: true, history: [40, 44, 44, 51, 58, 62] },
  { name: "settlement-service", owner: "team-settlements", description: "End-of-day settlement, netting and reconciliation", system: "finance", openapi: true, agents: false, testsDoc: true, ci: false, history: [38, 38, 45, 47, 52, 57] },
  { name: "fraud-service", owner: "team-risk", description: "Real-time risk scoring for Nova transactions", system: "risk", openapi: false, agents: false, testsDoc: false, ci: false, history: [22, 25, 25, 30, 31, 34] },
  { name: "fx-service", owner: "team-fx", description: "Real-time FX rates and currency conversion", system: "payments", openapi: true, agents: false, testsDoc: true, ci: true, history: [60, 62, 66, 66, 71, 74] },
  { name: "identity-service", owner: "team-identity", description: "Authentication, KYC verification and email normalisation", system: "identity", openapi: false, agents: false, testsDoc: true, ci: true, history: [35, 41, 46, 48, 50, 55] },
  { name: "treasury-service", owner: "team-treasury", description: "Intraday liquidity, cash pooling and funding positions", system: "finance", openapi: true, agents: false, testsDoc: false, ci: true, history: [44, 47, 47, 53, 56, 61] },
];

function checksFor(s: ServiceSeed, fixed: string[] = []): RepoCheck[] {
  const state = (id: string): [RepoCheck["status"], string] => {
    if (fixed.includes(id)) return ["pass", "Fixed by an agent pull request."];
    switch (id) {
      case "docs.readme":
        return ["pass", "README.md has a summary, setup and run sections."];
      case "docs.agents_md":
        return s.agents ? ["pass", "AGENTS.md found (42 lines)."] : ["fail", "No AGENTS.md, CLAUDE.md or .github/copilot-instructions.md."];
      case "tests.command":
        return s.testsDoc ? ["pass", "README: `uv run pytest`."] : ["fail", "No test command in README, AGENTS.md, Makefile or pyproject.toml."];
      case "tests.present":
        return ["pass", "tests/ has 38 tests; all pass in the sandbox (11.2 s)."];
      case "api.openapi":
        return s.openapi ? ["pass", "openapi.yaml (OpenAPI 3.1, 14 paths)."] : ["fail", "The service serves HTTP routes but has no OpenAPI file."];
      case "ci.workflow":
        return s.ci ? ["pass", ".github/workflows/ci.yml runs lint and tests."] : ["fail", "No CI workflow."];
      case "security.secrets":
        return ["pass", "gitleaks: no secrets found."];
      case "structure.catalog":
        return ["pass", `catalog-info.yaml: owner ${s.owner}.`];
      case "semantic.domain":
        return s.agents ? ["pass", "AGENTS.md has a glossary."] : ["warn", "Terms like \u201cnetting\u201d and \u201ccapture\u201d are used but never explained."];
      default:
        return ["warn", "Two patterns: exceptions in routes, error tuples in the service layer."];
    }
  };
  return CHECKS_BASE.map((c) => {
    const [status, evidence] = state(c.id);
    return { ...c, status, evidence };
  });
}
const score = (checks: RepoCheck[]) => Math.round((checks.reduce((t, c) => t + (c.status === "pass" ? 1 : c.status === "warn" ? 0.5 : 0), 0) / checks.length) * 100);
const seedOf = (name: string) => SERVICES.find((s) => s.name === name) ?? SERVICES[0];

export function serviceCards(names: string[]) {
  return names.map((n) => {
    const s = seedOf(n);
    return { name: s.name, repo: `${GH}/nova-${s.name}`, owner: s.owner, language: "Python 3.12", description: s.description, readiness: score(checksFor(s)), has_openapi: s.openapi, has_agents_md: s.agents };
  });
}

export function servicesInfo(): ServiceInfo[] {
  return SERVICES.map((s, i) => {
    const checks = checksFor(s);
    return {
      ...serviceCards([s.name])[0],
      readiness: s.history.at(-1)!,
      system: s.system,
      lifecycle: "production",
      checks,
      history: s.history,
      open_prs:
        i === 1
          ? [{ number: 14, title: "Add OpenAPI contract for the ledger API", url: `${GH}/nova-ledger-service/pull/14`, by: "fix-agent" }]
          : i === 0
            ? [{ number: 41, title: "Send a receipt when a card payment settles", url: `${GH}/nova-payments-service/pull/41`, by: "coding-agent" }]
            : [],
      deploys: [
        { env: "production", version: `1.${8 - i}.${i + 2}`, at: new Date(Date.now() - (i + 1) * 3.6e6 * 7).toISOString(), status: i === 3 ? "rolled_back" : "healthy" },
        { env: "staging", version: `1.${8 - i}.${i + 3}`, at: new Date(Date.now() - (i + 1) * 3.6e6 * 2).toISOString(), status: "healthy" },
      ],
      stories_in_flight: [3, 2, 1, 0, 0, 1, 0][i],
    };
  });
}

// ---------- 0 MRD and 1 PRD ----------
/** The MRD as the template workflow writes it: every section, one checked step at a time. */
/** A market entry for each new market, as the real MRD writes when a run enters markets the product doesn't serve. */
const entryFor = (market: string) => ({
  market,
  localisation: `Receipts in the main languages of ${market}, with local date and number formats.`,
  payments: `The payment methods most used in ${market}, shown by their local names on the receipt.`,
  pricing: `Priced in the local currency, at or below what shops in ${market} pay for receipt tools today.`,
  local_rules: `${market}'s record-keeping and consumer rules for receipts: what a receipt must show and how long it's kept.`,
  devices: "Most customers open receipts on a phone; keep the email light and readable without images.",
  local_competitors: ["Local receipt tools", "The payment terminal's own paper receipt"],
  differences_within: `Big-city shops already send digital receipts; smaller towns in ${market} still mostly print.`,
  sources: ["S4"],
});

export function mrdFor(title: string, brief: string, newMarkets: string[] = [], knownPersonas: string[] = []): MRDOutput {
  const legacy = legacyMrdFor(title, brief);
  const mrd = templatedMrd(title, brief);
  if (newMarkets.length) mrd.market_entry = { markets: newMarkets.map(entryFor) };
  for (const p of mrd.personas.personas) p.reused = knownPersonas.includes(p.name);
  return {
    ...legacy,
    // The PRD stage writes the PRD now; the MRD no longer drafts one.
    prd_draft: undefined,
    prd_title: undefined,
    assumptions: undefined,
    template: { id: "mrd", version: 2 },
    mrd: mrd as unknown as MRDOutput["mrd"],
    sources: [...legacy.sources, ...TEMPLATED_SOURCES_EXTRA],
    queries: [...legacy.queries, "online merchants Germany France Netherlands count", "receipt tools pricing small business", "EU e-invoicing rules 2026 merchants"],
  };
}

/** The short MRD runs had before templates. */
export function legacyMrdFor(title: string, brief: string): MRDOutput {
  const topic = topicOf(title);
  return {
    mrd: {
      summary: `${brief.split(".")[0]}. Merchants expect ${topic} to work out of the box; today the gap costs support time and customer trust.`,
      problem: [
        { text: "Support teams spend hours a week re-sending payment documents by hand.", sources: ["S1"] },
        { text: "Customers who don't get a receipt contact the merchant, not the payment provider.", sources: ["S2", "S3"] },
      ],
      customers: [
        { text: "Online merchants with 50–5,000 card payments a month, mostly in retail and services.", sources: ["S3"] },
        { text: "Finance staff who reconcile payments at month end.", sources: [] },
      ],
      market: [{ text: "Digital receipts are now the default in most EU card markets; paper is the exception.", sources: ["S4"] }],
      competitors: [
        { name: "Stripe", offering: "Automatic email receipts with branding", gap: "No ledger link for reconciliation", sources: ["S5"] },
        { name: "Adyen", offering: "Receipts through the merchant's own systems", gap: "Needs integration work", sources: ["S6"] },
        { name: "Mollie", offering: "Simple receipts for small merchants", gap: "Limited languages", sources: [] },
      ],
      differentiation: [{ text: "Receipts tied to the ledger entry, so finance can reconcile from the receipt itself.", sources: [] }],
      risks: [{ text: "Email deliverability; receipts landing in spam erodes trust.", sources: ["S2"] }],
      open_questions: ["Should receipts be sent automatically, or on request?", "Which languages are required at launch?"],
    },
    sources: [
      { id: "S1", title: "The hidden cost of manual receipts", url: "https://example.org/manual-receipts", excerpt: "Support teams report that receipt requests are among the most common tickets…" },
      { id: "S2", title: "Email deliverability for transactional mail", url: "https://example.org/deliverability", excerpt: "Transactional emails such as receipts have different deliverability needs…" },
      { id: "S3", title: "Small merchant payments survey 2026", url: "https://example.org/survey-2026", excerpt: "Of 1,200 merchants surveyed, most process between 50 and 5,000 payments…" },
      { id: "S4", title: "Digital receipts in Europe", url: "https://example.org/eu-receipts", excerpt: "Across the EU, digital receipts are increasingly the default…" },
      { id: "S5", title: "Stripe: email receipts", url: "https://docs.stripe.com/receipts", excerpt: "Stripe can automatically send email receipts to your customers…" },
      { id: "S6", title: "Adyen: receipts", url: "https://docs.adyen.com/receipts", excerpt: "Generate receipts from your own system using payment data…" },
    ],
    queries: [`${topic} merchants problem`, `${topic} software competitors`, `digital ${topic} market Europe`],
    prd_draft: prdText(title, 1),
    prd_title: title,
    assumptions: ["Receipts are email only at launch", "English, German and French at launch"],
    web_research: true,
  };
}

export function prdText(title: string, v: number) {
  return `# PRD: ${title}

## Problem
Merchants on Nova can't send customers a document for a payment, so support re-sends them by hand: about 40 tickets a week.

## Users
- Online merchants, in the Nova dashboard.
- Merchant finance staff, who reconcile payments.

## Goals
| Goal | Metric | Baseline | Target | By |
|---|---|---|---|---|
| Fewer manual re-sends | Tickets tagged "receipt" per week | 40 | 5 | 60 days after launch |
| Merchants turn it on | Merchants with receipts enabled | 0% | 60% | 90 days after launch |

## Non-goals
- Paper receipts and printing.
- SMS delivery.

## Requirements
1. A receipt is emailed to the customer when a card payment succeeds.
   - Acceptance: Given a successful payment with a customer email, when it settles, then the customer gets a receipt within 1 minute.
2. Merchants can turn receipts on or off and add their logo.
   - Acceptance: Given receipts are off, when a payment succeeds, then no email is sent.
3. Receipts link to the ledger entry.${v > 1 ? "\n4. Receipts are available in English, German and French.\n   - Acceptance: Given a customer locale of de, when a receipt is sent, then it is in German." : ""}

## Constraints
- Card numbers are never shown beyond the last 4 digits.
- GDPR: customer emails are kept only as long as the payment record.

## Open questions
- ${v > 1 ? "None blocking." : "Which languages are required at launch?"}`;
}

/** The PRD as the template workflow writes it from the MRD, section by section, with product readiness. */
export function prdOutput(title: string, v: number, answered: PRDOutput["answered"]): PRDOutput {
  const legacy = legacyPrdOutput(title, v, answered);
  return templatedPrd(title, v, answered, legacy.review);
}

/** The one-page PRD runs had before templates. */
export function legacyPrdOutput(title: string, v: number, answered: PRDOutput["answered"]): PRDOutput {
  const questions =
    v > 1
      ? [{ section: "Requirements", question: "Should merchants be able to resend a receipt from the dashboard?", blocking: false, why: "Support may still need it for lost emails." }]
      : [
          { section: "Requirements", question: "Which languages are required at launch?", blocking: true, why: "Templates and translation work depend on it." },
          { section: "Requirements", question: "Is FR-07 (ledger link) something the customer sees, or only finance?", blocking: true, why: "It changes what data leaves the platform." },
          { section: "Goals", question: "Is 60% adoption in 90 days realistic for small merchants?", blocking: false, why: "Opt-in features usually adopt slower." },
        ];
  return {
    prd: prdText(title, v),
    review: {
      summary: v > 1 ? "Clear, short and testable. One optional question left; ready for design." : "A clear problem with measurable goals, but two decisions block design.",
      ready_for_design: v > 1,
      missing_sections: [],
      questions,
      suggested_edits:
        v > 1
          ? []
          : [{ section: "Requirements", current: "Receipts link to the ledger entry.", suggested: "Finance staff can open the ledger entry from a receipt in the dashboard.", reason: "Says who and where; testable." }],
    },
    answered,
    words: v > 1 ? 236 : 214,
  };
}

// ---------- 2 Design ----------
export function designFor(title: string, v: number): DesignOutput {
  const topic = topicOf(title);
  return {
    prototype: receiptsPrototype(),
    doc: `# Design: ${title}

## Approach
payments-service already publishes a **payment.settled** event. A new consumer in payments-service builds the ${topic} document from the payment and the merchant's settings, renders it from a template per language, and sends it through the email provider. ledger-service exposes a read-only link to the entry, so finance can reconcile from the document.

## Scope
- payments-service: settings, template rendering, sending, delivery status.
- ledger-service: a signed, read-only link to an entry.
- Dashboard: a settings page and a delivery log.

## What doesn't change
- The payment flow itself; sending happens after settlement, off the request path.
- Card data: only the last 4 digits ever reach a template.

## Risks
- Deliverability: use a dedicated sending domain with SPF, DKIM and DMARC.
- Volume spikes at month end: the consumer scales on queue depth.${v > 1 ? "\n\n## Changed in v2\n- Delivery retries back off for up to 24 hours, then the merchant sees \u201cnot delivered\u201d." : ""}`,
    architecture: {
      nodes: [
        { id: "dash", label: "Merchant dashboard", kind: "client", change: "changed", note: "Settings page, delivery log" },
        { id: "pay", label: "payments-service", kind: "service", change: "changed", note: "Settings, rendering, sending" },
        { id: "bus", label: "payment.settled", kind: "queue", change: "same" },
        { id: "led", label: "ledger-service", kind: "service", change: "changed", note: "Signed entry links" },
        { id: "db", label: "payments DB", kind: "store", change: "changed", note: "receipt_settings, receipt_deliveries" },
        { id: "mail", label: "Email provider", kind: "external", change: "new" },
      ],
      edges: [
        { from: "dash", to: "pay", label: "settings API", change: "new" },
        { from: "pay", to: "bus", label: "publishes" },
        { from: "bus", to: "pay", label: "consumes", change: "new" },
        { from: "pay", to: "db" },
        { from: "pay", to: "led", label: "entry link", change: "new" },
        { from: "pay", to: "mail", label: "send", change: "new" },
      ],
    },
    decisions: [
      { id: "ADR-1", title: "Send after settlement, not at authorisation", status: "accepted", context: "Authorised payments can still fail or be reversed.", decision: "Consume payment.settled and send only for settled payments.", consequences: ["A short delay (under a minute) before the customer gets it.", "No document for payments that never settle."] },
      { id: "ADR-2", title: "Render in payments-service, not a new service", status: "proposed", context: "A new service means a new repo, pipeline and on-call rotation for a small feature.", decision: "Add a module to payments-service behind a feature flag.", consequences: ["payments-service grows; revisit if volume justifies a split.", "One deploy instead of two."] },
      { id: "ADR-3", title: "Signed, expiring links to ledger entries", status: "proposed", context: "Finance needs the entry; customers must never see it.", decision: "ledger-service issues links signed for dashboard users only, valid 15 minutes.", consequences: ["No ledger data in emails.", "Links in old emails expire by design."] },
    ],
    api_changes: [
      { service: "payments-service", method: "GET", path: "/v1/merchants/{id}/receipt-settings", summary: "Read settings", change: "new" },
      { service: "payments-service", method: "PUT", path: "/v1/merchants/{id}/receipt-settings", summary: "Turn on or off, logo, languages", change: "new" },
      { service: "payments-service", method: "GET", path: "/v1/payments/{id}/receipt", summary: "Delivery status and a resend action", change: "new" },
      { service: "ledger-service", method: "POST", path: "/v1/entries/{id}/links", summary: "Issue a signed read-only link", change: "new" },
    ],
    ux: {
      screens: [
        { id: "settings", title: "Receipt settings", purpose: "Turn receipts on and brand them", device: "desktop", elements: [{ kind: "heading", label: "Receipts" }, { kind: "toggle", label: "Email a receipt after each payment" }, { kind: "image", label: "Your logo" }, { kind: "field", label: "Languages: English, German, French" }, { kind: "button", label: "Send me a test receipt" }] },
        { id: "email", title: "The receipt", purpose: "What the customer gets", device: "email", elements: [{ kind: "image", label: "Merchant logo" }, { kind: "heading", label: "Thanks for your payment" }, { kind: "table", label: "Amount, date, card •••• 4242" }, { kind: "text", label: "Questions? Reply to this email." }] },
        { id: "log", title: "Delivery log", purpose: "Check and resend", device: "desktop", elements: [{ kind: "heading", label: "Receipts sent" }, { kind: "table", label: "Payment · customer · status · sent" }, { kind: "button", label: "Resend" }, { kind: "list", label: "Open ledger entry (finance only)" }] },
      ],
      flow: [
        { from: "settings", to: "email", label: "payment settles" },
        { from: "email", to: "log", label: "delivery recorded" },
      ],
    },
  };
}

// ---------- 3 Architecture ----------
export function architectureFor(title: string, v: number): ArchitectureOutput {
  const topic = topicOf(title);
  const d = designFor(title, v);
  return {
    doc: `# Architecture: ${title}

## Overview
payments-service already publishes **payment.settled**. A new consumer in payments-service builds the ${topic} from the payment and the merchant's settings, renders it per language and sends it through the email provider. ledger-service issues a signed, read-only link to the entry.

## Main flows
1. A payment settles → the consumer reads the merchant's settings → renders → sends → records the delivery.
2. A merchant opens the delivery log → sees status → resends a failed one.

## Risks
- Deliverability: a dedicated sending domain with SPF, DKIM and DMARC.
- Month-end spikes: the consumer scales on queue depth.${v > 1 ? "\n\n## Changed in v2\n- Retries back off for up to 24 hours before a delivery is marked failed." : ""}`,
    runtime: "python",
    architecture: d.architecture,
    decisions: d.decisions,
    api_changes: d.api_changes,
    data_model: [
      { name: "receipt_settings", change: "new", fields: ["merchant_id", "enabled", "logo_url", "languages"], note: "One row per merchant" },
      { name: "receipt_deliveries", change: "new", fields: ["payment_id", "email", "status", "attempts", "sent_at"], note: "Kept 13 months" },
    ],
    goal_map: [
      { goal: `Customers get a ${topic} within a minute`, covered_by: ["pay", "bus", "mail"] },
      { goal: "Merchants can check and resend", covered_by: ["dash", "db"] },
      { goal: "Finance can reconcile from the document", covered_by: ["led"] },
    ],
  };
}

// ---------- 4 Breakdown ----------
export function breakdownFor(title: string): BreakdownOutput {
  const topic = topicOf(title);
  return {
    stories: [
      { id: "S1", title: `Send the ${topic} email when a card payment settles`, user_story: "As a customer, I get a document for my payment by email within a minute, so I don't have to ask the merchant.", acceptance: ["Given a settled payment with a customer email, when the event is consumed, then an email is sent within 60 seconds.", "Given the merchant has receipts off, when a payment settles, then nothing is sent.", "Given the provider rejects the email, then the delivery is marked failed and retried with backoff."], size: "M", requirement_refs: ["R1"], depends_on: [] },
      { id: "S2", title: `Merchant settings for ${topic}`, user_story: "As a merchant, I turn receipts on and add my logo, so customers recognise my brand.", acceptance: ["Given a merchant, when they PUT settings with enabled=true and a logo, then GET returns the same settings.", "Given a logo over 1 MB, then the API returns 422 with a clear message."], size: "S", requirement_refs: ["R2"], depends_on: [] },
      { id: "S3", title: "Link a payment's document to its ledger entry", user_story: "As finance staff, I open the ledger entry from a receipt, so I can reconcile without searching.", acceptance: ["Given a dashboard user with the finance role, when they open a receipt, then a signed link opens the ledger entry.", "Given a link older than 15 minutes, then it returns 403."], size: "S", requirement_refs: ["R3"], depends_on: ["S1"] },
    ],
    notes: "Sending ships first, off for every merchant until they turn it on in S2. Each story is one pull request in one repository.",
  };
}

export const STORY_SERVICE: Record<string, string> = { S1: "payments-service", S2: "payments-service", S3: "ledger-service" };

export function discoveryFor(stories: Story[]): DiscoveryOutput {
  const names = [...new Set(stories.map((s) => STORY_SERVICE[s.id] ?? "payments-service"))];
  return {
    services: serviceCards(names),
    mapping: stories.map((s) => ({
      story_id: s.id,
      services: [STORY_SERVICE[s.id] ?? "payments-service"],
      reason:
        STORY_SERVICE[s.id] === "ledger-service"
          ? "ledger-service owns entries (catalog-info.yaml: \u201cevery payment and refund recorded\u201d)."
          : "payments-service publishes payment.settled and owns merchant payment settings (openapi.yaml).",
      confidence: "high",
    })),
    issues: stories.map((s, i) => {
      const svc = STORY_SERVICE[s.id] ?? "payments-service";
      return { story_id: s.id, service: svc, number: 37 + i, url: `${GH}/nova-${svc}/issues/${37 + i}` };
    }),
  };
}

// ---------- per-story stages ----------
const pr = (story: StoryRef, n: number, title: string, over: Partial<PR> = {}): PR => ({
  number: n,
  title,
  url: `${GH}/nova-${story.service}/pull/${n}`,
  repo: `nova-${story.service}`,
  branch: `shipyard/${story.id.toLowerCase()}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}`,
  status: "open",
  checks: "passing",
  additions: 184,
  deletions: 12,
  files: 7,
  ...over,
});
const prNo = (story: StoryRef) => 40 + Number(story.id.slice(1));

export function repoReadinessFor(story: StoryRef, fixed: string[] = []): RepoReadinessOutput {
  const s = seedOf(story.service);
  const checks = checksFor(s, fixed);
  return { story, repo: `nova-${story.service}`, score: score(checks), previous: fixed.length ? score(checksFor(s)) : undefined, checks };
}

export function fixFor(story: StoryRef): FixOutput {
  const s = seedOf(story.service);
  const failing = checksFor(s).filter((c) => c.status === "fail" && c.fixable);
  const prs = failing.map((c, i) =>
    Object.assign(
      pr(story, 12 + i, c.id === "docs.agents_md" ? "Add AGENTS.md with build, test and domain notes" : c.id === "api.openapi" ? "Add an OpenAPI contract for the HTTP API" : c.id === "tests.command" ? "Document how to run the tests" : "Add a CI workflow for lint and tests", {
        additions: c.id === "api.openapi" ? 312 : 64,
        deletions: 0,
        files: c.id === "api.openapi" ? 2 : 1,
      }),
      { fixes: [c.id] },
    ),
  );
  const after = repoReadinessFor(story, failing.map((c) => c.id));
  return {
    story,
    prs,
    before: score(checksFor(s)),
    after: after.score,
    rechecked: failing.map((c) => ({ id: c.id, title: c.title, status: "pass" as const })),
    trace: [
      { t: 0, tool: "plan", input: `${failing.length} fixable gaps in nova-${story.service}`, result: failing.map((c) => c.id).join(", "), ok: true },
      { t: 3, tool: "read_file", input: "README.md, pyproject.toml, src/app/main.py", result: "Found FastAPI app with 14 routes", ok: true },
      { t: 11, tool: "write_file", input: failing[0] ? (failing[0].id === "api.openapi" ? "openapi.yaml" : "AGENTS.md") : "AGENTS.md", result: "Written (64–312 lines)", ok: true },
      { t: 19, tool: "run", input: "uv run pytest -q", result: "38 passed in 11.2s", ok: true },
      { t: 24, tool: "github", input: "open pull requests", result: prs.map((p) => `#${p.number}`).join(", ") || "Nothing to fix", ok: true },
      { t: 31, tool: "recheck", input: "readiness checks", result: `score ${score(checksFor(s))} \u2192 ${after.score}`, ok: true },
    ],
  };
}

const CODE_TRACE = (story: StoryRef): TraceStep[] => [
  { t: 0, tool: "plan", input: story.title, result: "4 steps: settings model, consumer, template, tests", ok: true },
  { t: 2, tool: "search", input: "rg \"payment.settled\" src/", result: "src/events/consumers.py:18, src/events/schema.py:41", ok: true },
  { t: 4, tool: "read_file", input: "src/events/consumers.py", result: "120 lines; existing consumer for refunds", ok: true },
  { t: 9, tool: "read_file", input: "AGENTS.md", result: "Use the service layer; no DB calls in routes", ok: true },
  { t: 15, tool: "write_file", input: "src/receipts/service.py", result: "+96 lines", ok: true },
  { t: 22, tool: "write_file", input: "src/events/consumers.py", result: "+18 −2", ok: true },
  { t: 28, tool: "run", input: "uv run pytest -q", result: "1 failed: test_consumer_skips_when_disabled (KeyError: 'enabled')", ok: false },
  { t: 33, tool: "write_file", input: "src/receipts/service.py", result: "Default enabled=False when settings are missing", ok: true },
  { t: 37, tool: "run", input: "uv run pytest -q", result: "44 passed in 12.0s", ok: true },
  { t: 40, tool: "run", input: "uv run ruff check .", result: "All checks passed", ok: true },
  { t: 43, tool: "github", input: "push branch and open pull request", result: `#${prNo(story)}`, ok: true },
];

export function buildFor(story: StoryRef): BuildOutput {
  return {
    story,
    pr: pr(story, prNo(story), story.title),
    plan: ["Add a receipt settings model and repository", "Consume payment.settled and decide whether to send", "Render the template for the customer's language", "Record each delivery and its status"],
    files: [
      { path: "src/receipts/service.py", status: "added", additions: 96, deletions: 0 },
      { path: "src/receipts/templates/receipt.en.html", status: "added", additions: 38, deletions: 0 },
      { path: "src/events/consumers.py", status: "modified", additions: 18, deletions: 2 },
      { path: "src/db/migrations/0012_receipts.sql", status: "added", additions: 22, deletions: 0 },
      { path: "openapi.yaml", status: "modified", additions: 10, deletions: 0 },
    ],
    diff: `--- a/src/events/consumers.py
+++ b/src/events/consumers.py
@@ -14,8 +14,24 @@ from app.events.schema import PaymentSettled
+from app.receipts.service import ReceiptService
 
 
 class SettledConsumer(Consumer[PaymentSettled]):
-    def handle(self, event: PaymentSettled) -> None:
-        self.ledger.record(event)
+    def __init__(self, ledger: Ledger, receipts: ReceiptService) -> None:
+        self.ledger = ledger
+        self.receipts = receipts
+
+    def handle(self, event: PaymentSettled) -> None:
+        self.ledger.record(event)
+        settings = self.receipts.settings_for(event.merchant_id)
+        if not settings.enabled or not event.customer_email:
+            return
+        self.receipts.send(
+            payment_id=event.payment_id,
+            to=event.customer_email,
+            locale=event.customer_locale or "en",
+        )`,
    trace: CODE_TRACE(story),
  };
}

export function testsFor(story: StoryRef): TestsOutput {
  return {
    story,
    pr: pr(story, prNo(story), story.title, { additions: 268, files: 9 }),
    added: [
      { file: "tests/receipts/test_service.py", name: "test_sends_for_settled_payment", status: "passed" },
      { file: "tests/receipts/test_service.py", name: "test_skips_when_disabled", status: "passed" },
      { file: "tests/receipts/test_service.py", name: "test_skips_without_customer_email", status: "passed" },
      { file: "tests/receipts/test_service.py", name: "test_renders_customer_locale", status: "passed" },
      { file: "tests/events/test_consumers.py", name: "test_settled_consumer_calls_receipts", status: "passed" },
      { file: "tests/receipts/test_service.py", name: "test_retries_on_provider_error", status: "passed" },
    ],
    totals: { passed: 50, failed: 0, skipped: 1, seconds: 13.4 },
    coverage: { pct: 91, threshold: 80, covered: 132, changed: 145, files: [{ path: "src/receipts/service.py", pct: 94 }, { path: "src/events/consumers.py", pct: 100 }, { path: "src/receipts/templates.py", pct: 72 }] },
    trace: [
      { t: 0, tool: "read_file", input: "the pull request diff", result: "145 changed lines in 3 files", ok: true },
      { t: 5, tool: "write_file", input: "tests/receipts/test_service.py", result: "5 tests", ok: true },
      { t: 12, tool: "run", input: "uv run pytest --cov --cov-report=json", result: "50 passed, 1 skipped; changed-line coverage 91%", ok: true },
      { t: 15, tool: "github", input: "push to the pull request branch", result: "1 commit", ok: true },
    ],
  };
}

export function qaFor(story: StoryRef, acceptance: string[]): QAOutput {
  const ns = `preview-${story.service.split("-")[0]}-pr-${prNo(story)}`;
  return {
    story,
    preview: { url: `http://${ns}.nova.localhost`, namespace: ns, image: `ghcr.io/arunks2804/nova-${story.service}:pr-${prNo(story)}`, ready: true },
    checks: acceptance.map((c, i) => ({ criterion: c, test: `acceptance/test_${story.id.toLowerCase()}_${i + 1}.py`, status: "passed" as const, ms: 900 + i * 430, evidence: i === 0 ? "POST /test/settle → email captured by the mail sink in 4.1 s" : i === 1 ? "Settings off → 0 emails in 30 s" : "Provider stub returned 503 → delivery retried at 2 s, 4 s, then sent" })),
    trace: [
      { t: 0, tool: "deploy", input: `helm upgrade --install ${ns}`, result: "Ready in 38 s", ok: true },
      { t: 40, tool: "write_file", input: "acceptance tests from the story's criteria", result: `${acceptance.length} tests`, ok: true },
      { t: 52, tool: "run", input: "pytest acceptance/ --base-url preview", result: `${acceptance.length} passed`, ok: true },
    ],
  };
}

export function securityFor(story: StoryRef): SecurityOutput {
  return {
    story,
    pr: pr(story, prNo(story), story.title, { additions: 268, files: 9 }),
    scanners: [
      { name: "gitleaks", what: "Secrets in the diff and history", status: "clean", findings: [] },
      { name: "semgrep", what: "Insecure code patterns (OWASP rules)", status: "findings", findings: [{ severity: "low", rule: "python.jinja2.autoescape-disabled", file: "src/receipts/templates.py", line: 12, message: "Autoescape is off; merchant names are user input. Turned on in the follow-up commit." }] },
      { name: "trivy", what: "Vulnerable dependencies and the image", status: "clean", findings: [] },
    ],
    review: {
      verdict: "approve",
      summary: "Small, readable change that follows AGENTS.md. One low-severity template issue, already fixed in a follow-up commit.",
      comments: [
        { file: "src/receipts/templates.py", line: 12, body: "Turn on autoescape: merchant display names come from user input.", severity: "blocker" },
        { file: "src/receipts/service.py", line: 58, body: "Consider logging the provider message id, so support can trace a delivery.", severity: "suggestion" },
        { file: "src/events/consumers.py", line: 22, body: "`customer_locale or \"en\"` could live in the schema default.", severity: "nit" },
      ],
    },
    blocking: false,
  };
}

export function ciFor(story: StoryRef, merged = false, by?: string): CIOutput {
  return {
    story,
    pr: pr(story, prNo(story), story.title, { additions: 271, files: 9, status: merged ? "merged" : "open" }),
    checks: [
      { name: "lint (ruff)", status: "passed", seconds: 14 },
      { name: "unit tests", status: "passed", seconds: 61 },
      { name: "build image", status: "passed", seconds: 96 },
      { name: "trivy image scan", status: "passed", seconds: 33 },
    ],
    workflow_added: !seedOf(story.service).ci,
    merge: merged ? { state: "merged", sha: "9f3c2ab", by, at: new Date().toISOString() } : { state: "ready" },
  };
}

export function deployFor(story: StoryRef, promoted = false): DeployOutput {
  const version = `1.9.${prNo(story)}`;
  return {
    story,
    release: { name: `nova-${story.service}`, chart: "deploy/helm/service", image: `ghcr.io/arunks2804/nova-${story.service}:${version}`, version },
    envs: [
      { name: "staging", status: "deployed", revision: 23, at: new Date().toISOString(), url: `http://${story.service}.nova-staging.localhost`, replicas: { ready: 2, total: 2 } },
      promoted
        ? { name: "production", status: "deployed", revision: 19, at: new Date().toISOString(), url: `http://${story.service}.nova-prod.localhost`, replicas: { ready: 3, total: 3 } }
        : { name: "production", status: "awaiting_approval", url: `http://${story.service}.nova-prod.localhost`, replicas: { ready: 3, total: 3 } },
    ],
    changes: [story.title, `PR #${prNo(story)} merged as 9f3c2ab`, "Migration 0012_receipts (additive, reversible)"],
  };
}

export function verifyFor(story: StoryRef): VerifyOutput {
  const wave = (base: number, amp: number, n = 24) => Array.from({ length: n }, (_, i) => Number((base + Math.sin(i / 2.3) * amp + (i % 5) * amp * 0.08).toFixed(2)));
  return {
    story,
    verdict: "healthy",
    smoke: [
      { name: "GET /healthz", status: "passed", ms: 12 },
      { name: "PUT receipt settings (test merchant)", status: "passed", ms: 84 },
      { name: "Settle a test payment → receipt sent", status: "passed", ms: 3120 },
    ],
    window_minutes: 2,
    series: [
      { label: "Error rate", unit: "%", values: wave(0.12, 0.05), baseline: 0.14, threshold: 1, better: "lower" },
      { label: "Latency p95", unit: "ms", values: wave(182, 14), baseline: 190, threshold: 400, better: "lower" },
      { label: "Requests", unit: "/s", values: wave(46, 6), baseline: 44, threshold: 0, better: "higher" },
    ],
    findings: [],
  };
}

// ---------- readiness checks before each agent ----------
export function preflightItems(n: number, ctx: { brief: string; story?: StoryRef }): ReadinessItem[] {
  const gw: ReadinessItem = { id: "gateway.models", kind: "access", title: "A model provider is available", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "3 providers healthy." };
  const svc = ctx.story?.service ?? "payments-service";
  const art = (id: string, title: string, evidence: string, owner = "pm"): ReadinessItem => ({ id, kind: "artifact", title, status: "pass", blocking: true, owner_role: owner, evidence });
  switch (n) {
    case 0:
      return [
        { id: "brief.present", kind: "content", title: "A brief describing the idea", status: "pass", blocking: true, owner_role: "pm", evidence: `Brief is ${ctx.brief.length} characters.` },
        gw,
        { id: "web.search", kind: "access", title: "Web research is available", status: "pass", blocking: false, owner_role: "platform-admin", evidence: "Search answered in 0.8 s." },
        ctx.brief.length < 60
          ? { id: "brief.specific", kind: "semantic", title: "The brief says who has the problem and what it is", status: "fail", blocking: true, owner_role: "pm", evidence: "The brief names a feature but not who needs it or why.", question: "Who has this problem, and what does it cost them today?", resolutions: ["answer"] }
          : { id: "brief.specific", kind: "semantic", title: "The brief says who has the problem and what it is", status: "pass", blocking: true, owner_role: "pm", evidence: "Names merchants and the manual work it causes." },
      ];
    case 1:
      return [art("prd.present", "A PRD to review", "PRD has 214 words."), gw, { id: "prd.length", kind: "content", title: "Short enough for agents (under 2,000 words)", status: "pass", blocking: false, owner_role: "pm", evidence: "214 words." }];
    case 2:
      return [art("prd.approved", "An approved PRD", "PRD v2 approved by priya."), { id: "prd.acceptance", kind: "content", title: "Every requirement has acceptance criteria", status: "pass", blocking: true, owner_role: "pm", evidence: "4 of 4 requirements." }, { id: "catalog.readable", kind: "access", title: "Service catalog is readable", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "7 catalog-info.yaml files." }, gw];
    case 3:
      return [art("design.approved", "An approved design", "Design v1 approved by dana.", "design-lead"), { id: "catalog.readable", kind: "access", title: "Service catalog is readable", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "7 catalog-info.yaml files." }, gw];
    case 4:
      return [art("architecture.approved", "An approved architecture", "Architecture v1 approved by tom.", "tech-lead"), { id: "design.api", kind: "content", title: "API changes are listed", status: "pass", blocking: false, owner_role: "tech-lead", evidence: "4 endpoints." }, gw];
    case 5:
      return [art("stories.approved", "Approved stories", "3 stories approved."), { id: "github.read", kind: "access", title: "GitHub can read the Nova repositories", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "7 of 7 repositories." }, { id: "github.issues", kind: "access", title: "GitHub can create issues", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "Token has issues: write." }];
    case 6:
      return [{ id: "repo.mapped", kind: "artifact", title: "The story is mapped to a service", status: "pass", blocking: true, owner_role: "tech-lead", evidence: `${ctx.story?.id} \u2192 ${svc}.` }, { id: "repo.clone", kind: "access", title: "The repository can be cloned", status: "pass", blocking: true, owner_role: "platform-admin", evidence: `nova-${svc} cloned in 1.4 s.` }, { id: "sandbox.free", kind: "access", title: "A sandbox is free", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "1 of 1 sandbox slots free." }];
    case 7:
      return [{ id: "findings.present", kind: "artifact", title: "Readiness findings to fix", status: "pass", blocking: true, owner_role: "service-owner", evidence: "From stage 6." }, { id: "github.write", kind: "access", title: "GitHub can push branches and open pull requests", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "contents and pull_requests: write." }];
    case 8:
      return [
        { id: "story.acceptance", kind: "content", title: "The story has testable acceptance criteria", status: "pass", blocking: true, owner_role: "pm", evidence: "3 criteria, each Given/When/Then." },
        { id: "repo.agents_md", kind: "repo", title: "AGENTS.md tells the agent how to work in the repository", status: "pass", blocking: true, owner_role: "service-owner", evidence: "AGENTS.md (42 lines)." },
        { id: "repo.test_command", kind: "repo", title: "The repository says how to run its tests", status: "pass", blocking: true, owner_role: "service-owner", evidence: "AGENTS.md: `uv run pytest`." },
        { id: "sandbox.free", kind: "access", title: "A sandbox is free", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "1 of 1 sandbox slots free." },
      ];
    case 9:
      return [{ id: "pr.open", kind: "artifact", title: "The build pull request is open", status: "pass", blocking: true, owner_role: "tech-lead", evidence: `#${prNo(ctx.story!)}.` }, { id: "repo.coverage", kind: "repo", title: "Coverage can be measured", status: "pass", blocking: false, owner_role: "service-owner", evidence: "pytest-cov in dev dependencies." }];
    case 10:
      return [{ id: "image.built", kind: "artifact", title: "CI built an image for the pull request", status: "pass", blocking: true, owner_role: "service-owner", evidence: `ghcr.io/arunks2804/nova-${svc}:pr-${prNo(ctx.story!)}.` }, { id: "preview.ns", kind: "access", title: "A preview namespace can be created", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "RBAC allows namespaces preview-*." }];
    case 11:
      return [{ id: "scanners", kind: "access", title: "semgrep, gitleaks and Trivy are available", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "In the sandbox image." }];
    case 12:
      return [{ id: "ci.present", kind: "repo", title: "The repository runs CI on pull requests", status: "pass", blocking: false, owner_role: "service-owner", evidence: "ci.yml." }, { id: "github.merge", kind: "access", title: "GitHub can merge after approval", status: "pass", blocking: true, owner_role: "platform-admin", evidence: "pull_requests: write." }];
    case 13:
      return [{ id: "ns.staging", kind: "access", title: "nova-staging namespace exists", status: "pass", blocking: true, owner_role: "sre", evidence: "Found." }, { id: "ns.prod", kind: "access", title: "nova-prod namespace exists", status: "pass", blocking: true, owner_role: "sre", evidence: "Found." }, { id: "chart.values", kind: "repo", title: "Helm values for the service", status: "pass", blocking: true, owner_role: "service-owner", evidence: "deploy/values.yaml." }];
    default:
      return [{ id: "metrics", kind: "access", title: "Prometheus has the service's metrics", status: "pass", blocking: true, owner_role: "sre", evidence: "http_requests_total, latency histogram." }, { id: "smoke.defined", kind: "content", title: "Smoke tests are defined", status: "pass", blocking: false, owner_role: "service-owner", evidence: "3 smoke tests from the acceptance criteria." }];
  }
}

export const ASK_ANSWERS: Record<number, string> = {
  0: "The competitor list comes from sources S5 and S6. Mollie has no source, so treat its gap as unverified.",
  1: "Languages block design because the receipt templates, the translation workflow and the locale field on the payment all depend on it. If you answer \u201cEnglish only for now\u201d, design can start today.",
  2: "Rendering stays in payments-service (ADR-2) because a new service needs its own repo, pipeline and on-call. If volume grows past ~50 receipts a second, split it out.",
  4: "S2 comes first because S1 reads the merchant's settings; without them S1 can't decide whether to send.",
  5: "ledger-service was chosen for S3 because its catalog-info.yaml says it records every payment and refund, and it already exposes entries by id.",
  8: "The consumer checks settings first so a merchant with receipts off never triggers a template render or a provider call.",
};
export const askAnswer = (n: number) => ASK_ANSWERS[n] ?? "The agent followed the story's acceptance criteria and the repository's AGENTS.md. The Trace tab shows each step it took.";

// ---------- platform pages ----------
export function agentsInfo(): AgentInfo[] {
  const A = (name: string, title: string, stage: number, description: string, model: string, tools: string[], requires: AgentInfo["requires"], stats: AgentInfo["stats"], blockers: AgentInfo["blockers"]): AgentInfo => ({ name, title, stage, description, model, fallback: ["nemotron-super-120b", "claude-sonnet-5-5"], tools, requires, stats, blockers });
  return [
    A("research-agent", "Research Agent", 0, "Plans web searches, reads sources and writes the MRD one checked section at a time, citing sources.", "gpt-oss-120b", ["web.search", "web.fetch"], [{ id: "brief.present", title: "A brief describing the idea", kind: "content", blocking: true }, { id: "brief.specific", title: "The brief says who has the problem", kind: "semantic", blocking: true }, { id: "web.search", title: "Web research is available", kind: "access", blocking: false }], { runs: 41, ok: 33, blocked: 7, failed: 1, avg_cost: 0.012, avg_seconds: 74 }, [{ item: "The brief says who has the problem", count: 6 }, { item: "Web research is available", count: 1 }]),
    A("prd-reviewer", "PRD Reviewer", 1, "Writes the PRD from the MRD one checked section at a time, then reviews it and scores product readiness.", "nemotron-super-120b", [], [{ id: "prd.present", title: "A PRD to review", kind: "artifact", blocking: true }, { id: "prd.length", title: "Short enough for agents", kind: "content", blocking: false }], { runs: 88, ok: 85, blocked: 2, failed: 1, avg_cost: 0.004, avg_seconds: 21 }, [{ item: "A PRD to review", count: 2 }]),
    A("architect", "Architect", 2, "Drafts architecture, decision records, API changes and the UX flow from the PRD and the service catalog.", "claude-sonnet-5-5", ["catalog.read", "repo.read"], [{ id: "prd.approved", title: "An approved PRD", kind: "artifact", blocking: true }, { id: "prd.acceptance", title: "Every requirement has acceptance criteria", kind: "content", blocking: true }, { id: "catalog.readable", title: "Service catalog is readable", kind: "access", blocking: true }], { runs: 27, ok: 23, blocked: 4, failed: 0, avg_cost: 0.031, avg_seconds: 96 }, [{ item: "Every requirement has acceptance criteria", count: 4 }]),
    A("planning-agent", "Planning Agent", 3, "Breaks the design into stories small enough for one pull request, with Given/When/Then criteria.", "gpt-oss-120b", [], [{ id: "design.approved", title: "An approved design", kind: "artifact", blocking: true }], { runs: 25, ok: 25, blocked: 0, failed: 0, avg_cost: 0.006, avg_seconds: 32 }, []),
    A("catalog-agent", "Catalog Agent", 4, "Maps stories to services from catalog-info.yaml and openapi.yaml, and opens an issue in each repository.", "gpt-oss-120b", ["catalog.read", "github.issues"], [{ id: "github.read", title: "GitHub can read the repositories", kind: "access", blocking: true }, { id: "github.issues", title: "GitHub can create issues", kind: "access", blocking: true }], { runs: 24, ok: 23, blocked: 1, failed: 0, avg_cost: 0.003, avg_seconds: 18 }, [{ item: "GitHub can create issues", count: 1 }]),
    A("gap-agent", "Gap Agent", 5, "Runs the 20 script checks and 21 semantic checks on the story's repository.", "nemotron-super-120b", ["sandbox.run", "repo.read"], [{ id: "repo.clone", title: "The repository can be cloned", kind: "access", blocking: true }, { id: "sandbox.free", title: "A sandbox is free", kind: "access", blocking: true }], { runs: 52, ok: 52, blocked: 0, failed: 0, avg_cost: 0.008, avg_seconds: 55 }, []),
    A("fix-agent", "Fix Agent", 6, "Opens pull requests that close readiness gaps (AGENTS.md, OpenAPI, test docs, CI) and rechecks.", "claude-sonnet-5-5", ["sandbox.run", "repo.write", "github.pr"], [{ id: "github.write", title: "GitHub can push and open pull requests", kind: "access", blocking: true }], { runs: 19, ok: 17, blocked: 0, failed: 2, avg_cost: 0.044, avg_seconds: 140 }, []),
    A("coding-agent", "Coding Agent", 7, "Implements the story in a sandbox with no network or token, runs the tests and opens a pull request.", "claude-sonnet-5-5", ["sandbox.read", "sandbox.write", "sandbox.run", "github.pr"], [{ id: "story.acceptance", title: "Testable acceptance criteria", kind: "content", blocking: true }, { id: "repo.agents_md", title: "AGENTS.md in the repository", kind: "repo", blocking: true }, { id: "repo.test_command", title: "The repository says how to run its tests", kind: "repo", blocking: true }], { runs: 46, ok: 34, blocked: 9, failed: 3, avg_cost: 0.082, avg_seconds: 310 }, [{ item: "The repository says how to run its tests", count: 5 }, { item: "AGENTS.md in the repository", count: 3 }, { item: "Testable acceptance criteria", count: 1 }]),
    A("test-agent", "Test Agent", 8, "Adds unit tests for the changed lines and reports coverage against the threshold.", "gpt-oss-120b", ["sandbox.run", "sandbox.write"], [{ id: "pr.open", title: "The build pull request is open", kind: "artifact", blocking: true }], { runs: 34, ok: 33, blocked: 0, failed: 1, avg_cost: 0.019, avg_seconds: 120 }, []),
    A("qa-agent", "QA Agent", 9, "Turns acceptance criteria into tests and runs them against a preview deploy.", "gpt-oss-120b", ["preview.deploy", "sandbox.run"], [{ id: "image.built", title: "CI built an image", kind: "artifact", blocking: true }, { id: "preview.ns", title: "A preview namespace can be created", kind: "access", blocking: true }], { runs: 31, ok: 28, blocked: 2, failed: 1, avg_cost: 0.015, avg_seconds: 170 }, [{ item: "CI built an image", count: 2 }]),
    A("security-agent", "Security Agent", 10, "Runs semgrep, gitleaks and Trivy, and reviews the pull request. High severity blocks.", "claude-sonnet-5-5", ["sandbox.run", "github.review"], [{ id: "scanners", title: "Scanners are available", kind: "access", blocking: true }], { runs: 30, ok: 28, blocked: 0, failed: 2, avg_cost: 0.021, avg_seconds: 88 }, []),
    A("devops-agent", "DevOps Agent", 11, "Adds a CI workflow if the repository has none, waits for checks and merges after approval.", "gpt-oss-120b", ["github.checks", "github.merge"], [{ id: "github.merge", title: "GitHub can merge", kind: "access", blocking: true }], { runs: 28, ok: 28, blocked: 0, failed: 0, avg_cost: 0.004, avg_seconds: 240 }, []),
    A("deployer", "Deployer", 12, "Deploys with Helm to nova-staging, then to nova-prod after the SRE promotes it.", "—", ["helm"], [{ id: "ns.prod", title: "nova-prod namespace exists", kind: "access", blocking: true }, { id: "chart.values", title: "Helm values for the service", kind: "repo", blocking: true }], { runs: 26, ok: 25, blocked: 0, failed: 1, avg_cost: 0, avg_seconds: 75 }, []),
    A("ops-agent", "Ops Agent", 13, "Smoke-tests the release and watches errors and latency; rolls back with Helm if they breach.", "gpt-oss-120b", ["prometheus.query", "helm.rollback"], [{ id: "metrics", title: "Prometheus has the service's metrics", kind: "access", blocking: true }], { runs: 25, ok: 24, blocked: 0, failed: 1, avg_cost: 0.003, avg_seconds: 130 }, []),
  ];
}

export function insights(): Insights {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return {
    kpis: [
      { label: "Idea to production", value: "2.4 days", delta: "−31% vs last month", good: true, hint: "Median, runs that reached production" },
      { label: "Waiting on people", value: "38%", delta: "−6 pts", good: true, hint: "Share of run time spent in approvals and questions" },
      { label: "Agents blocked by readiness", value: "14%", delta: "−9 pts", good: true, hint: "Agent starts that stopped to ask for information" },
      { label: "Agent cost this week", value: "$4.82", delta: "+$0.61", good: false, hint: "All providers" },
    ],
    runs_per_day: days.map((day, i) => ({ day, completed: [3, 4, 2, 5, 6, 1, 0][i], running: [1, 2, 2, 1, 3, 0, 1][i], blocked: [1, 0, 1, 2, 1, 0, 0][i] })),
    time_by_stage: [0, 1, 2].map((stage) => ({ stage, agent_minutes: [1.2, 0.4, 1.6][stage], waiting_minutes: [22, 95, 64][stage] })),
    blockers: [
      { item: "The brief says who has the problem", agent: "Research Agent", count: 6, owner: "pm" },
      { item: "The repository says how to run its tests", agent: "Coding Agent", count: 5, owner: "service-owner" },
      { item: "Every requirement has acceptance criteria", agent: "Architect", count: 4, owner: "pm" },
      { item: "AGENTS.md in the repository", agent: "Coding Agent", count: 3, owner: "service-owner" },
      { item: "CI built an image", agent: "QA Agent", count: 2, owner: "service-owner" },
    ],
    cost_by_model: [
      { model: "claude-sonnet-5-5", usd: 2.41 },
      { model: "gpt-oss-120b", usd: 1.12 },
      { model: "nemotron-super-120b", usd: 0.94 },
      { model: "gpt-5.2-mini", usd: 0.35 },
    ],
    readiness_trend: ["W44", "W45", "W46", "W47", "W48", "W49", "W50", "W51"].map((week, i) => ({ week, avg: [39, 41, 44, 46, 50, 53, 57, 60][i] })),
  };
}

export function settings(): Settings {
  return {
    providers: [
      { name: "Groq", models: ["gpt-oss-120b"], status: "connected", secret: "agentready-groq", latency_ms: 410 },
      { name: "NVIDIA", models: ["nemotron-super-120b"], status: "connected", secret: "agentready-nvidia", latency_ms: 890 },
      { name: "Anthropic", models: ["claude-sonnet-5-5", "claude-opus-5-5"], status: "connected", secret: "agentready-anthropic", latency_ms: 620 },
      { name: "OpenAI", models: ["gpt-5.2-mini"], status: "missing", secret: "agentready-openai" },
    ],
    github: { connected: true, account: "arunks2804", repos: SERVICES.map((s) => `nova-${s.name}`), scopes: ["contents: write", "pull_requests: write", "issues: write", "actions: read", "workflows: write"], secret: "agentready-github" },
    defaults: { mode: "review", autopilot_promotes: false, autopilot_merges: true, sandbox_minutes: 20 },
    people: [
      { name: "priya", email: "priya@nova.test", roles: ["pm"] },
      { name: "tom", email: "tom@nova.test", roles: ["tech-lead"] },
      { name: "olga", email: "olga@nova.test", roles: ["service-owner"] },
      { name: "sara", email: "sara@nova.test", roles: ["sre"] },
      { name: "dana", email: "dana@nova.test", roles: ["design-lead"] },
      { name: "ada", email: "ada@nova.test", roles: ["platform-admin"] },
      { name: "val", email: "val@nova.test", roles: ["viewer"] },
    ],
  };
}

const RULES = ["pareto", "one-primary-action", "hierarchy", "every-state", "hick", "fitts", "miller", "jakob", "von-restorff", "tesler", "doherty", "peak-end", "accessibility", "responsive", "words", "localization", "trust"];
const RULE_HOW: Record<string, (screen: string) => string> = {
  pareto: (s) => `${s}'s top task sits first and largest; the rest is below or behind More.`,
  "one-primary-action": () => "One filled button for the screen's job; others are outline or text.",
  hierarchy: () => "Title, then the status number that matters, then the action, then details.",
  "every-state": () => "Empty, loading (skeleton), error with the fix, and a success toast are all designed.",
  hick: () => "At most 3 choices at once; advanced options sit behind a toggle.",
  fitts: () => "Main button is 44 px tall, next to what it changes; row actions sit in the row.",
  miller: () => "Shows what was chosen; forms are short groups of 4 fields or fewer.",
  jakob: () => "Standard patterns: logo goes home, search top right, back arrow top left.",
  "von-restorff": () => "Only failed receipts get the red badge, so they stand out.",
  tesler: () => "Defaults are filled in: the merchant's logo, language and reply-to address.",
  doherty: () => "Changes show at once with a toast; nothing waits without a skeleton.",
  "peak-end": () => "Turning receipts on ends with a sample receipt and 'You're all set'.",
  accessibility: () => "Labels on every input, 16 px body text for Lena, contrast over 4.5:1, status uses icon and words.",
  responsive: () => "One column under 640 px; the table becomes cards on a phone.",
  words: () => "Says receipt and payment, as the design system's words list does.",
  localization: () => "Amounts and dates use fmt.money and fmt.date; labels leave room for longer German text.",
  trust: () => "Only the last 4 card digits appear; resending says who gets the email.",
};

/** The design process's evidence for the demo (the real one comes from the design steps). */
export function designPackFor(title: string): DesignPack {
  const proto = receiptsPrototype();
  const id = (t: string) => proto.screens.find((x) => x.title === t)?.id ?? t;
  const n = (sid: string, persona: string, steps: string[], off: string[] = []) => ({
    purpose: proto.screens.find((x) => x.id === sid)!.job,
    persona,
    journey_steps: steps,
    rules: RULES.map((r) => (off.includes(r) ? { rule: r, applied: false, how: "No form or choice on this screen, so this rule doesn't apply here." } : { rule: r, applied: true, how: RULE_HOW[r](proto.screens.find((x) => x.id === sid)!.title) })),
    tradeoffs: sid === "receipts" ? ["A table rather than cards on desktop: owners scan many receipts at once."] : [],
  });
  const ok = (check: string, detail: string) => ({ check, ok: true, detail, severity: "high" as const });
  return {
    quick: false,
    understand: {
      jobs: [
        { job: "When a payment settles, I want my customer to get a receipt with my logo, so they trust my shop.", source: "prd" },
        { job: "When a receipt fails, I want to know and re-send it, so nobody is left without one.", source: "prd" },
        { job: "When finance asks, I want to find any receipt fast, so I can answer in one minute.", source: "guess" },
      ],
      context: { devices: ["laptop", "phone"], places: ["shop counter", "back office"], frequency: "A glance daily, settings once", expertise: "Shop owners, not technical", source: "product" },
      comparables: [{ name: "Stripe receipts", learn: "Copy the live preview of the email; avoid hiding delivery failures." }],
      assumptions: [
        { text: "Owners check the overview once a day", risk: "low", source: "guess" },
        { text: "Most failures are mistyped email addresses", risk: "medium", source: "evidence" },
      ],
      measures: [
        { name: "Task success", target: "95% turn receipts on unaided", how: "Usability test, 5 owners" },
        { name: "Time on task", target: "Fix a failed receipt in under 30 s", how: "Usability test" },
        { name: "Error rate", target: "Under 2% of receipts fail", how: "Delivery log" },
      ],
    },
    define: {
      personas: [
        { name: "Lena", role: "Owner of a small bakery chain", goals: ["Look professional", "No customer complaints"], pains: ["Hears about failed receipts from customers"], device: "laptop", situation: "Between deliveries, 5 minutes at a time", accessibility: ["large text (over 40)"], source: "product" },
        { name: "Omar", role: "Finance assistant", goals: ["Answer receipt questions fast"], pains: ["Searching email for copies"], device: "laptop", situation: "Month-end, many lookups", accessibility: [], source: "guess" },
      ],
      top_tasks: ["Turn on receipts", "Fix a failed receipt"],
      journeys: [
        { task: "Turn on receipts", persona: "Lena", entry: "Sees 'Receipts are off' on the overview", steps: [{ step: "Opens receipt settings", feeling: "curious" }, { step: "Adds her logo and checks the preview", feeling: "proud" }, { step: "Turns receipts on", feeling: "relieved" }], success: "Sees 'You're all set' with a sample receipt", failures: [{ what: "Logo file too big", recovery: "Says the limit and shrinks it for her" }] },
        { task: "Fix a failed receipt", persona: "Lena", entry: "Sees '2 failed' on the overview", steps: [{ step: "Opens the failed receipts", feeling: "worried", pain: "Doesn't know why it failed" }, { step: "Opens one and corrects the email", feeling: "focused" }, { step: "Re-sends it", feeling: "relieved" }], success: "The receipt shows 'Delivered'", failures: [{ what: "Email still bounces", recovery: "Suggests calling the customer and copying a link" }] },
      ],
      problem: `Shop owners find out about failed ${title.toLowerCase().includes("invoice") ? "invoices" : "receipts"} from unhappy customers, and fixing them takes too long.`,
      principles: [
        { rule: "Status first", why: "Owners glance between other work" },
        { rule: "One click to fix", why: "Failures should take seconds, not minutes" },
        { rule: "Large and calm", why: "Lena is over 40 and often on a small laptop" },
      ],
      priorities: [{ id: "FR-01", moscow: "must" }, { id: "FR-02", moscow: "must" }, { id: "FR-03", moscow: "should" }],
      concepts: [
        { name: "Status board", idea: "The overview leads with sent, failed and pending counts, with the failed ones one click away.", pros: "Failures can't be missed", cons: "Less room for stats" },
        { name: "Inbox", idea: "Receipts as an email-style inbox, newest first.", pros: "Familiar", cons: "Failures get buried" },
      ],
      chosen: "Status board",
      why_chosen: "Missing a failed receipt is the main pain, so failures must be the first thing owners see.",
    },
    structure: {
      nav: proto.screens.filter((x) => x.id !== "receipt").map((x) => x.title),
      screens: proto.screens.map((x) => ({ ...x, nav: x.id !== "receipt", covers: x.id === "settings" ? ["FR-01"] : x.id === "receipt" ? ["FR-02"] : x.id === "receipts" ? ["FR-03"] : [] })),
      objects: [
        { name: "Receipt", fields: ["number", "customer email", "amount", "status", "sent at"], relations: ["belongs to a payment"], states: ["pending", "sent", "failed", "delivered"] },
        { name: "Receipt settings", fields: ["on", "logo", "languages", "reply-to"], relations: ["one per merchant"], states: ["off", "on"] },
      ],
      flows: [
        { task: "Turn on receipts", steps: [{ step: "Sees 'Receipts are off'", screen: "overview" }, { step: "Adds logo, checks preview, turns on", screen: "settings" }] },
        { task: "Fix a failed receipt", steps: [{ step: "Sees '2 failed'", screen: id("Overview") }, { step: "Filters to failed", screen: "receipts" }, { step: "Corrects the email and re-sends", screen: "receipt" }] },
      ],
      interactions: [
        { pattern: "confirm", screen: "receipt", how: "Re-sending says who gets the email before it goes." },
        { pattern: "filter", screen: "receipts", how: "Status chips: all, failed, pending." },
        { pattern: "onboarding", screen: "overview", how: "When receipts are off, the overview explains and links to settings." },
      ],
    },
    screens: [
      { id: "overview", title: "Overview", job: proto.screens[0].job, notes: n("overview", "Lena", ["Sees 'Receipts are off'", "Sees '2 failed'"], ["miller"]), checks: [ok("One primary button", "1 primary button(s) in the code"), { check: "At most 7 fields at once", ok: true, detail: "0 input field(s)", severity: "medium" }, ok("No small text (large text needed)", "none")] },
      { id: "settings", title: "Receipt settings", job: proto.screens[1].job, notes: n("settings", "Lena", ["Adds logo, checks preview, turns on"]), checks: [ok("One primary button", "1 primary button(s) in the code"), { check: "At most 7 fields at once", ok: true, detail: "4 input field(s)", severity: "medium" }, ok("No small text (large text needed)", "none")] },
      { id: "payments", title: "Payments", job: proto.screens[2].job, notes: n("payments", "Omar", [], ["miller"]), checks: [ok("One primary button", "1 primary button(s) in the code"), { check: "At most 7 fields at once", ok: true, detail: "1 input field(s)", severity: "medium" }, ok("No small text (large text needed)", "none")] },
      { id: "receipts", title: "Receipts", job: proto.screens[3].job, notes: n("receipts", "Omar", ["Filters to failed"]), checks: [ok("One primary button", "0 primary button(s) in the code"), { check: "At most 7 fields at once", ok: true, detail: "1 input field(s)", severity: "medium" }, ok("No small text (large text needed)", "none")] },
      { id: "receipt", title: "Receipt", job: proto.screens[4].job, notes: n("receipt", "Lena", ["Corrects the email and re-sends"]), checks: [ok("One primary button", "1 primary button(s) in the code"), { check: "At most 7 fields at once", ok: true, detail: "1 input field(s)", severity: "medium" }, ok("A way back", "found"), ok("No small text (large text needed)", "none")] },
    ],
    contrast: [
      { check: "Text on background", ok: true, detail: "17.85:1 (needs 4.5:1)", severity: "high" },
      { check: "White text on the brand colour (buttons)", ok: true, detail: "6.29:1 (needs 4.5:1)", severity: "high" },
      { check: "Brand colour on background (links)", ok: true, detail: "6.29:1 (needs 4.5:1)", severity: "high" },
    ],
    targets: { large_text: true, tap_px: 44, contrast: "AA" },
    review: {
      score: 84,
      summary: "Failures are impossible to miss and quick to fix. The receipt screen was sent back once: it now asks before re-sending. Add a short help link on settings.",
      heuristics: [
        ["Visibility of system status", 5, "Counts and badges show every receipt's state."],
        ["Match with the real world", 5, "Shop words throughout."],
        ["User control and freedom", 4, "Re-send asks first; no undo after turning off."],
        ["Consistency and standards", 4, ""],
        ["Error prevention", 4, "Email checked before re-sending."],
        ["Recognition rather than recall", 4, "Filters show what's selected."],
        ["Flexibility and efficiency", 4, "No bulk re-send yet."],
        ["Aesthetic and minimalist design", 5, ""],
        ["Help users recover from errors", 4, "Bounce reasons in plain words."],
        ["Help and documentation", 3, "Empty states explain; no help link."],
      ].map(([name, score, note], i) => ({ id: i + 1, name: name as string, score: score as number, note: note as string })),
      laws: [{ law: "fitts", ok: true, note: "Main buttons are large and near their content." }, { law: "hick", ok: true, note: "Three status filters." }, { law: "von-restorff", ok: true, note: "Only failures are red." }],
      walkthroughs: [{ task: "Turn on receipts", passes: true }, { task: "Fix a failed receipt", passes: true }],
      issues: [{ screen: "settings", rule: "help and documentation", severity: "medium", problem: "No help for what a reply-to address is.", fix: "Add a hint under the field: 'Customers' replies go here.'" }],
    },
    handoff: {
      decisions: [
        { decision: "Overview layout", options: ["Status board", "Inbox"], chosen: "Status board", why: "Failures must be seen first." },
        { decision: "Re-sending", options: ["Ask first", "Undo toast"], chosen: "Ask first", why: "An email can't be unsent." },
      ],
      dev_notes: ["Re-sending is limited to once a minute per receipt.", "Show only the last 4 card digits anywhere a receipt appears.", "Logo uploads over 1 MB are shrunk on the device before upload."],
      components: [{ component: "Badge", where: "Receipts: status", note: "failed uses destructive" }, { component: "Switch", where: "Settings: receipts on", note: "" }],
      ds_gaps: [{ need: "An email preview frame", why: "Settings shows a live receipt preview; built from Card for now." }],
      test_plan: [
        { task: "Turn on receipts", persona: "Lena", success: "Turns receipts on with her logo in under 2 minutes", measure: "Task success" },
        { task: "Fix a failed receipt", persona: "Lena", success: "Corrects and re-sends in under 30 s", measure: "Time on task" },
      ],
      analytics: [
        { event: "receipts_turned_on", when: "Receipts are switched on", measure: "Task success" },
        { event: "receipt_resent", when: "A failed receipt is re-sent", measure: "Time on task" },
        { event: "receipt_failed", when: "A receipt fails to deliver", measure: "Error rate" },
      ],
    },
    trace: [
      { id: "FR-01", priority: "P1", text: "Turn receipts on with a logo", screens: ["Receipt settings"], journeys: ["Turn on receipts"], tests: ["Turn on receipts"] },
      { id: "FR-02", priority: "P1", text: "Re-send a failed receipt", screens: ["Receipt"], journeys: ["Fix a failed receipt"], tests: ["Fix a failed receipt"] },
      { id: "FR-03", priority: "P2", text: "Find any receipt", screens: ["Receipts"], journeys: ["Fix a failed receipt"], tests: ["Fix a failed receipt"] },
    ],
  };
}

// ---------- Lean flow (docs/plans/lean-flow.md): the one-page brief and spec, as the real steps write them ----------

export function leanBriefFor(title: string, idea: string): LeanBriefOutput {
  const fields = {
    title,
    problem: idea.trim().length > 30 ? idea.trim().slice(0, 280) : "Gym-goers lose motivation after a few weeks because nothing shows their progress or nudges them back.",
    who: "People who train at a gym 2 to 4 times a week and carry their phone there",
    why_now: "Gyms see record sign-ups each January, and most new members stop going by March.",
    alternatives: ["Notes app", "Paper log", "Nothing"],
    success: "500 people log at least 8 workouts in their first month, within 3 months of launch",
    riskiest_assumption: "People will log a workout on their phone between sets instead of after the session.",
    guesses: ["why_now", "alternatives", "success"],
  };
  const g = new Set(fields.guesses);
  const mark = (k: string) => (g.has(k) ? " _(guess)_" : "");
  const brief = `# ${title}\n\n**Problem.**${mark("problem")} ${fields.problem}\n\n**Who has it.**${mark("who")} ${fields.who}\n\n**Why now.**${mark("why_now")} ${fields.why_now}\n\n**What they use today.**${mark("alternatives")}\n${fields.alternatives.map((a) => `- ${a}`).join("\n")}\n\n**Success looks like.**${mark("success")} ${fields.success}\n\n**Riskiest assumption.** ${fields.riskiest_assumption}\n`;
  const slides = [`# ${title}\n\n${fields.problem}`, `## Who has it\n\n${fields.who}\n\n## Why now\n\n${fields.why_now}`, `## What they use today\n\n${fields.alternatives.map((a) => `- ${a}`).join("\n")}`, `## Success\n\n${fields.success}\n\n## Riskiest assumption\n\n${fields.riskiest_assumption}`].join("\n\n---\n\n");
  return { title, fields, brief, slides, guesses: fields.guesses };
}

/** Lean stage 0 as the Research steps write it: the problem, then the market with sources and the competitors. */
export function leanResearchFor(title: string, idea: string): LeanBriefOutput {
  const b = leanBriefFor(title, idea);
  const sources = [
    { id: "S1", title: "UK gym membership report 2026", url: "https://example.org/uk-gyms-2026" },
    { id: "S2", title: "Fitness app market overview", url: "https://example.org/fitness-apps" },
  ];
  const market: LeanMarket = {
    kind: "market",
    industry: "Consumer fitness apps",
    regions: ["UK"],
    later_regions: ["Ireland", "Netherlands"],
    size: {
      currency_region: "UK, GBP",
      tam: { value: "10.7M gym members", how: "Members of UK gyms and leisure centres (S1).", basis: "sourced", sources: ["S1"] },
      sam: { value: "4.3M people", how: "Members who train 2 to 4 times a week with a smartphone: about 40% of TAM (S1).", basis: "sourced", sources: ["S1"] },
      som: { value: "43k people", how: "1% of SAM in 3 years, in line with new habit apps (S2).", basis: "estimate", sources: ["S2"] },
    },
    competitors: [
      { name: "Strong", does_well: "Detailed set and rep logging", falls_short: "Slow to log between sets; no nudges after a missed day" },
      { name: "Gym chain apps", does_well: "Class booking and check-in", falls_short: "No streaks; only work at one chain" },
      { name: "Notes app", does_well: "Free and always there", falls_short: "Nothing shows progress or brings people back" },
    ],
  };
  const md = `${b.brief}\n## Market\n\n- **Industry:** ${market.industry}\n- **Launch regions:** UK\n- **Later:** Ireland, Netherlands\n\nMarket size (UK, GBP):\n- **TAM, everyone who could use it:** 10.7M gym members [S1]\n- **SAM, who we can reach:** 4.3M people [S1]\n- **SOM, what we can win in 1 to 3 years:** 43k people _(estimate)_ [S2]\n`;
  return { ...b, brief: md, market, sources, web_research: true };
}

/** Lean stage 1 as the Requirements steps write it: goals, personas, feature areas, journeys and the NFRs, which
 * start from the product's (`product`), with the agent's own defaults marked for the PM to confirm. */
export function leanRequirementsFor(title: string, v: number, product: NFRs = {}, research?: LeanBriefOutput): LeanRequirementsOutput {
  const must = (id: string, text: string, persona: string, goals: string[], done_when: string[], priority: ReqPriority = "must"): Requirement => ({ id, text, priority, release: "first", persona, goals, done_when });
  const later = (id: string, text: string, persona: string, goals: string[], priority: ReqPriority = "could"): Requirement => ({ id, text, priority, release: "later", persona, goals, done_when: [] });
  const areas = [
    { name: "Logging", requirements: [
      must("R-1", "Log a workout in a few taps", "Jess", ["G-2"], ["Logging takes 3 taps or fewer from the home screen", "A workout logged with no signal is saved and syncs later"]),
      later("R-2", "Log sets and weights", "Jess", ["G-2"]),
    ] },
    { name: "Streaks", requirements: [
      must("R-3", "See my current streak", "Jess", ["G-1"], ["The home screen shows the streak in days as soon as it opens"]),
      must("R-4", "Get one nudge after missing my usual day", "Jess", ["G-1"], ["One reminder the morning after a missed usual day, and no more that week"], "should"),
      later("R-5", "Share a streak with friends", "Jess", ["G-1"]),
    ] },
    { name: "Gym insights", requirements: [
      later("R-6", "See which members are slipping", "Marco", ["G-1"], "should"),
    ] },
  ];
  const personas: ReqPersona[] = [
    { name: "Jess", who: "Trains at a gym 3 times a week before work", job: "Keep the habit going past the first month", pain: "Nothing shows her progress, so a missed week becomes a missed month", device: "mobile" },
    { name: "Marco", who: "Runs a small independent gym", job: "Keep members coming back", pain: "He only notices someone has stopped when they cancel", device: "web" },
  ];
  const goals = [
    { id: "G-1", text: "New members build a habit", measure: "Users who log 8+ workouts in their first month", target: "40% of sign-ups" },
    { id: "G-2", text: "Logging is quick", measure: "Median time to log a workout", target: "under 20 seconds" },
  ];
  const journeys: ReqJourney[] = [
    { persona: "Jess", job: "Log today's workout between sets", steps: ["Opens the app", "Taps Log", "Sees the streak go up"], uses: ["R-1", "R-3"] },
    { persona: "Jess", job: "Know if her habit is on track", steps: ["Opens the app", "Sees the streak and this week's days"], uses: ["R-3"], answer: true },
    { persona: "Jess", job: "Come back after a missed day", steps: ["Gets one nudge", "Taps it", "Logs a workout"], uses: ["R-4", "R-1"] },
  ];
  const agent: NFRs = { response_ms_p95: 800, answer_seconds: 2, concurrent_users: v > 1 ? 500 : 50, peak_requests_per_second: v > 1 ? 50 : 5, users_at_launch: 500, users_in_a_year: v > 1 ? 50000 : 5000, data_sensitivity: "health", uptime_percent: 99, hosting_regions: ["UK (London)"] };
  const guesses: NfrKey[] = v > 1 ? ["uptime_percent"] : ["concurrent_users", "peak_requests_per_second", "users_in_a_year", "uptime_percent"];
  const nfr: NFRs = { other: ["Logging works without signal and syncs later"] };
  const sources: LeanRequirementsOutput["nfr_sources"] = {};
  for (const k of Object.keys(agent) as NfrKey[]) {
    const fromProduct = product[k] !== undefined && !(Array.isArray(product[k]) && !(product[k] as string[]).length);
    (nfr as Record<string, unknown>)[k] = fromProduct ? product[k] : agent[k];
    sources[k] = fromProduct ? "product" : guesses.includes(k) ? "default" : "run";
  }
  if (product.monthly_cost_limit_usd !== undefined) {
    nfr.monthly_cost_limit_usd = product.monthly_cost_limit_usd;
    sources.monthly_cost_limit_usd = "product";
  }
  const scope = { out_of_scope: ["Workout plans and coaching", "Wearable integrations"], open_questions: ["Should a rest day break the streak?"], risks: ["People forget to log at the gym, so streaks feel unfair"] };
  const out: LeanRequirementsOutput = {
    flow: "lean", kind: "requirements", title,
    research: research ? { fields: research.fields, market: research.market, sources: research.sources } : {},
    goals, personas, areas, journeys, not_in_journey: [], nfr, nfr_sources: sources, nfr_changes: [], scope,
    requirements: [], prd: "", words: 0,
  };
  return recheckRequirements(out);
}

/** An older lean run's one-page spec with user stories (before the Requirements doc); its view still works. */
export function leanSpecFor(title: string, v: number): LeanSpecOutput {
  const crit = (given: string, when: string, then: string) => ({ given, when, then });
  const stories: LeanSpecOutput["stories"] = [
    { id: "US-1", epic: null, as_a: "regular gym-goer", i_can: "log a workout in a few taps", so_that: "keeping a record doesn't interrupt my training", priority: "must", goals: ["G-2"], criteria: [crit("I am at the gym", "I log today's workout", "it is saved with today's date"), crit("I have no signal", "I log a workout", "it is saved and syncs later")] },
    { id: "US-2", epic: null, as_a: "regular gym-goer", i_can: "see my current streak", so_that: "I feel my progress and want to keep it going", priority: "must", goals: ["G-1"], criteria: [crit("I logged a workout on each of the last 3 days", "I open my progress", "I see a 3-day streak")] },
    { id: "US-3", epic: null, as_a: "regular gym-goer", i_can: "get a gentle nudge after I miss my usual day", so_that: "I come back before the habit breaks", priority: "should", goals: ["G-1"], criteria: [crit("I usually train on Mondays and didn't log this Monday", "it is Tuesday morning", "I get one reminder, and no more that week")] },
  ];
  const nfr = { users_at_launch: 500, users_in_a_year: v > 1 ? 50000 : 5000, peak_requests_per_second: v > 1 ? 50 : 5, data_sensitivity: "health", uptime_percent: 99, regions: ["UK"], other: ["Logging works without signal and syncs later"], guesses: v > 1 ? ["uptime_percent"] : ["users_at_launch", "users_in_a_year", "peak_requests_per_second", "uptime_percent"] };
  const goals = [
    { id: "G-1", text: "New users build a habit", measure: "Users who log 8+ workouts in their first month", target: "40% of sign-ups" },
    { id: "G-2", text: "Logging is quick", measure: "Median time to log a workout", target: "under 20 seconds" },
  ];
  const scope = { out_of_scope: ["Social sharing and friends", "Workout plans and coaching", "Wearable integrations"], open_questions: ["Should a rest day break the streak?"], risks: ["People forget to log at the gym, so streaks feel unfair"] };
  const users = [{ name: "Regular gym-goer", need: "See progress and get nudged back after missing a session" }];
  const prd = [
    `# ${title}`, "", "## Users", ...users.map((u) => `- **${u.name}**: ${u.need}`), "", "## Goals", ...goals.map((g) => `- **${g.id}** ${g.text}: ${g.measure}, target ${g.target}`),
    "", "## User stories", ...stories.flatMap((x) => [`- **${x.id}** [${x.priority}] As ${x.as_a}, I can ${x.i_can}, so that ${x.so_that}.`, ...x.criteria.map((c) => `  - Given ${c.given}, when ${c.when}, then ${c.then}.`)]),
    "", "## Non-functional requirements", `- Users at launch: ${nfr.users_at_launch}`, `- Users in a year: ${nfr.users_in_a_year}`, `- Peak load: ${nfr.peak_requests_per_second} requests per second`, `- Data sensitivity: ${nfr.data_sensitivity}`, `- Uptime: ${nfr.uptime_percent}%`, `- Regions: ${nfr.regions.join(", ")}`,
    "", "## Out of scope", ...scope.out_of_scope.map((x) => `- ${x}`), "", "## Open questions", ...scope.open_questions.map((x) => `- ${x}`),
  ].join("\n");
  return {
    flow: "lean", title, users, goals, epics: [], stories, nfr, scope,
    requirements: stories.map((x) => ({ id: x.id, priority: { must: "P1", should: "P2", could: "P3" }[x.priority], text: `As ${x.as_a}, I can ${x.i_can}` })),
    prd, words: prd.split(/\s+/).length,
  };
}

const LEAN_SQL = `CREATE TABLE users (
  id uuid PRIMARY KEY,
  usual_days smallint[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE workouts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  done_on date NOT NULL,
  synced_at timestamptz
);
CREATE INDEX workouts_user_day ON workouts (user_id, done_on);
CREATE TABLE nudges (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  week date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);`;

const LEAN_OPENAPI = `openapi: 3.0.3
info:
  title: Workout streaks
  version: 0.1.0
paths:
  /workouts:
    post:
      summary: Log a workout (works offline; the app syncs later)
      x-tables: [workouts]
      responses:
        "201": { description: Logged }
  /streak:
    get:
      summary: The current streak in days
      x-tables: [workouts]
      responses:
        "200": { description: The streak }
  /nudges/run:
    post:
      summary: Send this week's nudges to people who missed their usual day
      x-tables: [users, workouts, nudges]
      responses:
        "202": { description: Started }
`;

export function leanArchitectureFor(title: string): ArchitectureOutput {
  const parts = [
    { id: "app", label: "Mobile web app", kind: "client" as const, change: "new" as const, note: "Saves workouts offline" },
    { id: "api", label: "API service", kind: "service" as const, change: "new" as const, note: "Logs workouts, works out streaks" },
    { id: "db", label: "PostgreSQL", kind: "store" as const, change: "new" as const, note: "" },
    { id: "push", label: "Push notifications", kind: "external" as const, change: "new" as const, note: "Sends the nudge" },
  ];
  return {
    flow: "lean",
    doc: `# ${title}: how it's built\n\nBuilt with **node**. About **$25 a month**: a small container and a starter PostgreSQL.\n\n## Decisions\n- **One service and one database.** A single Node service with PostgreSQL. _Why:_ 500 users at launch and 5 requests a second need nothing more.\n- **Offline first in the app.** Workouts are saved on the phone and synced. _Why:_ gyms often have no signal.`,
    runtime: "node",
    architecture: { nodes: parts, edges: [{ from: "app", to: "api", label: "HTTPS JSON", change: "new" }, { from: "api", to: "db", label: "SQL", change: "new" }, { from: "api", to: "push", label: "nudge", change: "new" }] },
    decisions: [
      { id: "D-1", title: "One service and one database", status: "proposed", context: "500 users at launch and 5 requests a second need nothing more.", decision: "A single Node service with PostgreSQL.", consequences: [] },
      { id: "D-2", title: "Offline first in the app", status: "proposed", context: "Gyms often have no signal.", decision: "Workouts are saved on the phone and synced.", consequences: [] },
    ],
    api_changes: [
      { service: "api", method: "POST", path: "/workouts", summary: "Log a workout", change: "new" },
      { service: "api", method: "GET", path: "/streak", summary: "The current streak in days", change: "new" },
      { service: "api", method: "POST", path: "/nudges/run", summary: "Send this week's nudges", change: "new" },
    ],
    data_model: [
      { name: "users", change: "new", fields: ["id", "usual_days", "created_at"] },
      { name: "workouts", change: "new", fields: ["id", "user_id", "done_on", "synced_at"] },
      { name: "nudges", change: "new", fields: ["id", "user_id", "week", "sent_at"] },
    ],
    goal_map: [],
    contracts: { schema_sql: LEAN_SQL, openapi_yaml: LEAN_OPENAPI, migration: "migrations/20261231120000_init.sql", story_endpoints: [{ story: "US-1", endpoints: ["POST /workouts"] }, { story: "US-2", endpoints: ["GET /streak"] }, { story: "US-3", endpoints: ["POST /nudges/run"] }] },
    additions: [],
    flows: [{ story: "US-1", parts: ["app", "api", "db"] }, { story: "US-2", parts: ["app", "api", "db"] }, { story: "US-3", parts: ["api", "db", "push"] }],
    cost: { monthly_usd: 25, note: "A small container and a starter PostgreSQL" },
  };
}

export function leanStoriesFor(): BreakdownOutput {
  const spec = leanSpecFor("", 1);
  const us = (id: string) => spec.stories.find((s) => s.id === id)!;
  const crit = (id: string, k: number) => { const c = us(id).criteria[k - 1]; return `${id}.${k}: Given ${c.given}, when ${c.when}, then ${c.then}`; };
  const line = (id: string) => `As ${us(id).as_a}, I can ${us(id).i_can}, so that ${us(id).so_that}`;
  return {
    stories: [
      { id: "S-1", title: "Log a workout, offline too", user_story: line("US-1"), acceptance: [crit("US-1", 1), crit("US-1", 2)], size: "M", requirement_refs: ["US-1"], depends_on: [], kind: "full", endpoints: ["POST /workouts"], tables: ["users", "workouts"] },
      { id: "S-2", title: "Show the current streak", user_story: line("US-2"), acceptance: [crit("US-2", 1)], size: "S", requirement_refs: ["US-2"], depends_on: ["S-1"], kind: "full", endpoints: ["GET /streak"], tables: [] },
      { id: "S-3", title: "Nudge after a missed usual day", user_story: line("US-3"), acceptance: [crit("US-3", 1)], size: "M", requirement_refs: ["US-3"], depends_on: ["S-1"], kind: "full", endpoints: ["POST /nudges/run"], tables: ["nudges"] },
    ],
    order: ["S-1", "S-2", "S-3"],
    coverage: { criteria: 4, covered: 4 },
    flow: "lean",
    milestones: [
      { id: "M-1", title: "Logging", goal: "Gym-goers can log a workout in a few taps, even with no signal", stories: ["S-1"] },
      { id: "M-2", title: "Streaks and nudges", goal: "They see their streak and get a nudge after a missed usual day", stories: ["S-2", "S-3"] },
    ],
    risks: ["A streak can be off by a day across time zones: it's worked out in the person's own time zone", "Push notifications need each person's permission first"],
    plan: techPlanOf(leanArchitectureFor("")),
  };
}

/** What people approve in the Tech plan, from the architecture (like agent-runtime plan_steps.tech_plan). */
export function techPlanOf(a: ArchitectureOutput): NonNullable<BreakdownOutput["plan"]> {
  return {
    runtime: a.runtime,
    parts: a.architecture.nodes.map((n) => ({ label: n.label, kind: n.kind, note: n.note ?? "" })),
    links: a.architecture.edges.map((e) => ({ from: e.from, to: e.to, label: e.label ?? "" })),
    choices: a.decisions.map((d) => ({ title: d.title, decision: d.decision, why: d.context })),
    apis: a.api_changes.map((x) => `${x.method} ${x.path}: ${x.summary}`),
    tables: a.data_model.map((d) => d.name),
    additions: a.additions ?? [],
    cost: a.cost ?? null,
  };
}

/** Lean Design: fast-to-the-answer per key journey and the NFR statements, from the Requirements. */
export function leanDesignNfrs(reqs: LeanRequirementsOutput): Pick<DesignPack, "fast_path" | "meets_nfrs" | "nfr"> {
  const fast_path = reqs.journeys.map((j, i) => ({
    task: j.job,
    persona: j.persona,
    steps: Math.min(j.steps.length, 3),
    ok: i !== 1,
    notes: i === 1 ? ["The streak shows behind the Stats tab: 2 taps. Put it on Home so it's the answer at once."] : [],
  }));
  const meets_nfrs: NonNullable<DesignPack["meets_nfrs"]> = [
    { nfr: "response_ms_p95", statement: `Home shows the streak and the last workout at once; the charts load after (the NFR is ${reqs.nfr.response_ms_p95} ms).`, screens: ["home"] },
  ];
  const sens = reqs.nfr.data_sensitivity;
  if (sens === "health") meets_nfrs.push({ nfr: "data_sensitivity", statement: "Heart rate and weight show on the owner's own screens only, never in shared streak cards.", screens: ["home", "stats"] });
  if (sens === "financial") meets_nfrs.push({ nfr: "data_sensitivity", statement: "Card numbers are masked except the last 4 on every screen.", screens: ["billing"] });
  if (sens === "personal") meets_nfrs.push({ nfr: "data_sensitivity", statement: "Email addresses are hidden in lists and shown only on the person's own profile.", screens: ["profile"] });
  if (reqs.nfr.answer_seconds) meets_nfrs.push({ nfr: "answer_seconds", statement: `Insights stream in line by line instead of a spinner, first words within ${reqs.nfr.answer_seconds} s.`, screens: ["insights"] });
  return { fast_path, meets_nfrs, nfr: reqs.nfr as unknown as Record<string, unknown> };
}

/** Lean Tech plan: how each NFR is met, and the diagrams, as the worker draws them from the plan. */
export function leanTechExtrasFor(reqs: LeanRequirementsOutput | undefined): Pick<NonNullable<BreakdownOutput["plan"]>, "nfr_plan" | "diagrams"> {
  const a = leanArchitectureFor("");
  const n = reqs?.nfr ?? ({} as Partial<LeanRequirementsOutput["nfr"]>);
  const rows: NonNullable<BreakdownOutput["plan"]>["nfr_plan"] = [];
  const add = (nfr: string, target: unknown, how: string, tested_at: "build" | "security" | "preview" | "after_production") => {
    if (target !== undefined && target !== null && !(Array.isArray(target) && !target.length)) rows.push({ nfr, target: Array.isArray(target) ? target.join(", ") : String(target), how, tested_at });
  };
  add("response_ms_p95", n.response_ms_p95 && `${n.response_ms_p95} ms`, "An index on workouts by person and day; one query per screen.", "build");
  add("answer_seconds", n.answer_seconds && `${n.answer_seconds} s`, "Insights stream back as they're written instead of waiting for the whole answer.", "build");
  add("concurrent_users", n.concurrent_users, "One small container holds this many open sessions with room to spare.", "preview");
  add("peak_requests_per_second", n.peak_requests_per_second && `${n.peak_requests_per_second} a second`, "Well within one container; checked with a short load test.", "preview");
  add("users_at_launch", n.users_at_launch, "One PostgreSQL on a starter plan.", "preview");
  add("users_in_a_year", n.users_in_a_year, "The same database with a bigger plan; no change to the code.", "after_production");
  add("data_sensitivity", n.data_sensitivity, n.data_sensitivity === "none" ? "Nothing sensitive is kept." : "Sign-in on every endpoint; health fields never written to logs; the database is encrypted at rest.", "security");
  add("uptime_percent", n.uptime_percent && `${n.uptime_percent}%`, "The host restarts the container if it stops; daily database backups.", "after_production");
  add("hosting_regions", n.hosting_regions, "Hosted in that region only; backups stay there too.", "after_production");
  add("monthly_cost_limit_usd", n.monthly_cost_limit_usd && `$${n.monthly_cost_limit_usd} a month`, `About $${a.cost!.monthly_usd} a month, within the limit.`, "after_production");
  const label = new Map(a.architecture.nodes.map((x) => [x.id, x.label]));
  const calls = ["POST /workouts", "GET /streak", "POST /nudges/run"];
  const journeys = (reqs?.journeys ?? []).map((j, i) => {
    const path = i === 2 ? ["api", "db", "push"] : ["app", "api", "db"];
    return {
      journey: j.job,
      persona: j.persona,
      requirement: j.uses[0],
      steps: [
        { from: j.persona, to: label.get(path[0])!, label: j.steps[0] },
        ...path.slice(1).map((p, k) => ({ from: label.get(path[k])!, to: label.get(p)!, label: k === 0 ? calls[i] ?? "" : "" })),
      ],
    };
  });
  const data_model = [...LEAN_SQL.matchAll(/CREATE TABLE (\w+) \(([\s\S]*?)\);/g)].map(([, table, body]) => ({
    table,
    columns: body.split(",\n").map((l) => l.trim().split(/\s+/)[0]).filter((c) => c && !/^(PRIMARY|FOREIGN|UNIQUE|CONSTRAINT|CHECK)$/i.test(c)),
    refs: [...body.matchAll(/REFERENCES (\w+)/g)].map((m) => m[1]),
  }));
  const copies = (n.uptime_percent ?? 0) >= 99.9 ? 2 : 1;
  const runsOn: Record<string, string> = { client: "Static hosting with a CDN", service: "A container", store: "Managed PostgreSQL", external: "Outside service", queue: "A managed queue" };
  const sensitive = ["personal", "financial", "health"].includes(n.data_sensitivity ?? "")
    ? {
        kind: n.data_sensitivity!,
        hops: a.architecture.edges.map((e) => ({ from: label.get(e.from)!, to: label.get(e.to)!, protection: `TLS in transit${e.to === "push" ? "; only what it needs is sent" : ""}` })),
        parts: [
          { part: "Mobile web app", protection: "Sign-in token; no sensitive data kept on the device" },
          { part: "API service", protection: "Checks who is signed in on every call; sensitive fields never logged" },
          { part: "PostgreSQL", protection: "Encrypted at rest; backups encrypted" },
          { part: "Push notifications", protection: "Only what the outside service needs is sent" },
        ],
      }
    : null;
  return {
    nfr_plan: rows,
    diagrams: {
      architecture: { nodes: a.architecture.nodes.map((x) => ({ id: x.id, label: x.label, kind: x.kind })), edges: a.architecture.edges.map((e) => ({ from: e.from, to: e.to, label: e.label })) },
      journeys,
      data_model,
      deployment: { regions: n.hosting_regions ?? [], units: a.architecture.nodes.map((x) => ({ part: x.id, label: x.label, runs_on: runsOn[x.kind] ?? x.kind, copies: x.kind === "service" || x.kind === "store" ? copies : 1 })) },
      sensitive,
    },
  };
}

type NfrRow = import("../api/outputs").NfrCheck;
type NfrNums = Partial<import("../standards/nfr").NFRs>;

/** Stage 9: the story's endpoints timed in the sandbox against the p95 NFR. */
export function leanTimingChecks(n: NfrNums): NfrRow[] {
  const t = n.response_ms_p95!;
  return [
    { nfr: "response_ms_p95", endpoint: "GET /streak", target: `${t} ms`, result: `${Math.round(t * 0.24)} ms`, status: "passed", detail: "p95 of 20 calls" },
    { nfr: "response_ms_p95", endpoint: "POST /workouts", target: `${t} ms`, result: `${Math.round(t * 0.38)} ms`, status: "passed", detail: "p95 of 20 calls, with the contract's example body" },
    { nfr: "response_ms_p95", endpoint: "GET /workouts/{id}", target: `${t} ms`, status: "not_measured", detail: "Not called: needs an id in the path." },
  ];
}

/** Stage 11: data protection, when the data is personal or more. */
export function leanDataChecks(n: NfrNums): NfrRow[] {
  const k = n.data_sensitivity;
  if (!k || !["personal", "financial", "health"].includes(k)) return [];
  return [
    { nfr: "data_sensitivity", target: k, check: "Sign-in on every endpoint", status: "passed", detail: "All 3 endpoints need sign-in." },
    { nfr: "data_sensitivity", target: k, check: "No personal fields in logs", status: "passed", detail: "Checked 9 changed files." },
  ];
}

/** Stage 13: a short load test at peak (capped in the sandbox), and what only production can show. */
export function leanLoadChecks(n: NfrNums): NfrRow[] {
  const rows: NfrRow[] = [];
  if (n.peak_requests_per_second) {
    const rps = Math.min(n.peak_requests_per_second, 20);
    const capped = rps < n.peak_requests_per_second ? " (capped at 20 in the sandbox)" : "";
    rows.push({ nfr: "peak_requests_per_second", target: `${n.peak_requests_per_second} a second`, result: `${rps} a second${capped}: p95 ${Math.round((n.response_ms_p95 ?? 500) * 0.3)} ms, 0 errors`, status: "passed", detail: `${rps * 30} requests to GET /streak over 30 s.` });
  }
  if (n.uptime_percent) rows.push({ nfr: "uptime_percent", target: `${n.uptime_percent}%`, status: "after_production", detail: "Checked after production: needs a connected cluster and time." });
  if (n.hosting_regions?.length) rows.push({ nfr: "hosting_regions", target: n.hosting_regions.join(", "), status: "after_production", detail: "Checked after production: where it's deployed." });
  return rows;
}
