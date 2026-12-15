import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { PRDReview } from "../api/client";
import { useSession } from "../session";
import { ErrorBox, StageStrip, StatusTag } from "../components/ui";
import { money } from "../format";
import { PRDReviewView } from "../components/PRDReviewView";

export function RunDetailPage() {
  const { runId = "" } = useParams();
  const { api } = useSession();
  const [selected, setSelected] = useState<number | undefined>();
  const q = useQuery({
    queryKey: ["run", runId],
    queryFn: () => api.getRun(runId),
    refetchInterval: (query) => (["running", "waiting"].includes(query.state.data?.status ?? "running") ? 3000 : false),
  });
  if (q.isPending) return <p className="muted">Loading run…</p>;
  if (q.isError) return <ErrorBox error={q.error} />;
  const run = q.data;
  const stageNo = selected ?? run.current_stage;
  const stage = run.stages.find((s) => s.number === stageNo);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{run.title}</h1>
          <p className="sub">
            <StatusTag status={run.status} /> · started by {run.created_by} · {money(run.cost_usd)}
          </p>
        </div>
      </div>
      <StageStrip stages={run.stages} selected={stageNo} onSelect={setSelected} />
      {stage && (
        <section className="card" aria-labelledby="stage-title">
          <h2 id="stage-title">
            Stage {stage.number} · {stage.name} <StatusTag status={stage.status} />
          </h2>
          {stage.agent && (
            <p className="muted small">
              {stage.agent}
              {stage.model && ` · model ${stage.model} ${stage.version ?? ""}`}
            </p>
          )}
          {stage.status === "running" && <p>The agent is working. This page updates on its own.</p>}
          {stage.status === "pending" && <p className="muted">Not started. Later phases add this stage.</p>}
          {stage.error && <p className="error">{stage.error}</p>}
          {stage.status === "waiting" && (
            <p>
              Waiting for your decision. <Link to="/inbox">Open the inbox</Link>.
            </p>
          )}
          {stage.number === 1 && stage.output ? <PRDReviewView review={stage.output as unknown as PRDReview} /> : null}
        </section>
      )}
      <details className="card">
        <summary>PRD</summary>
        <pre className="prd">{run.prd}</pre>
      </details>
    </>
  );
}
