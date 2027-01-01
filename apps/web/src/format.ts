export function money(n?: number) {
  return `$${(n ?? 0).toFixed(n && n < 0.01 ? 4 : 2)}`;
}

export function ago(iso?: string) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} days ago`;
}

export const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

/** What went wrong when an agent failed, in plain words, with what to do next; the raw error stays for "Details". */
export function agentFailure(raw: string | undefined, name: (agent: string) => string): { what: string; next: string } {
  const e = (raw ?? "").toLowerCase();
  const agent = /([a-z]+(?:-[a-z]+)+):\s*invalid output/.exec(raw ?? "")?.[1];
  const who = agent ? name(agent) : "The agent";
  const budget = budgetStop(raw);
  if (budget === "run")
    return { what: "This run reached its spending cap, and only paid models could answer.", next: "Add money to this run and retry, or retry later when a free model is free." };
  if (budget === "month")
    return { what: "This month's budget for paid models is used up.", next: "A platform admin can raise it in Settings, then retry." };
  const stuck = /section "([^"]+)" still fails its checks after (\d+) attempts/i.exec(raw ?? "");
  if (stuck)
    return { what: `"${stuck[1]}" still had problems after ${stuck[2]} tries.`, next: "Retry: it starts that step again with the problems it had. If it keeps failing, ask for a change in the chat." };
  if (e.includes("no json") || e.includes("invalid output") || e.includes("invalidagentoutput"))
    return { what: `${who}'s answer was cut off or wasn't in the shape the platform expects.`, next: "Retry: it often works the next time. If it keeps failing, shorten the input." };
  if (e.includes("timeout") || e.includes("deadline") || e.includes("timed out"))
    return { what: "The models took too long to answer.", next: "Retry in a minute." };
  if (e.includes("rate limit") || e.includes("429") || e.includes("too large"))
    return { what: "The model providers are busy or the request was too big for them.", next: "Retry in a minute." };
  if (e.includes("no provider") || e.includes("503") || e.includes("unavailable"))
    return { what: "No model provider could be reached.", next: "Check Settings → Connections, then retry." };
  return { what: "Something went wrong while the agent worked.", next: "Retry. If it fails again, open Details and share them." };
}

/** Whether an agent stopped at a spending limit: the run's cap or the month's budget. */
export function budgetStop(raw: string | undefined): "run" | "month" | null {
  const e = (raw ?? "").toLowerCase();
  if (!e.includes("budget reached") && !e.includes("budgetreached")) return null;
  return e.includes("this run has used") ? "run" : "month";
}
