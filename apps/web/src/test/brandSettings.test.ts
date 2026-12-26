import { describe, expect, it } from "vitest";
import type { BrandTokens } from "../api/standards";
import { brandCss, brandTheme, contrast, isFontData, isImageData } from "../prototype/theme";
import { changes } from "../standards/changelog";
import { brandFromBrief } from "../mock/brief";

const base: BrandTokens = { primary: "#8a4f7d", neutral: "stone", font_heading: "humanist", font_body: "humanist", radius: "round", density: "comfortable", logo_text: "B" };
const png = "data:image/png;base64,iVBORw0KGgo=";
const woff = "data:font/woff2;base64,d09GMgABAAA=";

describe("brand settings beyond colour", () => {
  it("adds only the reduce-motion and touch-size rules when nothing is set", () => {
    const css = brandCss(base);
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain("pointer: coarse");
    expect(css).not.toContain("@font-face");
    expect(css).not.toContain("brand-mark");
  });

  it("turns each setting into CSS", () => {
    const css = brandCss({
      ...base, shadow: "flat", motion: "none", text_size: "large", tap: "large", border: "regular",
      focus: { colour: "high", width: "thick" }, icons: { style: "filled", weight: "bold" },
      logo_data: png, logo_dark: png, fonts: { licensed: true, heading: { name: "Nova.woff2", data: woff } },
    });
    expect(css).toContain(".shadow-sm,.shadow{box-shadow:none!important}");
    expect(css).toContain("animation-duration:.01ms");
    expect(css).toContain("html{font-size:18px}");
    expect(css).toContain("min-height:48px");
    expect(css).toContain("border-width:1.5px");
    expect(css).toContain("outline:3px solid var(--ds-foreground)");
    expect(css).toContain("stroke-width:2.5");
    expect(css).toContain("fill-opacity:.2");
    expect(css).toContain('@font-face{font-family:"DS Heading"');
    expect(css).toContain(":root.dark [data-slot=brand-mark]");
    expect(brandTheme({ ...base, fonts: { licensed: true, heading: { name: "x", data: woff } } }).vars["font-heading"]).toMatch(/^"DS Heading", /);
  });

  it("ignores files that aren't real images or fonts, so nothing odd reaches the CSS", () => {
    expect(isImageData("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
    expect(isImageData(`${png});}body{display:none`)).toBe(false);
    expect(isFontData(png)).toBe(false);
    const css = brandCss({ ...base, logo_data: "javascript:alert(1)", fonts: { licensed: true, body: { name: "x", data: png } } });
    expect(css).not.toContain("javascript");
    expect(css).not.toContain("@font-face");
  });

  it("aims the colour checks at AAA when asked", () => {
    const aa = brandTheme({ ...base, primary: "#c06fae" });
    const aaa = brandTheme({ ...base, primary: "#c06fae", contrast: "AAA" });
    expect(contrast(aaa.vars.link, aaa.vars.background)).toBeGreaterThanOrEqual(7);
    expect(aaa.checks.some((c) => c.text.includes("AAA"))).toBe(aaa.checks.some((c) => c.level === "warn"));
    expect(aa.checks.every((c) => !c.text.includes("AAA"))).toBe(true);
  });

  it("lists setting and file changes in the changelog", () => {
    const v = (brand: BrandTokens) => ({ brand, tone: [], words: [], rules: [], libraries: [], components: [], domains: [], maps: [], styles: {} }) as never;
    const out = changes(v(base), v({ ...base, motion: "none", contrast: "AAA", logo_data: png, imagery: { kind: "photos" } }), []);
    expect(out).toEqual(expect.arrayContaining(["Motion: default → none", "Contrast target: default → AAA", "Logo added", "Pictures: default → photos"]));
  });

  it("suggests AAA, large text and large taps when the brief is for older readers", () => {
    const out = brandFromBrief({ choices: {} }, { who: "Women 50+ in menopause", must: "", feel: "calm", apps: "", avoid: "" } as never, base);
    expect(out).toMatchObject({ contrast: "AAA", text_size: "large", tap: "large", motion: "subtle" });
  });
});

describe("the agent chooses every brand setting", () => {
  const REASONS = ["primary", "neutral", "fonts", "radius", "density", "shadow", "motion", "text_size", "contrast", "tap", "border", "icons", "focus", "imagery"];

  it("fills every setting with a reason in demo mode", async () => {
    const { agentBrand } = await import("../mock/brief");
    const b = agentBrand(undefined, { who: "Women 50+ in menopause", feel: "Gentle, warm", apps: "Phone app", must: "", avoid: "", scope: "system" }, base, { contrast: "AAA", text_size: "large" });
    for (const k of ["shadow", "motion", "text_size", "contrast", "tap", "border", "icons", "focus", "imagery"] as const) expect(b[k]).toBeTruthy();
    expect(Object.keys(b.why ?? {}).sort()).toEqual([...REASONS].sort());
    expect(b.why?.contrast).toMatch(/older readers/);
    expect(b).toMatchObject({ tap: "large", focus: { colour: "high", width: "thick" }, imagery: { kind: "illustrations" } });
  });

  it("drops a reason when someone changes that setting, and keeps the rest", async () => {
    const { withoutStaleReasons } = await import("../standards/brandReasons");
    const b = { ...base, motion: "subtle" as const, why: { motion: "Gentle.", contrast: "AA is enough." } };
    expect(withoutStaleReasons(b, { motion: "subtle" }).why).toEqual(b.why);
    expect(withoutStaleReasons(b, { motion: "none" }).why).toEqual({ contrast: "AA is enough." });
    expect(withoutStaleReasons(b, { font_body: "serif" }).why).toEqual(b.why);
  });

  it("lists what only people can add", async () => {
    const { missingBrandItems } = await import("../standards/brandReasons");
    expect(missingBrandItems({ ...base, imagery: { kind: "photos" } })).toEqual(["Logo", "Logo on dark", "App icon", "Your own font files (optional)", "Imagery style notes"]);
    expect(missingBrandItems({ ...base, logo_data: png, logo_dark: png, app_icon: png, fonts: { licensed: true, body: { name: "x", data: woff } }, imagery: { kind: "none" } })).toEqual([]);
  });
});
