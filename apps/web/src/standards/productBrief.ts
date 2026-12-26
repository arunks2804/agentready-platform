import type { BriefScope, ProductBrief, ProductBriefLine } from "../api/standards";

/** The design system brief's lines. All optional: each one makes the agent's picks fit better. */
export const BRIEF_LINES: { id: ProductBriefLine; label: string; placeholder: string; weak: string }[] = [
  { id: "who", label: "Who it's for", placeholder: "Family caregivers, often 50+, mostly on phones", weak: "The people using the screens, not \"users\"" },
  { id: "feel", label: "How it should feel", placeholder: "Calm, warm, plain words", weak: "2 to 4 words" },
  { id: "apps", label: "Apps it covers", placeholder: "Caregiver phone app, family web view", weak: "Name them, so libraries cover them all" },
  { id: "must", label: "Must-haves", placeholder: "Large text and AA contrast; works one-handed", weak: "Accessibility level, brand rules" },
  { id: "avoid", label: "Avoid", placeholder: "Alarming red for a missed dose; medical jargon", weak: "A look, words or patterns to stay away from" },
];
/** Lines older briefs had; shown when present, never asked for. */
export const OLD_LINES: { id: "promise" | "focus"; label: string }[] = [
  { id: "promise", label: "The promise (older brief)" },
  { id: "focus", label: "What matters most (older brief)" },
];
export const SCOPES: { id: BriefScope; label: string; hint: string }[] = [
  { id: "system", label: "Just this design system", hint: "The agent works only from this brief." },
  { id: "group", label: "A division or related products", hint: "The agent also sees the company's products, not its goals." },
  { id: "company", label: "The whole company", hint: "The agent also uses the company's goals and products (Goals page)." },
];
export const scopeOf = (b?: ProductBrief): BriefScope => b?.scope ?? (b?.use_company ? "company" : "system");

export const emptyBrief = (): ProductBrief => ({ who: "", feel: "", apps: "", must: "", avoid: "" });
export const filled = (b: ProductBrief) => BRIEF_LINES.filter((l) => (b[l.id] ?? "").trim().length >= 3).length;

/** The status line under the description: encouraging, never blocking. */
export function briefStatus(b: ProductBrief): string {
  const n = filled(b);
  if (n === 5) return "Great: the agent knows what this design system is for.";
  if (n >= 3) return "Enough to begin. The rest makes the agent's picks fit better.";
  return "Optional. Adding these makes the agent's picks fit better:";
}
