import { describe, expect, it } from "vitest";
import { createConnections } from "../mock/connections";
import { demoProviders } from "../mock/componentAgent";

const KEY = "sk-demo-0123456789abcdef";

describe("demo connections", () => {
  it("never keeps or returns a key, and only admins change them", () => {
    let roles = ["design-lead"];
    const c = createConnections(() => roles, () => "ada");
    expect(() => c.put("maptiler", KEY)).toThrow(/platform-admin/);
    roles = ["platform-admin"];
    expect(() => c.put("maptiler", "has spaces in it")).toThrow(/no spaces/);
    expect(() => c.put("maptiler", "bad-key-12345")).toThrow(/refused/);
    const v = c.put("maptiler", KEY);
    expect(JSON.stringify(v)).not.toContain(KEY);
    expect(v.connections.find((x) => x.id === "maptiler")?.source).toBe("app");
    expect(v.connections.find((x) => x.id === "groq")?.source).toBe("keychain");
    expect(v.log.at(-1)).toMatchObject({ by: "ada", action: "added", connection: "maptiler" });
    expect(demoProviders(c.mapReady()).find((p) => p.id === "maptiler-satellite")?.ready).toBe(true);
    expect(c.remove("maptiler").connections.find((x) => x.id === "maptiler")?.source).toBe("none");
  });
});
