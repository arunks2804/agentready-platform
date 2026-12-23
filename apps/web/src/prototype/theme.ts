// Turns a company's brand tokens into the CSS variables a foundation reads (shadcn/ui's names), and
// makes them accessible: text on the brand colour and brand-coloured text both meet WCAG AA (4.5:1).
import type { ComponentStyles, BrandTokens } from "../api/standards";

export const FONTS: Record<string, { label: string; stack: string }> = {
  system: { label: "System sans", stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, system-ui, sans-serif` },
  humanist: { label: "Humanist sans", stack: `"Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", sans-serif` },
  geometric: { label: "Geometric sans", stack: `Futura, "Century Gothic", "Avenir Next", sans-serif` },
  serif: { label: "Serif", stack: `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif` },
  rounded: { label: "Rounded", stack: `ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif` },
  mono: { label: "Mono", stack: `ui-monospace, "SF Mono", Menlo, monospace` },
};
const NEUTRALS = {
  slate: { fg: "#0f172a", muted: "#f1f5f9", mutedFg: "#64748b", border: "#e2e8f0", sidebar: "#f8fafc" },
  stone: { fg: "#1c1917", muted: "#f5f5f4", mutedFg: "#78716c", border: "#e7e5e4", sidebar: "#fafaf9" },
  zinc: { fg: "#18181b", muted: "#f4f4f5", mutedFg: "#71717a", border: "#e4e4e7", sidebar: "#fafafa" },
};
const RADIUS = { square: "0.25rem", soft: "0.5rem", round: "0.875rem" };
const SPACING = { compact: "0.225rem", comfortable: "0.25rem", spacious: "0.28rem" };

// ---------- colour maths (sRGB, WCAG 2.2 relative luminance) ----------
const HEX = /^#([0-9a-f]{6})$/i;
export const isHex = (s: string) => HEX.test(s);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a: string, b: string, t: number) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
/** Darkens `hex` towards black until it reads as text on `bg` at 4.5:1. */
const darkenFor = (hex: string, bg: string) => {
  let c = hex;
  for (let t = 0.04; contrast(c, bg) < 4.5 && t <= 1; t += 0.04) c = mix(hex, "#000000", t);
  return c;
};

export interface Theme {
  css: string; // Tailwind v4 CSS for the sandbox (`<style type="text/tailwindcss">`)
  vars: Record<string, string>; // the resolved values, for previews and docs
  notes: string[]; // accessibility adjustments, in plain words
}

export function brandTheme(b: BrandTokens): Theme {
  const notes: string[] = [];
  const primary = isHex(b.primary) ? b.primary : "#4f46e5";
  const n = NEUTRALS[b.neutral] ?? NEUTRALS.slate;
  const onPrimary = contrast(primary, "#ffffff") >= contrast(primary, n.fg) ? "#ffffff" : n.fg;
  if (contrast(primary, onPrimary) < 4.5) notes.push("Button text on your brand colour is below 4.5:1; consider a deeper shade for buttons.");
  const link = contrast(primary, "#ffffff") >= 4.5 ? primary : darkenFor(primary, "#ffffff");
  if (link !== primary) notes.push(`Your brand colour is too light for text on white, so links and active items use a deeper shade (${link}).`);
  const accent = b.accent && isHex(b.accent) ? b.accent : primary;
  const vars: Record<string, string> = {
    background: "#ffffff",
    foreground: n.fg,
    card: "#ffffff",
    "card-foreground": n.fg,
    popover: "#ffffff",
    "popover-foreground": n.fg,
    primary,
    "primary-foreground": onPrimary,
    link,
    secondary: n.muted,
    "secondary-foreground": n.fg,
    muted: n.muted,
    "muted-foreground": n.mutedFg,
    accent: mix(accent, "#ffffff", 0.9),
    "accent-foreground": darkenFor(accent, mix(accent, "#ffffff", 0.9)),
    destructive: "#c81e3a",
    "destructive-soft": "#fdecef",
    success: "#157347",
    "success-soft": "#e6f4ec",
    warning: "#8a5300",
    "warning-soft": "#fdf1dc",
    border: n.border,
    input: n.border,
    ring: primary,
    sidebar: n.sidebar,
    radius: RADIUS[b.radius] ?? RADIUS.soft,
    spacing: SPACING[b.density] ?? SPACING.comfortable,
    "font-heading": (FONTS[b.font_heading] ?? FONTS.system).stack,
    "font-body": (FONTS[b.font_body] ?? FONTS.system).stack,
  };
  const colours = Object.keys(vars).filter((k) => !["radius", "spacing", "font-heading", "font-body"].includes(k));
  const css = `@import "tailwindcss";
:root {
${Object.entries(vars)
  .map(([k, v]) => `  --ds-${k}: ${v};`)
  .join("\n")}
}
@theme inline {
${colours.map((k) => `  --color-${k}: var(--ds-${k});`).join("\n")}
  --radius-sm: calc(var(--ds-radius) - 4px);
  --radius-md: calc(var(--ds-radius) - 2px);
  --radius-lg: var(--ds-radius);
  --radius-xl: calc(var(--ds-radius) + 4px);
  --spacing: var(--ds-spacing);
  --font-heading: var(--ds-font-heading);
  --font-body: var(--ds-font-body);
}
@layer base {
  * { border-color: var(--ds-border); }
  html { font-family: var(--ds-font-body); -webkit-font-smoothing: antialiased; }
  h1, h2, h3, h4 { font-family: var(--ds-font-heading); }
  :focus-visible { outline-color: var(--ds-ring); }
}`;
  return { css, vars, notes };
}

// ---------- Component styles ----------
export const DEFAULT_STYLES: ComponentStyles = {
  button: { shape: "rounded", weight: "medium", size: "default" },
  input: { style: "outlined", size: "default" },
  table: { density: "normal", stripes: false, borders: "rows", header: "plain" },
  badge: { shape: "rounded", case: "normal" },
  card: { style: "both", padding: "normal" },
};

/** Merge saved styles over the defaults, so older design systems without a setting still render. */
export const withDefaults = (s?: Partial<ComponentStyles>): ComponentStyles => ({
  button: { ...DEFAULT_STYLES.button, ...s?.button },
  input: { ...DEFAULT_STYLES.input, ...s?.input },
  table: { ...DEFAULT_STYLES.table, ...s?.table },
  badge: { ...DEFAULT_STYLES.badge, ...s?.badge },
  card: { ...DEFAULT_STYLES.card, ...s?.card },
});

/**
 * Plain CSS on the foundation's data-slot markers. It sits outside Tailwind's layers, so it wins over utility classes;
 * the brand theme still supplies every colour, so a brand change carries through.
 */
export function componentCss(input?: Partial<ComponentStyles>): string {
  const s = withDefaults(input);
  const out: string[] = [];
  const r = (sel: string, body: string) => out.push(`${sel}{${body}}`);
  const { button: b, input: i, table: t, badge: g, card: c } = s;
  if (b.shape === "pill") r('[data-slot="button"]', "border-radius:9999px");
  if (b.shape === "square") r('[data-slot="button"]', "border-radius:calc(var(--radius) * .35)");
  if (b.weight === "bold") r('[data-slot="button"]', "font-weight:650");
  if (b.size === "compact") r('[data-slot="button"]:not([class*="size-9"])', "height:2rem;padding-inline:.75rem");
  if (b.size === "large") r('[data-slot="button"]:not([class*="size-9"])', "height:2.75rem;padding-inline:1.5rem;font-size:.9375rem");
  const field = '[data-slot="input"],[data-slot="textarea"],[data-slot="select-trigger"]';
  if (i.style === "filled") r(field, "background:var(--ds-muted);border-color:transparent");
  if (i.style === "underlined") r(field, "border-width:0 0 1px 0;border-radius:0;box-shadow:none;padding-inline:0;background:transparent");
  if (i.size === "compact") r('[data-slot="input"],[data-slot="select-trigger"]', "height:2rem");
  if (i.size === "large") r('[data-slot="input"],[data-slot="select-trigger"]', "height:2.75rem;font-size:.9375rem");
  const pad = { compact: ".3rem .5rem", normal: ".5rem .5rem", spacious: ".85rem .75rem" }[t.density];
  r('[data-slot="table-cell"]', `padding:${pad}`);
  if (t.density !== "normal") r('[data-slot="table-head"]', `height:auto;padding:${pad}`);
  if (t.stripes) r('[data-slot="table-body"] [data-slot="table-row"]:nth-child(even)', "background:color-mix(in oklab,var(--ds-muted) 70%,transparent)");
  if (t.borders === "none") r('[data-slot="table-row"]', "border-bottom-width:0");
  if (t.borders === "all") {
    r('[data-slot="table"]', "border:1px solid var(--ds-border)");
    r('[data-slot="table-cell"],[data-slot="table-head"]', "border:1px solid var(--ds-border)");
  }
  if (t.header === "shaded") r('[data-slot="table-header"]', "background:var(--ds-muted)");
  if (t.header === "bold") r('[data-slot="table-head"]', "color:var(--ds-foreground);font-weight:650");
  if (g.shape === "pill") r('[data-slot="badge"]', "border-radius:9999px;padding-inline:.6rem");
  if (g.case === "upper") r('[data-slot="badge"]', "text-transform:uppercase;letter-spacing:.04em;font-size:.6875rem");
  if (c.style === "border") r('[data-slot="card"]', "box-shadow:none");
  if (c.style === "shadow") r('[data-slot="card"]', "border-color:transparent;box-shadow:0 1px 3px rgb(0 0 0 / .08),0 6px 16px -4px rgb(0 0 0 / .1)");
  if (c.padding !== "normal") {
    const v = c.padding === "compact" ? "1rem" : "2rem";
    r('[data-slot="card"]', `padding-block:${v}`);
    r('[data-slot="card"] > div', `padding-inline:${v}`);
  }
  return out.join("\n");
}
