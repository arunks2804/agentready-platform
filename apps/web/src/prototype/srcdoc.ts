// Builds the prototype's document: a foundation (the built-in kit or a real component library) + SQLite + the
// agent's app, styled by the design system's brand, under a CSP that blocks every network request.
import tailwindBrowser from "@tailwindcss/browser?raw";
import sqlJs from "sql.js/dist/sql-wasm.js?raw";
import type { Prototype } from "../api/outputs";
import shadcnJs from "./foundations/dist/shadcn.js?raw";
import kitCss from "./kit.css?raw";
import kitJs from "./kit.js?raw";
import { componentCss } from "./componentCatalog";
import { brandTheme } from "./theme";

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'";
const safe = (js: string) => js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const safeCss = (css: string) => css.replace(/<\/style/gi, "<\\/style");
const head = (p: Prototype, styles: string) =>
  `<!doctype html><html lang="en"${p.theme_mode === "dark" && p.foundation === "shadcn" ? ' class="dark"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}"><title>${p.title.replace(/[<&]/g, "")}</title>${styles}</head>`;

export function buildSrcdoc(p: Prototype) {
  const theme = p.theme ? brandTheme(p.theme) : null;
  if (p.foundation === "shadcn") {
    const css = (theme ?? brandTheme(DEFAULT_BRAND)).css;
    // Component styles are plain CSS after the Tailwind theme, so they override utility classes.
    return `${head(p, `<style type="text/tailwindcss">${safeCss(css)}</style><style id="ds-components">${safeCss(componentCss(p.component_styles))}</style><style id="ds-brand">${safeCss((theme ?? brandTheme(DEFAULT_BRAND)).plainCss)}</style>`)}
<body><div id="app"></div><script>${safe(tailwindBrowser)}</script><script>${safe(sqlJs)}</script>
${p.map_sources ? `<script>window.__MAPS__ = ${safe(JSON.stringify(p.map_sources))};</script>` : ""}
<script>window.__APP__ = function (ui) { "use strict";\n${safe(p.app_js)}\n};</script><script>${safe(shadcnJs)}</script></body></html>`;
  }
  // The built-in kit: the brand recolours its accent, radius and type so it stands in for the chosen library.
  const v = theme?.vars;
  const brandCss = v
    ? `:root{--accent:${v.primary};--accent-ink:${v["primary-foreground"]};--r1:calc(${v.radius} - 2px);--r2:${v.radius};--r3:calc(${v.radius} + 4px);--ok:${v.success};--ok-bg:${v["success-soft"]};--warn:${v.warning};--warn-bg:${v["warning-soft"]};--bad:${v.destructive};--bad-bg:${v["destructive-soft"]};font-family:${v["font-body"]}}`
    : "";
  return `${head(p, `<style>${kitCss}${safeCss(brandCss)}</style>`)}
<body><div id="app"></div><script>${safe(sqlJs)}</script><script>${safe(kitJs)}</script>
<script>window.__APP__ = function (kit) { "use strict";\n${safe(p.app_js)}\n};</script></body></html>`;
}

const DEFAULT_BRAND = { primary: "#4f46e5", neutral: "slate", font_heading: "system", font_body: "system", radius: "soft", density: "comfortable", logo_text: "N" } as const;
