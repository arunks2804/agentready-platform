import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bell, Coffee, Coins } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { Budget } from "../api/client";
import { budgetLevel, pct } from "../budget";
import { money } from "../format";
import { useSession } from "../session";
import { InboxRow } from "./InboxItem";

/** A bell with how many things wait on you; opens a short list to act on them. */
export function WaitingBell() {
  const { api, has } = useSession();
  const q = useQuery({ queryKey: ["inbox"], queryFn: api.inbox, refetchInterval: 4000 });
  const mine = (q.data ?? []).filter((a) => has(a.role));
  const budget = useQuery({ queryKey: ["budget"], queryFn: api.getBudget, refetchInterval: 60_000, retry: false });
  const level = budgetLevel(budget.data);
  const count = mine.length + (level === "ok" ? 0 : 1);
  const box = useRef<HTMLDivElement>(null);
  // Open only on the page it was opened on, so moving to another page closes it.
  const { key } = useLocation();
  const [openOn, setOpenOn] = useState<string>();
  const open = openOn === key;
  const setOpen = (o: boolean | ((o: boolean) => boolean)) => setOpenOn((typeof o === "function" ? o(open) : o) ? key : undefined);

  // Close on Escape or a click outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = count ? `${count} waiting for you` : "Nothing waiting for you";
  return (
    <div className="bell-wrap" ref={box}>
      <button type="button" className="tb bell" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell size={17} aria-hidden />
        {count > 0 && (
          <span className="bell-count" aria-hidden>
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label="Waiting for you">
          <div className="bell-head">
            <b>Waiting for you</b>
            <span className="tiny muted">{count || "none"}</span>
          </div>
          {level !== "ok" && budget.data && <BudgetWarning b={budget.data} over={level === "over"} />}
          {budget.isError && (
            <div className="row tiny muted" role="status" style={{ gap: 8, padding: "8px 4px" }}>
              <Coins size={14} aria-hidden /> Can't check the budget right now, so a spending warning may be missing.
            </div>
          )}
          {mine.length ? (
            <div className="list bell-list">
              {mine.slice(0, 6).map((a) => (
                <InboxRow key={a.id} a={a} />
              ))}
            </div>
          ) : level === "ok" ? (
            <div className="row small muted" style={{ gap: 10, padding: "14px 4px" }}>
              <Coffee size={16} aria-hidden /> You're all caught up.
            </div>
          ) : null}
          <Link to="/" className="small muted bell-all">
            {mine.length > 6 ? `See all ${mine.length} on Home` : "Everything on Home"} <ArrowRight size={13} style={{ verticalAlign: -2 }} />
          </Link>
        </div>
      )}
    </div>
  );
}

/** The month's spend on paid models is past the warning share, or used up. */
function BudgetWarning({ b, over }: { b: Budget; over: boolean }) {
  const what = over ? (b.at_limit === "pause" ? "Runs are paused until the budget is raised or the month ends." : "Paid models are off until next month; runs carry on with free ones.") : "Paid models stop when the budget is used.";
  return (
    <Link to="/settings" className="row small bell-budget" style={{ gap: 10, padding: "10px 4px", alignItems: "flex-start", color: "inherit", textDecoration: "none" }}>
      <Coins size={16} aria-hidden style={{ color: "#b4235a", flex: "none", marginTop: 2 }} />
      <span>
        <b>{over ? "Monthly budget used up" : `${pct(b)}% of the monthly budget used`}</b>
        <span className="tiny muted" style={{ display: "block" }}>
          {money(b.month_spent_usd)} of {money(b.monthly_usd)} on paid models. {what}
        </span>
      </span>
    </Link>
  );
}
