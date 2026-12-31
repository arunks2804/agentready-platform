import { useQuery } from "@tanstack/react-query";
import { Plus, Search, Workflow } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar, Empty, ErrorBox, MiniRail, Skeleton, StatusPill } from "../components/ui";
import { ago, money } from "../format";
import { useSession } from "../session";
import { progressIn, stageNameIn } from "../stages";

const FILTERS = [
  { key: "all", label: "All", match: () => true },
  { key: "you", label: "Needs a person", match: (s: string) => s === "waiting" || s === "needs_input" },
  { key: "running", label: "Running", match: (s: string) => s === "running" },
  { key: "done", label: "Finished", match: (s: string) => ["completed", "rejected", "failed"].includes(s) },
] as const;

const KIND_LABEL = { product: "New product", initiative: "Initiative", feature: "Feature", change: "Change", bug: "Bug fix" } as const;

export function RunsPage() {
  const { api, has } = useSession();
  const q = useQuery({ queryKey: ["runs"], queryFn: api.listRuns, refetchInterval: 4000 });
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [text, setText] = useState("");
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const t = text.trim().toLowerCase();
    return (q.data ?? []).filter((r) => f.match(r.status) && (!t || r.title.toLowerCase().includes(t)));
  }, [q.data, filter, text]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="display">Runs</h1>
          <p className="lead" style={{ marginTop: 8 }}>
            Each run takes an idea or a PRD through research, design, build and deploy.
          </p>
        </div>
        {has("pm") && (
          <Link className="btn btn-primary" to="/runs/new">
            <Plus size={16} aria-hidden /> New run
          </Link>
        )}
      </header>

      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap" }}>
        <div className="seg" role="group" aria-label="Filter runs">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label}
              <span className="tiny muted num">{(q.data ?? []).filter((r) => f.match(r.status)).length}</span>
            </button>
          ))}
        </div>
        <label className="row" style={{ position: "relative", width: 260 }}>
          <Search size={15} className="muted" style={{ position: "absolute", left: 11 }} aria-hidden />
          <input className="input" style={{ paddingLeft: 32 }} placeholder="Filter by title" aria-label="Filter by title" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>

      {q.isError && <ErrorBox error={q.error} />}
      {q.isPending && <Skeleton h={260} r={18} />}
      {q.data && q.data.length === 0 && (
        <Empty icon={Workflow} title="No runs yet.">
          {has("pm") ? <Link to="/runs/new">Start one from an idea or a PRD.</Link> : "A product manager starts runs."}
        </Empty>
      )}
      {q.data && q.data.length > 0 && shown.length === 0 && <Empty icon={Search} title="Nothing matches." />}
      {shown.length > 0 && (
        <div className="list" role="list">
          {shown.map((r) => (
            <Link key={r.id} to={`/runs/${r.id}`} className="item" role="listitem">
              <div className="grow">
                <div className="row" style={{ gap: 10 }}>
                  <span className="serif" style={{ fontSize: 20 }}>
                    {r.title}
                  </span>
                  <span className="pill t-stone">{KIND_LABEL[r.scope?.kind ?? "feature"]}</span>
                </div>
                <div className="item-sub" style={{ marginTop: 2 }}>
                  {stageNameIn(r.flow, r.current_stage)} · {progressIn(r.flow, r.current_stage).at} of {progressIn(r.flow, r.current_stage).of} · started {ago(r.created_at)}
                </div>
              </div>
              <div style={{ width: 180 }}>
                <MiniRail current={r.current_stage} status={r.status} flow={r.flow} />
              </div>
              <div style={{ width: 150, display: "flex", justifyContent: "flex-end" }}>
                <StatusPill status={r.paused ? "paused" : r.status} />
              </div>
              <div className="row tiny muted" style={{ width: 90 }}>
                <Avatar name={r.created_by} size={20} /> {r.created_by}
              </div>
              <span className="small muted num" style={{ width: 60, textAlign: "right" }}>
                {money(r.cost_usd)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
