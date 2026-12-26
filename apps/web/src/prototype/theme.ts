// Turns a company's brand tokens into the CSS variables a foundation reads (shadcn/ui's names), and
// makes them accessible: text on the brand colour and brand-coloured text both meet WCAG AA (4.5:1).
import type { BrandTokens } from "../api/standards";

export const FONTS: Record<string, { label: string; stack: string }> = {
  system: { label: "System sans", stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, system-ui, sans-serif` },
  humanist: { label: "Humanist sans", stack: `"Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", sans-serif` },
  geometric: { label: "Geometric sans", stack: `Futura, "Century Gothic", "Avenir Next", sans-serif` },
  serif: { label: "Serif", stack: `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif` },
  rounded: { label: "Rounded", stack: `ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif` },
  mono: { label: "Mono", stack: `ui-monospace, "SF Mono", Menlo, monospace` },
};
type Neutral = { bg: string; fg: string; muted: string; mutedFg: string; border: string; sidebar: string };
const NEUTRALS: Record<string, Neutral> = {
  slate: { bg: "#ffffff", fg: "#0f172a", muted: "#f1f5f9", mutedFg: "#64748b", border: "#e2e8f0", sidebar: "#f8fafc" },
  stone: { bg: "#ffffff", fg: "#1c1917", muted: "#f5f5f4", mutedFg: "#78716c", border: "#e7e5e4", sidebar: "#fafaf9" },
  zinc: { bg: "#ffffff", fg: "#18181b", muted: "#f4f4f5", mutedFg: "#71717a", border: "#e4e4e7", sidebar: "#fafafa" },
};
const DARK_NEUTRALS: Record<string, Neutral> = {
  slate: { bg: "#0f172a", fg: "#f1f5f9", muted: "#1e293b", mutedFg: "#94a3b8", border: "#334155", sidebar: "#131c31" },
  stone: { bg: "#1c1917", fg: "#f5f5f4", muted: "#292524", mutedFg: "#a8a29e", border: "#44403c", sidebar: "#221e1c" },
  zinc: { bg: "#18181b", fg: "#fafafa", muted: "#27272a", mutedFg: "#a1a1aa", border: "#3f3f46", sidebar: "#1d1d20" },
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
/** Darkens (or, on a dark background, lightens) `hex` until it reaches `ratio` against `bg`. */
const darkenFor = (hex: string, bg: string, ratio = 4.5) => {
  const to = lum(bg) < 0.2 ? "#ffffff" : "#000000";
  let c = hex;
  for (let t = 0.04; contrast(c, bg) < ratio && t <= 1; t += 0.04) c = mix(hex, to, t);
  return c;
};

// ---------- how alike two colours look (OKLab distance; about 0.1 or less reads as "the same colour") ----------
const lin = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const oklab = (hex: string) => {
  const [r, g, b] = rgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const dist = (x: number[], y: number[]) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
export const alike = (a: string, b: string) => dist(oklab(a), oklab(b));
// Colour-blind views (Machado 2009, full strength), applied in linear RGB.
const CVD: Record<"protan" | "deutan" | "tritan", number[][]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const unlin = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055);
const seenAs = (hex: string, m: number[][]) => {
  const v = rgb(hex).map(lin);
  return toHex(m.map((row) => unlin(row[0] * v[0] + row[1] * v[1] + row[2] * v[2])));
};
/** The smallest difference between two colours across colour-blind views. */
export const alikeForCvd = (a: string, b: string) => Math.min(...Object.values(CVD).map((m) => alike(seenAs(a, m), seenAs(b, m))));
/** Hue in degrees (OKLCh), or null for greys. */
const hue = (hex: string) => {
  const [, a, b] = oklab(hex);
  return Math.hypot(a, b) < 0.04 ? null : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
};
const SAME = 0.1;

/** The colours a design system can set. Each is optional: left out, it's suggested from the brand colour and greys. */
export const COLOUR_SLOTS = [
  { key: "accent", label: "Accent", use: "Hover, selected" },
  { key: "background", label: "Background", use: "Page and cards" },
  { key: "foreground", label: "Text", use: "Body text" },
  { key: "muted", label: "Muted", use: "Quiet surfaces" },
  { key: "border", label: "Border", use: "Lines, inputs" },
  { key: "success", label: "Success", use: "Done, healthy" },
  { key: "warning", label: "Warning", use: "Needs a look" },
  { key: "destructive", label: "Destructive", use: "Errors, delete" },
  { key: "info", label: "Info", use: "Tips, syncing" },
] as const;
export type ColourKey = (typeof COLOUR_SLOTS)[number]["key"];
/** In dark mode the brand colour itself can be set too (a lighter shade usually reads better). */
export const DARK_SLOTS = [{ key: "primary", label: "Brand", use: "Main actions" }, ...COLOUR_SLOTS] as const;
export type DarkKey = (typeof DARK_SLOTS)[number]["key"];
export const CHART_COUNT = 6;
type Status = "success" | "warning" | "destructive" | "info";
const STATUS: Status[] = ["success", "warning", "destructive", "info"];

// Suggested status colours, best first; the first that doesn't look like the brand colour is used.
const STATUS_PICKS: Record<Status, { hex: string; name: string }[]> = {
  success: [{ hex: "#157347", name: "green" }, { hex: "#0e7490", name: "teal blue" }, { hex: "#1d4ed8", name: "blue" }],
  warning: [{ hex: "#8a5300", name: "amber" }, { hex: "#9a3412", name: "burnt orange" }, { hex: "#854d0e", name: "dark gold" }],
  destructive: [{ hex: "#c81e3a", name: "red" }, { hex: "#9f1239", name: "deep rose" }, { hex: "#b45309", name: "rust" }],
  info: [{ hex: "#1d4ed8", name: "blue" }, { hex: "#0e7490", name: "teal blue" }, { hex: "#4338ca", name: "indigo" }],
};
const pickStatus = (k: Status, avoid: string[]) => {
  const gap = (hex: string) => Math.min(...avoid.map((a) => alike(hex, a)));
  return STATUS_PICKS[k].find((c) => gap(c.hex) >= SAME * 1.4) ?? [...STATUS_PICKS[k]].sort((x, y) => gap(y.hex) - gap(x.hex))[0];
};
// Chart colours after the brand colour: well apart for colour-blind readers (based on Okabe and Ito), deep enough for white.
const CHART_PICKS = ["#c2570c", "#1f6fb2", "#0f7f63", "#b8508f", "#8a6d00", "#6d4fc2", "#0e7c86", "#4b5563", "#9c4a1a"];

export interface ColourCheck {
  level: "warn" | "info";
  text: string;
}
export interface ModeColours {
  vars: Record<string, string>; // colour variables only
  checks: ColourCheck[];
  suggested: Partial<Record<DarkKey, string>>;
}
export interface Theme {
  plainCss: string; // plain CSS after the Tailwind theme: logo, font files, shadows, motion, sizes, focus, borders, icons
  css: string; // Tailwind v4 CSS for the sandbox (`<style type="text/tailwindcss">`); `.dark` on <html> switches to dark
  vars: Record<string, string>; // the resolved light values, for previews and docs
  notes: string[]; // accessibility adjustments, in plain words
  checks: ColourCheck[]; // light mode: things worth a second look; nothing is blocked
  suggested: Partial<Record<ColourKey, string>>; // what each colour would be if left to the brand
  chart: { colours: string[]; suggested: string[]; checks: ColourCheck[] };
  dark: ModeColours;
}

/** Lightens a status colour until its text reads (4.5:1) on its own badge over a dark background. */
const liftOnBadge = (hex: string, bg: string, ratio = 4.5) => {
  let c = hex;
  for (let t = 0.04; contrast(c, mix(c, bg, 0.8)) < ratio && t <= 1; t += 0.04) c = mix(hex, "#ffffff", t);
  return c;
};
const textOn = (bg: string, dark: string) => (contrast(bg, "#ffffff") >= contrast(bg, dark) ? "#ffffff" : dark);
const LABEL: Record<string, string> = Object.fromEntries(DARK_SLOTS.map((s) => [s.key, s.label]));
const MEANS: Record<Status, string> = { success: "\u201cdone\u201d", warning: "a warning", destructive: "\u201cdelete\u201d", info: "a note" };

/** Resolves one mode's colours (what was set, else suggested), and checks them. */
function resolveMode(mode: "light" | "dark", b: BrandTokens, set: Partial<Record<DarkKey, string>>, notes: string[]): ModeColours & { c: Record<DarkKey, string> } {
  const checks: ColourCheck[] = [];
  const T = b.contrast === "AAA" ? 7 : 4.5; // text contrast target
  const level = b.contrast === "AAA" ? "AAA" : "AA";
  const own = (k: DarkKey) => (set[k] && isHex(set[k]!) ? set[k]!.toLowerCase() : undefined);
  const dark = mode === "dark";
  const n = (dark ? DARK_NEUTRALS : NEUTRALS)[b.neutral] ?? (dark ? DARK_NEUTRALS : NEUTRALS).slate;
  const bg = own("background") ?? n.bg;
  const brand = isHex(b.primary) ? b.primary : "#4f46e5";
  const suggestedPrimary = dark ? darkenFor(brand, bg, 3) : brand;
  const primary = (dark && own("primary")) || suggestedPrimary;
  const accentBase = b.accent && isHex(b.accent) ? b.accent : primary;

  const picks = Object.fromEntries(STATUS.map((k) => [k, pickStatus(k, k === "info" ? [primary, own("success") ?? pickStatus("success", [brand]).hex] : [brand])])) as Record<Status, { hex: string; name: string }>;
  // In dark mode status colours are lifted until they read on the dark background.
  const statusHex = (k: Status) => (dark ? liftOnBadge(picks[k].hex, bg, T) : T > 4.5 ? darkenFor(picks[k].hex, mix(picks[k].hex, bg, 0.88), T) : picks[k].hex);
  const suggested: Record<DarkKey, string> = {
    primary: suggestedPrimary,
    accent: mix(accentBase, bg, dark ? 0.78 : 0.9),
    background: n.bg,
    foreground: n.fg,
    muted: n.muted,
    border: n.border,
    success: statusHex("success"),
    warning: statusHex("warning"),
    destructive: statusHex("destructive"),
    info: statusHex("info"),
  };
  const c = Object.fromEntries(DARK_SLOTS.map(({ key }) => [key, own(key) ?? suggested[key]])) as Record<DarkKey, string>;
  c.primary = primary;
  if (!dark)
    for (const k of STATUS) {
      if (!own(k) && picks[k].hex !== STATUS_PICKS[k][0].hex) checks.push({ level: "info", text: `${LABEL[k]} uses ${picks[k].name} (${picks[k].hex}) because the usual ${STATUS_PICKS[k][0].name} looks like ${k === "info" ? "another colour here" : "your brand colour"}. Change it if you like.` });
    }

  const onPrimary = textOn(primary, dark ? n.bg : c.foreground);
  const link = contrast(primary, bg) >= T ? primary : darkenFor(primary, bg, T);
  if (!dark) {
    if (contrast(primary, onPrimary) < T) notes.push(`Button text on your brand colour is below ${T}:1 (${level}); consider a deeper shade for buttons.`);
    if (link !== primary) notes.push(`Your brand colour is too light for text on the background, so links and active items use a deeper shade (${link}).`);
  }
  const plain = !own("foreground") && !own("background");
  const mutedFg = plain ? n.mutedFg : mix(c.foreground, bg, 0.38);
  const accentFg = own("accent") || dark ? (contrast(c.foreground, c.accent) >= T ? c.foreground : textOn(c.accent, c.foreground)) : darkenFor(accentBase, c.accent);
  const soft = (hex: string) => mix(hex, bg, dark ? 0.8 : 0.88);

  // ---------- checks: warn, never block ----------
  const where = dark ? " in dark mode" : "";
  for (const k of STATUS) {
    if (k !== "info" && alike(primary, c[k]) < SAME) checks.push({ level: "warn", text: `Brand colour and ${LABEL[k]} look alike${where} (${primary} and ${c[k]}). A main button may be read as ${MEANS[k]}.` });
  }
  for (let i = 0; i < STATUS.length; i++)
    for (let j = i + 1; j < STATUS.length; j++) {
      const [x, y] = [STATUS[i], STATUS[j]];
      if (alike(c[x], c[y]) < SAME) checks.push({ level: "warn", text: `${LABEL[x]} and ${LABEL[y]} look alike${where} (${c[x]} and ${c[y]}); people won't tell them apart.` });
    }
  const body = contrast(c.foreground, bg);
  if (body < T) checks.push({ level: "warn", text: `Text on the background is ${body.toFixed(1)}:1${where}, below ${T}:1 (${level}), so it's hard to read.` });
  if (dark && lum(bg) > 0.2) checks.push({ level: "warn", text: "The dark-mode background isn't dark; people who chose dark mode will get a light screen." });
  if (dark && contrast(primary, bg) < 3) checks.push({ level: "warn", text: `The brand colour is ${contrast(primary, bg).toFixed(1)}:1 on the dark background, below 3:1, so buttons fade into it.` });
  for (const k of STATUS) {
    const r = contrast(c[k], soft(c[k]));
    if (r < T) checks.push({ level: "warn", text: `${LABEL[k]} text on its badge is ${r.toFixed(1)}:1${where}, below ${T}:1 (${level}). Pick a ${dark ? "lighter" : "deeper"} shade.` });
  }
  if (contrast(c.border, bg) < 1.12) checks.push({ level: "info", text: `Border is very close to the background${where}, so lines and input edges may not show.` });
  if (alike(c.accent, bg) < 0.015) checks.push({ level: "info", text: `Accent is almost the background${where}, so hover and selected rows will barely show.` });
  if (alike(c.muted, bg) < 0.01) checks.push({ level: "info", text: `Muted is the same as the background${where}, so quiet panels won't stand apart.` });
  const h = hue(c.destructive);
  if (!dark && (h === null || (h > 60 && h < 340))) checks.push({ level: "info", text: "Destructive isn't red. People expect red for errors and delete, so add an icon and clear words." });

  const vars: Record<string, string> = {
    background: bg,
    foreground: c.foreground,
    card: dark ? mix(bg, "#ffffff", 0.03) : bg,
    "card-foreground": c.foreground,
    popover: dark ? mix(bg, "#ffffff", 0.05) : bg,
    "popover-foreground": c.foreground,
    primary,
    "primary-foreground": onPrimary,
    link,
    secondary: c.muted,
    "secondary-foreground": c.foreground,
    muted: c.muted,
    "muted-foreground": mutedFg,
    accent: c.accent,
    "accent-foreground": accentFg,
    destructive: c.destructive,
    "destructive-soft": soft(c.destructive),
    success: c.success,
    "success-soft": soft(c.success),
    warning: c.warning,
    "warning-soft": soft(c.warning),
    info: c.info,
    "info-soft": soft(c.info),
    border: c.border,
    input: c.border,
    ring: primary,
    sidebar: own("background") || own("muted") ? mix(c.muted, bg, 0.5) : n.sidebar,
  };
  return { vars, checks, suggested, c };
}

// Tries every order of the candidates and keeps the set that stays furthest apart: every pair for normal vision,
// neighbours for colour-blind readers (they sit next to each other in stacks and legends). Cached per brand.
const chartCache = new Map<string, string[]>();
function bestChart(primary: string, status: string[]): string[] {
  const key = [primary, ...status].join();
  const hit = chartCache.get(key);
  if (hit) return hit;
  const pool = CHART_PICKS.filter((hex) => alike(hex, primary) >= 0.1 && status.every((s) => alike(s, hex) >= 0.06));
  const need = Math.min(CHART_COUNT - 1, pool.length);
  const near = pool.map((x) => pool.map((y) => alike(x, y)));
  const cvd = pool.map((x) => pool.map((y) => alikeForCvd(x, y)));
  const fromBrand = pool.map((x) => alike(x, primary));
  const brandCvd = pool.map((x) => alikeForCvd(primary, x));
  let best: number[] = [];
  let bestScore = -1;
  const walk = (picked: number[], score: number) => {
    if (score <= bestScore) return;
    if (picked.length === need) {
      best = picked;
      bestScore = score;
      return;
    }
    for (let i = 0; i < pool.length; i++) {
      if (picked.includes(i)) continue;
      const last = picked[picked.length - 1];
      let sc = Math.min(score, fromBrand[i], (last === undefined ? brandCvd[i] : cvd[last][i]) * 1.6);
      for (const j of picked) sc = Math.min(sc, near[i][j]);
      walk([...picked, i], sc);
    }
  };
  walk([], Infinity);
  const out = best.map((i) => pool[i]);
  if (chartCache.size > 200) chartCache.clear();
  chartCache.set(key, out);
  return out;
}

/** Chart series colours: the brand first, then colours that stay apart for colour-blind readers. */
function resolveChart(b: BrandTokens, primary: string, status: string[], bg: string, darkBg: string) {
  const checks: ColourCheck[] = [];
  const suggested = [primary];
  suggested.push(...bestChart(primary, status));
  const mine = b.chart ?? [];
  const colours = suggested.map((s, i) => (mine[i] && isHex(mine[i]) ? mine[i].toLowerCase() : s));
  for (let i = 0; i < colours.length - 1; i++) {
    for (let j = i + 1; j < colours.length; j++) {
      const [x, y] = [colours[i], colours[j]];
      if (alike(x, y) < 0.1) checks.push({ level: "warn", text: `Chart colours ${i + 1} and ${j + 1} look alike (${x} and ${y}).` });
      else if (j === i + 1 && alikeForCvd(x, y) < 0.06) checks.push({ level: "warn", text: `Chart colours ${i + 1} and ${j + 1} look alike to colour-blind readers. Pick another, or charts must label every series.` });
    }
    if (contrast(colours[i], bg) < 3) checks.push({ level: "info", text: `Chart colour ${i + 1} is ${contrast(colours[i], bg).toFixed(1)}:1 on the background, so thin lines may be hard to see.` });
  }
  colours.forEach((x, i) => {
    if (i > 0 && status.some((s) => alike(s, x) < 0.06)) checks.push({ level: "info", text: `Chart colour ${i + 1} looks like a status colour, so a series may be read as good or bad.` });
  });
  return { colours, suggested, checks, dark: colours.map((x) => darkenFor(x, darkBg, 3)) };
}

export function brandTheme(b: BrandTokens): Theme {
  const notes: string[] = [];
  const light = resolveMode("light", b, b.colours ?? {}, notes);
  const dark = resolveMode("dark", b, b.dark ?? {}, notes);
  const chart = resolveChart(b, light.c.primary, STATUS.map((k) => light.c[k]), light.vars.background, dark.vars.background);
  const chartVars = (list: string[]) => Object.fromEntries(list.map((x, i) => [`chart-${i + 1}`, x]));
  const vars: Record<string, string> = {
    ...light.vars,
    ...chartVars(chart.colours),
    radius: RADIUS[b.radius] ?? RADIUS.soft,
    spacing: SPACING[b.density] ?? SPACING.comfortable,
    "font-heading": (b.fonts?.heading && isFontData(b.fonts.heading.data) ? `"DS Heading", ` : "") + (FONTS[b.font_heading] ?? FONTS.system).stack,
    "font-body": (b.fonts?.body && isFontData(b.fonts.body.data) ? `"DS Body", ` : "") + (FONTS[b.font_body] ?? FONTS.system).stack,
  };
  const darkVars = { ...dark.vars, ...chartVars(chart.dark) };
  const colours = Object.keys(vars).filter((k) => !["radius", "spacing", "font-heading", "font-body"].includes(k));
  const block = (v: Record<string, string>) => Object.entries(v).map(([k, x]) => `  --ds-${k}: ${x};`).join("\n");
  const css = `@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));
:root {
${block(vars)}
}
:root.dark {
  color-scheme: dark;
${block(darkVars)}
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
  html { font-family: var(--ds-font-body); -webkit-font-smoothing: antialiased; background: var(--ds-background); color: var(--ds-foreground); }
  h1, h2, h3, h4 { font-family: var(--ds-font-heading); }
  :focus-visible { outline-color: var(--ds-ring); }
}`;
  return {
    css,
    plainCss: brandCss(b),
    vars,
    notes,
    checks: light.checks,
    suggested: light.suggested,
    chart: { colours: chart.colours, suggested: chart.suggested, checks: chart.checks },
    dark: { vars: darkVars, checks: dark.checks, suggested: dark.suggested },
  };
}

// ---------- the rest of the brand: plain CSS, so it wins over Tailwind's utility layer ----------
const IMAGE = /^data:image\/(png|svg\+xml|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
const FONT = /^data:(font\/woff2|application\/font-woff2|font\/woff|application\/font-woff);base64,[A-Za-z0-9+/=]+$/;
export const isImageData = (s?: string) => !!s && IMAGE.test(s);
export const isFontData = (s?: string) => !!s && FONT.test(s);
const SHADOWS = {
  flat: ["none", "none", "none", "none"],
  subtle: ["0 1px 2px rgb(0 0 0 / 0.05)", "0 1px 3px rgb(0 0 0 / 0.08)", "0 4px 10px rgb(0 0 0 / 0.08)", "0 10px 24px rgb(0 0 0 / 0.10)"],
  raised: ["0 1px 3px rgb(0 0 0 / 0.12)", "0 2px 6px rgb(0 0 0 / 0.14)", "0 8px 18px rgb(0 0 0 / 0.16)", "0 16px 36px rgb(0 0 0 / 0.22)"],
};
const STILL = "*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}";
const TAP = `button,[role=button],[role=tab],[role=menuitem],[role=option],select,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])`;

/** Logo, font files, depth, motion, text size, tap size, focus, borders and icons. Unset settings add nothing. */
export function brandCss(b: BrandTokens): string {
  const out: string[] = [];
  const face = (family: string, f?: { data: string }) => (f && isFontData(f.data) ? `@font-face{font-family:"${family}";src:url(${f.data});font-display:swap}` : "");
  out.push(face("DS Heading", b.fonts?.heading), face("DS Body", b.fonts?.body));
  if (isImageData(b.logo_data)) out.push(`[data-slot=brand-mark]{background:var(--ds-background) center/contain no-repeat url(${b.logo_data})!important;color:transparent!important}`);
  if (isImageData(b.logo_dark)) out.push(`:root.dark [data-slot=brand-mark]{background-image:url(${b.logo_dark})!important}`);
  if (b.shadow && SHADOWS[b.shadow]) {
    const [xs, sm, md, lg] = SHADOWS[b.shadow];
    out.push(`.shadow-xs{box-shadow:${xs}!important}.shadow-sm,.shadow{box-shadow:${sm}!important}.shadow-md{box-shadow:${md}!important}.shadow-lg,.shadow-xl,.shadow-2xl{box-shadow:${lg}!important}`);
  }
  if (b.motion === "none") out.push(STILL);
  if (b.motion === "lively") out.push(`*,*::before,*::after{transition-duration:260ms;transition-timing-function:cubic-bezier(.34,1.4,.64,1)}`);
  out.push(`@media (prefers-reduced-motion: reduce){${STILL}}`);
  if (b.text_size === "small") out.push("html{font-size:15px}");
  if (b.text_size === "large") out.push("html{font-size:18px}");
  if (b.tap === "large") out.push(`${TAP}{min-height:48px}`);
  else out.push(`@media (pointer: coarse){${TAP}{min-height:44px}}`);
  if (b.focus) {
    const w = b.focus.width === "thick" ? "3px" : "2px";
    const c = b.focus.colour === "high" ? "var(--ds-foreground)" : "var(--ds-ring)";
    out.push(`:focus-visible{outline:${w} solid ${c}!important;outline-offset:2px!important${b.focus.colour === "high" ? ";box-shadow:0 0 0 calc(" + w + " + 2px) var(--ds-background)!important" : ""}}`);
  }
  if (b.border === "regular") out.push(".border{border-width:1.5px}.border-t{border-top-width:1.5px}.border-b{border-bottom-width:1.5px}.border-l{border-left-width:1.5px}.border-r{border-right-width:1.5px}.border-x{border-inline-width:1.5px}.border-y{border-block-width:1.5px}");
  const stroke = { thin: 1.5, regular: 2, bold: 2.5 }[b.icons?.weight ?? "regular"];
  if (b.icons?.weight && b.icons.weight !== "regular") out.push(`svg.lucide{stroke-width:${stroke}}`);
  if (b.icons?.style === "filled") out.push("svg.lucide :is(path,circle,rect,polygon,ellipse){fill:currentColor;fill-opacity:.2}");
  return out.filter(Boolean).join("\n");
}
