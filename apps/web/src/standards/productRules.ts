// The rules for a product's add-ons and adjustments. Mirrors CheckProduct in
// services/platform-api/internal/standards/product.go, so demo mode refuses what the server refuses.
import type { DesignSystem, Family, Product } from "../api/standards";
import { BY_ID } from "../prototype/componentCatalog";

export const FAMILY_IDS: Family[] = ["core", "charts", "maps", "live", "media", "content", "navigation", "input", "booking", "account", "commerce", "social", "ai"];
export const MAX_ADDONS = 4;

/** A message for the person, or null when the product is fine. */
export function checkProduct(p: Product, systems: DesignSystem[]): string | null {
  const addons = p.addons ?? [];
  if (addons.length && !p.design_system) return "pick the product's main design system before adding parts of others.";
  if (addons.length > MAX_ADDONS) return `up to ${MAX_ADDONS} add-ons.`;
  const seen = new Set<string>();
  for (const a of addons) {
    if (a.id === p.design_system!.id) return "an add-on must come from a different design system than the main one.";
    if (seen.has(a.id)) return "add each design system once.";
    seen.add(a.id);
    if (!a.families.length) return "pick which component families the add-on brings.";
    if (a.families.some((f) => !FAMILY_IDS.includes(f))) return "unknown component family.";
    const d = systems.find((x) => x.id === a.id);
    if (!d) return `design system "${a.id}" doesn't exist.`;
    if (!d.versions.some((v) => v.version === a.version && v.state === "published")) return `pick a published version of ${d.name}.`;
  }
  const done = new Set<string>();
  for (const a of p.adjustments ?? []) {
    const def = BY_ID[a.component];
    if (!def) return `unknown component "${a.component}".`;
    if (done.has(a.component)) return "adjust each component once.";
    done.add(a.component);
    const entries = Object.entries(a.options);
    if (!entries.length) return "an adjustment must change at least one option.";
    for (const [k, v] of entries) {
      const o = def.opts.find((x) => x.key === k);
      if (!o) return `${a.component} has no option "${k}".`;
      if (!o.values.some(([val]) => val === v)) return `${a.component} ${k} can't be "${v}".`;
    }
    const n = a.why.trim().length;
    if (n < 5 || n > 500) return "say why this product needs the change (5 to 500 characters).";
  }
  return null;
}
