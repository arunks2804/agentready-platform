import type { DesignSystem, DesignSystemVersion, LibraryEntry } from "../api/standards";

/** "What changed" when publishing, written for the person to check rather than type: what's in a first version, or
 * what differs from the last published one, with the agent's picks kept apart from people's changes. */

const KIND_LABEL: Record<string, string> = { primary: "Primary library", tables: "Tables", charts: "Charts", editor: "Rich-text editor", diagrams: "Diagrams", maps: "Maps", spatial: "Spatial data" };

function libName(catalog: LibraryEntry[], id: string) {
  if (id === "none") return "not needed";
  if (id === "agent") return "agent decides";
  if (id === "company") return "our own library";
  if (id.startsWith("other:")) return id.slice(6);
  return catalog.find((l) => l.id === id)?.name ?? id;
}

const list = (xs: string[]) => (xs.length <= 3 ? xs.join(", ") : `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more`);

/** One version, summarised: the look, the libraries, the components, domains and maps. */
export function summarize(v: DesignSystemVersion, catalog: LibraryEntry[]): string[] {
  const out: string[] = [];
  const b = v.brand;
  out.push(`Look: primary colour ${b.primary}, ${b.font_heading} headings, ${b.radius} corners, ${b.density} spacing`);
  const libs = v.libraries.filter((l) => l.library !== "none").map((l) => `${KIND_LABEL[l.kind] ?? l.kind}: ${libName(catalog, l.library)}`);
  if (libs.length) out.push(`Libraries: ${list(libs)}`);
  const extra = v.components.filter((c) => c.family && c.family !== "core");
  out.push(`Components: ${v.components.length}${extra.length ? `, including ${list(extra.map((c) => c.name))}` : ""}`);
  if (v.domains.length) out.push(`Domain: ${list(v.domains.map((d) => d.pack))}`);
  if (v.maps?.length) out.push(`Maps: ${list(v.maps.map((m) => m.name))}`);
  return out;
}

/** What differs between two versions, one plain line each. */
export function changes(a: DesignSystemVersion, b: DesignSystemVersion, catalog: LibraryEntry[]): string[] {
  const out: string[] = [];
  const brand: [keyof DesignSystemVersion["brand"], string][] = [["primary", "Brand colour"], ["font_heading", "Heading font"], ["font_body", "Body font"], ["radius", "Corners"], ["density", "Spacing"], ["neutral", "Greys"]];
  for (const [k, label] of brand) if (a.brand[k] !== b.brand[k] && b.brand[k]) out.push(`${label}: ${a.brand[k] ?? "none"} → ${b.brand[k]}`);
  const COLOUR_NAMES: Record<string, string> = { primary: "Brand", accent: "Accent", background: "Background", foreground: "Text", muted: "Muted", border: "Border", success: "Success", warning: "Warning", destructive: "Destructive", info: "Info" };
  for (const [set, prefix] of [["colours", ""], ["dark", "Dark mode "]] as const) {
    for (const [k, label] of Object.entries(COLOUR_NAMES)) {
      const x = (a.brand[set] as Record<string, string> | undefined)?.[k];
      const y = (b.brand[set] as Record<string, string> | undefined)?.[k];
      if (x !== y) out.push(y ? `${prefix}${prefix ? label.toLowerCase() : label} colour: ${x ?? "suggested"} → ${y}` : `${prefix}${prefix ? label.toLowerCase() : label} colour: back to suggested`);
    }
  }
  const SETTINGS: [string, (x: DesignSystemVersion["brand"]) => string | undefined][] = [
    ["Shadows", (x) => x.shadow], ["Motion", (x) => x.motion], ["Text size", (x) => x.text_size], ["Contrast target", (x) => x.contrast],
    ["Tap size", (x) => x.tap], ["Borders", (x) => x.border], ["Icon style", (x) => x.icons?.style], ["Icon lines", (x) => x.icons?.weight],
    ["Focus ring", (x) => x.focus?.colour], ["Focus width", (x) => x.focus?.width], ["Pictures", (x) => x.imagery?.kind], ["Imagery notes", (x) => x.imagery?.note],
  ];
  for (const [label, get] of SETTINGS) if (get(a.brand) !== get(b.brand)) out.push(`${label}: ${get(a.brand) ?? "default"} → ${get(b.brand) ?? "default"}`);
  const FILES: [string, (x: DesignSystemVersion["brand"]) => string | undefined][] = [
    ["Logo", (x) => x.logo_data], ["Logo on dark", (x) => x.logo_dark], ["App icon", (x) => x.app_icon],
    ["Heading font file", (x) => x.fonts?.heading?.data], ["Body font file", (x) => x.fonts?.body?.data],
  ];
  for (const [label, get] of FILES) if (get(a.brand) !== get(b.brand)) out.push(get(b.brand) ? `${label} ${get(a.brand) ? "replaced" : "added"}` : `${label} removed`);
  if ((a.brand.chart ?? []).join() !== (b.brand.chart ?? []).join()) out.push(b.brand.chart?.length ? "Chart colours changed" : "Chart colours: back to suggested");
  for (const kind of Object.keys(KIND_LABEL)) {
    const x = a.libraries.find((l) => l.kind === kind)?.library ?? "none";
    const y = b.libraries.find((l) => l.kind === kind)?.library ?? "none";
    if (x !== y) out.push(y === "none" ? `${KIND_LABEL[kind]}: ${libName(catalog, x)} removed` : x === "none" ? `${KIND_LABEL[kind]}: ${libName(catalog, y)} added` : `${KIND_LABEL[kind]}: ${libName(catalog, x)} → ${libName(catalog, y)}`);
  }
  const ids = (v: DesignSystemVersion) => new Map(v.components.map((c) => [c.id, c]));
  const ca = ids(a), cb = ids(b);
  const added = [...cb.values()].filter((c) => !ca.has(c.id)).map((c) => c.name);
  const removed = [...ca.values()].filter((c) => !cb.has(c.id)).map((c) => c.name);
  if (added.length) out.push(`Components added: ${list(added)}`);
  if (removed.length) out.push(`Components removed: ${list(removed)}`);
  const restyled = [...new Set([...Object.keys(a.styles ?? {}), ...Object.keys(b.styles ?? {})])].filter((k) => JSON.stringify(a.styles?.[k] ?? {}) !== JSON.stringify(b.styles?.[k] ?? {}));
  if (restyled.length) out.push(`Restyled: ${list(restyled)}`);
  const packs = (v: DesignSystemVersion) => new Set(v.domains.map((d) => d.pack));
  const pa = packs(a), pb = packs(b);
  for (const p of pb) if (!pa.has(p)) out.push(`Domain added: ${p}`);
  for (const p of pa) if (!pb.has(p)) out.push(`Domain removed: ${p}`);
  const maps = (v: DesignSystemVersion) => new Set((v.maps ?? []).map((m) => m.name));
  const ma = maps(a), mb = maps(b);
  const mAdded = [...mb].filter((m) => !ma.has(m)), mRemoved = [...ma].filter((m) => !mb.has(m));
  if (mAdded.length) out.push(`Maps added: ${list(mAdded)}`);
  if (mRemoved.length) out.push(`Maps removed: ${list(mRemoved)}`);
  const rules = (v: DesignSystemVersion) => new Set(v.rules.filter((r) => r.source === "company").map((r) => r.text));
  const ra = rules(a), rb = rules(b);
  const rAdded = [...rb].filter((r) => !ra.has(r)).length, rRemoved = [...ra].filter((r) => !rb.has(r)).length;
  if (rAdded || rRemoved) out.push(`Rules: ${rAdded} added, ${rRemoved} removed`);
  if (JSON.stringify(a.voice) !== JSON.stringify(b.voice)) out.push("Tone and words changed");
  return out;
}

/** The suggested "what changed" for publishing a design system's draft. */
export function draftChangelog(d: DesignSystem, catalog: LibraryEntry[]): string[] {
  const draft = d.versions.find((v) => v.state === "draft");
  if (!draft) return [];
  const current = d.versions.find((v) => v.version === d.current && v.state === "published");
  if (current) {
    const diff = changes(current, draft, catalog);
    return diff.length ? diff : ["No changes to the look or components; a new version for the record."];
  }
  const out = [d.agent_draft ? "First version, created by the agent from your brief" : "First version"];
  const base = d.agent_draft ?? draft;
  out.push(...summarize(base, catalog).map((l) => (d.agent_draft ? `From the agent: ${l}` : l)));
  if (d.agent_draft) {
    const mine = changes(d.agent_draft, draft, catalog);
    out.push(...(mine.length ? mine.map((l) => `Your change: ${l}`) : ["Your changes: none; you kept the agent's picks"]));
  }
  return out;
}
