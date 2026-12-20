import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Coffee, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Approval } from "../api/client";
import { typing } from "../keys";
import { InboxRow, KIND, actLabel, decidable, stageLink, useApprove } from "../components/InboxItem";
import { Empty, ErrorBox, Skeleton, StatusPill } from "../components/ui";
import { ago } from "../format";
import { useSession } from "../session";
import { stageName } from "../stages";
import { useToast } from "../toast";

/** The inbox: a list and a preview, so people can clear it from the keyboard. */
export function InboxPage() {
  const { api, has } = useSession();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["inbox"], queryFn: api.inbox, refetchInterval: 4000 });
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const items = (q.data ?? []).filter((a) => scope === "all" || has(a.role));
  const [selId, setSelId] = useState<string>();
  const sel = items.find((a) => a.id === selId) ?? items[0];
  const approve = useApprove();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || !items.length) return;
      const idx = Math.max(0, items.findIndex((a) => a.id === sel?.id));
      if (e.key === "j" || e.key === "ArrowDown") setSelId(items[Math.min(idx + 1, items.length - 1)].id);
      else if (e.key === "k" || e.key === "ArrowUp") setSelId(items[Math.max(idx - 1, 0)].id);
      else if (e.key === "Enter" && sel) nav(stageLink(sel));
      else if (e.key === "a" && sel && decidable(sel) && has(sel.role)) approve.mutate(sel);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, sel, nav, approve, has]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="display">Inbox</h1>
          <p className="lead" style={{ marginTop: 8 }}>
            Everything waiting on a person: approvals, and agents that need information before they can start.
          </p>
        </div>
        <div className="seg" role="group" aria-label="Whose items">
          <button type="button" aria-pressed={scope === "mine"} onClick={() => setScope("mine")}>
            For me
          </button>
          <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>
            Everyone
          </button>
        </div>
      </header>
      {q.isError && <ErrorBox error={q.error} />}
      {q.isPending && <Skeleton h={240} r={18} />}
      {q.data && items.length === 0 && (
        <Empty icon={Coffee} title="Nothing is waiting on you.">
          New decisions and questions from agents appear here.
        </Empty>
      )}
      {items.length > 0 && (
        <div className="split">
          <div>
            <div className="list">
              {items.map((a) => (
                <InboxRow key={a.id} a={a} compact selected={a.id === sel?.id} onSelect={() => setSelId(a.id)} />
              ))}
            </div>
            <p className="tiny muted" style={{ marginTop: 10 }}>
              <kbd>J</kbd> <kbd>K</kbd> to move · <kbd>A</kbd> to approve · <kbd>Enter</kbd> to open
            </p>
          </div>
          {sel && <Preview key={sel.id} a={sel} />}
        </div>
      )}
    </div>
  );
}

function Preview({ a }: { a: Approval }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const approve = useApprove();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const st = useQuery({ queryKey: ["stage", a.run_id, a.stage, a.story_id], queryFn: () => api.getStage(a.run_id, a.stage, a.story_id) });
  const reject = useMutation({
    mutationFn: () => api.decide(a.id, { decision: "reject", reason: reason.trim() }),
    onSuccess: () => {
      toast(`Rejected ${stageName(a.stage)} · ${a.run_title}`);
      qc.invalidateQueries({ queryKey: ["inbox"] });
      qc.invalidateQueries({ queryKey: ["runs"] });
    },
  });
  const k = KIND[a.kind] ?? KIND.approval;
  const mine = has(a.role);
  const report = st.data?.readiness[0];
  const missing = report?.items.filter((i) => i.status === "fail") ?? [];
  const review = (st.data?.output as { review?: { summary: string; questions: { question: string; blocking: boolean }[] } } | undefined)?.review;
  return (
    <section className="card preview" aria-label="Preview">
      <div className="card-pad">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className={`pill ${k.tone}`}>
            <k.Icon aria-hidden /> {k.label}
          </span>
          <span className="tiny muted">waiting {ago(a.created_at)}</span>
        </div>
        <h2 className="h1" style={{ marginTop: 14 }}>
          {a.run_title}
        </h2>
        <div className="small muted" style={{ marginTop: 4 }}>
          Stage {a.stage} · {stageName(a.stage)}{a.story_id ? ` · story ${a.story_id}` : ""}
          {a.version ? ` · version ${a.version}` : ""} · for the {a.role} role
        </div>
        {a.summary && <p style={{ marginTop: 14 }}>{a.summary}.</p>}

        {st.isPending && <Skeleton h={80} />}
        {a.kind === "needs_input" && missing.length > 0 && (
          <div className="stack" style={{ marginTop: 8 }}>
            {missing.map((i) => (
              <div key={i.id} className="q blocking">
                <div className="tiny muted">{i.title}</div>
                <div className="q-text">{i.question || i.evidence}</div>
              </div>
            ))}
          </div>
        )}
        {a.kind === "approval" && review && (
          <div style={{ marginTop: 8 }}>
            <p className="muted">{review.summary}</p>
            <ul className="small" style={{ paddingLeft: 18 }}>
              {review.questions.slice(0, 3).map((x, i) => (
                <li key={i}>
                  {x.blocking && <StatusPill status="needs_input" label="Blocking" />} {x.question}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="divider" style={{ margin: 0 }} />
      <div className="card-pad">
        {!mine ? (
          <p className="small muted">Waiting on someone with the {a.role} role.</p>
        ) : rejecting ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reject.mutate();
            }}
          >
            <label className="field" htmlFor="why" style={{ marginTop: 0 }}>
              Why are you rejecting it? This stops the run.
            </label>
            <textarea id="why" className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            <div className="row" style={{ marginTop: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-ghost" onClick={() => setRejecting(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-danger" disabled={!reason.trim() || reject.isPending}>
                Reject
              </button>
            </div>
          </form>
        ) : decidable(a) ? (
          <div className="row">
            <button type="button" className="btn btn-ghost btn-danger" onClick={() => setRejecting(true)}>
              <X size={15} aria-hidden /> Reject
            </button>
            <span className="grow" />
            <Link to={stageLink(a)} className="btn">
              Open stage
            </Link>
            <button type="button" className="btn btn-primary" onClick={() => approve.mutate(a)} disabled={approve.isPending}>
              <Check size={15} aria-hidden /> {actLabel(a)} <kbd>A</kbd>
            </button>
          </div>
        ) : (
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <Link to={stageLink(a)} className="btn btn-primary">
              {a.kind === "needs_input" ? "Answer the agent" : "Open"} <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        )}
        {(reject.isError || approve.isError) && <ErrorBox error={reject.error ?? approve.error} />}
      </div>
    </section>
  );
}
