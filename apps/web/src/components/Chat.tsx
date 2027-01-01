// The chat on every page. One box with three modes (Auto, Ask, Plan); Enter sends, Shift+Enter adds a line, and @
// points at a part. The agent answers or proposes; nothing changes until a person clicks "Make the change", and then
// the change runs through the run's workflow like any other, with its progress shown here and on each stage.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ArrowUp, Check, Compass, Loader2, MessageCircle, Palette, Plus, RotateCcw, Sparkles, Undo2, X, Zap } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ChatChoice, ChatEntry, ChatMode, RunDetail } from "../api/client";
import { ago } from "../format";
import { newRunLink } from "../newRunLink";
import { useSession } from "../session";
import { useToast } from "../toast";
import { Avatar, ErrorBox } from "./ui";
import { chatKey, stageLabel, useChat, useChatSend } from "./chatHooks";

const MODES: { id: ChatMode; label: string; icon: ReactNode; hint: string }[] = [
  { id: "auto", label: "Auto", icon: <Zap size={13} aria-hidden />, hint: "Answers, or shows a change for you to make" },
  { id: "ask", label: "Ask", icon: <MessageCircle size={13} aria-hidden />, hint: "Only answers; never changes anything" },
  { id: "plan", label: "Plan", icon: <Compass size={13} aria-hidden />, hint: "Plans a change across stages for you to approve" },
];

export interface ComposerProps {
  onSend: (message: string, mode: ChatMode, pointed: string[]) => void;
  canChange: boolean; // false: Ask only (viewers, or a finished run)
  parts?: string[]; // what @ can point at
  pointed: string[];
  setPointed: (p: string[]) => void;
  placeholder?: string;
  busy?: boolean;
  queued?: number;
  extra?: ReactNode; // buttons beside the box, such as Edit
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  label?: string;
  initial?: string; // text already in the box, such as a question passed on from a component
  noModes?: boolean; // just type: for a page where there's nothing to change or plan yet (New Run)
}

/** The box: modes, pointed-at parts as chips, @ to point, Enter to send and Shift+Enter for a new line. */
export function ChatComposer(p: ComposerProps) {
  const [mode, setMode] = useState<ChatMode>(p.canChange ? "auto" : "ask");
  const [text, setText] = useState(p.initial ?? "");
  const [at, setAt] = useState<string | null>(null); // the text after @ while choosing a part
  const id = useId();
  const local = useRef<HTMLTextAreaElement>(null);
  const ref = p.inputRef ?? local;
  const effective = p.noModes ? "auto" : p.canChange ? mode : "ask";
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [ref, text]);

  const matches = at === null ? [] : (p.parts ?? []).filter((x) => x.toLowerCase().includes(at.toLowerCase()) && !p.pointed.includes(x)).slice(0, 8);
  const pick = (part: string) => {
    p.setPointed([...p.pointed, part]);
    setText(text.replace(/@[^\s@]*$/, ""));
    setAt(null);
    ref.current?.focus();
  };
  const send = () => {
    const t = text.trim();
    if (!t) return;
    p.onSend(t, effective, p.pointed);
    setText("");
    p.setPointed([]);
    setAt(null);
  };
  return (
    <div className="chat-compose">
      {matches.length > 0 && (
        <ul className="chat-at" role="listbox" aria-label="Point at a part">
          {matches.map((m, i) => (
            <li key={m}>
              <button type="button" role="option" aria-selected={i === 0} onMouseDown={(e) => (e.preventDefault(), pick(m))}>
                @{m}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="dock-compose" role="group" aria-label="Chat">
{!p.noModes && (
        <div className="seg seg-sm" role="group" aria-label="Chat mode">
          {MODES.filter((m) => p.canChange || m.id === "ask").map((m) => (
            <button key={m.id} type="button" aria-pressed={effective === m.id} title={m.hint} onClick={() => setMode(m.id)}>
              {m.icon} {m.label}
            </button>
          ))}
        </div>
        )}
        {p.pointed.map((x) => (
          <span key={x} className="chip section-chip">
            @{x}
            <button type="button" aria-label={`Stop pointing at ${x}`} onClick={() => p.setPointed(p.pointed.filter((y) => y !== x))}>
              <X size={12} />
            </button>
          </span>
        ))}
        <label className="visually-hidden" htmlFor={id}>
          {p.label ?? "Message the agent"}
        </label>
        <textarea
          id={id}
          ref={ref}
          className="dock-input"
          rows={1}
          placeholder={p.placeholder ?? (effective === "ask" ? "Ask anything… nothing changes" : "Ask, or say what to change… type @ to point at a part")}
          value={text}
          maxLength={5000}
          onChange={(e) => {
            setText(e.target.value);
            const m = /@([^\s@]*)$/.exec(e.target.value);
            setAt(m && p.parts?.length ? m[1] : null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && at !== null) return setAt(null);
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (matches.length) pick(matches[0]);
              else send();
            }
          }}
        />
        {p.extra}
        <button type="button" className="send-btn" aria-label="Send" disabled={!text.trim()} onClick={send}>
          {p.busy ? <Loader2 size={16} className="spin" /> : <ArrowUp size={16} />}
        </button>
      </div>
      <div className="chat-hint tiny muted">
        <span>{p.noModes ? "Answers questions, or fills in the form for you" : MODES.find((m) => m.id === effective)?.hint}</span>
        <span className="grow" />
        {p.queued ? <span>{p.queued} waiting to send</span> : null}
        <span>
          <kbd>Enter</kbd> send · <kbd>Shift</kbd>+<kbd>Enter</kbd> new line{p.parts?.length ? " · @ point at a part" : ""}
        </span>
      </div>
    </div>
  );
}

export interface EntryContext {
  thread: string;
  run?: RunDetail; // for a run's chat: stage progress, and who can change what
  here?: number; // the stage on screen
  story?: string; // and the story, on a story's stages
  productId?: string;
  fillsForm?: boolean; // on New Run: a suggested run fills in the form on the same page
  onGoto?: (stage: number, parts: string[], story?: string) => void;
  canChange?: (stage: number) => boolean;
}

/** The whole conversation, oldest first. */
export function ChatThreadView({ entries, ctx, thinking, empty }: { entries: ChatEntry[]; ctx: EntryContext; thinking?: string; empty?: ReactNode }) {
  return (
    <div className="thread">
      {entries.length === 0 && !thinking && (empty ?? <p className="muted">No messages yet.</p>)}
      {entries.map((e) => (
        <ChatEntryView key={e.id} e={e} ctx={ctx} />
      ))}
      {thinking && <Thinking text={thinking} />}
    </div>
  );
}

function Thinking({ text }: { text: string }) {
  return (
    <div className="msg">
      <AgentAvatar />
      <div>
        <div className="msg-head">You: {text}</div>
        <div className="bubble agent muted">
          <Loader2 size={13} className="spin" aria-hidden /> Thinking…
        </div>
      </div>
    </div>
  );
}

function AgentAvatar() {
  return (
    <span className="avatar" style={{ background: "var(--grad)" }} aria-hidden>
      <Sparkles size={13} />
    </span>
  );
}

export function ChatEntryView({ e, ctx, compact }: { e: ChatEntry; ctx: EntryContext; compact?: boolean }) {
  const r = e.reply;
  return (
    <div className="chat-entry">
      {!compact && (
        <div className="msg">
          <Avatar name={e.user} />
          <div>
            <div className="msg-head">
              <b>{e.user}</b>
              {e.stage !== undefined && e.stage !== null ? ` on the ${stageLabel(e.stage, ctx.run?.flow, e.story)}` : ""} · {ago(e.at)}
              {e.mode !== "auto" && <span className="chip" style={{ marginLeft: 6 }}>{e.mode === "ask" ? "Ask" : "Plan"}</span>}
            </div>
            <div className="bubble">
              {e.pointed_at.length > 0 && <span className="tiny muted">{e.pointed_at.map((x) => `@${x}`).join(" ")} · </span>}
              {e.text}
            </div>
          </div>
        </div>
      )}
      <div className="msg" style={{ marginTop: compact ? 0 : 10 }}>
        <AgentAvatar />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="bubble agent">{r.answer}</div>
          {r.why && r.kind !== "answer" && <div className="tiny muted" style={{ marginTop: 4 }}>{r.why}</div>}
          {r.kind === "new_run" && r.new_run && <NewRunCard e={e} ctx={ctx} />}
          {r.changes.length > 0 && <ChangeCard e={e} ctx={ctx} />}
        </div>
      </div>
    </div>
  );
}

function NewRunCard({ e, ctx }: { e: ChatEntry; ctx: EntryContext }) {
  const nr = e.reply.new_run!;
  const productId = ctx.productId ?? ctx.run?.product_id ?? undefined;
  const isChange = nr.kind === "change" && !!nr.feature_run;
  const href = newRunLink({
    product: productId,
    kind: isChange ? "change" : nr.kind === "change" ? "feature" : nr.kind,
    start: isChange ? undefined : nr.start,
    title: nr.title,
    idea: nr.idea,
    feature: isChange ? nr.feature_run : undefined,
    markets: nr.markets,
    fromRun: ctx.run?.id,
    note: ctx.run ? `Suggested in the chat on ${ctx.run.title}` : "Suggested in the chat",
  });
  const what = { product: "a new product", initiative: "an initiative", feature: "a feature", change: "a change run" }[nr.kind ?? "feature"];
  return (
    <div className="chat-card">
      <div className="row" style={{ gap: 8 }}>
        <Plus size={15} aria-hidden />
        <b className="grow">Start {what}: {nr.title}</b>
      </div>
      {ctx.fillsForm ? (
        <div className="small muted">Filled in below: check the form, then start the run.</div>
      ) : (
        <div className="small muted">New Run opens with this filled in, for you to check and start.</div>
      )}
      {!ctx.fillsForm && <div className="row" style={{ marginTop: 8, gap: 8 }}>
        <Link className="btn btn-sm btn-primary" to={href}>
          Start a new run <ArrowRight size={14} aria-hidden />
        </Link>
        {e.reply.changes.length > 0 && <span className="tiny muted">or change this run anyway, below</span>}
      </div>}
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  proposed: "Waiting for you",
  applied: "Made",
  declined: "Not made",
  undone: "Undone",
  partly_undone: "Partly undone",
};

/** A proposed change: what changes where, and the buttons to make it. After that, its progress and its undo. */
function ChangeCard({ e, ctx }: { e: ChatEntry; ctx: EntryContext }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const r = e.reply;
  const [reason, setReason] = useState("");
  const done = () => {
    qc.invalidateQueries({ queryKey: chatKey(ctx.thread) });
    if (ctx.run) {
      qc.invalidateQueries({ queryKey: ["run", ctx.run.id] });
      qc.invalidateQueries({ queryKey: ["stage", ctx.run.id] });
    }
  };
  const apply = useMutation({
    mutationFn: (choice: ChatChoice) => api.applyChat(ctx.thread, e.id, { choice, reason: reason.trim() || undefined }),
    onSuccess: () => {
      toast("Change sent: the agents are on it");
      done();
    },
  });
  const decline = useMutation({ mutationFn: () => api.declineChat(ctx.thread, e.id), onSuccess: done });
  const undo = useMutation({
    mutationFn: (b: { stage?: number; part?: string }) => api.undoChat(ctx.thread, e.id, b),
    onSuccess: () => {
      toast("Undo sent: the earlier version comes back as a new version");
      done();
    },
  });
  const design = r.design && r.changes.some((c) => c.stage === 2) ? r.design : null;
  const here = e.stage ?? ctx.here;
  const hereStory = (e.stage !== undefined && e.stage !== null ? e.story : ctx.story) ?? "";
  const flow = ctx.run?.flow;
  const isHere = (c: { stage: number; story?: string }) => c.stage === here && (c.story ?? "") === hereStory;
  const hereOnly = r.plan && r.changes.some(isHere) && r.changes.length > 1;
  const blocked = r.changes.filter((c) => ctx.canChange && !ctx.canChange(c.stage));
  const busy = apply.isPending || decline.isPending || undo.isPending;
  const err = apply.error ?? decline.error ?? undo.error;
  const undone = new Set((e.undone ?? []).map((u) => `${u.stage}:${u.part ?? ""}`));

  return (
    <div className={`chat-card${e.status === "proposed" ? " proposed" : ""}`} aria-label="Proposed change">
      <div className="row" style={{ gap: 8 }}>
        <b className="grow">{r.plan ? `Change plan: ${r.changes.map((c) => c.name).join(", then ")}` : `Change to the ${r.changes[0].name}`}</b>
        {e.status && <span className={`pill ${e.status === "proposed" ? "t-honey" : e.status === "applied" ? "t-mint" : "t-stone"}`}>{STATUS_TEXT[e.status]}</span>}
      </div>
      <ol className="chat-changes">
        {r.changes.map((c) => (
          <li key={`${c.stage}:${c.story ?? ""}`}>
            <span className="chat-stage">{c.name}</span>
            <span className="grow">
              {c.summary}
              {c.parts.length > 0 && (
                <span className="tiny muted">
                  {" "}
                  · only {c.parts.join(", ")}; the rest is kept
                </span>
              )}
            </span>
            {ctx.onGoto && (c.stage !== ctx.here || (c.story ?? "") !== (ctx.story ?? "")) && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => ctx.onGoto!(c.stage, c.parts, c.story)}>
                Open the {c.name}
              </button>
            )}
          </li>
        ))}
      </ol>
      {r.goto !== null && r.goto !== undefined && e.status === "proposed" && (
        <div className="small muted">
          It starts at the {stageLabel(r.goto, flow)}: later stages then update to match. You can make it from here.
        </div>
      )}

      {design && design.route !== "none" && (
        <div className={`notice ${design.route === "design_system" ? "t-honey" : "t-sky"}`} style={{ marginTop: 8 }}>
          <Palette size={15} aria-hidden />
          <span className="grow small">
            {design.route === "design_system" ? (
              <>
                <b>This changes the look for every screen</b> ({design.what}), so it belongs in the design system. You can still do it for just this run.
              </>
            ) : (
              <>
                Deviates from {designSystemName(ctx)}: <b>{design.what}</b>. Just this run; the design checks show it as an approved deviation.
              </>
            )}
          </span>
        </div>
      )}

      {e.status === "proposed" && (
        <>
          {design && design.route !== "none" && (
            <input className="input" style={{ marginTop: 8 }} aria-label="Why deviate from the design system? (optional)" placeholder="Why? (optional, shown with the deviation)" value={reason} maxLength={400} onChange={(x) => setReason(x.target.value)} />
          )}
          {blocked.length > 0 && (
            <div className="small muted" style={{ marginTop: 6 }}>
              {blocked.map((c) => c.name).join(" and ")} need {blocked.length === 1 ? "its" : "their"} owner: they can make it from this chat.
            </div>
          )}
          <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: "wrap" }}>
            {design?.route === "design_system" ? (
              <>
                <button type="button" className="btn btn-sm btn-primary" disabled={busy || blocked.length > 0} onClick={() => apply.mutate("just_this_run")}>
                  <Check size={14} aria-hidden /> Redo the design this way, just this run
                </button>
                {ds(ctx) && (
                  <Link className="btn btn-sm" to={`/design-systems/${encodeURIComponent(ds(ctx)!.id)}`}>
                    Open {ds(ctx)!.name} to change it
                  </Link>
                )}
                <Link className="btn btn-sm" to={`/design-systems/new?${new URLSearchParams({ from: ds(ctx)?.id ?? "", about: design.what }).toString()}`}>
                  Create a new design system
                </Link>
              </>
            ) : (
              <button type="button" className="btn btn-sm btn-primary" disabled={busy || blocked.length > 0} onClick={() => apply.mutate(design?.route === "deviation" ? "just_this_run" : "all")}>
                <Check size={14} aria-hidden /> {r.plan ? "Approve plan" : "Make the change"}
              </button>
            )}
            {hereOnly && (
              <button type="button" className="btn btn-sm" disabled={busy || (ctx.canChange && !ctx.canChange(here!))} onClick={() => apply.mutate("here")}>
                Only change the {stageLabel(here!, flow, hereStory)}
              </button>
            )}
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => decline.mutate()}>
              Not now
            </button>
          </div>
        </>
      )}

      {e.applied && (
        <>
          <Progress e={e} run={ctx.run} />
          {(e.status === "applied" || e.status === "partly_undone") && e.applied.stages.length > 0 && (
            <div className="chat-undo">
              <span className="tiny muted">Undo:</span>
              {e.applied.stages.map((n) => {
                const c = r.changes.find((x) => x.stage === n);
                return (
                  <span key={n} className="row" style={{ gap: 4 }}>
                    <button type="button" className="btn btn-sm btn-ghost" disabled={busy || undone.has(`${n}:`)} onClick={() => undo.mutate({ stage: n })}>
                      <Undo2 size={13} aria-hidden /> {stageLabel(n, flow)}
                    </button>
                    {n < 2 &&
                      c?.parts.map((part) => (
                        <button key={part} type="button" className="btn btn-sm btn-ghost" disabled={busy || undone.has(`${n}:${part}`) || undone.has(`${n}:`)} onClick={() => undo.mutate({ stage: n, part })}>
                          {part}
                        </button>
                      ))}
                  </span>
                );
              })}
              {e.applied.stages.length > 1 && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => undo.mutate({})}>
                  <RotateCcw size={13} aria-hidden /> Undo all
                </button>
              )}
            </div>
          )}
          {(e.undone ?? []).length > 0 && (
            <div className="tiny muted" style={{ marginTop: 4 }}>
              {e.undone!.map((u) => `${stageLabel(u.stage, flow)}${u.part ? ` ${u.part}` : ""} undone by ${u.by}`).join(" · ")}
            </div>
          )}
        </>
      )}
      {err ? <ErrorBox error={err} /> : null}
    </div>
  );
}

function ds(ctx: EntryContext): { id: string; name: string } | null {
  const snap = ctx.run?.product as { look?: { design_system?: { design_system?: string; name?: string } } } | undefined;
  const d = snap?.look?.design_system;
  return d?.design_system ? { id: d.design_system, name: d.name ?? d.design_system } : null;
}
const designSystemName = (ctx: EntryContext) => ds(ctx)?.name ?? "the design system";

const STAGE_STATUS: Record<string, string> = {
  running: "agent working",
  checking: "checking",
  stale: "waiting for the stage before it",
  waiting: "awaiting approval",
  needs_input: "needs an answer",
  failed: "failed",
  done: "done",
  pending: "waiting its turn",
};

/** Where an applied change is: each stage's status from the run, until each has a version newer than before. */
function Progress({ e, run }: { e: ChatEntry; run?: RunDetail }) {
  if (!run || !e.applied) return null;
  const stories = e.applied.stories ?? [];
  const fixes = e.applied.fix_runs ?? [];
  return (
    <ul className="chat-progress" aria-label="Progress">
      {e.applied.stages.map((n) => {
        const s = run.stages.find((x) => x.number === n && !x.story_id);
        const before = e.applied!.before[String(n) as unknown as number] ?? e.applied!.before[n] ?? 0;
        const ready = s && s.current_version > before && !["running", "checking", "stale"].includes(s.status);
        return (
          <li key={n}>
            {ready ? <Check size={13} aria-hidden className="mint-ink" /> : s?.status === "failed" ? <X size={13} aria-hidden className="rose-ink" /> : <Loader2 size={13} aria-hidden className="spin" />}
            <Link to={`/runs/${run.id}?stage=${n}`}>
              {stageLabel(n, run.flow)} {ready ? `v${s!.current_version} ready${s!.status === "waiting" ? ", awaiting approval" : ""}` : STAGE_STATUS[s?.status ?? "pending"] ?? s?.status}
            </Link>
          </li>
        );
      })}
      {stories.map((id) => (
        <li key={id}>
          <Loader2 size={13} aria-hidden className="spin" />
          <Link to={`/runs/${run.id}?stage=8&story=${encodeURIComponent(id)}`}>{id}: back to its code; the same pull request is updated</Link>
        </li>
      ))}
      {fixes.map((id) => (
        <li key={id}>
          <Check size={13} aria-hidden className="mint-ink" />
          <Link to={`/runs/${id}`}>Already merged, so a fix run was started for it</Link>
        </li>
      ))}
    </ul>
  );
}

/** The latest reply, shown above the box so you don't have to leave what you're reading. */
export function LatestReply({ e, ctx, onClose }: { e: ChatEntry; ctx: EntryContext; onClose: () => void }) {
  return (
    <div className="dock-tray chat-latest">
      <div className="tray-head">
        <Sparkles size={15} aria-hidden />
        <b className="grow small">You: {e.text.length > 80 ? `${e.text.slice(0, 80)}…` : e.text}</b>
        <button type="button" className="tb" aria-label="Hide the reply" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="tray-body">
        <ChatEntryView e={e} ctx={ctx} compact />
      </div>
    </div>
  );
}


/** The chat as a card on a page outside a run: a product, New Run, a design system. */
export function PageChat({
  thread,
  title,
  intro,
  placeholder,
  canChange,
  ctx,
  onReply,
  open: startOpen = false,
  initial,
  bare = false,
  noModes,
}: {
  thread: string;
  title: string;
  intro: string;
  placeholder: string;
  canChange: boolean;
  ctx?: Partial<EntryContext>;
  onReply?: (e: ChatEntry) => void;
  open?: boolean;
  initial?: string;
  /** in the side panel: no card, and the whole conversation */
  bare?: boolean;
  noModes?: boolean;
}) {
  const chat = useChat(thread);
  const [pointed, setPointed] = useState<string[]>([]);
  const send = useChatSend(thread, onReply);
  const entries = chat.data?.messages ?? [];
  const [showAll, setShowAll] = useState(startOpen || bare);
  const shown = showAll ? entries : entries.slice(-2);
  return (
    <section className={bare ? "stack page-chat page-chat-bare" : "card card-pad stack page-chat"} aria-label={title}>
{!bare && (
      <div className="row" style={{ gap: 8 }}>
        <Sparkles size={16} aria-hidden />
        <b className="grow">{title}</b>
        {entries.length > 2 && !bare && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show the latest" : `Show all ${entries.length}`}
          </button>
        )}
      </div>
      )}
      {entries.length === 0 && !send.pending && <p className="small muted" style={{ margin: 0 }}>{intro}</p>}
      {(shown.length > 0 || send.pending) && <ChatThreadView entries={shown} ctx={{ thread, ...ctx }} thinking={send.pending ? "…" : undefined} />}
      {send.error ? <ErrorBox error={send.error} /> : null}
      <ChatComposer canChange={canChange} pointed={pointed} setPointed={setPointed} placeholder={placeholder} busy={send.pending} queued={send.queued} label={title} initial={initial} noModes={noModes} onSend={(message, mode, pts) => send.push({ message, mode, pointed_at: pts })} />
    </section>
  );
}
