// The MRD written from templates/mrd.json, one checked section at a time. Older runs have the short MRD in client.ts.
import type { Claim } from "./client";

export interface SizeEstimate { value: string; formula: string; assumptions: string[]; basis: "sourced" | "estimate"; sources: string[] }
export interface B2BDetails {
  firmographics: { industries: string[]; company_size: string; revenue: string; regions: string[]; growth_stage: string };
  technographics: { current_tools: string[]; deployment: string; tech_maturity: string };
  roles: { buyer: string; users: string[]; influencers: string[] };
  buying: { decision_maker: string; cycle: string; budget: string; contract: string };
}
export interface B2CDetails {
  demographics: { age: string; income: string; location: string; life_stage: string };
  psychographics: { values: string[]; attitudes: string[]; motivations: string[] };
  behaviour: { habits: string[]; current_apps: string[]; frequency: string; willingness_to_pay: string };
  channels: { devices: string[]; discovery: string[] };
}
export interface Segment {
  name: string; kind: "B2B" | "B2C"; description: string; b2b?: B2BDetails | null; b2c?: B2CDetails | null;
  needs: string[]; pains: string[]; alternatives: string[]; size: Claim; willingness_to_pay: string;
  priority: number; priority_why: string; sources: string[];
}
export interface Persona {
  name: string; role: string; age_range: string; location: string; segment: string; type: "buyer" | "user" | "both" | "consumer";
  goals: string[]; frustrations: string[]; day_in_life: string; tools: string[]; decides_and_buys: string; success: string;
  quote: string; sources: string[]; assumptions: string[];
  reused?: boolean; // one of the product's earlier personas
}
export interface MarketEntryItem {
  market: string; localisation: string; payments: string; pricing: string; local_rules: string; devices: string;
  local_competitors: string[]; differences_within: string; sources: string[];
}
export interface TemplatedMRD {
  summary: string;
  problem: { who: string; pains: Claim[]; frequency: string; cost_today: Claim };
  why_now: { points: Claim[] };
  market_size: { region_currency: string; tam: SizeEstimate; sam: SizeEstimate; som: SizeEstimate };
  segments: { model: "B2B" | "B2C" | "both"; why: string; segments: Segment[] };
  personas: { personas: Persona[] };
  competitors: { competitors: { name: string; kind: "direct" | "indirect" | "status_quo"; offering: string; target_segment: string; pricing: string; strengths: string[]; gaps: string[]; sources: string[] }[] };
  differentiation: { points: { text: string; segment: string; beats: string[]; sources: string[] }[] };
  business_model: { who_pays: string; pricing_model: string; price_points: string[]; revenue_streams: string[]; rationale: Claim };
  go_to_market: { channels: { segment: string; channels: string[]; first_step: string }[] };
  market_entry?: { markets: MarketEntryItem[] }; // only for runs entering new markets
  regulation: { relevant: boolean; items: { rule: string; region: string; impact: string; sources: string[] }[]; not_relevant_why: string };
  risks: { risks: { risk: string; likelihood: "low" | "medium" | "high"; impact: "low" | "medium" | "high"; mitigation: string; sources: string[] }[] };
  success_measures: { measures: { metric: string; target: string; timeframe: string; why: string }[] };
  open_questions: { questions: { question: string; how: string }[] };
}

/** A templated stage's steps, as the workflow saves them. */
export interface StageStep { key: string; title: string; status: "pending" | "writing" | "redoing" | "done" | "kept" | "failed"; attempts?: number; problems?: string[] }

export const isTemplatedMRD = (o: { template?: { id: string } }): boolean => o.template?.id === "mrd";

/** The MRD's sections in the template's order, with their titles: for the editor. */
export const MRD_SECTION_TITLES: [string, string][] = [
  ["problem", "Problem"],
  ["why_now", "Why now"],
  ["market_size", "Market size (TAM, SAM, SOM)"],
  ["segments", "Customer segments"],
  ["personas", "Personas"],
  ["competitors", "Competitors"],
  ["differentiation", "How we win"],
  ["business_model", "Business model and pricing"],
  ["go_to_market", "Go-to-market"],
  ["market_entry", "Market entry by region"],
  ["regulation", "Rules and regulation"],
  ["risks", "Risks"],
  ["success_measures", "Success measures"],
  ["open_questions", "Open questions"],
  ["summary", "Summary"],
];
