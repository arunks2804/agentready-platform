import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Bot,
  Check,
  CircleHelp,
  Coins,
  Cpu,
  GitCompare,
  History,
  Hourglass,
  MessageSquare,
  PenLine,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { Approval, MRDOutput, PRDOutput, Readiness, StageDetail, StageEventIn } from "../api/client";
import { foldDiff, lineDiff, mainText } from "../diff";
import { ago, money, plural } from "../format";
import { typing } from "../keys";
import { useSession } from "../session";
import { LIVE_STAGES, STAGE_INFO, stageGroup, stageName, stageRole } from "../stages";
import { useToast } from "../toast";
import { MRDView, PRDView } from "./StageOutputs";
import { Avatar, ErrorBox, Loading, StatusPill } from "./ui";

type Tab = "output" | "readiness" | "discussion" | "versions";

const AGENT_NAME: Record<string, string> = {
  "research-agent": "Research Agent",
  "prd-reviewer": "PRD Reviewer",
};

export function StagePanel({ runId, number, finished }: { runId: string; number: number; finished: boolean }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("output");
  const q = useQuery({
    queryKey: ["stage", runId, number],
    queryFn: () => api.getStage(runId, number),
    refetchInterval: (query) => (["running", "checking"].includes(query.state.data?.status ?? "running") ? 1500 : 4000),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["stage", runId, number] });
    qc.invalidateQueries({ queryKey: ["run", runId] });
    qc.invalidateQueries({ queryKey: ["inbox"] });
    qc.invalidateQueries({ queryKey: ["runs"] });
  };
  // Keep the run header and rail in step with this stage as it changes.
  const changed = q.data ? `${q.data.status}:${q.data.current_version}:${q.data.approved_version}` : "";
  useEffect(() => {
    if (!changed) return;
    qc.invalidateQueries({ queryKey: ["run", runId] });
    qc.invalidateQueries({ queryKey: ["inbox"] });
  }, [changed, qc, runId]);
  // When the agent needs information, open the Readiness tab: that's where it's answered.
  const status = q.data?.status;
  useEffect(() => {
    if (status === "needs_input") setTab("readiness");
  }, [status]);

  const send = useMutation({
    mutationFn: (body: StageEventIn) => api.stageEvent(runId, number, body),
    onSuccess: (_e, body) => {
      toast(
        { change: "Change requested: the agent is on it", answer: "Answers sent: the PRD is being updated", edit: "Saved as a new version", resolve: "Sent: checking again", retry: "Retrying" }[
          body.kind
        ] ?? "Sent",
      );
      if (body.kind !== "resolve") setTab("output");
      // Bring the "agent is working" state into view rather than leaving people on the old version.
      document.getElementById("stage-title")?.scrollIntoView({ behavior: "smooth", block: "center" });
      refresh();
    },
  });
  const decide = useMutation({
    mutationFn: ({ id, ...d }: { id: string; decision: "approve" | "reject"; reason?: string }) => api.decide(id, d),
    onSuccess: (_d, v) => {
      toast(v.decision === "approve" ? `Approved ${stageName(number)}` : `Rejected ${stageName(number)}`);
      refresh();
    },
  });

  const focusChange = () => {
    setTab("output");
    setTimeout(() => {
      const el = document.getElementById("change-text");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus();
    }, 60);
  };

  if (q.isPending)
    return (
      <section className="card card-pad">
        <Loading label="Loading stage" />
      </section>
    );
  if (q.isError) return <ErrorBox error={q.error} />;
  const s = q.data;
  const role = stageRole(number);
  const canChange = !finished && (has("pm") || has(role));
  const open = s.approvals.find((a) => a.status === "waiting");
  const report = s.readiness[0];
  const missing = report?.items.filter((i) => i.blocking && i.status === "fail").length ?? 0;
  const future = s.status === "pending" && number >= LIVE_STAGES;

  return (
    <>
      <section className="card" aria-labelledby="stage-title">
        <div className="stage-head">
          <div className="grow">
            <div className="eyebrow">
              Stage {s.number} · {stageGroup(s.number)}
            </div>
            <h2 id="stage-title" className="stage-title" style={{ marginTop: 6 }}>
              {s.name} <StatusPill status={s.status} />
            </h2>
            <div className="meta">
              {s.agent && (
                <span>
                  <Bot aria-hidden /> {AGENT_NAME[s.agent] ?? s.agent}
                </span>
              )}
              {s.model && (
                <span>
                  <Cpu aria-hidden /> {s.model}
                </span>
              )}
              {s.current_version > 0 && (
                <span>
                  <History aria-hidden /> v{s.current_version}
                  {s.approved_version ? ` · v${s.approved_version} approved` : ""}
                </span>
              )}
              {s.cost_usd > 0 && (
                <span className="num">
                  <Coins aria-hidden /> {money(s.cost_usd)}
                </span>
              )}
            </div>
          </div>
          {canChange && s.output && (
            <div className="row">
              <button className="btn btn-ghost" type="button" onClick={focusChange}>
                <MessageSquare size={15} aria-hidden /> Request change
              </button>
            </div>
          )}
        </div>

        <StateNotice s={s} open={open} canChange={canChange} onRetry={() => send.mutate({ kind: "retry" })} onAnswer={() => setTab("readiness")} busy={send.isPending} />
        {decide.isError && <div style={{ margin: "12px 22px 0" }}><ErrorBox error={decide.error} /></div>}
        {send.isError && <div style={{ margin: "12px 22px 0" }}><ErrorBox error={send.error} /></div>}

        {future ? (
          <div className="panel">
            <div className="empty" style={{ textAlign: "left", display: "flex", gap: 16, alignItems: "center" }}>
              <div className="blob" style={{ margin: 0 }}>
                <Sparkles size={24} aria-hidden />
              </div>
              <div>
                <div className="serif" style={{ fontSize: 22, color: "var(--ink)" }}>
                  Coming next
                </div>
                <div>{STAGE_INFO[number]}</div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div role="tablist" className="tabs" aria-label="Stage views" style={{ marginTop: 10 }}>
              {(
                [
                  ["output", "Output", null],
                  ["readiness", "Readiness", report ? (report.ready ? { text: "✓", cls: "ok" } : { text: `${missing} missing`, cls: "warn" }) : null],
                  ["discussion", "Discussion", s.events.length ? { text: String(s.events.length), cls: "" } : null],
                  ["versions", "Versions", s.versions.length ? { text: String(s.versions.length), cls: "" } : null],
                ] as [Tab, string, { text: string; cls: string } | null][]
              ).map(([t, label, badge]) => (
                <button key={t} role="tab" type="button" aria-selected={tab === t} className="tab" onClick={() => setTab(t)}>
                  {label}
                  {badge && <span className={`badge ${badge.cls}`}>{badge.text}</span>}
                </button>
              ))}
            </div>
            <div className="panel" role="tabpanel">
              {tab === "output" && <OutputTab s={s} canChange={canChange} send={send.mutate} busy={send.isPending} />}
              {tab === "readiness" && <ReadinessTab reports={s.readiness} canResolve={canChange && s.status === "needs_input"} send={send.mutate} busy={send.isPending} />}
              {tab === "discussion" && <DiscussionTab runId={runId} s={s} onAsked={refresh} />}
              {tab === "versions" && <VersionsTab runId={runId} s={s} />}
            </div>
          </>
        )}
      </section>
      {open && open.kind === "approval" && has(open.role) && (
        <DecisionBar a={open} stage={s} onDecide={(d) => decide.mutate({ id: open.id, ...d })} busy={decide.isPending} onChange={focusChange} />
      )}
      {open && open.kind === "approval" && !has(open.role) && (
        <p className="small muted" style={{ textAlign: "center", marginTop: 14 }}>
          Waiting on the {open.role} role.
        </p>
      )}
    </>
  );
}

function Elapsed({ since }: { since?: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!since) return null;
  const s = Math.max(0, Math.round((Date.now() - new Date(since).getTime()) / 1000));
  return <span className="num">{s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`}</span>;
}

function StateNotice({ s, open, canChange, onRetry, onAnswer, busy }: { s: StageDetail; open?: Approval; canChange: boolean; onRetry: () => void; onAnswer: () => void; busy: boolean }) {
  const agent = AGENT_NAME[s.agent ?? s.readiness[0]?.agent ?? ""] ?? "The agent";
  switch (s.status) {
    case "checking":
      return (
        <div className="working" role="status">
          <span className="orb" aria-hidden />
          <div>
            <b>Checking readiness</b>
            <div className="small" style={{ color: "var(--ink-2)" }}>
              Making sure the agent has what it needs before it starts.
            </div>
          </div>
        </div>
      );
    case "running":
      return (
        <div className="working" role="status">
          <span className="orb" aria-hidden />
          <div className="grow">
            <b>{agent} is working</b>
            <div className="small" style={{ color: "var(--ink-2)" }}>
              {s.number === 0 ? "Searching the web, reading sources and writing the MRD." : "Reading the PRD and checking it against the template."} This page updates on its own.
            </div>
          </div>
          <span className="small" style={{ color: "var(--ink-2)" }}>
            <Elapsed since={s.started_at} />
          </span>
        </div>
      );
    case "needs_input":
      return (
        <div className="notice t-rose">
          <CircleHelp aria-hidden />
          <div className="grow">
            <b>{agent} needs information before it can start.</b> Answer what's missing, or accept the risk and let it continue.
          </div>
          {canChange && (
            <button className="btn btn-sm btn-primary" type="button" onClick={onAnswer}>
              Answer <ArrowRight size={14} aria-hidden />
            </button>
          )}
        </div>
      );
    case "stale":
      return (
        <div className="notice t-honey">
          <RotateCcw aria-hidden />
          <div>
            <b>An earlier stage changed.</b> This stage re-runs when the pipeline reaches it.
          </div>
        </div>
      );
    case "failed":
      return (
        <div className="notice t-rose">
          <TriangleAlert aria-hidden />
          <div className="grow">
            <b>The agent failed.</b> {s.error}
          </div>
          {canChange && open?.kind === "failed" && (
            <button className="btn btn-sm btn-primary" type="button" onClick={onRetry} disabled={busy}>
              <RotateCcw size={14} aria-hidden /> Retry
            </button>
          )}
        </div>
      );
    case "skipped":
      return (
        <div className="notice t-stone">
          <Hourglass aria-hidden />
          <div>Skipped: this run started from a PRD.</div>
        </div>
      );
    case "pending":
      return s.number < LIVE_STAGES ? (
        <div className="notice t-stone">
          <Hourglass aria-hidden />
          <div>Not started yet. {STAGE_INFO[s.number]}</div>
        </div>
      ) : null;
    default:
      return null;
  }
}

/** The one decision this stage is waiting for, always within reach at the bottom of the screen. */
function DecisionBar({ a, stage, onDecide, busy, onChange }: { a: Approval; stage: StageDetail; onDecide: (d: { decision: "approve" | "reject"; reason?: string }) => void; busy: boolean; onChange: () => void }) {
  const { user } = useSession();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !typing(e) && !busy && !rejecting) {
        e.preventDefault();
        onDecide({ decision: "approve" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDecide, busy, rejecting]);
  return (
    <div className="decide-bar" role="region" aria-label="Decision">
      {rejecting ? (
        <form
          className="row grow"
          onSubmit={(e) => {
            e.preventDefault();
            onDecide({ decision: "reject", reason: reason.trim() });
          }}
        >
          <label className="visually-hidden" htmlFor="reject-reason">
            Why are you rejecting it? This stops the run.
          </label>
          <textarea id="reject-reason" className="input grow" rows={1} placeholder="Why are you rejecting it? This stops the run." value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <button className="btn" type="button" onClick={() => setRejecting(false)}>
            Cancel
          </button>
          <button className="btn btn-danger" type="submit" disabled={!reason.trim() || busy} style={{ color: "#ffb3bf" }}>
            Reject
          </button>
        </form>
      ) : (
        <>
          <Avatar name={user} size={28} ring />
          <div className="grow">
            <div style={{ fontWeight: 600 }}>
              Your call: {stage.name} v{a.version}
            </div>
            <div className="who">{stage.summary || a.summary}</div>
          </div>
          <button className="btn btn-sm" type="button" onClick={() => setRejecting(true)} disabled={busy}>
            <X size={14} aria-hidden /> Reject…
          </button>
          <button className="btn btn-sm" type="button" onClick={onChange} disabled={busy}>
            <MessageSquare size={14} aria-hidden /> Request change
          </button>
          <button className="btn btn-brand" type="button" onClick={() => onDecide({ decision: "approve" })} disabled={busy}>
            <Check size={15} aria-hidden /> {busy ? "Saving…" : `Approve v${a.version}`} <kbd>⌘↩</kbd>
          </button>
        </>
      )}
    </div>
  );
}

type Send = (body: StageEventIn) => void;

function OutputTab({ s, canChange, send, busy }: { s: StageDetail; canChange: boolean; send: Send; busy: boolean }) {
  const [mode, setMode] = useState<"none" | "edit">("none");
  const [text, setText] = useState("");
  const [draft, setDraft] = useState("");
  const [jsonError, setJsonError] = useState("");
  const out = s.output as Record<string, unknown> | undefined;

  function startEdit() {
    setDraft(s.number === 1 ? String(out?.prd ?? "") : s.number === 0 ? String(out?.prd_draft ?? "") : JSON.stringify(out, null, 2));
    setMode("edit");
  }
  function saveEdit() {
    let output: Record<string, unknown>;
    if (s.number === 1) output = { ...out, prd: draft };
    else if (s.number === 0) output = { ...out, prd_draft: draft };
    else {
      try {
        output = JSON.parse(draft);
      } catch {
        setJsonError("That isn't valid JSON.");
        return;
      }
    }
    send({ kind: "edit", output, text: text.trim() || undefined });
    setMode("none");
    setText("");
  }

  return (
    <div>
      {canChange && out && mode === "none" && (
        <form
          className="composer"
          style={{ marginTop: 0, marginBottom: 22 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            send({ kind: "change", text: text.trim() });
            setText("");
          }}
        >
          <label className="visually-hidden" htmlFor="change-text">
            What should change? The agent re-runs with your request and makes a new version.
          </label>
          <textarea
            id="change-text"
            rows={1}
            placeholder={`Ask the agent to change something… e.g. “${s.number === 0 ? "Add a competitor: Mollie" : "Drop the SMS requirement"}”`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            maxLength={5000}
          />
          <div className="composer-foot">
            <span className="tiny muted">The agent re-runs with your request and makes v{s.current_version + 1}. Later stages update.</span>
            <div className="row">
              <button className="btn btn-sm btn-ghost" type="button" onClick={startEdit}>
                <PenLine size={14} aria-hidden /> Edit by hand
              </button>
              <button className="btn btn-sm btn-primary" type="submit" disabled={busy || !text.trim()}>
                <Send size={13} aria-hidden /> Send change request
              </button>
            </div>
          </div>
        </form>
      )}
      {mode === "edit" && (
        <div className="stack" style={{ marginBottom: 22 }}>
          <label className="field" htmlFor="edit-text" style={{ margin: 0 }}>
            {s.number === 1 ? "The PRD" : s.number === 0 ? "The drafted PRD" : "The output (JSON)"}
          </label>
          <textarea id="edit-text" className="input mono" rows={20} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <input className="input" aria-label="Note (optional)" placeholder="What did you change? (optional)" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
          {jsonError && <ErrorBox error={new Error(jsonError)} />}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button className="btn btn-ghost" type="button" onClick={() => setMode("none")}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={saveEdit} disabled={busy}>
              Save as v{s.current_version + 1}
            </button>
          </div>
        </div>
      )}
      {!out ? (
        <p className="muted">{["running", "checking"].includes(s.status) ? "The output appears here when the agent finishes." : "No output yet."}</p>
      ) : s.number === 0 && out.mrd ? (
        <MRDView out={out as unknown as MRDOutput} />
      ) : s.number === 1 && out.review ? (
        <PRDView key={s.current_version} out={out as unknown as PRDOutput} canAnswer={canChange && mode === "none"} busy={busy} onAnswer={(answers) => send({ kind: "answer", answers })} />
      ) : (
        <pre className="diff">{JSON.stringify(out, null, 2)}</pre>
      )}
    </div>
  );
}

function ReadinessTab({ reports, canResolve, send, busy }: { reports: Readiness[]; canResolve: boolean; send: Send; busy: boolean }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [risks, setRisks] = useState<Record<string, string>>({});
  const [accepting, setAccepting] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState("");
  if (!reports.length) return <p className="muted">The readiness check runs before the agent starts.</p>;
  const [latest, ...older] = reports;
  const a = Object.entries(answers).filter(([, v]) => v.trim()).map(([item_id, answer]) => ({ item_id, answer: answer.trim() }));
  const r = Object.entries(risks).filter(([id, v]) => accepting[id] && v.trim()).map(([item_id, reason]) => ({ item_id, reason: reason.trim() }));
  const agent = AGENT_NAME[latest.agent] ?? latest.agent;
  return (
    <div style={{ maxWidth: 760 }}>
      <div className="row" style={{ marginBottom: 14 }}>
        <span className="item-icon t-lav">
          <ShieldCheck aria-hidden />
        </span>
        <div className="grow">
          <div style={{ fontWeight: 600 }}>
            Before the {agent} started, it checked {plural(latest.items.length, "thing")}.
          </div>
          <div className="small muted">
            {ago(latest.created_at)}
            {latest.cost_usd > 0 ? ` · ${money(latest.cost_usd)}` : ""}
          </div>
        </div>
        <StatusPill status={latest.ready ? "pass" : "needs_input"} label={latest.ready ? "Ready" : "Blocked"} />
      </div>
      <ul className="checklist">
        {latest.items.map((i) => (
          <li key={i.id} className={`ck ${i.status}`}>
            <span className={`ck-icon t-${i.status === "fail" ? "rose" : i.status === "warn" || i.status === "accepted" ? "honey" : "sage"}`}>
              {i.status === "fail" ? <X aria-hidden /> : i.status === "warn" ? <TriangleAlert aria-hidden /> : <Check aria-hidden />}
            </span>
            <div>
              <div className="ck-title">
                {i.title}
                {i.status !== "pass" && <StatusPill status={i.status} />}
                {!i.blocking && <span className="chip">optional</span>}
              </div>
              <div className="tiny muted">
                {i.kind} · owner: {i.owner_role}
              </div>
            </div>
            {(i.evidence || i.answer || (i.question && i.status === "fail")) && (
              <div className="ck-body">
                {i.evidence && <div>{i.evidence}</div>}
                {i.answer && <div>Answer: {i.answer}</div>}
                {i.question && i.status === "fail" && (
                  <div style={{ marginTop: 6, fontWeight: 500, color: "var(--ink)" }}>
                    <CircleHelp size={13} style={{ verticalAlign: -2 }} aria-hidden /> {i.question}
                  </div>
                )}
              </div>
            )}
            {canResolve && i.status === "fail" && (
              <div className="ck-body stack" style={{ gap: 8, marginTop: 8 }}>
                <textarea
                  className="input"
                  aria-label={`Answer for ${i.title}`}
                  rows={2}
                  placeholder={i.question || "Give the agent what it needs"}
                  value={answers[i.id] ?? ""}
                  onChange={(e) => setAnswers({ ...answers, [i.id]: e.target.value })}
                />
                <label className="check">
                  <input type="checkbox" checked={!!accepting[i.id]} onChange={(e) => setAccepting({ ...accepting, [i.id]: e.target.checked })} /> Accept the risk instead
                </label>
                {accepting[i.id] && (
                  <input
                    className="input"
                    aria-label={`Why accept the risk for ${i.title}`}
                    placeholder="Why it's fine to go on without it"
                    value={risks[i.id] ?? ""}
                    onChange={(e) => setRisks({ ...risks, [i.id]: e.target.value })}
                  />
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {canResolve && (
        <form
          style={{ marginTop: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            send({ kind: "resolve", answers: a, accepted_risks: r, text: note.trim() || undefined });
            setAnswers({});
            setRisks({});
            setAccepting({});
            setNote("");
          }}
        >
          <label className="field" htmlFor="resolve-note">
            Anything else the agent should know (optional)
          </label>
          <textarea id="resolve-note" className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={5000} />
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
            <button className="btn btn-primary" type="submit" disabled={busy || (!a.length && !r.length && !note.trim())}>
              <ShieldCheck size={15} aria-hidden /> Send and check again
            </button>
          </div>
        </form>
      )}
      {older.length > 0 && (
        <details style={{ marginTop: 18 }}>
          <summary className="small muted" style={{ cursor: "pointer" }}>
            {plural(older.length, "earlier check")}
          </summary>
          <ul className="small" style={{ paddingLeft: 18 }}>
            {older.map((o) => (
              <li key={o.id}>
                {ago(o.created_at)}: {o.ready ? "ready" : `blocked by ${o.items.filter((i) => i.blocking && i.status === "fail").map((i) => i.title).join(", ")}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

const EVENT_TEXT: Record<string, string> = {
  ask: "asked",
  change: "requested a change",
  answer: "answered the review",
  edit: "edited the output",
  resolve: "gave the agent what it needed",
  retry: "retried",
  approve: "approved",
  reject: "rejected",
  pause: "paused the run",
  resume: "resumed the run",
  mode: "changed how the run proceeds",
};
const ASKERS = ["pm", "tech-lead", "service-owner", "sre"];

function DiscussionTab({ runId, s, onAsked }: { runId: string; s: StageDetail; onAsked: () => void }) {
  const { api, has } = useSession();
  const [question, setQuestion] = useState("");
  const ask = useMutation({ mutationFn: (qn: string) => api.ask(runId, s.number, qn), onSuccess: onAsked });
  const canAsk = ASKERS.some(has);
  const submit = () => {
    if (!question.trim() || !s.output) return;
    ask.mutate(question.trim());
    setQuestion("");
  };
  return (
    <div style={{ maxWidth: 760 }}>
      {s.events.length === 0 && !ask.isPending && <p className="muted">No discussion yet. Ask the agent why it did something; asking never changes the output.</p>}
      <div className="thread">
        {s.events.map((e) => {
          const p = (e.payload ?? {}) as Record<string, unknown>;
          const answers = Array.isArray(p.answers) ? (p.answers as { question?: string; item_id?: string; answer?: string }[]) : [];
          return (
            <div key={e.id}>
              <div className="msg">
                <Avatar name={e.actor} />
                <div>
                  <div className="msg-head">
                    <b>{e.actor}</b> {EVENT_TEXT[e.kind] ?? e.kind} · {ago(e.created_at)}
                  </div>
                  {(e.text || answers.length > 0) && (
                    <div className="bubble">
                      {e.text}
                      {answers.map((a, i) => (
                        <div key={i} className="small" style={{ marginTop: e.text || i ? 6 : 0 }}>
                          <b>{a.question ?? a.item_id}</b> {a.answer}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {e.kind === "ask" && typeof p.answer === "string" && (
                <div className="msg" style={{ marginTop: 10 }}>
                  <span className="avatar" style={{ background: "var(--grad)" }} aria-hidden>
                    <Sparkles size={13} />
                  </span>
                  <div>
                    <div className="msg-head">
                      <b>{AGENT_NAME[s.agent ?? ""] ?? "Agent"}</b> answered
                    </div>
                    <div className="bubble agent">{p.answer}</div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {ask.isPending && (
          <div className="msg">
            <span className="avatar" style={{ background: "var(--grad)" }} aria-hidden>
              <Sparkles size={13} />
            </span>
            <div className="bubble agent muted">Thinking…</div>
          </div>
        )}
      </div>
      {canAsk && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="visually-hidden" htmlFor="ask">
            Ask about this stage (doesn't change it)
          </label>
          <textarea
            id="ask"
            rows={2}
            placeholder={s.output ? "Ask about this stage… it won't change anything" : "You can ask once the agent has produced an output"}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                submit();
              }
            }}
            maxLength={5000}
            disabled={!s.output}
          />
          <div className="composer-foot">
            <span className="tiny muted">
              <kbd>⌘</kbd> <kbd>Enter</kbd> to send
            </span>
            <button className="btn btn-sm btn-primary" type="submit" disabled={ask.isPending || !question.trim() || !s.output}>
              {ask.isPending ? "Asking…" : "Ask"}
            </button>
          </div>
          {ask.isError && <ErrorBox error={ask.error} />}
        </form>
      )}
    </div>
  );
}

function VersionsTab({ runId, s }: { runId: string; s: StageDetail }) {
  const { api } = useSession();
  const latest = s.versions.length ? s.versions[s.versions.length - 1].version : 0;
  const [a, setA] = useState(Math.max(1, latest - 1));
  const [b, setB] = useState(latest);
  const va = useQuery({ queryKey: ["version", runId, s.number, a], queryFn: () => api.getVersion(runId, s.number, a), enabled: latest > 1 });
  const vb = useQuery({ queryKey: ["version", runId, s.number, b], queryFn: () => api.getVersion(runId, s.number, b), enabled: latest > 1 });
  if (!s.versions.length) return <p className="muted">No versions yet.</p>;
  return (
    <div>
      <ol className="stack" style={{ listStyle: "none", padding: 0, margin: 0, maxWidth: 760 }}>
        {[...s.versions].reverse().map((v) => (
          <li key={v.version} className="row" style={{ alignItems: "flex-start", gap: 14 }}>
            <span className="ring-in" style={{ width: 34, height: 34, flex: "none", ...(v.version === s.approved_version ? { background: "var(--ink)", color: "#fff", borderColor: "var(--ink)" } : {}) }}>
              v{v.version}
            </span>
            <div className="grow">
              <div className="row" style={{ gap: 8 }}>
                <b>{v.source === "agent" ? AGENT_NAME[v.agent ?? ""] ?? v.agent ?? "Agent" : v.created_by}</b>
                {v.source === "human" && <span className="chip">edited by hand</span>}
                {v.version === s.approved_version && <StatusPill status="approved" />}
                <span className="tiny muted">{ago(v.created_at)}</span>
              </div>
              <div className="small" style={{ color: "var(--ink-2)" }}>
                {v.summary}
              </div>
              {v.reason && <div className="small muted">Because: “{v.reason}”</div>}
            </div>
            <span className="small muted num">{money(v.cost_usd)}</span>
          </li>
        ))}
      </ol>
      {latest > 1 && (
        <>
          <div className="row" style={{ margin: "26px 0 10px" }}>
            <GitCompare size={16} aria-hidden />
            <b>Compare</b>
            <select className="input" style={{ width: 80 }} aria-label="From version" value={a} onChange={(e) => setA(Number(e.target.value))}>
              {s.versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version}
                </option>
              ))}
            </select>
            <span className="muted">with</span>
            <select className="input" style={{ width: 80 }} aria-label="To version" value={b} onChange={(e) => setB(Number(e.target.value))}>
              {s.versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version}
                </option>
              ))}
            </select>
          </div>
          {va.isError || vb.isError ? (
            <ErrorBox error={va.error ?? vb.error} />
          ) : va.data && vb.data ? (
            <DiffView a={mainText(s.number, va.data.output)} b={mainText(s.number, vb.data.output)} />
          ) : (
            <p className="muted">Loading versions…</p>
          )}
        </>
      )}
    </div>
  );
}

function DiffView({ a, b }: { a: string; b: string }) {
  const [all, setAll] = useState(false);
  const lines = lineDiff(a, b);
  const added = lines.filter((l) => l.kind === "add").length;
  const removed = lines.filter((l) => l.kind === "del").length;
  const chunks = all ? lines : foldDiff(lines);
  return (
    <>
      <div className="row small" style={{ marginBottom: 8 }}>
        <span style={{ color: "#1f5a34" }}>+{added}</span>
        <span style={{ color: "#8f2232" }}>−{removed}</span>
        <span className="muted grow">{added || removed ? "lines changed" : "No differences"}</span>
        <button className="btn btn-sm btn-ghost" type="button" onClick={() => setAll(!all)}>
          {all ? "Show changes only" : "Show whole document"}
        </button>
      </div>
      <div className="diff" aria-label="Differences" role="region">
        {chunks.map((l, i) =>
          l.kind === "gap" ? (
            <button key={i} type="button" className="dl-gap" onClick={() => setAll(true)}>
              ⋯ {plural(l.count, "unchanged line")}
            </button>
          ) : (
            <div key={i} className={`dl dl-${l.kind}`}>
              {l.kind === "add" ? "+ " : l.kind === "del" ? "− " : "  "}
              {l.text}
            </div>
          ),
        )}
      </div>
    </>
  );
}
