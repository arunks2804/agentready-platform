// The Design System agent's reasons for each brand choice, and what only people can add to a brand.
import type { BrandReason, BrandTokens } from "../api/standards";

/** Which agent reason each brand field belongs to. */
const REASON_OF: Partial<Record<keyof BrandTokens, BrandReason>> = {
  primary: "primary", neutral: "neutral", font_heading: "fonts", font_body: "fonts", radius: "radius", density: "density", shadow: "shadow",
  motion: "motion", text_size: "text_size", contrast: "contrast", tap: "tap", border: "border", icons: "icons", focus: "focus", imagery: "imagery",
};

/** Applies a change and drops the agent's reason for any setting the person changed, so a shown reason always matches. */
export function withoutStaleReasons(b: BrandTokens, p: Partial<BrandTokens>): BrandTokens {
  const next = { ...b, ...p };
  if (!b.why) return next;
  const why = { ...b.why };
  for (const k of Object.keys(p) as (keyof BrandTokens)[]) {
    const r = REASON_OF[k];
    if (r && JSON.stringify(b[k]) !== JSON.stringify(p[k])) delete why[r];
  }
  next.why = Object.keys(why).length ? why : undefined;
  return next;
}

/** What only people can add: the logo files and, optionally, the company's own fonts and an imagery note. */
export function missingBrandItems(b: BrandTokens): string[] {
  const out: string[] = [];
  if (!b.logo_data) out.push("Logo");
  if (!b.logo_dark) out.push("Logo on dark");
  if (!b.app_icon) out.push("App icon");
  if (!b.fonts?.heading && !b.fonts?.body) out.push("Your own font files (optional)");
  if (b.imagery?.kind && b.imagery.kind !== "none" && !b.imagery.note?.trim()) out.push("Imagery style notes");
  return out;
}

