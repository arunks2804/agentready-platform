// A design system's component list: which components it has, where each is in its life, and which products need it.
// The core UI is always in; optional families (charts, maps, media, content, navigation, input, booking, account, shopping, social, AI) and the team's own components
// are added when products need them, now or "needed later".
import type { ComponentStage, DSComponent, ItemStatus, MapSource } from "../api/standards";
import { BY_ID, COMPONENTS, FAMILIES, isOptional, type ComponentDef } from "../prototype/componentCatalog";

export const STAGES: { id: ComponentStage; label: string; hint: string }[] = [
  { id: "later", label: "Needed later", hint: "Products will need it; not planned yet. Not in prototypes." },
  { id: "planned", label: "Planned", hint: "Agreed to add; the design comes next." },
  { id: "proposed", label: "Spec drafted", hint: "The agent drafted how it works; the design lead reviews it." },
  { id: "approved", label: "Approved", hint: "Ready to use in prototypes; agents build it at the Build stage." },
  { id: "built", label: "Built", hint: "The code exists in the product repos." },
];
export const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.id, s.label])) as Record<ComponentStage, string>;

/** A component's stage; older entries only have a status. */
export const stageOf = (c: DSComponent): ComponentStage =>
  c.stage ?? (c.status === "implemented" ? "built" : c.status === "guidance" ? "approved" : "proposed");
/** Keeps the older status in step with the stage, so everything that reads it still works. */
export const statusFor = (s: ComponentStage): ItemStatus => (s === "built" ? "implemented" : s === "approved" ? "guidance" : "proposed");
export const withStage = (c: DSComponent, s: ComponentStage): DSComponent => ({ ...c, stage: s, status: statusFor(s) });

export const familyOf = (def: ComponentDef) => FAMILIES.find((f) => f.groups.includes(def.group))?.id ?? "core";

/** A catalog component as a list entry. */
export function fromCatalog(id: string, stage: ComponentStage, products: string[] = []): DSComponent {
  const def = BY_ID[id];
  return { id, name: def.title, from: "shadcn", family: familyOf(def), stage, status: statusFor(stage), products, about: def.about };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "component";
/** A new id for the team's own component, unique in the list. */
export function customId(name: string, list: DSComponent[]) {
  const base = `custom-${slug(name)}`;
  let id = base;
  for (let i = 2; list.some((c) => c.id === id); i++) id = `${base}-${i}`;
  return id;
}

/** Optional catalog components that show in previews and prototypes: added, and not only "needed later". */
export const enabledOptional = (list: DSComponent[]) =>
  list.filter((c) => !c.custom && BY_ID[c.id] && isOptional(BY_ID[c.id]) && stageOf(c) !== "later").map((c) => c.id);

/** The team's own components, for the preview's "Your components" page. */
/** The Maps tab shows only once the design system has a map component, added now or needed later. */
export const usesMaps = (list: DSComponent[]) =>
  list.some((c) => c.family === "maps" || (BY_ID[c.id] ? familyOf(BY_ID[c.id]) === "maps" : false));

export const customForGallery = (list: DSComponent[]) =>
  list.filter((c) => c.custom).map((c) => ({ id: c.id, name: c.name, about: c.about ?? "", stage: stageOf(c), spec: c.spec ?? null }));

export const optionalCatalog = () => COMPONENTS.filter(isOptional);

/** What a new design system draws maps and floor plans on, until the team adds its own. */
export const defaultMaps = (): MapSource[] => [
  { id: "sample_site", name: "Sample site (offline)", kind: "builtin", use: "map", builtin: "sample_site", status: "guidance" },
  { id: "world", name: "World (offline, Natural Earth)", kind: "builtin", use: "map", builtin: "world", status: "guidance" },
  { id: "sample_floor", name: "Sample floor (offline)", kind: "builtin", use: "floor", builtin: "sample_floor", status: "guidance" },
];

/** Map sources as the preview reads them: the first of each use is the default. */
export const mapsForPreview = (maps: MapSource[] | undefined) => (maps?.length ? maps : defaultMaps());
