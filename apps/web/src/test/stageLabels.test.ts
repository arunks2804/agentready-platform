import { describe, expect, it } from "vitest";
import { doneLabel } from "../stages";

describe("what a finished stage says it was", () => {
  it("fix gaps with no pull requests of its own was approved, not merged", () => {
    expect(doneLabel(7, true, { prs: [] })).toBe("Approved");
    expect(doneLabel(7, true, undefined)).toBe("Approved");
  });
  it("fix gaps that opened pull requests was merged", () => {
    expect(doneLabel(7, true, { prs: [{ number: 3 }] })).toBe("Merged");
  });
  it("CI and merge is merged, deploy is promoted, automatic stages say nothing", () => {
    expect(doneLabel(12, true, {})).toBe("Merged");
    expect(doneLabel(13, true, {})).toBe("Promoted");
    expect(doneLabel(8, true, {})).toBeUndefined();
    expect(doneLabel(12, false, {})).toBeUndefined();
  });
});
