import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi } from "../mock/mockApi";

// The chat on a story's stages, in the demo: a change to "this code" goes back to that story, or to a fix run once
// the story is merged.
describe("the chat on a story", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const settle = async <T,>(p: Promise<T>): Promise<T> => {
    let done = false;
    p.then(() => (done = true), () => (done = true));
    while (!done) await vi.advanceTimersByTimeAsync(200);
    return p;
  };

  async function storyRun() {
    const api = createMockApi(() => "tom");
    for (const r of await settle(api.listRuns())) {
      const d = await settle(api.getRun(r.id));
      const merged = d.stages.find((s) => s.story_id && s.number === 12 && s.approved_version > 0)?.story_id;
      if (merged) return { api, run: d, merged };
    }
    throw new Error("the demo has no run with a merged story");
  }

  it("needs the story on a story's stage", async () => {
    const { api, run } = await storyRun();
    await expect(settle(api.sendChat(`run.${run.id}`, { message: "rename it", stage: 8 }))).rejects.toThrow(/belong to a story/);
  });

  it("turns a change to a merged story into a fix run, and it isn't undone", async () => {
    const { api, run, merged } = await storyRun();
    const thread = `run.${run.id}`;
    const e = await settle(api.sendChat(thread, { message: "Rename the streak field to run", stage: 8, story: merged! }));
    expect(e.reply.changes).toEqual([expect.objectContaining({ stage: 8, story: merged })]);
    const out = await settle(api.applyChat(thread, e.id, {}));
    expect(out.applied?.fix_runs).toHaveLength(1);
    expect(out.applied?.stages).toEqual([]);
    const fix = await settle(api.getRun(out.applied!.fix_runs![0]));
    expect(fix.start_from).toBe("bug");
    await expect(settle(api.undoChat(thread, e.id, {}))).rejects.toThrow(/isn't undone/);
  });

  it("sends a stack change from a story to the architecture", async () => {
    const { api, run, merged } = await storyRun();
    const e = await settle(api.sendChat(`run.${run.id}`, { message: "Use NATS instead of Kafka", stage: 8, story: merged! }));
    expect(e.reply.changes[0].stage).toBe(3);
    expect(e.reply.goto).toBe(3);
  });
});
