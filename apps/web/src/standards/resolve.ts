// A product's combined look: its main design system, the component families its add-ons bring from other design
// systems, and its approved adjustments. Mirrors services/platform-api/internal/standards/product.go (Resolve), which
// the Design agent reads; demo mode and the product page's preview use this one.
import type { DesignSystem, Look, LookSource, Product } from "../api/standards";
import { BY_ID } from "../prototype/componentCatalog";
import { familyOf, stageOf } from "./components";

const clone = <T,>(v: T): T => structuredClone(v);

export function resolveLook(p: Product, systems: DesignSystem[]): Look | null {
  if (!p.design_system) return null;
  const main = systems.find((d) => d.id === p.design_system!.id);
  const v = main?.versions.find((x) => x.version === p.design_system!.version && x.state === "published");
  if (!main || !v) return null;
  const src: LookSource = { kind: "main", design_system: main.id, name: main.name, version: v.version };
  const look: Look = {
    product: p.id, product_name: p.name, design_system: src,
    brand: clone(v.brand), voice: clone(v.voice), libraries: clone(v.libraries), rules: clone(v.rules), domains: clone(v.domains),
    components: [], styles: {}, style_sources: {}, maps: [], addons: clone(p.addons ?? []), pending: [],
  };
  const have = new Set<string>();
  for (const c of v.components) {
    if (stageOf(c) === "later") continue; // an add-on that has it can fill it
    have.add(c.id);
    const { products: _drop, ...rest } = c;
    look.components.push({ ...clone(rest), source: src });
  }
  for (const [comp, opts] of Object.entries(v.styles ?? {})) [look.styles[comp], look.style_sources[comp]] = [{ ...opts }, src];
  const mapIds = new Set<string>();
  for (const m of v.maps ?? []) mapIds.add(m.id), look.maps.push({ ...clone(m), source: src });

  for (const a of p.addons ?? []) {
    const d = systems.find((x) => x.id === a.id);
    const av = d?.versions.find((x) => x.version === a.version && x.state === "published");
    if (!d || !av) continue;
    const asrc: LookSource = { kind: "addon", design_system: d.id, name: d.name, version: av.version };
    for (const c of av.components) {
      const family = c.family ?? (BY_ID[c.id] ? familyOf(BY_ID[c.id]) : "core");
      if (have.has(c.id) || stageOf(c) === "later" || !a.families.includes(family as never)) continue;
      have.add(c.id);
      const { products: _drop, ...rest } = c;
      look.components.push({ ...clone(rest), source: asrc });
      if (av.styles?.[c.id] && !look.styles[c.id]) [look.styles[c.id], look.style_sources[c.id]] = [{ ...av.styles[c.id] }, asrc];
    }
    if (a.families.includes("maps"))
      for (const m of av.maps ?? []) if (!mapIds.has(m.id)) mapIds.add(m.id), look.maps.push({ ...clone(m), source: asrc });
  }

  for (const adj of p.adjustments ?? []) {
    if (!adj.approved_by) {
      look.pending.push(clone(adj));
      continue;
    }
    look.styles[adj.component] = { ...(look.styles[adj.component] ?? {}), ...adj.options };
    look.style_sources[adj.component] = { kind: "adjusted", design_system: p.id, name: p.name, version: 0 };
  }
  return look;
}

/** Keeps approvals on unchanged adjustments; a design lead's change is approved by them, anyone else's waits. */
export function mergeAdjustments(old: Product["adjustments"] = [], next: NonNullable<Product["adjustments"]>, user: string, designLead: boolean, at: string) {
  return next.map((a) => {
    const prev = old.find((o) => o.component === a.component);
    const same = prev && prev.why === a.why.trim() && JSON.stringify(Object.entries(prev.options).sort()) === JSON.stringify(Object.entries(a.options).sort());
    if (same) return prev;
    return { ...a, why: a.why.trim(), by: user, at, approved_by: designLead ? user : undefined };
  });
}
