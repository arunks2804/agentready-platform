/// <reference types="node" />
// The Design System agent chooses component options from skills/component-options.json. It must match the catalog the
// editor and preview use. To update it after changing the catalog: UPDATE_CATALOG=1 npx vitest run catalogSync
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { catalogForAgents } from "../prototype/componentCatalog";

const file = resolve(process.cwd(), "../../skills/component-options.json"); // tests run from apps/web

it("skills/component-options.json matches the component catalog", () => {
  const want = JSON.stringify(catalogForAgents(), null, 2) + "\n";
  if (process.env.UPDATE_CATALOG) writeFileSync(file, want);
  expect(readFileSync(file, "utf8")).toBe(want);
});
