import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bell, Coffee } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useSession } from "../session";
import { InboxRow } from "./InboxItem";

/** A bell with how many things wait on you; opens a short list to act on them. */
export function WaitingBell() {
  const { api, has } = useSession();
  const q = useQuery({ queryKey: ["inbox"], queryFn: api.inbox, refetchInterval: 4000 });
  const mine = (q.data ?? []).filter((a) => has(a.role));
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

  const label = mine.length ? `${mine.length} waiting for you` : "Nothing waiting for you";
  return (
    <div className="bell-wrap" ref={box}>
      <button type="button" className="tb bell" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell size={17} aria-hidden />
        {mine.length > 0 && (
          <span className="bell-count" aria-hidden>
            {mine.length > 9 ? "9+" : mine.length}
          </span>
        )}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label="Waiting for you">
          <div className="bell-head">
            <b>Waiting for you</b>
            <span className="tiny muted">{mine.length || "none"}</span>
          </div>
          {mine.length ? (
            <div className="list bell-list">
              {mine.slice(0, 6).map((a) => (
                <InboxRow key={a.id} a={a} />
              ))}
            </div>
          ) : (
            <div className="row small muted" style={{ gap: 10, padding: "14px 4px" }}>
              <Coffee size={16} aria-hidden /> You're all caught up.
            </div>
          )}
          <Link to="/" className="small muted bell-all">
            {mine.length > 6 ? `See all ${mine.length} on Home` : "Everything on Home"} <ArrowRight size={13} style={{ verticalAlign: -2 }} />
          </Link>
        </div>
      )}
    </div>
  );
}
