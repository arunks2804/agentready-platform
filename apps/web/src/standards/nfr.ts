/** NFRs: how well an app must work. A product sets them once; each run starts from them (Requirements, page 3).
 * What each number means, and what it roughly costs, is written here by code so it's always the same. */

export type Sensitivity = "none" | "personal" | "financial" | "health";

export interface NFRs {
  response_ms_p95?: number;
  answer_seconds?: number;
  concurrent_users?: number;
  peak_requests_per_second?: number;
  users_at_launch?: number;
  users_in_a_year?: number;
  data_sensitivity?: Sensitivity;
  uptime_percent?: number;
  hosting_regions?: string[];
  monthly_cost_limit_usd?: number;
  other?: string[];
}

export type NfrKey = Exclude<keyof NFRs, "other">;

export interface NfrField {
  key: NfrKey;
  label: string;
  kind: "int" | "number" | "sensitivity" | "regions";
  unit?: string;
  min?: number;
  max?: number;
  hint: string;
}

export const NFR_FIELDS: NfrField[] = [
  { key: "response_ms_p95", label: "Response time", kind: "int", unit: "ms", min: 10, max: 60_000, hint: "95 of 100 requests finish within this" },
  { key: "answer_seconds", label: "Answer time for the main job", kind: "number", unit: "s", min: 0.1, max: 120, hint: "From asking to having the answer" },
  { key: "concurrent_users", label: "People at once", kind: "int", min: 0, max: 100_000_000, hint: "Using it at the same moment, at the busiest time" },
  { key: "peak_requests_per_second", label: "Peak load", kind: "number", unit: "requests/s", min: 0, max: 10_000_000, hint: "At the busiest minute" },
  { key: "users_at_launch", label: "Users at launch", kind: "int", min: 0, max: 1_000_000_000, hint: "People with an account in the first month" },
  { key: "users_in_a_year", label: "Users in a year", kind: "int", min: 0, max: 1_000_000_000, hint: "How big it gets in 12 months" },
  { key: "data_sensitivity", label: "Data", kind: "sensitivity", hint: "The most sensitive data it holds" },
  { key: "uptime_percent", label: "Uptime", kind: "number", unit: "%", min: 90, max: 99.999, hint: "Share of time it must work" },
  { key: "hosting_regions", label: "Hosting regions", kind: "regions", hint: "Where it runs and the data is kept" },
  { key: "monthly_cost_limit_usd", label: "Monthly cost limit", kind: "number", unit: "USD", min: 0, max: 10_000_000, hint: "What running it may cost each month" },
];

export const SENSITIVITIES: Sensitivity[] = ["none", "personal", "financial", "health"];

const n = (v: number) => v.toLocaleString("en-US");

/** The value as people read it: "500 ms", "99.9%", "India, UK". */
export function nfrValue(key: NfrKey, v: NFRs[NfrKey]): string {
  if (v === undefined || v === null || (Array.isArray(v) && !v.length)) return "Not set";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "string") return v[0].toUpperCase() + v.slice(1);
  const f = NFR_FIELDS.find((x) => x.key === key);
  if (key === "monthly_cost_limit_usd") return `$${n(v)} a month`;
  if (f?.unit === "%") return `${v}%`;
  return f?.unit ? `${n(v)} ${f.unit}` : n(v);
}

/** What the number means, in plain words. */
export function nfrMeaning(key: NfrKey, v: NFRs[NfrKey]): string {
  if (v === undefined || v === null) return "";
  switch (key) {
    case "response_ms_p95": {
      const ms = v as number;
      return ms <= 300 ? "Feels instant." : ms <= 1000 ? "Feels quick; people don't notice a wait." : ms <= 3000 ? "A short wait people notice." : "A long wait: show progress, or people leave.";
    }
    case "answer_seconds":
      return (v as number) <= 2 ? "The answer must start showing almost at once: stream it, don't make people wait for a page." : "People wait for the answer, so show progress while it comes.";
    case "concurrent_users":
      return (v as number) <= 100 ? "A small crowd: one server copes." : (v as number) <= 5000 ? "A busy app: more than one copy of the service." : "A big crowd: many copies, caches and load balancing.";
    case "peak_requests_per_second":
      return (v as number) < 200 ? "One service and one database handle this easily." : (v as number) < 2000 ? "Needs several copies of the service and a cache." : "Needs a queue to absorb spikes, and several copies.";
    case "users_at_launch":
    case "users_in_a_year":
      return (v as number) < 100_000 ? "Fits one database without special work." : "Plan for growth: read copies of the database, maybe splitting it later.";
    case "data_sensitivity":
      return {
        none: "Public data: no special protection beyond the basics.",
        personal: "Names and contacts: login, per-user access, nothing personal in logs, users can delete their data.",
        financial: "Money or cards: never store card numbers (a payment provider does), mask them, keep an audit log.",
        health: "Medical data: strict access, every access logged, providers must sign agreements.",
      }[v as Sensitivity];
    case "uptime_percent": {
      const down = (1 - (v as number) / 100) * 365 * 24;
      const when = down >= 48 ? `${n(Math.round(down / 24))} days` : down >= 1 ? `${n(Math.round(down))} hours` : `${n(Math.round(down * 60))} minutes`;
      return `Down at most about ${when} a year.`;
    }
    case "hosting_regions":
      return (v as string[]).length > 1 ? "More than one region: copies of the app near users, and rules on where data may live." : "One region: simple. The data stays there.";
    case "monthly_cost_limit_usd":
      return "The architecture must fit under this; anything bigger needs someone to agree.";
  }
  return "";
}

/** What the number does to the build and its bill, roughly. Empty when it changes nothing. */
export function nfrCost(key: NfrKey, v: NFRs[NfrKey]): string {
  if (v === undefined || v === null) return "";
  switch (key) {
    case "response_ms_p95":
      return (v as number) < 300 ? "Needs a cache in front of the slow parts (about $15–50 a month more)." : "";
    case "peak_requests_per_second":
      return (v as number) >= 2000 ? "A queue and more copies: about $100–400 a month more." : (v as number) >= 200 ? "More copies and a cache: about $40–150 a month more." : "";
    case "uptime_percent":
      return (v as number) >= 99.99 ? "Several regions and automatic switch-over: 3 to 10 times the cost." : (v as number) >= 99.9 ? "Two copies of everything and a database that fails over: about twice the cost." : "";
    case "hosting_regions":
      return (v as string[]).length > 1 ? "Each extra region roughly adds the cost of one more copy of the app." : "";
    case "data_sensitivity":
      return v === "health" || v === "financial" ? "Audit logs, encryption and reviews: more work, a little more cost." : "";
  }
  return "";
}

/** Numbers out of range, one message each (the same ranges the server checks). */
export function checkNfrs(x: NFRs): string[] {
  const out: string[] = [];
  for (const f of NFR_FIELDS) {
    const v = x[f.key];
    if (v === undefined) continue;
    if ((f.kind === "int" || f.kind === "number") && (typeof v !== "number" || Number.isNaN(v) || v < (f.min ?? 0) || v > (f.max ?? Infinity) || (f.kind === "int" && !Number.isInteger(v))))
      out.push(`${f.label} must be ${f.kind === "int" ? "a whole number " : ""}from ${n(f.min ?? 0)} to ${n(f.max ?? 0)}.`);
    if (f.kind === "sensitivity" && !SENSITIVITIES.includes(v as Sensitivity)) out.push(`${f.label} must be one of ${SENSITIVITIES.join(", ")}.`);
    if (f.kind === "regions" && (!Array.isArray(v) || v.length > 6 || v.some((r) => r.trim().length < 2 || r.length > 40))) out.push("Up to 6 hosting regions, 2 to 40 characters each.");
  }
  if (x.users_at_launch !== undefined && x.users_in_a_year !== undefined && x.users_in_a_year < x.users_at_launch) out.push("Users in a year can't be fewer than at launch.");
  return out;
}
