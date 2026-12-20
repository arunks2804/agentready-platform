import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, FileText, Lightbulb, Pause, Play, SlidersHorizontal, Zap } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { Control, Mode, RunDetail } from "../api/client";
import { Markdown } from "../components/Markdown";
import { StagePanel } from "../components/StagePanel";
import { ErrorBox, Loading, Rail, StatusPill } from "../components/ui";
import { ago, money } from "../format";
import { useSession } from "../session";
import { useToast } from "../toast";

const FINISHED = ["completed", "rejected", "failed"];
const MODES: { key: Mode; label: string; hint: string; Icon: typeof Eye }[] = [
  { key: "review", label: "Review", hint: "Pause after every stage for approval", Icon: Eye },
  { key: "autopilot", label: "Autopilot", hint: "Run end to end; still stops when information is missing", Icon: Zap },
  { key: "custom", label: "Custom", hint: "Pause only after the stages chosen for this run", Icon: SlidersHorizontal },
];

export function RunDetailPage() {
  const { runId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const { api } = useSession();
  const q = useQuery({
    queryKey: ["run", runId],
    queryFn: () => api.getRun(runId),
    refetchInterval: (query) => (FINISHED.includes(query.state.data?.status ?? "") ? false : 2500),
  });
  if (q.isPending)
    return (
      <div className="page">
        <Loading label="Loading run" />
      </div>
    );
  if (q.isError) return <ErrorBox error={q.error} />;
  const run = q.data;
  const stageNo = params.has("stage") ? Number(params.get("stage")) : run.current_stage;
  const finished = FINISHED.includes(run.status);
  return (
    <div className="page">
      <div className="crumbs">
        <Link to="/runs">Runs</Link> <span>/</span> <span>{run.title}</span>
      </div>
      <header className="run-head">
        <h1 className="display">{run.title}</h1>
        <div className="run-bar">
          <div className="meta" style={{ fontSize: 13, marginTop: 0 }}>
            <StatusPill status={run.status} />
            {run.paused && <StatusPill status="paused" />}
            <span>
              {run.start_from === "idea" ? <Lightbulb aria-hidden /> : <FileText aria-hidden />} Started from {run.start_from === "idea" ? "an idea" : "a PRD"} by {run.created_by} · {ago(run.created_at)}
            </span>
            <span className="num">{money(run.cost_usd)} so far</span>
          </div>
          {!finished && <RunControls run={run} />}
        </div>
      </header>

      <div className="card" style={{ marginBottom: 18, padding: "14px 6px 4px" }}>
        <Rail
          stages={run.stages}
          selected={stageNo}
          onSelect={(n) => {
            params.set("stage", String(n));
            setParams(params, { replace: true });
          }}
        />
      </div>

      <StagePanel key={stageNo} runId={run.id} number={stageNo} finished={finished} />

      <details className="card card-pad" style={{ marginTop: 18 }}>
        <summary style={{ cursor: "pointer", fontWeight: 500 }}>{run.start_from === "idea" ? "The idea, as written" : "The PRD, as supplied"}</summary>
        <div style={{ marginTop: 14 }}>{run.start_from === "idea" ? <p className="lead">{run.brief}</p> : <Markdown text={run.prd} />}</div>
      </details>
    </div>
  );
}

function RunControls({ run }: { run: RunDetail }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: (c: Control) => api.control(run.id, c),
    onSuccess: (_e, c) => {
      toast(c.action === "pause" ? "Paused: agents stop after the current step" : c.action === "resume" ? "Resumed" : `Now: ${MODES.find((x) => x.key === c.mode)?.label}`);
      qc.invalidateQueries({ queryKey: ["run", run.id] });
      qc.invalidateQueries({ queryKey: ["stage", run.id] });
      qc.invalidateQueries({ queryKey: ["inbox"] });
    },
  });
  if (!has("pm")) {
    const mode = MODES.find((x) => x.key === run.mode);
    return mode ? (
      <span className="chip">
        <mode.Icon size={13} aria-hidden /> {mode.label}
      </span>
    ) : null;
  }
  return (
    <div className="stack" style={{ alignItems: "flex-end", gap: 6 }}>
      <div className="row">
        <div className="seg" role="group" aria-label="How the run proceeds">
          {MODES.map((o) => (
            <button key={o.key} type="button" aria-describedby={`hint-${o.key}`} aria-pressed={run.mode === o.key} disabled={m.isPending} onClick={() => run.mode !== o.key && m.mutate({ action: "mode", mode: o.key, pause_after: run.pause_after })}>
              <o.Icon size={14} aria-hidden /> {o.label}
              <span id={`hint-${o.key}`} className="visually-hidden">
                {o.hint}
              </span>
            </button>
          ))}
        </div>
        <button className="btn" type="button" onClick={() => m.mutate({ action: run.paused ? "resume" : "pause" })} disabled={m.isPending}>
          {run.paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />} {run.paused ? "Resume" : "Pause"}
        </button>
      </div>
      {m.isError && <ErrorBox error={m.error} />}
    </div>
  );
}
