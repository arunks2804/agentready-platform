/// <reference types="node" />
// Reference data shared with the backend, generated from the web app so there is one source:
// - skills/component-options.json: the component options the Design System agent may set.
// - services/platform-api/internal/standards/data/*.json: the library catalog, domain packs, component options,
//   new-design-system defaults, and the demo company the server seeds on first start.
// To update them after a change: UPDATE_CATALOG=1 npx vitest run catalogSync
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { DOMAIN_PACKS } from "../mock/domains";
import * as S from "../mock/standards";
import { catalogForAgents } from "../prototype/componentCatalog";
import { defaultVersion } from "../standards/platform";

const root = resolve(process.cwd(), "../.."); // tests run from apps/web
const data = (f: string) => resolve(root, "services/platform-api/internal/standards/data", f);
const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";

const files: [string, unknown][] = [
  [resolve(root, "skills/component-options.json"), catalogForAgents()],
  [data("component-options.json"), catalogForAgents()],
  [data("libraries.json"), S.catalog()],
  [data("domains.json"), DOMAIN_PACKS],
  [data("defaults.json"), defaultVersion()],
];

it.each(files)("%s matches the web app", (file, value) => {
  const want = json(value);
  if (process.env.UPDATE_CATALOG) writeFileSync(file, want);
  expect(readFileSync(file, "utf8")).toBe(want);
});

// The seed has dates relative to today, so it is written on update and only checked for its shape.
it("the server's seed has the demo company, design systems, tech profiles and products", () => {
  const file = data("seed.json");
  if (process.env.UPDATE_CATALOG)
    writeFileSync(file, json({ company: S.company(), design_systems: S.designSystems(), tech_profiles: S.techProfiles(), products: S.products() }));
  expect(existsSync(file)).toBe(true);
  const seed = JSON.parse(readFileSync(file, "utf8"));
  expect(seed.design_systems.map((d: { id: string }) => d.id)).toEqual(S.designSystems().map((d) => d.id));
  expect(seed.products.map((p: { id: string }) => p.id)).toEqual(S.products().map((p) => p.id));
});
