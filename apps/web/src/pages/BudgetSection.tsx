import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins, Lock } from "lucide-react";
import { useState } from "react";
import type { Budget, BudgetIn } from "../api/client";
import { AT_LIMIT, budgetLevel, pct } from "../budget";
import { ErrorBox, Skeleton } from "../components/ui";
import { SecTitle } from "../components/views/common";
import { ago, money } from "../format";
import { useSession } from "../session";
import { useToast } from "../toast";

/** Settings → Spending: the cap per run, the monthly budget and what happens at the limit. Platform admins change it. */
export function BudgetSection() {
  const { api, has } = useSession();
  const q = useQuery({ queryKey: ["budget"], queryFn: api.getBudget });
  const admin = has("platform-admin");
  return (
    <section style={{ marginBottom: 28 }}>
      <SecTitle icon={Coins} aside={!admin && <span className="tiny muted"><Lock size={11} aria-hidden /> Only platform admins can change these</span>}>
        Spending
      </SecTitle>
      {q.isError ? <ErrorBox error={q.error} /> : !q.data ? <Skeleton h={180} r={16} /> : <BudgetCard b={q.data} admin={admin} />}
    </section>
  );
}

function BudgetCard({ b, admin }: { b: Budget; admin: boolean }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<BudgetIn>({ run_cap_usd: b.run_cap_usd, monthly_usd: b.monthly_usd, at_limit: b.at_limit });
  const save = useMutation({
    mutationFn: () => api.updateBudget(form),
    onSuccess: (n) => {
      qc.setQueryData(["budget"], n);
      toast("Spending limits saved");
    },
  });
  const level = budgetLevel(b);
  const changed = form.run_cap_usd !== b.run_cap_usd || form.monthly_usd !== b.monthly_usd || form.at_limit !== b.at_limit;
  const valid = form.run_cap_usd >= 0 && form.run_cap_usd <= 1000 && form.monthly_usd >= 0 && form.monthly_usd <= 100000;
  const num = (k: "run_cap_usd" | "monthly_usd") => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value === "" ? NaN : Number(e.target.value) });
  return (
    <div className="card card-pad">
      <div className="row" style={{ alignItems: "baseline", justifyContent: "space-between" }}>
        <div>
          <b className="num">{money(b.month_spent_usd)}</b> <span className="muted">of {money(b.monthly_usd)} this month on paid models</span>
        </div>
        <span className={`tiny ${level === "ok" ? "muted" : ""}`} style={level === "ok" ? undefined : { color: "#b4235a", fontWeight: 600 }}>
          {level === "over" ? "Budget used up" : level === "warn" ? `${pct(b)}%: nearing the budget` : `${pct(b)}% used`}
        </span>
      </div>
      <div className="meter" role="meter" aria-label="This month's spend" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct(b)}>
        <i className={level === "ok" ? "" : "low"} style={{ width: `${pct(b)}%` }} />
      </div>
      <p className="small muted" style={{ margin: "12px 0 16px" }}>
        {b.paid_models.length
          ? <>Free models do the work first. A paid model ({b.paid_models.join(", ")}) is used only when no free one can answer, and only if the call fits both limits.</>
          : <>Only free models are connected, so nothing is spent. Add a Claude or OpenAI key under Connections to have a paid backup; these limits then apply.</>}
      </p>
      <div className="settings-form">
        <label>
          <span>Cap per run (USD)</span>
          <input className="input" type="number" min={0} max={1000} step={0.5} disabled={!admin || save.isPending} value={Number.isNaN(form.run_cap_usd) ? "" : form.run_cap_usd} onChange={num("run_cap_usd")} />
          <small>At the cap, paid models stop for that run and it asks you to add money. Free models keep working.</small>
        </label>
        <label>
          <span>Monthly budget (USD)</span>
          <input className="input" type="number" min={0} max={100000} step={5} disabled={!admin || save.isPending} value={Number.isNaN(form.monthly_usd) ? "" : form.monthly_usd} onChange={num("monthly_usd")} />
          <small>For all runs and chats. You're warned in the bell at {Math.round(b.warn_at * 100)}%.</small>
        </label>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <legend style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>When the monthly budget is used</legend>
          {(Object.keys(AT_LIMIT) as Budget["at_limit"][]).map((k) => (
            <label key={k} className="toggle">
              <input type="radio" name="at_limit" value={k} disabled={!admin || save.isPending} checked={form.at_limit === k} onChange={() => setForm({ ...form, at_limit: k })} />
              <span>
                {AT_LIMIT[k].label}
                <small>{AT_LIMIT[k].detail}</small>
              </span>
            </label>
          ))}
        </fieldset>
      </div>
      {admin && (
        <div className="row" style={{ marginTop: 16, gap: 10 }}>
          <button className="btn btn-primary btn-sm" type="button" disabled={!changed || !valid || save.isPending} onClick={() => save.mutate()}>
            Save limits
          </button>
          {changed && (
            <button className="btn btn-ghost btn-sm" type="button" disabled={save.isPending} onClick={() => setForm({ run_cap_usd: b.run_cap_usd, monthly_usd: b.monthly_usd, at_limit: b.at_limit })}>
              Undo
            </button>
          )}
          {!valid && <span className="tiny" style={{ color: "#b4235a" }}>Use $0 to $1,000 per run and $0 to $100,000 a month.</span>}
        </div>
      )}
      {save.isError && <ErrorBox error={save.error} />}
      <p className="tiny muted" style={{ marginTop: 14 }}>
        {b.updated_by ? `Last changed by ${b.updated_by} ${ago(b.updated_at ?? undefined)}. ` : ""}
        Also set a spending limit in your Anthropic and OpenAI accounts: then the provider stops at your limit even if something here went wrong.
      </p>
    </div>
  );
}
