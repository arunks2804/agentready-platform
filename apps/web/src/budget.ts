import type { Budget } from "./api/client";
import { money } from "./format";

/** How the month's spend on paid models stands: fine, past the warning share (80%), or at the budget. */
export function budgetLevel(b?: Pick<Budget, "monthly_usd" | "month_spent_usd" | "warn_at">): "ok" | "warn" | "over" {
  if (!b || b.month_spent_usd <= 0) return "ok";
  if (b.month_spent_usd >= b.monthly_usd) return "over";
  return b.month_spent_usd >= b.monthly_usd * b.warn_at ? "warn" : "ok";
}

export const pct = (b: Pick<Budget, "monthly_usd" | "month_spent_usd">) =>
  b.monthly_usd > 0 ? Math.min(100, Math.round((b.month_spent_usd / b.monthly_usd) * 100)) : b.month_spent_usd > 0 ? 100 : 0;

/** What the next run will likely cost, in words, from what runs actually cost lately. */
export function estimate(b: Budget): { headline: string; detail: string } {
  const cap = `Paid backups stop at ${money(b.run_cap_usd)} for this run.`;
  if (!b.paid_models.length) return { headline: "Free: only free models are connected", detail: "Nothing is spent. Add a Claude or OpenAI key in Settings to have a paid backup." };
  if (b.runs_counted < 3) return { headline: "Usually free", detail: `Free models do the work; a paid model is used only when they can't. ${cap}` };
  const typical = b.typical_run_usd < 0.005 ? "under $0.01" : `about ${money(b.typical_run_usd)}`;
  return { headline: `Usually ${typical}`, detail: `What runs cost lately (${b.runs_counted} runs, last 90 days). ${cap}` };
}

/** What the month-end choice means, for Settings and the bell. */
export const AT_LIMIT: Record<Budget["at_limit"], { label: string; detail: string }> = {
  free_only: { label: "Keep going on free models only", detail: "Runs carry on; paid backups stop until next month." },
  pause: { label: "Pause all runs", detail: "No model is called until next month or until the budget is raised." },
};
