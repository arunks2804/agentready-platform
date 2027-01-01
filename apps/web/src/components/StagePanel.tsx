import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, CircleHelp, Coins, MessageCircle, Cpu, GitCompare, History, Hourglass, RotateCcw, ShieldCheck, Sparkles, TriangleAlert, X, Check } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Approval, MRDOutput, PRDOutput, StageDetail, StageEventIn } from "../api/client";
import type {
  ArchitectureOutput,
  BreakdownOutput,
  BuildOutput,
  CIOutput,
  DeployOutput,
  DesignOutput,
  DiscoveryOutput,
  FixOutput,
  QAOutput,
  RepoReadinessOutput,
  SecurityOutput,
  StopNote,
  Story,
  TestsOutput,
  TraceStep,
  VerifyOutput,
} from "../api/outputs";
import { isLeanBrief, isLeanSpec, isRequirements, isTechPlan, type LeanRequirementsOutput } from "../api/outputs";
import { confirmNfrs, NFR_LABEL, unconfirmed } from "../standards/requirements";
import { foldDiff, lineDiff, mainText } from "../diff";
import { agentFailure, ago, budgetStop, money, plural } from "../format";
import { useSession } from "../session";
import { agentName, doneLabelIn, GATE_LABEL, stageGroupIn, stageInfoIn, stageNameIn, stageRole, stagesFor } from "../stages";
import { useToast } from "../toast";
import { Dock, type DockQuestion } from "./Dock";
import { ChatComposer, ChatThreadView, type EntryContext } from "./Chat";
import { useChatPanel } from "./chatPanelContext";
import { QuestionsCard } from "./QuestionsCard";
import { stageLabel, useChat, useChatSend } from "./chatHooks";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { ChatEntry, RunDetail } from "../api/client";
import { MRDView, PRDView } from "./StageOutputs";
import { BriefView, SpecView, TechPlanView } from "./views/LeanViews";
import { RequirementsEditor, RequirementsView } from "./views/RequirementsView";
import { isTemplatedMRD, MRD_SECTION_TITLES, type StageStep } from "../api/mrd";
import { isTemplatedPRD, PRD_SECTION_TITLES } from "../api/prd";
import { SectionsEditor } from "./SectionsEditor";
import { MrdToProduct } from "./MrdToProduct";
import { Avatar, ErrorBox, Loading, StatusPill } from "./ui";
import { BuildView, CIView, DeployView, FixView, QAView, RepoReadinessView, SecurityView, TestsView, VerifyView } from "./views/BuildViews";
import { TraceView } from "./views/common";
import { ArchitectureView } from "./views/ArchitectureView";
import { DesignView } from "./views/DesignView";
import { BreakdownView, DiscoveryView } from "./views/PlanViews";

const DocEditor = lazy(() => import("./DocEditor"));

type Tab = "output" | "readiness" | "trace" | "discussion" | "chat" | "versions";
/** Stages with the chat; later ones keep the Change and Ask box until they're connected. */

/** What @ can point at on a stage: its sections, requirement ids, or screens. */
function partsOf(n: number, out: Record<string, unknown> | undefined): string[] {
  if (!out) return [];
  if (n === 0 && isTemplatedMRD(out)) return MRD_SECTION_TITLES.map(([, t]) => t);
  if (n === 1 && isTemplatedPRD(out)) {
    const reqs = (out.sections.requirements?.items ?? []).map((r) => r.id);
    return [...PRD_SECTION_TITLES.map(([, t]) => t), ...reqs];
  }
  if (n === 2) return (((out.prototype as { screens?: { title: string }[] } | undefined)?.screens) ?? []).map((x) => x.title);
  return [];
}
const ASKERS = ["pm", "tech-lead", "service-owner", "sre"];
/** Stages whose output a person can edit here; code stages are edited in their pull request. */
const EDITABLE = new Set([0, 1, 2, 4]);

/** The readiness item the worker writes when the check itself couldn't run (pipeline-worker run.go preflight). */
const PREFLIGHT_ERROR = "preflight.error";

export function StagePanel({ runId, number, story = "", finished, stories, flow }: { runId: string; number: number; story?: string; finished: boolean; stories?: Story[]; flow?: string }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("output");
  const [section, setSection] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string[]>(() => new URLSearchParams(window.location.search).get("point")?.split(",").filter(Boolean) ?? []);
  // Every stage has the run's chat; on a story's stages it's about that story.
  const chatHere = true;
  const thread = `run.${runId}`;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const panel = useChatPanel();
  const chat = useChat(thread);
  const runQ = useQuery({ queryKey: ["run", runId], queryFn: () => api.getRun(runId), enabled: chatHere });
  const chatSend = useChatSend(thread, (e: ChatEntry) => {
    const go = e.reply.goto;
    if (go !== null && go !== undefined && go !== number) {
      const first = e.reply.changes[0];
      const at = go >= 6 ? (first?.story ?? "") : "";
      toast(`Moved you to the ${stageLabel(go, flow, at)}: this change starts there`);
      navigate(`/runs/${runId}?stage=${go}${at ? `&story=${encodeURIComponent(at)}` : ""}&reply=${e.id}`);
    }
  });
  // Arriving from a chat reply that moved you here: show the conversation.
  const fromReply = params.get("reply");
  useEffect(() => {
    if (fromReply && chatHere) panel.setOpen(true);
  }, [fromReply]); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<string | BreakdownOutput | null>(null);
  // A templated MRD or PRD is edited section by section.
  const [secDraft, setSecDraft] = useState<Record<string, unknown> | null>(null);
  const [reqDraft, setReqDraft] = useState<LeanRequirementsOutput | null>(null);
  const composeRef = useRef<HTMLTextAreaElement>(null);
  const q = useQuery({
    queryKey: ["stage", runId, number, story],
    queryFn: () => api.getStage(runId, number, story),
    refetchInterval: (query) => (["running", "checking"].includes(query.state.data?.status ?? "running") ? 1500 : 4000),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["stage", runId] });
    qc.invalidateQueries({ queryKey: ["run", runId] });
    qc.invalidateQueries({ queryKey: ["inbox"] });
    qc.invalidateQueries({ queryKey: ["runs"] });
  };
  // Keep the run header, rail and inbox in step with this stage as it changes.
  const changed = q.data ? `${q.data.status}:${q.data.current_version}:${q.data.approved_version}` : "";
  useEffect(() => {
    if (!changed) return;
    qc.invalidateQueries({ queryKey: ["run", runId] });
    qc.invalidateQueries({ queryKey: ["inbox"] });
  }, [changed, qc, runId]);

  const send = useMutation({
    mutationFn: (body: StageEventIn) => api.stageEvent(runId, number, story ? { ...body, story_id: story } : body),
    onSuccess: (_e, body) => {
      toast({ change: "Change requested: the agent is on it", answer: "Answers sent: the agent is updating it", edit: "Saved as a new version", resolve: "Sent: checking again", retry: "Retrying" }[body.kind] ?? "Sent");
      setTab("output");
      setDraft(null);
      setSecDraft(null);
      document.getElementById("stage-title")?.scrollIntoView({ behavior: "smooth", block: "center" });
      refresh();
    },
  });
  // The lean Tech plan changes its architecture (stage 3) from here: the stories are then redone from it.
  const archChange = useMutation({
    mutationFn: (text: string) => api.stageEvent(runId, 3, { kind: "change", text }),
    onSuccess: () => {
      toast("Change requested: the architecture is redone, then the pieces of work");
      refresh();
    },
  });
  const decide = useMutation({
    mutationFn: ({ id, ...d }: { id: string; decision: "approve" | "reject"; reason?: string }) => api.decide(id, d),
    onSuccess: (_d, v) => {
      toast(v.decision === "approve" ? `${v.id && open?.kind === "merge" ? "Merged" : open?.kind === "promote" ? "Promoted" : "Approved"}: ${stageNameIn(flow, number)}${story ? ` · ${story}` : ""}` : `Rejected ${stageNameIn(flow, number)}`);
      refresh();
    },
  });
  const ask = useMutation({
    mutationFn: (question: string) => api.ask(runId, number, question, story),
    onMutate: () => setTab("discussion"),
    onSuccess: refresh,
  });

  const s = q.data;
  const open = s?.approvals.find((a) => a.status === "waiting");
  // When the agent has questions, open the chat at them once for this version, so they're seen.
  const reviewQs = ((s?.output as { review?: { questions?: unknown[] } } | undefined)?.review?.questions?.length ?? 0) > 0;
  const asks = !!s && chatHere && !finished && (s.status === "needs_input" || (number === 1 && s.status === "waiting" && reviewQs));
  const askKey = asks && s ? `chat-asked.${runId}.${number}.${s.current_version}` : "";
  useEffect(() => {
    if (!askKey || sessionStorage.getItem(askKey)) return;
    sessionStorage.setItem(askKey, "1");
    panel.setOpen(true);
  }, [askKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isPending)
    return (
      <section className="card card-pad">
        <Loading label="Loading stage" />
      </section>
    );
  if (q.isError || !s) return <ErrorBox error={q.error} />;

  const role = stageRole(number);
  const canChange = !finished && (has("pm") || has(role));
  // In the chat, a finished run's story can still be changed: the change becomes a fix run of its own.
  const chatCanChange = (n: number, at = story) => (!finished || (n >= 6 && !!at)) && (has("pm") || has(stageRole(n)));
  const canAsk = ASKERS.some(has);
  const report = s.readiness[0];
  const failing = report?.items.filter((i) => i.blocking && i.status === "fail") ?? [];
  // The check itself broke (a fault in Shipyard): that's not a question for anyone, so it gets Try again, not a box.
  const checkBroke = failing.find((i) => i.id === PREFLIGHT_ERROR);
  const missing = failing.filter((i) => i.id !== PREFLIGHT_ERROR);
  const out = s.output as Record<string, unknown> | undefined;
  // A lean spec is changed by asking (each step redoes with the request), not by editing its page: the page is built
  // from the steps, so a hand edit would drift from the stories later stages read.
  // Lean: only the Requirements are edited by hand, with a form. Everything else changes through the chat: the
  // research moves on by itself, design screens change by pointing at a part and typing, and the Tech plan must
  // redo the contracts and the work split together. An older one-page spec isn't hand-editable.
  const handEditable = flow === "lean" ? number === 1 && isRequirements(out) : EDITABLE.has(number);
  const trace = (out?.trace as TraceStep[] | undefined) ?? undefined;
  const editing = draft !== null || secDraft !== null || reqDraft !== null;

  // What the dock asks: missing information before the agent starts, or the PRD review's questions.
  let questions: DockQuestion[] = [];
  let questionsTitle = "";
  let onSendAnswers: ((a: { id: string; answer: string }[], r: { id: string; reason: string }[]) => void) | undefined;
  const canResolve = !finished && s.status === "needs_input" && missing.length > 0 && (has("pm") || missing.some((i) => has(i.owner_role)));
  if (canResolve) {
    questions = missing.map((i) => ({ id: i.id, question: i.question || i.title, why: i.evidence, blocking: i.blocking, tag: `${i.title} · ${i.owner_role}`, canAcceptRisk: true }));
    questionsTitle = `${agentName(report?.agent)} needs ${plural(questions.length, "answer")} before it can start`;
    onSendAnswers = (answers, risks) => send.mutate({ kind: "resolve", answers: answers.map((a) => ({ item_id: a.id, answer: a.answer })), accepted_risks: risks.map((r) => ({ item_id: r.id, reason: r.reason })) });
  } else if (number === 1 && canChange && s.status === "waiting" && out?.review) {
    const rq = (out as unknown as PRDOutput).review.questions;
    questions = rq.map((x, i) => ({ id: `q${i}`, question: x.question, why: x.why, blocking: x.blocking, tag: x.section }));
    questionsTitle = `The reviewer has ${plural(rq.length, "question")}`;
    onSendAnswers = (answers) => send.mutate({ kind: "answer", answers: answers.map((a) => ({ question: rq[Number(a.id.slice(1))].question, answer: a.answer })) });
  }

  function startEdit() {
    if (!out) return;
    setTab("output");
    if (number === 0 && isTemplatedMRD(out)) return setSecDraft(structuredClone(out.mrd as unknown as Record<string, unknown>));
    if (number === 1 && isTemplatedPRD(out)) return setSecDraft(structuredClone(out.sections as unknown as Record<string, unknown>));
    if (number === 0 && isLeanBrief(out)) return setDraft(out.brief);
    if (number === 1 && isRequirements(out)) return setReqDraft(structuredClone(out));
    setDraft(number === 0 ? String(out.prd_draft ?? "") : number === 1 ? String(out.prd ?? "") : number === 2 ? String(out.doc ?? "") : structuredClone(out as unknown as BreakdownOutput));
    setTab("output");
  }
  function saveEdit(note: string) {
    if (!out) return;
    if (reqDraft) {
      send.mutate({ kind: "edit", output: reqDraft as unknown as Record<string, unknown>, text: note || undefined }, { onSuccess: () => setReqDraft(null) });
      return;
    }
    if (secDraft) {
      const output = number === 0 ? { ...out, mrd: secDraft } : { ...out, sections: secDraft };
      send.mutate({ kind: "edit", output, text: note || undefined });
      return;
    }
    if (draft === null) return;
    const output = number === 0 && isLeanBrief(out) ? { ...out, brief: draft } : number === 0 ? { ...out, prd_draft: draft } : number === 1 ? { ...out, prd: draft } : number === 2 ? { ...out, doc: draft } : (draft as unknown as Record<string, unknown>);
    send.mutate({ kind: "edit", output: output as Record<string, unknown>, text: note || undefined });
  }
  const onComment = (chatHere ? canAsk : canChange) && !editing ? (sec: string) => {
    if (chatHere) {
      setPointed((p) => (p.includes(sec) ? p : [...p, sec]));
      panel.setOpen(true);
    } else setSection(sec);
    setTimeout(() => composeRef.current?.focus(), 60);
  } : undefined;
  const entries = chat.data?.messages ?? [];
  const ctx: EntryContext = {
    thread,
    run: runQ.data as RunDetail | undefined,
    here: number,
    story,
    onGoto: (n, parts, at) => navigate(`/runs/${runId}?stage=${n}${at ? `&story=${encodeURIComponent(at)}` : ""}${parts.length ? `&point=${encodeURIComponent(parts.join(","))}` : ""}`),
    canChange: (n) => chatCanChange(n, n >= 6 ? story || "story" : ""),
  };
  const chatBox = chatHere ? (
    <ChatComposer
      canChange={chatCanChange(number)}
      parts={partsOf(number, out)}
      pointed={pointed}
      setPointed={setPointed}
      busy={chatSend.pending}
      queued={chatSend.queued}
      inputRef={composeRef}
      label={`Message the chat about the ${stageLabel(number, flow, story)}`}
      onSend={(message, mode, pts) => chatSend.push({ message, mode, pointed_at: pts, stage: number, ...(story ? { story } : {}) })}
    />
  ) : undefined;
  // The run's chat lives in the side panel: the agent's questions pinned first, then the conversation, then the box.
  const chatSide = chatHere ? (
    <div className="run-chat">
      <div className="run-chat-scroll">
        {questions.length > 0 && onSendAnswers && <QuestionsCard key={`${s.current_version}:${s.status}`} title={questionsTitle} questions={questions} busy={send.isPending} onSend={onSendAnswers} />}
        <ChatThreadView
          entries={entries}
          ctx={ctx}
          thinking={chatSend.pending ? "…" : undefined}
          empty={questions.length ? <></> : <p className="small muted">No messages yet. Ask anything about the run, or say what to change: you see the change first, and nothing changes until you make it.</p>}
        />
        {chatSend.error ? <ErrorBox error={chatSend.error} /> : null}
        {s.events.some((e) => ["ask", "change"].includes(e.kind)) && (
          <details style={{ marginTop: 18 }}>
            <summary className="small muted">Questions and changes on this stage before the chat</summary>
            <DiscussionTab s={s} asking={false} error={null} />
          </details>
        )}
      </div>
      <div className="run-chat-box">{chatBox}</div>
    </div>
  ) : null;
  const blocking = questions.filter((x) => x.blocking).length;
  const openQuestions = () => {
    panel.setOpen(true);
    setTimeout(() => document.getElementById("agent-questions")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const questionsNote = (
    <button type="button" className="btn btn-sm btn-ghost dock-q" onClick={openQuestions}>
      <CircleHelp size={14} aria-hidden /> {blocking ? plural(blocking, "blocking question") : plural(questions.length, "question")} · Answer
    </button>
  );
  const proposed = entries.filter((e) => e.status === "proposed").length;
  const chatBar = (
    <div className="dock-chat-bar">
      <button type="button" className="btn dock-chat-open" aria-expanded={panel.open} onClick={() => panel.setOpen(!panel.open)}>
        <MessageCircle size={16} aria-hidden /> Chat
        {entries.length > 0 && <span className={`badge${proposed ? " warn" : ""}`}>{entries.length}</span>}
      </button>
      {questions.length > 0 && !(open && open.kind !== "needs_input" && open.kind !== "failed" && has(open.role)) && questionsNote}
      <span className="tiny muted grow">{canChange ? "Ask, or say what to change" : "Ask about this stage"}</span>
      {handEditable && !!out && canChange && !["running", "checking"].includes(s.status) && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={startEdit} title="Edit by hand">
          Edit
        </button>
      )}
    </div>
  );

  const approveLabel =
    open?.kind === "merge"
      ? number === 7
        ? `Merge ${plural((out as unknown as FixOutput)?.prs?.length ?? 0, "pull request")}`
        : `Merge #${(out as unknown as CIOutput)?.pr?.number ?? ""}`
      : open?.kind === "promote"
        ? "Promote to production"
        : `Approve v${open?.version ?? s.current_version}`;
  const decidable = open && open.kind !== "needs_input" && open.kind !== "failed";
  const toConfirm = number === 1 && isRequirements(out) ? unconfirmed(out) : [];
  const approveBlocked = number === 1 && isRequirements(out) && out.problems?.blocking.length
    ? "Fix the problems first"
    : toConfirm.length ? `Confirm ${plural(toConfirm.length, "NFR number")} first` : undefined;
  const confirm = (keys: typeof toConfirm) => {
    if (!isRequirements(out)) return;
    send.mutate({ kind: "edit", output: confirmNfrs(out, keys) as unknown as Record<string, unknown>, text: `Confirmed ${keys.map((k) => NFR_LABEL[k].toLowerCase()).join(", ")}` });
  };
  const editor = reqDraft ? (
    <RequirementsEditor value={reqDraft} onChange={setReqDraft} />
  ) : secDraft ? (
    <SectionsEditor value={secDraft} titles={number === 0 ? MRD_SECTION_TITLES : PRD_SECTION_TITLES} onChange={setSecDraft} />
  ) :
    editing && typeof draft === "string" ? (
      <Suspense fallback={<Loading label="Loading the editor" />}>
        <DocEditor value={draft} onChange={setDraft} label={number === 2 ? "Design document" : "PRD"} />
      </Suspense>
    ) : undefined;

  return (
    <>
      <section className="card stage-card" aria-labelledby="stage-title">
        <div className="stage-head">
          <div className="grow">
            <div className="eyebrow">
              Stage {s.number} · {stageGroupIn(flow, s.number)}
              {story && ` · ${story}`}
            </div>
            <h2 id="stage-title" className="stage-title" style={{ marginTop: 6 }}>
              {s.name} <StatusPill status={s.status} label={doneLabelIn(flow, s.number, s.status === "done" && !!s.approved_version, out)} />
            </h2>
            <div className="meta">
              <span>
                <Bot aria-hidden /> {agentName(s.agent ?? stagesFor(flow)[number].agent)}
              </span>
              {s.model && s.model !== "—" && (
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
              <span title="What happens when the agent finishes">
                <ShieldCheck aria-hidden /> {GATE_LABEL[stagesFor(flow)[number].gate]}
              </span>
            </div>
          </div>
        </div>

        <StateNotice flow={flow} s={s} runId={runId} open={open} canChange={canChange} onRetry={() => send.mutate({ kind: "retry" })} busy={send.isPending} checkBroke={checkBroke && !missing.length ? (checkBroke.evidence ?? "") : undefined} />
        {(decide.isError || send.isError) && (
          <div style={{ margin: "12px 22px 0" }}>
            <ErrorBox error={decide.error ?? send.error} />
          </div>
        )}

        <div role="tablist" className="tabs" aria-label="Stage views" style={{ marginTop: 10 }}>
          {(
            [
              ["output", "Output", null],
              ["readiness", "Readiness", report ? (report.ready ? { text: "✓", cls: "ok" } : { text: `${missing.length} missing`, cls: "warn" }) : null],
              ...(trace ? [["trace", "Trace", { text: String(trace.length), cls: "" }]] : []),
              ...(chatHere ? [] : [["discussion", "Discussion", s.events.length ? { text: String(s.events.length), cls: "" } : null]]),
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
          {tab === "output" && (
            <Output flow={flow} runId={runId} s={s} out={out} stories={stories} onComment={onComment} editor={editor} draft={draft} setDraft={setDraft} canChange={canChange} busy={send.isPending || archChange.isPending} send={send.mutate} onChangeArchitecture={number === 4 && flow === "lean" && !story && !finished && canChange && ["waiting", "done"].includes(s.status) ? (text) => archChange.mutate(text) : undefined} onConfirm={confirm} />
          )}
          {tab === "readiness" && <ReadinessTab flow={flow} s={s} canResolve={canResolve} />}
          {tab === "trace" && trace && <TraceView steps={trace} />}
          {tab === "discussion" && <DiscussionTab s={s} asking={ask.isPending} error={ask.error} />}
          {tab === "versions" && <VersionsTab runId={runId} s={s} canRestore={canChange && EDITABLE.has(number) && !story} />}
        </div>
      </section>

      {chatHere && panel.open && panel.slot && createPortal(chatSide, panel.slot)}
      <Dock
        key={`${number}:${story}:${s.current_version}:${s.status}`}
        questions={chatHere ? [] : questions}
        questionsNote={chatHere && questions.length ? questionsNote : undefined}
        questionsTitle={questionsTitle}
        onSendAnswers={onSendAnswers}
        canChange={canChange && !!out && !["running", "checking"].includes(s.status)}
        canAsk={canAsk && !!out}
        editable={handEditable && !!out}
        section={section}
        onClearSection={() => setSection(null)}
        onChange={(text) => send.mutate({ kind: "change", text })}
        onAsk={(text) => ask.mutate(text)}
        onEdit={startEdit}
        approval={decidable && has(open.role) ? open : undefined}
        approveLabel={approveLabel}
        approveBlocked={approveBlocked}
        waitingOn={decidable && !has(open.role) ? open.role : open?.kind === "needs_input" && !canResolve && !checkBroke ? open.role : undefined}
        onApprove={() => open && decide.mutate({ id: open.id, decision: "approve" })}
        onReject={(reason) => open && decide.mutate({ id: open.id, decision: "reject", reason })}
        editing={editing ? { version: s.current_version + 1, onSave: saveEdit, onCancel: () => (setDraft(null), setSecDraft(null), setReqDraft(null)) } : undefined}
        version={s.current_version}
        busy={send.isPending || decide.isPending}
        composeRef={composeRef}
        compose={chatHere ? chatBar : undefined}
      />
    </>
  );
}

const STEP_LABEL: Record<StageStep["status"], string> = { pending: "Waiting", writing: "Writing", redoing: "Redoing", done: "Checked", kept: "Kept from the last version", failed: "Failed its checks" };

/** A templated stage's steps while it runs: research, then each section written, checked and redone if needed. */
export function StageSteps({ steps, failed, design }: { steps: StageStep[]; failed?: boolean; design?: boolean }) {
  const done = steps.filter((x) => x.status === "done" || x.status === "kept").length;
  return (
    <div className="card card-pad stage-steps" aria-live="polite">
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <div className="h2">{failed ? (design ? "A step failed its checks" : "A section failed its checks") : design ? "Designing screen by screen" : "Writing section by section"}</div>
        <span className="tiny muted">
          {done} of {steps.length} done
        </span>
      </div>
      <p className="tiny muted" style={{ margin: "4px 0 12px" }}>
        {design
          ? "The screens are planned first, then the database, then each screen on its own, checked before the next starts. A screen that fails a check is redone with what was wrong, up to 2 times."
          : "Each section is written on its own and checked before the next starts. A section that misses something is redone with what was missing, up to 2 times."}
      </p>
      <ol className="step-list">
        {steps.map((x) => (
          <li key={x.key} className={`step step-${x.status}`}>
            <span className="step-dot" aria-hidden>
              {x.status === "done" || x.status === "kept" ? <Check size={12} /> : x.status === "failed" ? <X size={12} /> : null}
            </span>
            <span className="grow">
              {x.title || x.key}
              {x.problems && x.problems.length > 0 && x.status !== "done" && (
                <span className="tiny step-problems">
                  {x.status === "failed" ? "Still wrong: " : "Fixing: "}
                  {x.problems.slice(0, 3).join("; ")}
                </span>
              )}
            </span>
            <span className="tiny muted">
              {STEP_LABEL[x.status]}
              {(x.attempts ?? 0) > 1 ? ` · try ${x.attempts}` : ""}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Output({
  flow,
  runId,
  s,
  out,
  stories,
  onComment,
  editor,
  draft,
  setDraft,
  canChange,
  busy,
  send,
  onChangeArchitecture,
  onConfirm,
}: {
  onChangeArchitecture?: (text: string) => void;
  onConfirm?: (keys: import("../standards/nfr").NfrKey[]) => void;
  flow?: string;
  runId: string;
  s: StageDetail;
  out?: Record<string, unknown>;
  stories?: Story[];
  onComment?: (sec: string) => void;
  editor?: ReactNode;
  draft: string | BreakdownOutput | null;
  setDraft: (d: BreakdownOutput) => void;
  canChange: boolean;
  busy: boolean;
  send: (b: StageEventIn) => void;
}) {
  const steps = (s.steps ?? []) as StageStep[];
  const showSteps = steps.length > 0 && ["running", "checking", "failed"].includes(s.status);
  if (showSteps) return <StageSteps steps={steps} failed={s.status === "failed"} design={s.number === 2} />;
  if (!out)
    return (
      <div className="empty" style={{ textAlign: "left", display: "flex", gap: 18, alignItems: "center", padding: "36px 8px" }}>
        <div className="blob" style={{ margin: 0 }}>
          {["running", "checking"].includes(s.status) ? <Sparkles size={24} aria-hidden /> : <Hourglass size={24} aria-hidden />}
        </div>
        <div>
          <div className="serif" style={{ fontSize: 22, color: "var(--ink)" }}>
            {["running", "checking"].includes(s.status) ? "The output appears here when the agent finishes." : s.status === "skipped" ? "Skipped" : "Not started yet"}
          </div>
          <div style={{ maxWidth: 560 }}>{stageInfoIn(flow, s.number)}</div>
        </div>
      </div>
    );
  const o = out as unknown;
  const stop = typeof (out as StopNote).stop === "string" ? (out as StopNote).stop : "";
  const view = stageView();
  return stop ? (
    <div className="stack-lg">
      <div className="card card-pad small row" role="status" style={{ gap: 8, borderColor: "var(--rose)" }}>
        <TriangleAlert size={15} className="rose-ink" aria-hidden /> <span><b>Waiting for a person.</b> {stop}</span>
      </div>
      {view}
    </div>
  ) : (
    view
  );
  function stageView() {
  switch (s.number) {
    case 0:
      if (isLeanBrief(o)) return <BriefView out={o} editor={editor} />;
      return (
        <>
          {!editor && ["done", "waiting"].includes(s.status) && <MrdToProduct runId={runId} out={o as MRDOutput} />}
          <MRDView out={o as MRDOutput} onComment={onComment} editor={editor} />
        </>
      );
    case 1:
      if (isRequirements(o)) return editor ? <div className="doc-page">{editor}</div> : <RequirementsView out={o} onComment={onComment} busy={busy} onConfirm={canChange && s.status === "waiting" ? onConfirm : undefined} />;
      if (isLeanSpec(o)) return <SpecView out={o} onComment={onComment} />;
      return (
        <PRDView
          out={o as PRDOutput}
          onComment={onComment}
          editor={editor}
          busy={busy}
          onApply={canChange && !isTemplatedPRD(out) ? (cur, sug) => send({ kind: "edit", output: { ...out, prd: String(out.prd).replace(cur, sug) }, text: "Applied the reviewer's suggested edit" }) : undefined}
        />
      );
    case 2:
      return <DesignView out={o as DesignOutput} onComment={onComment} editor={editor} storageKey={`${runId}:2:v${s.current_version}`} />;
    case 3:
      return <ArchitectureView out={o as ArchitectureOutput} onComment={onComment} editor={editor} />;
    case 4: {
      const stories = <BreakdownView out={o as BreakdownOutput} draft={draft && typeof draft !== "string" ? draft : undefined} onDraft={draft ? setDraft : undefined} />;
      if (isTechPlan(o) && !draft)
        return (
          <TechPlanView out={o} details={stories} busy={busy} onChangeArchitecture={onChangeArchitecture}
            onTriage={canChange && s.status === "waiting" && o.triage && !o.triage.confirmed ? (kind) => send({ kind: "answer", answers: [{ item_id: "triage.kind", answer: kind }], text: `Fix it in the ${kind}` }) : undefined} />
        );
      return stories;
    }
    case 5:
      return <DiscoveryView out={o as DiscoveryOutput} stories={stories} />;
    case 6:
      return <RepoReadinessView out={o as RepoReadinessOutput} />;
    case 7:
      return <FixView out={o as FixOutput} />;
    case 8:
      return <BuildView out={o as BuildOutput} />;
    case 9:
      return <TestsView out={o as TestsOutput} />;
    case 10:
      return <QAView out={o as QAOutput} />;
    case 11:
      return <SecurityView out={o as SecurityOutput} />;
    case 12:
      return <CIView out={o as CIOutput} />;
    case 13:
      return <DeployView out={o as DeployOutput} />;
    default:
      return <VerifyView out={o as VerifyOutput} />;
  }
  }
}

/** At a run's cap: add a dollar and retry, in one click (pm or platform admin). */
function AddAndRetry({ runId, onRetry, busy }: { runId: string; onRetry: () => void; busy: boolean }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const add = useMutation({
    mutationFn: () => api.addRunBudget(runId, 1),
    onSuccess: (spend) => {
      qc.setQueryData(["run-budget", runId], spend);
      onRetry();
    },
  });
  if (!has("pm") && !has("platform-admin")) return null;
  return (
    <>
      <button className="btn btn-sm btn-primary" type="button" onClick={() => add.mutate()} disabled={busy || add.isPending}>
        <Coins size={14} aria-hidden /> Add $1 and retry
      </button>
      {add.isError && <ErrorBox error={add.error} />}
    </>
  );
}

function StateNotice({ flow, s, runId, open, canChange, onRetry, busy, checkBroke }: { flow?: string; s: StageDetail; runId: string; open?: Approval; canChange: boolean; onRetry: () => void; busy: boolean; checkBroke?: string }) {
  const agent = agentName(s.agent ?? s.readiness[0]?.agent ?? stagesFor(flow)[s.number].agent);
  const DOING: Record<number, string> = {
    0: "Searching the web, reading sources and writing the MRD.",
    1: "Reading the PRD and checking it against the template.",
    2: "Reading the PRD, the design system and the brief, and designing the screens.",
    3: "Reading the PRD, the prototype and the service catalog, and designing the architecture.",
    4: "Breaking the design into stories, one pull request each.",
    5: "Reading catalog-info.yaml and openapi.yaml across the Nova repositories.",
    6: "Cloning the repository and running the readiness checks in a sandbox.",
    7: "Writing fixes for the gaps and opening pull requests.",
    8: "Working in a sandbox with no network or token: reading, writing and running the tests.",
    9: "Writing unit tests and measuring coverage of the changed lines.",
    10: "Deploying a preview and running the acceptance criteria against it.",
    11: "Running semgrep, gitleaks and Trivy, then reviewing the pull request.",
    12: "Waiting for CI checks on the pull request.",
    13: "Deploying to nova-staging with Helm.",
    14: "Running smoke tests and watching errors and latency.",
  };
  if (flow === "lean") {
    Object.assign(DOING, {
      0: "Reading the idea, searching the web and writing the research: problem, market and competitors.",
      1: "Writing the Requirements doc: goals and personas, feature areas, journeys, NFRs and scope.",
      2: "Designing screen by screen from the personas, journeys and NFRs.",
      3: "Designing the simplest architecture that meets the NFRs, and the contract files.",
      4: "Splitting the plan into pieces of work, one pull request each, and drawing the diagrams.",
      9: "Writing unit tests, then timing the endpoints against the response-time NFR.",
      11: "Scanning for secrets and risky code, checking data protection, then reviewing the pull request.",
      13: "Starting a preview in the sandbox and running a short load test at peak.",
    });
  }
  switch (s.status) {
    case "checking":
      return (
        <div className="working" role="status">
          <span className="orb" aria-hidden />
          <div>
            <b>Checking readiness</b>
            <div className="small" style={{ color: "var(--ink-2)" }}>
              Making sure the {agent} has what it needs before it starts.
            </div>
          </div>
        </div>
      );
    case "running":
      return <Working agent={agent} doing={DOING[s.number]} since={s.progress?.since ?? s.started_at} progress={s.progress} />;
    case "needs_input":
      if (checkBroke !== undefined)
        return (
          <div className="notice t-rose">
            <TriangleAlert aria-hidden />
            <div className="grow">
              <b>The check before this stage couldn't run.</b> This is a fault in Shipyard, not a question for you. Try again; if it keeps failing, a platform admin can look at the details.
              {checkBroke && (
                <details className="tiny muted" style={{ marginTop: 6 }}>
                  <summary>Details</summary>
                  <span className="mono" style={{ wordBreak: "break-word" }}>{checkBroke}</span>
                </details>
              )}
            </div>
            {canChange && (
              <button className="btn btn-sm btn-primary" type="button" onClick={onRetry} disabled={busy}>
                <RotateCcw size={14} aria-hidden /> Try again
              </button>
            )}
          </div>
        );
      return (
        <div className="notice t-rose">
          <CircleHelp aria-hidden />
          <div className="grow">
            <b>{agent} needs information before it can start.</b> {canChange || open ? "Answer in the box at the bottom, or accept the risk and let it continue." : ""}
            {open && <span className="muted"> Asked of the {open.role} role.</span>}
          </div>
        </div>
      );
    case "stale":
      return (
        <div className="notice t-honey">
          <RotateCcw aria-hidden />
          <div>
            <b>An earlier stage changed.</b> This stage runs again when the pipeline reaches it.
          </div>
        </div>
      );
    case "failed":
      return (
        <div className="notice t-rose">
          <TriangleAlert aria-hidden />
          <div className="grow">
            {(() => {
              const f = agentFailure(s.error, agentName);
              return (
                <>
                  <b>{f.what}</b> {f.next}
                  {s.error && (
                    <details className="tiny muted" style={{ marginTop: 6 }}>
                      <summary>Details</summary>
                      <span className="mono" style={{ wordBreak: "break-word" }}>{s.error}</span>
                    </details>
                  )}
                </>
              );
            })()}
          </div>
          {canChange && open?.kind === "failed" && budgetStop(s.error) === "run" && <AddAndRetry runId={runId} onRetry={onRetry} busy={busy} />}
          {canChange && open?.kind === "failed" && (
            <button className={`btn btn-sm ${budgetStop(s.error) === "run" ? "btn-ghost" : "btn-primary"}`} type="button" onClick={onRetry} disabled={busy}>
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
    default:
      return null;
  }
}

function ReadinessTab({ flow, s, canResolve }: { flow?: string; s: StageDetail; canResolve: boolean }) {
  const reports = s.readiness;
  if (!reports.length) return <p className="muted">The readiness check runs before the agent starts. {stageInfoIn(flow, s.number)}</p>;
  const [latest, ...older] = reports;
  return (
    <div style={{ maxWidth: 820 }}>
      <div className="row" style={{ marginBottom: 14 }}>
        <span className="item-icon t-lav">
          <ShieldCheck aria-hidden />
        </span>
        <div className="grow">
          <div style={{ fontWeight: 600 }}>
            Before the {agentName(latest.agent)} started, it checked {plural(latest.items.length, "thing")}.
          </div>
          <div className="small muted">
            {ago(latest.created_at)}
            {latest.cost_usd > 0 ? ` · ${money(latest.cost_usd)}` : ""}
            {canResolve ? " · answer what's missing in the box at the bottom" : ""}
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
                {i.evidence && i.id === PREFLIGHT_ERROR ? (
                  <details>
                    <summary>A fault in Shipyard stopped the check. Use Try again above.</summary>
                    <span className="mono tiny" style={{ wordBreak: "break-word" }}>{i.evidence}</span>
                  </details>
                ) : i.evidence && <div>{i.evidence}</div>}
                {i.answer && <div>Answer: {i.answer}</div>}
                {i.question && i.status === "fail" && (
                  <div style={{ marginTop: 6, fontWeight: 500, color: "var(--ink)" }}>
                    <CircleHelp size={13} style={{ verticalAlign: -2 }} aria-hidden /> {i.question}
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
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

function DiscussionTab({ s, asking, error }: { s: StageDetail; asking: boolean; error: unknown }) {
  return (
    <div style={{ maxWidth: 820 }}>
      {s.events.length === 0 && !asking && <p className="muted">No discussion yet. Use “Ask” in the box at the bottom to ask the agent why it did something; asking never changes the output.</p>}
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
                      <b>{agentName(s.agent)}</b> answered
                    </div>
                    <div className="bubble agent">{p.answer}</div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {asking && (
          <div className="msg">
            <span className="avatar" style={{ background: "var(--grad)" }} aria-hidden>
              <Sparkles size={13} />
            </span>
            <div className="bubble agent muted">Thinking…</div>
          </div>
        )}
      </div>
      {error ? <ErrorBox error={error} /> : null}
    </div>
  );
}

type Progress = NonNullable<StageDetail["progress"]>;

/** An agent at work: a moving indicator, how long so far, and what's really happening (tries, retries, slowness). */
function Working({ agent, doing, since, progress: p }: { agent: string; doing?: string; since?: string; progress?: Progress }) {
  const secs = useSeconds(since);
  const retrying = (p?.attempt ?? 1) > 1;
  const secondTry = (p?.try ?? 1) > 1;
  const slow = secs > 240;
  const status = retrying
    ? `Trying again (attempt ${p!.attempt} of ${p!.max_attempts || 3}). Last time: ${agentFailure(p!.last_failure, agentName).what.replace(/\.$/, "")}.`
    : secondTry
      ? `Second try: ${p!.note || "the first answer couldn't be used"}. Asking again.`
      : slow
        ? "Taking longer than usual: most finish in 1 to 4 minutes. It's still working."
        : doing;
  return (
    <div className={`working${retrying || secondTry || slow ? " working-warn" : ""}`} role="status" aria-live="polite">
      <span className="orb" aria-hidden />
      <div className="grow stack" style={{ gap: 6 }}>
        <b>
          {agent} is working<span className="dots" aria-hidden><i>.</i><i>.</i><i>.</i></span>
        </b>
        <div className="small" style={{ color: "var(--ink-2)" }}>{status} This page updates on its own.</div>
        <div className="work-bar" aria-hidden><span /></div>
      </div>
      <span className="small num" style={{ color: "var(--ink-2)", alignSelf: "flex-start" }} title="Time so far">
        <Hourglass size={14} aria-hidden className="hourglass" style={{ verticalAlign: -2 }} /> {secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`}
      </span>
    </div>
  );
}

function useSeconds(since?: string) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return since ? Math.max(0, Math.round((Date.now() - new Date(since).getTime()) / 1000)) : 0;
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

function VersionsTab({ runId, s, canRestore }: { runId: string; s: StageDetail; canRestore: boolean }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const restore = useMutation({
    mutationFn: (version: number) => api.restoreVersion(runId, s.number, { version }),
    onSuccess: (_r, version) => {
      toast(`Restoring v${version} as v${latestOf(s) + 1}: later stages update to match`);
      qc.invalidateQueries({ queryKey: ["stage", runId] });
      qc.invalidateQueries({ queryKey: ["run", runId] });
    },
  });
  const latest = s.versions.length ? s.versions[s.versions.length - 1].version : 0;
  const [a, setA] = useState(Math.max(1, latest - 1));
  const [b, setB] = useState(latest);
  const va = useQuery({ queryKey: ["version", runId, s.number, s.story_id, a], queryFn: () => api.getVersion(runId, s.number, a, s.story_id), enabled: latest > 1 });
  const vb = useQuery({ queryKey: ["version", runId, s.number, s.story_id, b], queryFn: () => api.getVersion(runId, s.number, b, s.story_id), enabled: latest > 1 });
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
                <b>{v.source === "agent" ? agentName(v.agent) : v.created_by}</b>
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
            {canRestore && v.version !== latest && (
              <button type="button" className="btn btn-sm btn-ghost" disabled={restore.isPending} onClick={() => restore.mutate(v.version)} title={`Make a new version that copies v${v.version}; nothing is deleted`}>
                <RotateCcw size={13} aria-hidden /> Restore v{v.version}
              </button>
            )}
          </li>
        ))}
      </ol>
      {restore.isError && <ErrorBox error={restore.error} />}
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

const latestOf = (s: StageDetail) => (s.versions.length ? s.versions[s.versions.length - 1].version : 0);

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
