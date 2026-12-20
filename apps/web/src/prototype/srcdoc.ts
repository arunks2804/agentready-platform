// Builds the prototype's document: kit + SQLite + the agent's app, under a CSP that blocks every network request.
import sqlJs from "sql.js/dist/sql-wasm.js?raw";
import type { Prototype } from "../api/outputs";
import kitCss from "./kit.css?raw";
import kitJs from "./kit.js?raw";

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'";
const safe = (js: string) => js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");

export function buildSrcdoc(p: Prototype) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}"><title>${p.title.replace(/[<&]/g, "")}</title><style>${kitCss}</style></head>
<body><div id="app"></div><script>${safe(sqlJs)}</script><script>${safe(kitJs)}</script>
<script>window.__APP__ = function (kit) { "use strict";\n${safe(p.app_js)}\n};</script></body></html>`;
}
