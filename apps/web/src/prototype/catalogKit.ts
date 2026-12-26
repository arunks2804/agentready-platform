// Shared pieces for the component catalog: types and option helpers.
import type { DomainArea } from "../api/standards";

/** [selector, declarations]. "&" in the selector is the component's root; a selector without "&" is used as written. */
export type Rule = [string, string];
export interface ComponentOption {
  key: string;
  label: string;
  /** colour options show swatches of brand colours */
  kind?: "choice" | "colour";
  /** ordered: smaller/lighter first, so "bigger" and "smaller" can step through them */
  values: [value: string, label: string][];
  default: string;
  /** words people use for a value, beyond its label */
  say?: Record<string, string[]>;
  css: Record<string, Rule[]>;
}
export type Group = (typeof GROUPS)[number];
export interface ComponentDef {
  id: string;
  title: string;
  group: Group;
  /** the gallery screen that shows it */
  screen: string;
  root: string;
  about: string;
  example: string;
  /** words people use for the component itself, so a request about another component can be redirected */
  names: string[];
  /** other components whose settings it also follows */
  follows?: string[];
  /** the domain group that adds business-specific versions of it */
  domain?: DomainArea;
  /** where it is used: web, mobile or both (default both) */
  platforms?: ("web" | "mobile")[];
  opts: ComponentOption[];
}

export const GROUPS = ["Actions", "Forms", "Feedback", "Data", "Navigation", "Overlays", "Charts", "Maps and spatial", "Live operations", "Media", "Content", "More navigation", "Search and input", "Dates and booking", "Account and onboarding", "Shopping and plans", "Social and messaging", "AI assistant"] as const;
// Colour roles: the brand's colours only. [background, text]
export const COLOUR_ROLES: Record<string, { label: string; bg: string; fg: string }> = {
  brand: { label: "Brand", bg: "var(--ds-primary)", fg: "var(--ds-primary-foreground)" },
  dark: { label: "Dark", bg: "var(--ds-foreground)", fg: "var(--ds-background)" },
  soft: { label: "Brand tint", bg: "var(--ds-accent)", fg: "var(--ds-accent-foreground)" },
  grey: { label: "Grey", bg: "var(--ds-muted)", fg: "var(--ds-foreground)" },
  success: { label: "Success", bg: "var(--ds-success)", fg: "#ffffff" },
  warning: { label: "Warning", bg: "var(--ds-warning)", fg: "#ffffff" },
  danger: { label: "Danger", bg: "var(--ds-destructive)", fg: "#ffffff" },
};
export const fill = (role: string) => `background:${COLOUR_ROLES[role].bg};color:${COLOUR_ROLES[role].fg}`;
export const ROLE_WORDS: Record<string, string[]> = { brand: ["brand colour", "brand color"], dark: ["black", "dark"], soft: ["tint", "tinted", "light brand"], grey: ["grey", "gray", "neutral"], success: ["green"], warning: ["amber", "orange", "yellow"], danger: ["red"] };
export const colour = (key: string, label: string, roles: string[], css: (role: string) => Rule[], def = roles[0]): ComponentOption => ({
  key,
  label,
  kind: "colour",
  values: roles.map((r) => [r, COLOUR_ROLES[r].label]),
  default: def,
  say: Object.fromEntries(roles.map((r) => [r, ROLE_WORDS[r] ?? []])),
  css: Object.fromEntries(roles.filter((r) => r !== def).map((r) => [r, css(r)])),
});
export const corners = (sq: string, round: string, def: "square" | "rounded" | "round" = "rounded", label = "Corners"): ComponentOption => ({
  key: "corners",
  label,
  values: [["square", "Square"], ["rounded", "Rounded"], ["round", "Round"]],
  default: def,
  say: { square: ["sharp", "no rounding"], round: ["pill", "fully round", "capsule", "very round"] },
  css: { square: [["&", `border-radius:${sq}`]], rounded: [], round: [["&", `border-radius:${round}`]] },
});
/** An on/off option. `words` name the feature, so "no stripes" or "add an icon" can be understood. */
export const onOff = (key: string, label: string, def: "on" | "off", off: Rule[], on: Rule[] = [], words: string[] = []): ComponentOption => ({
  key,
  label,
  values: [["off", "Off"], ["on", "On"]],
  default: def,
  say: { on: words },
  css: { off: def === "off" ? [] : off, on: def === "on" ? [] : on },
});
export const shadow = (def: "none" | "soft" | "strong" = "soft"): ComponentOption => ({
  key: "shadow",
  label: "Shadow",
  values: [["none", "None"], ["soft", "Soft"], ["strong", "Strong"]],
  default: def,
  say: { none: ["flat", "no shadow"], strong: ["deep shadow", "heavy shadow", "elevated"] },
  css: {
    none: [["&", "box-shadow:none"]],
    soft: [["&", "box-shadow:0 1px 3px rgb(0 0 0 / .08),0 4px 12px -4px rgb(0 0 0 / .1)"]],
    strong: [["&", "box-shadow:0 4px 8px rgb(0 0 0 / .08),0 16px 32px -8px rgb(0 0 0 / .22)"]],
  },
});
export const R = "calc(var(--ds-radius) * .35)";
