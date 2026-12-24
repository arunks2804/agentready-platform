import { describe, expect, it } from "vitest";
import type { Adjustment, Product } from "../api/standards";
import { designSystems, products } from "../mock/standards";
import { checkProduct } from "../standards/productRules";
import { mergeAdjustments, resolveLook } from "../standards/resolve";

const systems = designSystems();
const ops = (): Product => products().find((p) => p.id === "ops-console")!;
const merchant = systems.find((d) => d.id === "nova-merchant")!;
const merchantV = merchant.versions.find((v) => v.state === "published")!;

describe("resolveLook", () => {
  it("keeps the main design system's brand and adds only the add-on's chosen families", () => {
    const p = { ...ops(), addons: [{ id: merchant.id, version: merchantV.version, families: ["core" as const] }] };
    const look = resolveLook(p, systems)!;
    const main = resolveLook(ops(), systems)!;
    expect(look.brand).toEqual(main.brand);
    expect(look.design_system.name).toBe(main.design_system.name);
    const added = look.components.filter((c) => c.source.kind === "addon");
    expect(added.every((c) => c.source.design_system === merchant.id)).toBe(true);
    // the main one wins: nothing the main design system already has comes from the add-on
    const mainIds = new Set(main.components.map((c) => c.id));
    expect(added.some((c) => mainIds.has(c.id))).toBe(false);
    expect(look.components.length).toBe(main.components.length + added.length);
  });

  it("applies only approved adjustments; the rest wait", () => {
    const adj = (approved: boolean): Adjustment => ({ component: "table", options: { density: "compact" }, why: "Ops reads many rows.", by: "sam", at: "", approved_by: approved ? "dee" : "" });
    const pending = resolveLook({ ...ops(), adjustments: [adj(false)] }, systems)!;
    expect(pending.pending).toHaveLength(1);
    expect(pending.style_sources.table?.kind).not.toBe("adjusted");
    const done = resolveLook({ ...ops(), adjustments: [adj(true)] }, systems)!;
    expect(done.styles.table?.density).toBe("compact");
    expect(done.style_sources.table?.kind).toBe("adjusted");
  });

  it("gives nothing for a product without a design system", () => {
    expect(resolveLook(products().find((p) => p.id === "loyalty")!, systems)).toBeNull();
  });
});

describe("checkProduct", () => {
  it("rejects an add-on from the main design system and an adjustment without a reason", () => {
    const p = ops();
    expect(checkProduct({ ...p, addons: [{ id: p.design_system!.id, version: p.design_system!.version, families: ["core"] }] }, systems)).toMatch(/different design system/);
    expect(checkProduct({ ...p, adjustments: [{ component: "table", options: { density: "compact" }, why: "", by: "", at: "" }] }, systems)).toMatch(/say why/);
    expect(checkProduct({ ...p, adjustments: [{ component: "table", options: { density: "huge" }, why: "Because ops", by: "", at: "" }] }, systems)).toMatch(/can't be/);
    expect(checkProduct(p, systems)).toBeNull();
  });
});

describe("mergeAdjustments", () => {
  const a: Adjustment = { component: "table", options: { density: "compact" }, why: "Ops reads many rows.", by: "sam", at: "t0", approved_by: "dee" };
  it("keeps the approval of an unchanged adjustment and drops it when someone else changes it", () => {
    expect(mergeAdjustments([a], [{ ...a, approved_by: "" }], "sam", false, "t1")[0].approved_by).toBe("dee");
    expect(mergeAdjustments([a], [{ ...a, options: { density: "spacious" } }], "sam", false, "t1")[0].approved_by ?? "").toBe("");
    expect(mergeAdjustments([a], [{ ...a, options: { density: "spacious" } }], "dee", true, "t1")[0].approved_by).toBe("dee");
  });
});
