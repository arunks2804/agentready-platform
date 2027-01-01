import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePageChat } from "../components/chatPanelContext";
import type { ReactNode } from "react";
import { Bug, Eye, FileText, Flag, Globe, Lightbulb, Link2, Package, Pause, Play, Search, SlidersHorizontal, Zap } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { BugReport, Control, Mode, RunDetail, RunScope } from "../api/client";
import type { BreakdownOutput, Story } from "../api/outputs";
import { Markdown } from "../components/Markdown";
import { StagePanel } from "../components/StagePanel";
import { ErrorBox, Loading, Rail, StatusDot, StatusPill } from "../components/ui";
import { ago, money, plural } from "../format";
import { isLive, isPerStory, LAST_LIVE, stageInfoIn, stageNameIn, stagesFor } from "../stages";
import { useSession } from "../session";
import { useToast } from "../toast";

const FINISHED = ["completed", "rejected", "failed"];
const MODES: { key: Mode; label: string; hint: string; Icon: typeof Eye }[] = [
  { key: "review", label: "Review", hint: "Pause after every stage for approval", Icon: Eye },
  { key: "autopilot", label: "Autopilot", hint: "Run end to end; still stops when information is missing", Icon: Zap },
  { key: "custom", label: "Custom", hint: "Pause only after the stages chosen for this run", Icon: SlidersHorizontal },
];

const ACTIVE = ["needs_input", "waiting", "failed", "running", "checking"];

/** Where to land: the stage that needs someone, else the one working, else the latest. */
function focusOf(run: RunDetail): { n: number; story: string } {
  for (const status of ACTIVE) {
    const s = run.stages.find((x) => x.status === status);
    if (s) return { n: s.number, story: s.story_id };
  }
  const last = [...run.stages].reverse().find((x) => x.status === "done");
  return last ? { n: last.number, story: last.story_id } : { n: run.current_stage, story: "" };
}

export function RunDetailPage() {
  const { runId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const { api } = useSession();
  // The run's chat opens in the side panel, which the stage fills itself (see StagePanel), from the Chat button in its bar.
  usePageChat({ thread: `run.${runId}`, title: "Run chat", intro: "", placeholder: "", canChange: false, own: true });
  const q = useQuery({
    queryKey: ["run", runId],
    queryFn: () => api.getRun(runId),
    refetchInterval: (query) => (FINISHED.includes(query.state.data?.status ?? "") ? false : 2500),
  });
  const hasStories = !!q.data?.stages.some((s) => s.story_id);
  const breakdown = useQuery({
    queryKey: ["stage", runId, 4, ""],
    queryFn: () => api.getStage(runId, 4),
    enabled: hasStories,
  });
  if (q.isPending)
    return (
      <div className="page">
        <Loading label="Loading run" />
      </div>
    );
  if (q.isError) return <ErrorBox error={q.error} />;
  const run = q.data;
  const focus = focusOf(run);
  const stageNo = params.has("stage") ? Number(params.get("stage")) : focus.n;
  const stories = ((breakdown.data?.output as unknown as BreakdownOutput | undefined)?.stories ?? []).filter((st) => run.stages.some((x) => x.story_id === st.id));
  const perStory = isPerStory(stageNo) && hasStories;
  const pickStory = (n: number) => {
    const list = run.stages.filter((x) => x.number === n && x.story_id);
    const active = ACTIVE.map((a) => list.find((x) => x.status === a)).find(Boolean);
    const inFocus = list.find((x) => x.story_id === focus.story);
    const lastDone = [...list].reverse().find((x) => x.status === "done");
    return (active ?? inFocus ?? lastDone ?? list[0])?.story_id ?? "";
  };
  const storyId = perStory ? (params.get("story") ?? pickStory(stageNo)) : "";
  const finished = FINISHED.includes(run.status);
  const select = (n: number, story?: string) => {
    params.set("stage", String(n));
    if (story) params.set("story", story);
    else params.delete("story");
    setParams(params, { replace: true });
  };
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
              {START_ICON[run.start_from]} {RUN_KIND[run.scope?.kind ?? "feature"]}, {START_TEXT[run.start_from]} by {run.created_by} · {ago(run.created_at)}
            </span>
            <RunProduct product={run.product} />
            <RunScopeMeta scope={run.scope} />
            {hasStories && <span>{plural(stories.length, "story", "stories")}</span>}
            <RunCost run={run} finished={finished} />
          </div>
          {!finished && <RunControls run={run} />}
          {isBuilt(run) && run.start_from !== "bug" && <ReportBug run={run} />}
        </div>
      </header>

      <div className="card rail-card">
        <Rail flow={run.flow} stages={run.stages} selected={stageNo} onSelect={(n) => select(n, isPerStory(n) && hasStories ? pickStory(n) : undefined)} />
        {hasStories && stories.length > 0 && <StoryBoard run={run} stories={stories} stage={stageNo} story={storyId} onSelect={select} />}
      </div>

      {perStory && stories.length > 0 && (
        <div className="story-tabs" role="tablist" aria-label={run.flow === "lean" ? "Pieces of work" : "Stories"}>
          {stories.map((st) => {
            const x = run.stages.find((y) => y.number === stageNo && y.story_id === st.id);
            return (
              <button key={st.id} role="tab" type="button" aria-selected={st.id === storyId} className="story-tab" onClick={() => select(stageNo, st.id)}>
                <span className="story-id mono">{st.id}</span>
                <span className="story-tab-title">{st.title}</span>
                {x && <StatusDot status={x.status} />}
              </button>
            );
          })}
        </div>
      )}

      {isLive(stageNo) ? (
        <StagePanel key={`${stageNo}:${storyId}`} flow={run.flow} runId={run.id} number={stageNo} story={storyId} finished={finished} stories={stories} />
      ) : (
        <section className="card card-pad" aria-label="Coming soon">
          <div className="eyebrow">Stage {stageNo} · coming soon</div>
          <h2 className="stage-title" style={{ marginTop: 6 }}>{stageNameIn(run.flow, stageNo)}</h2>
          <p className="muted" style={{ maxWidth: 620 }}>{stageInfoIn(run.flow, stageNo)}</p>
          <p className="small muted">This stage isn't built yet. A run finishes when {stageNameIn(run.flow, LAST_LIVE)} is approved.</p>
        </section>
      )}

      <details className="card card-pad" style={{ marginTop: 18 }}>
        <summary style={{ cursor: "pointer", fontWeight: 500 }}>{run.start_from !== "prd" ? "The idea, as written" : "The PRD, as supplied"}</summary>
        <div style={{ marginTop: 14 }}>{run.start_from !== "prd" ? <p className="lead">{run.brief}</p> : <Markdown text={run.prd} />}</div>
      </details>
    </div>
  );
}

/** Every story's progress through stages 6 to 14, one row each. */
function StoryBoard({ run, stories, stage, story, onSelect }: { run: RunDetail; stories: Story[]; stage: number; story: string; onSelect: (n: number, story: string) => void }) {
  const cols = stagesFor(run.flow).filter((d) => d.perStory);
  return (
    <div className="board" role="grid" aria-label={`${run.flow === "lean" ? "Pieces of work" : "Stories"} by stage`}>
      <div className="board-row board-head" role="row">
        <span role="columnheader">{run.flow === "lean" ? "Piece of work" : "Story"}</span>
        {cols.map((c) => (
          <span key={c.number} role="columnheader" className="board-col">
            {c.short}
          </span>
        ))}
      </div>
      {stories.map((st) => (
        <div key={st.id} className="board-row" role="row">
          <span role="rowheader" className="board-story">
            <span className="story-id mono">{st.id}</span> <span className="board-title">{st.title}</span>
          </span>
          {cols.map((c) => {
            const x = run.stages.find((y) => y.number === c.number && y.story_id === st.id);
            const sel = stage === c.number && story === st.id;
            return (
              <button key={c.number} role="gridcell" type="button" className={`board-cell${sel ? " sel" : ""}`} onClick={() => onSelect(c.number, st.id)} aria-label={`${st.id} ${c.name}: ${x?.status ?? "pending"}`} aria-current={sel || undefined}>
                <StatusDot status={x?.status ?? "pending"} />
              </button>
            );
          })}
        </div>
      ))}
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

type RunProductSnapshot = { id?: string; name?: string; look?: { design_system?: { name?: string; version?: number } } };

/** The product the run is for, and the design system version its look was taken from when it started. */
const RUN_KIND: Record<RunScope["kind"], string> = { product: "New product", initiative: "Initiative", feature: "Feature", change: "Change to a feature", bug: "Bug fix" };
const START_TEXT: Record<RunDetail["start_from"], string> = { idea: "researched from an idea", brief: "straight to the PRD from an idea", prd: "from a PRD", bug: "from a bug report" };
const START_ICON: Record<RunDetail["start_from"], ReactNode> = { idea: <Search aria-hidden />, brief: <Lightbulb aria-hidden />, prd: <FileText aria-hidden />, bug: <Bug aria-hidden /> };

/** A run is built once its architecture and repository (stages 3 and 5) are approved: there's code to fix. */
const isBuilt = (run: RunDetail) => [3, 5].every((n) => run.stages.some((x) => x.number === n && !x.story_id && x.approved_version > 0));

/** Report a bug in the feature: starts a lean run with one bug story that's reproduced by a failing test first. */
const BUG_KINDS: { value: NonNullable<BugReport["kind"]>; label: string }[] = [
  { value: "unsure", label: "Not sure: let Shipyard work it out (you confirm anything but code)" },
  { value: "code", label: "Code: it doesn't do what the spec and design say" },
  { value: "design", label: "Design: the screens themselves are wrong or hard to use" },
  { value: "architecture", label: "Architecture: the parts or key choices can't do what's needed" },
  { value: "spec", label: "Spec: it needs behaviour the spec never said" },
];

function ReportBug({ run }: { run: RunDetail }) {
  const { api, has } = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", what_happened: "", expected: "", steps: "" });
  const [kind, setKind] = useState<NonNullable<BugReport["kind"]>>("unsure");
  const send = useMutation({
    mutationFn: () => api.reportBug(run.id, { ...f, kind }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["runs"] });
      nav(`/runs/${r.id}`);
    },
  });
  if (!has("pm") && !has("tech-lead")) return null;
  const ready = f.title.trim() && f.what_happened.trim().length >= 5 && f.expected.trim().length >= 5;
  const field = (key: keyof typeof f, label: string, hint: string, area = true) => (
    <label className="stack" style={{ gap: 4 }}>
      <span className="small" style={{ fontWeight: 500 }}>{label}</span>
      {area ? (
        <textarea className="input" rows={2} maxLength={2000} placeholder={hint} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
      ) : (
        <input className="input" maxLength={120} placeholder={hint} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
      )}
    </label>
  );
  if (!open)
    return (
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        <Bug size={13} aria-hidden /> Report a bug
      </button>
    );
  return (
    <form className="card card-pad stack" style={{ gap: 10, width: "100%", marginTop: 10 }} aria-label="Report a bug"
      onSubmit={(e) => { e.preventDefault(); if (ready) send.mutate(); }}>
      <div className="eyebrow">Report a bug in {run.title}</div>
      <p className="small muted" style={{ margin: 0 }}>
        A code bug goes straight to the fix: a test that shows the bug first, then the fix in this feature's repository and a pull request for you to merge. A design, architecture or spec bug changes that first, with your approvals from there on.
      </p>
      {field("title", "What's wrong, in a few words", "Streak resets at midnight", false)}
      {field("what_happened", "What happened", "My 5-day streak went to 0 at midnight")}
      {field("expected", "What you expected", "The streak counts the day I worked out")}
      {field("steps", "How to make it happen (optional)", "Work out at 23:50, look again at 00:05")}
      <label className="stack" style={{ gap: 4 }}>
        <span className="small" style={{ fontWeight: 500 }}>Where is the fix?</span>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          {BUG_KINDS.filter((k) => run.flow === "lean" || (k.value !== "design" && k.value !== "spec")).map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
      </label>
      {send.isError && <ErrorBox error={send.error} />}
      <div className="row" style={{ gap: 8 }}>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!ready || send.isPending}>Start the fix</button>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

/** The company goal it serves, its markets, and where it came from. Nothing for older runs. */
function RunScopeMeta({ scope }: { scope?: RunScope }) {
  if (!scope) return null;
  return (
    <>
      {scope.goal && (
        <span title={scope.goal.why}>
          <Flag aria-hidden /> Goal: {scope.goal.title}
        </span>
      )}
      {!!scope.markets?.length && (
        <span>
          <Globe aria-hidden /> {scope.markets.join(", ")}
        </span>
      )}
      {scope.origin?.run_id && (
        <span>
          <Link2 aria-hidden /> <Link to={`/runs/${scope.origin.run_id}`}>{scope.origin.note || "From another run"}</Link>
        </span>
      )}
    </>
  );
}

function RunProduct({ product }: { product?: Record<string, unknown> }) {
  const p = product as RunProductSnapshot | undefined;
  if (!p?.id) return null;
  const ds = p.look?.design_system;
  return (
    <span>
      <Package aria-hidden /> <Link to={`/products/${encodeURIComponent(p.id)}`}>{p.name ?? p.id}</Link>
      {ds?.name && <> · {ds.name} v{ds.version}</>}
    </span>
  );
}

/** Spend on paid models so far against the run's cap; free models cost nothing. */
function RunCost({ run, finished }: { run: RunDetail; finished: boolean }) {
  const { api } = useSession();
  const q = useQuery({ queryKey: ["run-budget", run.id], queryFn: () => api.getRunBudget(run.id), refetchInterval: finished ? false : 5000, retry: false });
  if (!q.data) return <span className="num">{money(run.cost_usd)} so far</span>;
  const { spent_usd: spent, cap_usd: cap } = q.data;
  const near = spent >= cap * 0.8;
  return (
    <span className="num" title="Billed on paid models. Free models cost nothing." style={near ? { color: "#b4235a", fontWeight: 600 } : undefined}>
      {money(spent)} of {money(cap)}
      {finished ? "" : " so far"}
    </span>
  );
}
