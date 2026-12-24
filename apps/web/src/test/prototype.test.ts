import { describe, expect, it } from "vitest";
import { receiptsPrototype } from "../mock/prototypes/receipts";
import { buildSrcdoc } from "../prototype/srcdoc";

describe("prototype frame", () => {
  it("locks the prototype down with a no-network CSP", () => {
    const doc = buildSrcdoc(receiptsPrototype());
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain("form-action 'none'");
    expect(doc).not.toMatch(/connect-src/);
  });

  it("can't be broken out of by agent-written code", () => {
    const p = { ...receiptsPrototype(), app_js: 'const s = "</script><img src=x onerror=alert(1)>"; const c = "<!-- x";' };
    const doc = buildSrcdoc(p);
    const app = doc.slice(doc.indexOf("window.__APP__"));
    expect(app).not.toContain("</script><img");
    expect(app).toContain("<\\/script><img");
    expect(app).not.toContain("<!--");
  });

  it("ships the reference prototype with one job per screen and a Try this script", () => {
    const p = receiptsPrototype();
    for (const s of p.screens) expect(p.app_js).toContain(`kit.screen("${s.id}"`);
    expect(p.try_this.some((t) => /reload/i.test(t))).toBe(true);
    expect(p.app_js).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});
