import { describe, expect, it } from "vitest";
import type { BrandTokens } from "../api/standards";
import { alike, alikeForCvd, brandTheme, contrast } from "../prototype/theme";
import { changes } from "../standards/changelog";

const base: BrandTokens = { primary: "#8a4f7d", neutral: "stone", font_heading: "humanist", font_body: "humanist", radius: "round", density: "comfortable", logo_text: "B" };

describe("brand colours", () => {
  it("suggests every colour and finds nothing wrong with a plum brand", () => {
    const t = brandTheme(base);
    expect(t.vars.success).toBe("#157347");
    expect(t.vars.destructive).toBe("#c81e3a");
    expect(t.checks.filter((c) => c.level === "warn")).toEqual([]);
  });

  it("moves Success off green when the brand is green, and says so", () => {
    const t = brandTheme({ ...base, primary: "#18633c" });
    expect(t.vars.success).not.toBe("#157347");
    expect(alike(t.vars.success, "#18633c")).toBeGreaterThan(0.1);
    expect(t.checks.some((c) => c.level === "info" && c.text.startsWith("Success uses"))).toBe(true);
  });

  it("lets any colour be set, and warns instead of blocking", () => {
    const t = brandTheme({ ...base, primary: "#18633c", colours: { success: "#1a6b40", background: "#fafafa", foreground: "#bbbbbb", destructive: "#2563eb" } });
    expect(t.vars.success).toBe("#1a6b40");
    expect(t.vars.background).toBe("#fafafa");
    expect(t.vars.card).toBe("#fafafa");
    const text = t.checks.map((c) => c.text).join("\n");
    expect(text).toMatch(/Brand colour and Success look alike/);
    expect(text).toMatch(/Text on the background is .* below 4\.5:1/);
    expect(text).toMatch(/Destructive isn't red/);
  });

  it("ignores colours that aren't hex", () => {
    const t = brandTheme({ ...base, colours: { border: "grey" } });
    expect(t.vars.border).toBe(t.suggested.border);
  });

  it("lists colour changes in the changelog", () => {
    const v = { brand: base, libraries: [], components: [], rules: [], domains: [], maps: [], styles: {}, voice: { tone: [], use: [] } } as never;
    const w = { brand: { ...base, colours: { success: "#0e7490" } }, libraries: [], components: [], rules: [], domains: [], maps: [], styles: {}, voice: { tone: [], use: [] } } as never;
    expect(changes(v, w, [])).toContain("Success colour: suggested → #0e7490");
  });

  it("adds Info, kept apart from the brand and Success", () => {
    const t = brandTheme(base);
    expect(t.vars.info).toBe("#1d4ed8");
    const blue = brandTheme({ ...base, primary: "#1d4ed8" });
    expect(alike(blue.vars.info, "#1d4ed8")).toBeGreaterThan(0.1);
  });

  it("suggests 6 chart colours that colour-blind readers can tell apart, brand first", () => {
    for (const primary of ["#8a4f7d", "#18633c", "#2563eb", "#c2410c"]) {
      const t = brandTheme({ ...base, primary });
      expect(t.chart.colours).toHaveLength(6);
      expect(t.chart.colours[0]).toBe(primary);
      for (let i = 0; i < 5; i++) expect(alikeForCvd(t.chart.colours[i], t.chart.colours[i + 1])).toBeGreaterThanOrEqual(0.06);
      expect(t.chart.checks.filter((c) => c.level === "warn")).toEqual([]);
    }
  });

  it("lets chart colours be set and warns when two look alike", () => {
    const t = brandTheme({ ...base, chart: ["", "#8a4f7d"] });
    expect(t.chart.colours[1]).toBe("#8a4f7d");
    expect(t.chart.colours[0]).toBe("#8a4f7d");
    expect(t.chart.checks.some((c) => c.text.startsWith("Chart colours 1 and 2 look alike"))).toBe(true);
  });

  it("works out dark mode colours that read on a dark background", () => {
    const t = brandTheme(base);
    const d = t.dark.vars;
    expect(contrast(d.foreground, d.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(d.primary, d.background)).toBeGreaterThanOrEqual(3);
    for (const k of ["success", "warning", "destructive", "info"]) expect(contrast(d[k], d.background)).toBeGreaterThanOrEqual(4.5);
    expect(t.dark.checks.filter((c) => c.level === "warn")).toEqual([]);
    expect(t.css).toContain(":root.dark {");
  });

  it("lets dark mode colours be set, and warns about a light dark-mode background", () => {
    const t = brandTheme({ ...base, dark: { background: "#f0f0f0", primary: "#c084fc" } });
    expect(t.dark.vars.primary).toBe("#c084fc");
    expect(t.dark.checks.some((c) => c.text.includes("isn't dark"))).toBe(true);
  });
});
