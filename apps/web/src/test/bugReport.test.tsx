import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi } from "../mock/mockApi";

describe("reporting a bug in the demo", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const settle = async <T,>(p: Promise<T>): Promise<T> => {
    let done = false;
    p.then(() => (done = true), () => (done = true));
    while (!done) await vi.advanceTimersByTimeAsync(200);
    return p;
  };

  it("starts a lean run at one bug story, built on the feature's architecture and repository", async () => {
    const api = createMockApi(() => "tom");
    const runs = await settle(api.listRuns());
    let built = "";
    for (const r of runs) {
      const d = await settle(api.getRun(r.id));
      if ([3, 5].every((n) => d.stages.some((s) => s.number === n && !s.story_id && s.approved_version > 0))) built = r.id;
    }
    expect(built).not.toBe("");
    const run = await settle(api.reportBug(built, { title: "Streak resets at midnight", what_happened: "My streak went to 0", expected: "It counts the day" }));
    const d = await settle(api.getRun(run.id));
    expect(d.title).toBe("Bug: Streak resets at midnight");
    expect(d.flow).toBe("lean");
    expect(d.start_from).toBe("bug");
    expect(d.scope?.kind).toBe("bug");
    expect(d.stages.filter((s) => s.number <= 2).every((s) => s.status === "skipped")).toBe(true);
    expect(d.stages.filter((s) => s.number >= 3 && s.number <= 5).every((s) => s.status === "done")).toBe(true);
    expect(d.stages.filter((s) => s.story_id).every((s) => s.story_id === "B-1")).toBe(true);
    const repo = await settle(api.getStage(run.id, 5));
    expect((repo.output as { new_repo?: boolean }).new_repo).toBe(false);
  });

  it("needs a feature that's built", async () => {
    const api = createMockApi(() => "tom");
    const fresh = await settle(api.createRun({ title: "Not built", start_from: "brief", brief: "Merchants want receipts for payments" }));
    await expect(settle(api.reportBug(fresh.id, { title: "x", what_happened: "it broke", expected: "it works" }))).rejects.toThrow(/no approved architecture/);
  });
});
