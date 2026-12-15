import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Approval } from "../api/client";
import { useSession } from "../session";
import { ErrorBox } from "../components/ui";
import { ago } from "../format";

const ROLE_FOR_STAGE: Record<number, string> = { 1: "pm", 2: "tech-lead", 3: "tech-lead", 6: "service-owner", 11: "service-owner", 12: "sre" };
const CHECKPOINT: Record<number, string> = { 1: "PRD review", 2: "Design", 3: "Backlog", 6: "Readiness fixes", 11: "Merge", 12: "Promote to production" };

export function InboxPage() {
  const { api } = useSession();
  const q = useQuery({ queryKey: ["inbox"], queryFn: api.inbox, refetchInterval: 5000 });
  return (
    <>
      <h1>Inbox</h1>
      <p className="sub">Everything waiting on a decision. Agents don't continue past a checkpoint until someone decides.</p>
      {q.isPending && <p className="muted">Loading…</p>}
      {q.isError && <ErrorBox error={q.error} />}
      {q.data?.length === 0 && <div className="empty">Nothing is waiting on a decision.</div>}
      {q.data?.map((a) => <ApprovalCard key={a.id} a={a} />)}
    </>
  );
}

function ApprovalCard({ a }: { a: Approval }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const m = useMutation({
    mutationFn: (d: { decision: "approve" | "reject"; reason?: string }) => api.decide(a.id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["inbox"] });
      qc.invalidateQueries({ queryKey: ["runs"] });
      qc.invalidateQueries({ queryKey: ["run", a.run_id] });
    },
  });
  const role = ROLE_FOR_STAGE[a.stage];
  const allowed = role ? has(role) : false;
  return (
    <section className="card" aria-label={`${CHECKPOINT[a.stage] ?? "Stage " + a.stage} for ${a.run_title}`}>
      <div className="page-head">
        <div>
          <span className="tag tag-blue">
            {a.stage} · {CHECKPOINT[a.stage] ?? "Checkpoint"}
          </span>{" "}
          <Link to={`/runs/${a.run_id}`}>
            <b>{a.run_title}</b>
          </Link>
          <div className="muted small">
            {a.summary} · waiting {ago(a.created_at)}
          </div>
        </div>
        {allowed && !rejecting && (
          <div className="actions">
            <button className="btn danger" type="button" onClick={() => setRejecting(true)} disabled={m.isPending}>
              Reject with reason
            </button>
            <button className="btn primary" type="button" onClick={() => m.mutate({ decision: "approve" })} disabled={m.isPending}>
              {m.isPending ? "Saving…" : "Approve"}
            </button>
          </div>
        )}
      </div>
      {!allowed && <p className="muted small">This checkpoint needs the {role} role.</p>}
      {rejecting && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate({ decision: "reject", reason: reason.trim() });
          }}
        >
          <label htmlFor={`reason-${a.id}`}>Why are you rejecting it?</label>
          <textarea id={`reason-${a.id}`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} required />
          <div className="actions">
            <button className="btn" type="button" onClick={() => setRejecting(false)}>
              Cancel
            </button>
            <button className="btn danger" type="submit" disabled={!reason.trim() || m.isPending}>
              Reject
            </button>
          </div>
        </form>
      )}
      {m.isError && <ErrorBox error={m.error} />}
    </section>
  );
}
