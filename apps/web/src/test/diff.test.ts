import { describe, expect, it } from "vitest";
import { lineDiff } from "../diff";

describe("lineDiff", () => {
  it("marks added and removed lines", () => {
    expect(lineDiff("a\nb\nc", "a\nB\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "add", text: "B" },
      { kind: "same", text: "c" },
    ]);
  });
  it("handles empty text", () => {
    expect(lineDiff("", "x")).toEqual([{ kind: "del", text: "" }, { kind: "add", text: "x" }]);
  });
});
