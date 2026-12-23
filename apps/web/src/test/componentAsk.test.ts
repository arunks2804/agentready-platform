import { describe, expect, it } from "vitest";
import { askComponent } from "../pages/componentAsk";
import { componentCss, DEFAULT_STYLES } from "../prototype/theme";

const S = DEFAULT_STYLES;

describe("Ask about this component", () => {
  it("turns a table request into changes, with from and to", () => {
    const r = askComponent("table", "Compact rows with striped background and a shaded header", S);
    expect(r.styles.table).toEqual({ density: "compact", stripes: true, borders: "rows", header: "shaded" });
    expect(r.changes.map((c) => `${c.label}: ${c.from} → ${c.to}`)).toEqual(["Density: Normal → Compact", "Striped rows: Off → On", "Header: Plain → Shaded"]);
  });

  it("understands negation", () => {
    const striped = { ...S, table: { ...S.table, stripes: true, borders: "all" as const } };
    const r = askComponent("table", "remove the stripes and no borders", striped);
    expect(r.styles.table.stripes).toBe(false);
    expect(r.styles.table.borders).toBe("none");
  });

  it("only changes the component asked about", () => {
    const r = askComponent("button", "Make buttons pill-shaped and bold", S);
    expect(r.styles.button).toEqual({ shape: "pill", weight: "bold", size: "default" });
    expect(r.styles.table).toBe(S.table);
  });

  it("redirects requests about another component or colours", () => {
    expect(askComponent("button", "make the table compact", S).outOfScope).toMatch(/table/);
    expect(askComponent("card", "make it orange", S).outOfScope).toMatch(/Brand tab/);
    expect(askComponent("card", "make it feel more premium", S).unknown).toBe(true);
  });

  it("says when nothing would change", () => {
    const r = askComponent("table", "normal borders between rows", S);
    expect(r.changes).toEqual([]);
    expect(r.unknown).toBeUndefined();
  });

  it("cards: shadow only vs flat", () => {
    expect(askComponent("card", "soft shadow and no border", S).styles.card.style).toBe("shadow");
    expect(askComponent("card", "flat, no shadow", S).styles.card.style).toBe("border");
  });
});

describe("component styles CSS", () => {
  it("is empty-ish for defaults and targets the foundation's markers", () => {
    expect(componentCss(S)).not.toMatch(/border-radius:9999px/);
    const css = componentCss({ ...S, button: { ...S.button, shape: "pill" }, table: { ...S.table, stripes: true, header: "shaded" } });
    expect(css).toMatch(/\[data-slot="button"\]\{border-radius:9999px\}/);
    expect(css).toMatch(/nth-child\(even\)/);
    expect(css).toMatch(/\[data-slot="table-header"\]\{background:var\(--ds-muted\)\}/);
  });

  it("fills in settings older design systems don't have", () => {
    expect(() => componentCss({ table: { density: "compact" } } as never)).not.toThrow();
  });
});
