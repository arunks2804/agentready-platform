import { describe, expect, it } from "vitest";
import type { DSComponent, Product } from "../api/standards";
import { localGaps, localSpec } from "../mock/componentAgent";
import { DOMAIN_PACKS } from "../mock/domains";
import { packFor } from "../mock/brief";
import { COMPONENTS, isOptional } from "../prototype/componentCatalog";
import { customId, enabledOptional, fromCatalog, mapsForPreview, stageOf, withStage } from "../standards/components";

describe("component list", () => {
  it("has the optional families, and only added ones (not needed later) reach previews", () => {
    const optional = COMPONENTS.filter(isOptional).map((c) => c.id);
    for (const id of ["map", "heatmap", "route", "floorplan", "movement", "replay", "line_chart", "live_feed", "camera"]) expect(optional).toContain(id);
    const list = [fromCatalog("map", "approved"), fromCatalog("heatmap", "later"), fromCatalog("button", "built")];
    expect(enabledOptional(list)).toEqual(["map"]);
    expect(withStage(list[1], "built").status).toBe("implemented");
    expect(stageOf({ id: "x", name: "X", from: "custom", status: "proposed" })).toBe("proposed");
  });

  it("gives the team's own components unique ids", () => {
    const list: DSComponent[] = [{ id: "custom-utv-replay", name: "UTV replay", from: "custom", status: "proposed", custom: true }];
    expect(customId("UTV replay!", list)).toBe("custom-utv-replay-2");
    expect(customId("Shift roster", list)).toBe("custom-shift-roster");
  });

  it("drafts a spec with the states and accessibility a designer needs", () => {
    const s = localSpec({ name: "UTV replay", family: "maps", about: "Where each UTV drove today.", products: [] });
    expect(s.states.join(" ")).toMatch(/Empty/);
    expect(s.accessibility.join(" ")).toMatch(/colour/i);
  });

  it("finds map and live gaps from product descriptions, skipping what's there", () => {
    const products = [{ id: "ops", name: "Ops Console", description: "Live map of UTVs on the site with heatmaps and trajectories", kind: "existing" }] as Product[];
    const gaps = localGaps([fromCatalog("map", "built")], products).gaps.map((g) => g.component);
    expect(gaps).toContain("heatmap");
    expect(gaps).toContain("route");
    expect(gaps).not.toContain("map");
  });

  it("falls back to the offline maps", () => {
    expect(mapsForPreview(undefined).map((m) => m.id)).toEqual(["sample_site", "world", "sample_floor"]);
  });
});

describe("domain packs", () => {
  it("covers fleets, buildings, environment and industry", () => {
    const ids = DOMAIN_PACKS.map((p) => p.id);
    for (const id of ["fleet", "buildings", "environment", "industrial"]) expect(ids).toContain(id);
    expect(packFor("UTV fleet with geofence alerts")).toBe("fleet");
    expect(packFor("Floor plans with occupancy and people movement")).toBe("buildings");
  });
});
