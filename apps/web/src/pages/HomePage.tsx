import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Coffee, FileText, Lightbulb, Sparkles } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { InboxRow } from "../components/InboxItem";
import { RunCard } from "../components/RunCard";
import { ErrorBox, Skeleton } from "../components/ui";
import { plural } from "../format";
import { useSession } from "../session";

const ACTIVE = ["running", "waiting", "needs_input"];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function HomePage() {
  const { api, user, has } = useSession();
  const inbox = useQuery({ queryKey: ["inbox"], queryFn: api.inbox, refetchInterval: 4000 });
  const runs = useQuery({ queryKey: ["runs"], queryFn: api.listRuns, refetchInterval: 4000 });
  const mine = (inbox.data ?? []).filter((a) => has(a.role));
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const shown = scope === "mine" ? mine : (inbox.data ?? []);
  const active = (runs.data ?? []).filter((r) => ACTIVE.includes(r.status));
  const working = active.filter((r) => r.status === "running").length;
  const finished = (runs.data ?? []).filter((r) => !ACTIVE.includes(r.status)).slice(0, 4);
  const name = user.charAt(0).toUpperCase() + user.slice(1);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1 className="display" style={{ marginTop: 8 }}>
            {greeting()}, <em>{name}</em>.
          </h1>
          <p className="lead" style={{ marginTop: 10 }}>
            {inbox.isPending || runs.isPending ? (
              " "
            ) : mine.length ? (
              <>
                <b>{plural(mine.length, "thing")}</b> {mine.length === 1 ? "needs" : "need"} you
                {working ? `, and ${plural(working, "agent")} ${working === 1 ? "is" : "are"} at work.` : "."}
              </>
            ) : working ? (
              `Nothing needs you right now. ${plural(working, "agent")} ${working === 1 ? "is" : "are"} at work.`
            ) : (
              "Nothing needs you right now."
            )}
          </p>
        </div>
      </header>

      {(inbox.isError || runs.isError) && <ErrorBox error={inbox.error ?? runs.error} />}

      <section className="section" aria-labelledby="needs-you">
        <div className="section-head">
          <h2 id="needs-you">
            <span className="dot" style={{ background: "var(--magenta)" }} /> Needs you
          </h2>
          <div className="seg seg-sm" role="group" aria-label="Whose items">
            <button type="button" aria-pressed={scope === "mine"} onClick={() => setScope("mine")}>
              For me
            </button>
            <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>
              Everyone
            </button>
          </div>
        </div>
        {inbox.isPending ? (
          <Skeleton h={128} r={18} />
        ) : shown.length ? (
          <div className="list">
            {shown.map((a) => (
              <InboxRow key={a.id} a={a} />
            ))}
          </div>
        ) : (
          <div className="card card-pad row" style={{ gap: 14 }}>
            <span className="item-icon t-sage">
              <Coffee aria-hidden />
            </span>
            <div>
              <div className="item-title">{scope === "mine" ? "You're all caught up" : "Nothing is waiting on anyone"}</div>
              <div className="small muted">When an agent needs a decision or information, it shows up here and on the bell.</div>
            </div>
          </div>
        )}
      </section>

      <section className="section" aria-labelledby="in-flight">
        <div className="section-head">
          <h2 id="in-flight">
            <Sparkles size={14} aria-hidden /> In flight
          </h2>
          <Link to="/runs" className="small muted" style={{ textDecoration: "none" }}>
            All runs <ArrowRight size={13} style={{ verticalAlign: -2 }} />
          </Link>
        </div>
        {runs.isPending ? (
          <div className="grid-3">
            <Skeleton h={150} r={18} />
            <Skeleton h={150} r={18} />
            <Skeleton h={150} r={18} />
          </div>
        ) : active.length ? (
          <div className="grid-3">
            {active.map((r) => (
              <RunCard key={r.id} run={r} />
            ))}
          </div>
        ) : (
          <StartHero />
        )}
      </section>

      {finished.length > 0 && (
        <section className="section" aria-labelledby="finished">
          <div className="section-head">
            <h2 id="finished">Recently finished</h2>
          </div>
          <div className="grid-3">
            {finished.map((r) => (
              <RunCard key={r.id} run={r} quiet />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function StartHero() {
  const { has } = useSession();
  return (
    <div className="hero">
      <div className="eyebrow">Start something</div>
      <h2 className="h1" style={{ margin: "8px 0 6px", maxWidth: 560 }}>
        From an idea to a <em className="grad-text">shipped change</em>, with agents that ask before they guess.
      </h2>
      <p className="lead">Every agent checks it has what it needs before it starts. You approve, change or edit any stage.</p>
      {has("pm") ? (
        <div className="row-wrap" style={{ marginTop: 18 }}>
          <Link className="btn btn-primary btn-lg" to="/runs/new?from=idea">
            <Lightbulb size={17} aria-hidden /> Start from an idea
          </Link>
          <Link className="btn btn-lg" to="/runs/new?from=prd">
            <FileText size={17} aria-hidden /> Start from a PRD
          </Link>
        </div>
      ) : (
        <p className="small muted">A product manager starts runs.</p>
      )}
    </div>
  );
}
