import { describe, expect, it } from "vitest";
import { askComponent } from "../pages/componentAsk";
import { COMPONENTS, componentCss, changedFromDefaults, withDefaults } from "../prototype/componentCatalog";

const S = withDefaults();
const changes = (r: ReturnType<typeof askComponent>) => r.changes.map((c) => `${c.label}: ${c.from} → ${c.to}`);

describe("component catalog", () => {
  it("covers every component the library shows, each with valid options", () => {
    expect(COMPONENTS.length).toBeGreaterThanOrEqual(29);
    const ids = new Set<string>();
    for (const c of COMPONENTS) {
      expect(ids.has(c.id), c.id).toBe(false);
      ids.add(c.id);
      expect(c.opts.length, c.id).toBeGreaterThan(0);
      for (const o of c.opts) {
        const vals = o.values.map(([v]) => v);
        expect(vals, `${c.id}.${o.key}`).toContain(o.default);
        for (const v of Object.keys(o.css)) expect(vals, `${c.id}.${o.key} css for ${v}`).toContain(v);
        // every value looks different from the default
        const look = (v: string) => JSON.stringify(o.css[v] ?? []);
        for (const v of vals) if (v !== o.default) expect(look(v), `${c.id}.${o.key}=${v}`).not.toBe(look(o.default));
      }
      for (const f of c.follows ?? []) expect(COMPONENTS.some((x) => x.id === f), f).toBe(true);
    }
  });

  it("keeps the foundation's look for the defaults, and uses only brand colours", () => {
    expect(componentCss(S)).not.toContain("9999px");
    const css = componentCss({ button: { colour: "dark", shape: "pill" }, table: { stripes: "on", header: "shaded" } });
    expect(css).toContain('[data-slot="button"]{border-radius:9999px}');
    expect(css).toContain('[data-slot="button"][data-variant="default"]{background:var(--ds-foreground)');
    expect(css).toContain("nth-child(even)");
    const all = componentCss(Object.fromEntries(COMPONENTS.map((c) => [c.id, Object.fromEntries(c.opts.map((o) => [o.key, o.values.at(-1)![0]]))])));
    expect([...all.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase()).filter((h) => h !== "#ffffff")).toEqual([]);
  });

  it("drops unknown components, options and values, and keeps only changes", () => {
    const s = withDefaults({ table: { density: "compact", nope: "x" }, ghost: { a: "b" }, badge: { shape: "triangle" } });
    expect(s.table.density).toBe("compact");
    expect(s.badge.shape).toBe("rounded");
    expect("ghost" in s).toBe(false);
    expect(changedFromDefaults(s)).toEqual({ table: { density: "compact" } });
  });
});

describe("Ask about this component", () => {
  it("turns a table request into changes, with from and to", () => {
    const r = askComponent("table", "Compact rows with striped background and a shaded header", S);
    expect(changes(r)).toEqual(["Rows: Normal → Compact", "Striped rows: Off → On", "Header: Plain → Shaded"]);
  });

  it("understands negation", () => {
    const r = askComponent("table", "remove the stripes and no borders", { ...S, table: { ...S.table, stripes: "on", borders: "all" } });
    expect(r.styles.table.stripes).toBe("off");
    expect(r.styles.table.borders).toBe("none");
  });

  it("only changes the component asked about", () => {
    const r = askComponent("button", "Make buttons pill-shaped and bold", S);
    expect(r.styles.button).toMatchObject({ shape: "pill", weight: "bold" });
    expect(r.styles.table).toBe(S.table);
  });

  it("picks brand colours by name", () => {
    expect(askComponent("switch", "green switches", S).styles.switch.colour).toBe("success");
    expect(askComponent("button", "make the main button dark", S).styles.button.colour).toBe("dark");
  });

  it("steps sizes with bigger and smaller", () => {
    expect(askComponent("dialog", "make it bigger", S).styles.dialog.width).toBe("wide");
    expect(askComponent("switch", "a bit smaller", S).styles.switch.size).toBe("small");
    expect(askComponent("switch", "Green switches, a bit larger", S).styles.switch).toEqual({ size: "large", colour: "success" });
    expect(askComponent("input", "Use filled fields, a bit taller", S).styles.input).toMatchObject({ style: "filled", size: "large" });
  });

  it("redirects requests about another component or other colours", () => {
    expect(askComponent("button", "make the table compact", S).outOfScope).toMatch(/table/);
    expect(askComponent("card", "make it purple", S).outOfScope).toMatch(/brand/);
    expect(askComponent("card", "make it feel more premium", S).unknown).toBe(true);
  });

  it("says when nothing would change", () => {
    const r = askComponent("table", "lines between rows", S);
    expect(r.changes).toEqual([]);
    expect(r.unknown).toBeUndefined();
  });

  it("cards: shadow only vs flat", () => {
    expect(askComponent("card", "soft shadow and no border", S).styles.card.edge).toBe("shadow");
    expect(askComponent("card", "flat, no shadow", S).styles.card.edge).toBe("border");
  });

  it("new components: toast position, breadcrumbs, steps", () => {
    expect(askComponent("toast", "dark toasts at the top in the middle", S).styles.toast).toEqual({ position: "top-center", style: "dark" });
    expect(askComponent("breadcrumbs", "use slashes", S).styles.breadcrumbs.separator).toBe("slash");
    expect(askComponent("stepper", "green when done, no lines", S).styles.stepper).toMatchObject({ done: "success", lines: "off" });
  });
});
