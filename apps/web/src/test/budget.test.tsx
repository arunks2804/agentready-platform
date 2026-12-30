import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { budgetLevel, estimate, pct } from "../budget";
import { WaitingBell } from "../components/WaitingBell";
import { agentFailure, budgetStop } from "../format";
import { createMockApi } from "../mock/mockApi";
import { BudgetSection } from "../pages/BudgetSection";
import { BUDGET, fakeApi, renderWith } from "./render";

const B = (over: Partial<typeof BUDGET> = {}) => ({ ...BUDGET, ...over });
const RUN_CAP = "Budget reached: this run has used $1.98 of its $2.00 cap. Add money to this run to let paid models continue.";
const MONTH = "model-gateway 402: Budget reached: $30.00 of this month's $30.00 is used, so paid models are off until next month.";

describe("budget helpers", () => {
  it("warns at 80% and stops at the budget", () => {
    expect(budgetLevel(B({ month_spent_usd: 0 }))).toBe("ok");
    expect(budgetLevel(B({ month_spent_usd: 23.99 }))).toBe("ok");
    expect(budgetLevel(B({ month_spent_usd: 24 }))).toBe("warn");
    expect(budgetLevel(B({ month_spent_usd: 30 }))).toBe("over");
    expect(budgetLevel(B({ monthly_usd: 0, month_spent_usd: 0 }))).toBe("ok");
    expect(budgetLevel(undefined)).toBe("ok");
    expect(pct(B({ month_spent_usd: 45 }))).toBe(100);
    expect(pct(B({ monthly_usd: 0, month_spent_usd: 0 }))).toBe(0);
  });

  it("estimates from what runs cost lately", () => {
    expect(estimate(B()).headline).toMatch(/Free/);
    expect(estimate(B({ paid_models: ["claude-sonnet-5-5"], runs_counted: 1 })).headline).toBe("Usually free");
    const e = estimate(B({ paid_models: ["claude-sonnet-5-5"], runs_counted: 12, typical_run_usd: 0.42 }));
    expect(e.headline).toBe("Usually about $0.42");
    expect(e.detail).toContain("stop at $2.00");
    expect(estimate(B({ paid_models: ["x"], runs_counted: 5, typical_run_usd: 0.001 })).headline).toBe("Usually under $0.01");
  });

  it("tells a budget stop from other failures", () => {
    expect(budgetStop(RUN_CAP)).toBe("run");
    expect(budgetStop(MONTH)).toBe("month");
    expect(budgetStop("model-gateway 502: all providers failed: Timeout")).toBeNull();
    expect(agentFailure(RUN_CAP + " The free models could not answer: Timeout", (a) => a).what).toMatch(/spending cap/);
    expect(agentFailure(MONTH, (a) => a).next).toMatch(/Settings/);
  });
});

describe("Settings → Spending", () => {
  it("shows the month and the limits; only admins change them", async () => {
    renderWith(<BudgetSection />, { api: fakeApi({ getBudget: vi.fn().mockResolvedValue(B({ month_spent_usd: 3 })) }), roles: ["pm"] });
    expect(await screen.findByText("$3.00")).toBeInTheDocument();
    expect(screen.getByText(/Only free models are connected/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Cap per run/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save limits" })).not.toBeInTheDocument();
  });

  it("an admin saves new limits", async () => {
    const updateBudget = vi.fn().mockResolvedValue(B({ run_cap_usd: 5, at_limit: "pause" }));
    renderWith(<BudgetSection />, { api: fakeApi({ updateBudget }), roles: ["platform-admin"] });
    const cap = await screen.findByLabelText(/Cap per run/);
    expect(screen.getByRole("button", { name: "Save limits" })).toBeDisabled();
    await userEvent.clear(cap);
    await userEvent.type(cap, "5");
    await userEvent.click(screen.getByRole("radio", { name: /Pause all runs/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save limits" }));
    expect(updateBudget).toHaveBeenCalledWith({ run_cap_usd: 5, monthly_usd: 30, at_limit: "pause" });
  });

  it("won't save a limit out of range", async () => {
    renderWith(<BudgetSection />, { api: fakeApi(), roles: ["platform-admin"] });
    const month = await screen.findByLabelText(/Monthly budget/);
    await userEvent.clear(month);
    await userEvent.type(month, "200000");
    expect(screen.getByRole("button", { name: "Save limits" })).toBeDisabled();
    expect(screen.getByText(/\$0 to \$100,000 a month/)).toBeInTheDocument();
  });
});

describe("the bell", () => {
  it("warns at 80% of the monthly budget", async () => {
    renderWith(<WaitingBell />, { api: fakeApi({ getBudget: vi.fn().mockResolvedValue(B({ month_spent_usd: 25 })) }) });
    const bell = await screen.findByRole("button", { name: "1 waiting for you" });
    await userEvent.click(bell);
    expect(screen.getByText("83% of the monthly budget used")).toBeInTheDocument();
  });

  it("says nothing while spend is low", async () => {
    renderWith(<WaitingBell />, { api: fakeApi() });
    await userEvent.click(await screen.findByRole("button", { name: "Nothing waiting for you" }));
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
  });

  it("says when it can't check the budget", async () => {
    renderWith(<WaitingBell />, { api: fakeApi({ getBudget: vi.fn().mockRejectedValue(new Error("budget unavailable")) }) });
    await userEvent.click(await screen.findByRole("button", { name: "Nothing waiting for you" }));
    expect(await screen.findByText(/Can't check the budget right now/)).toBeInTheDocument();
  });
});

describe("demo budget", () => {
  // The demo runs on timers; fake ones let the test move time on instead of waiting.
  const settle = async <T,>(p: Promise<T>): Promise<T> => {
    let done = false;
    p.then(() => (done = true), () => (done = true));
    while (!done) await vi.advanceTimersByTimeAsync(200);
    return p;
  };
  const until = async (check: () => Promise<boolean>) => {
    for (let i = 0; i < 400; i++) {
      if (await check()) return;
      await vi.advanceTimersByTimeAsync(500);
    }
    throw new Error("timed out");
  };

  it("stops a paid stage at the run's cap; adding money lets it continue", async () => {
    vi.useFakeTimers();
    try {
      let user = "ada";
      const api = createMockApi(() => user);
      await settle(api.updateBudget({ run_cap_usd: 0, monthly_usd: 30, at_limit: "free_only" }));
      expect((await settle(api.getBudget())).updated_by).toBe("ada");
      const run = await settle(api.createRun({ start_from: "prd", mode: "autopilot", title: "Cap test", prd: "# Receipts\n\nGoals: send receipts." } as never));
      // The Design stage uses the demo's paid model; with a $0 cap it stops before it starts, with the budget message.
      await until(async () => (await settle(api.getStage(run.id, 2))).status === "failed");
      expect(budgetStop((await settle(api.getStage(run.id, 2))).error)).toBe("run");
      user = "tom";
      await expect(settle(api.addRunBudget(run.id, 1))).rejects.toThrow(/pm or platform-admin/);
      user = "priya";
      await expect(settle(api.addRunBudget(run.id, 0))).rejects.toThrow(/\$0.01 to \$100/);
      expect((await settle(api.addRunBudget(run.id, 1))).cap_usd).toBe(1);
      await settle(api.stageEvent(run.id, 2, { kind: "retry" }));
      await until(async () => !["failed", "running", "checking", "pending"].includes((await settle(api.getStage(run.id, 2))).status));
      expect((await settle(api.getRunBudget(run.id))).spent_usd).toBeGreaterThan(0);
      await expect(settle(api.updateBudget({ run_cap_usd: 1, monthly_usd: 1, at_limit: "pause" }))).rejects.toThrow(/platform-admin/);
    } finally {
      vi.useRealTimers();
    }
  });
});
