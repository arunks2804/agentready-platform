import type { ProductBrief, ProductBriefLine } from "../api/standards";

/** The five lines of a product brief: what's being built. Agents work to these instead of guessing the company's goals. */
export const BRIEF_LINES: { id: ProductBriefLine; label: string; placeholder: string; weak: string }[] = [
  { id: "who", label: "Who it's for", placeholder: "Family caregivers, often 50+, mostly on phones", weak: "A real person, not \"users\"" },
  { id: "promise", label: "The promise", placeholder: "Never miss a dose, and the family knows it's done", weak: "One promise, not a feature list" },
  { id: "feel", label: "How it should feel", placeholder: "Calm, warm, plain words", weak: "2 to 4 words" },
  { id: "apps", label: "Apps it covers", placeholder: "Caregiver phone app, family web view", weak: "Name them, so libraries cover them all" },
  { id: "focus", label: "What matters most now", placeholder: "Doses taken on time", weak: "One thing you could measure" },
];

export const emptyBrief = (): ProductBrief => ({ who: "", promise: "", feel: "", apps: "", focus: "" });
export const filled = (b: ProductBrief) => BRIEF_LINES.filter((l) => b[l.id].trim().length >= 3).length;

/** The status line under the description: encouraging, never blocking. */
export function briefStatus(b: ProductBrief): string {
  const n = filled(b);
  if (n === 5) return "Great: the agent knows what you're building.";
  if (n >= 3) return "Enough to begin. The rest makes the agent's picks fit better.";
  return "Good start. Adding these makes the agent's picks fit better:";
}
