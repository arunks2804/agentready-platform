// The action dock: everything you can do to a stage, fixed to the bottom of the screen so you can
// read and scroll the output while you answer questions, request changes, ask, or decide.
import {
  ArrowUp,
  Check,
  GitMerge,
  MessageCircle,
  MessageSquare,
  PenLine,
  Rocket,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Approval } from "../api/client";
import { typing } from "../keys";
import { QuestionsCard, type AgentQuestion } from "./QuestionsCard";

export type DockQuestion = AgentQuestion;

export interface DockProps {
  questions: DockQuestion[];
  questionsTitle: string;
  onSendAnswers?: (answers: { id: string; answer: string }[], risks: { id: string; reason: string }[]) => void;
  canChange: boolean;
  canAsk: boolean;
  editable: boolean;
  section: string | null;
  onClearSection: () => void;
  onChange: (text: string) => void;
  onAsk: (text: string) => void;
  onEdit: () => void;
  approval?: Approval; // open and yours
  approveLabel?: string;
  approveBlocked?: string; // why it can't be approved yet (e.g. NFR numbers to confirm); the button says so
  waitingOn?: string; // a role, when it's someone else's call
  onApprove: () => void;
  onReject: (reason: string) => void;
  editing?: { version: number; onSave: (note: string) => void; onCancel: () => void };
  version: number;
  busy: boolean;
  composeRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** The chat box, in place of the Change and Ask box (MRD, PRD and Design). */
  compose?: React.ReactNode;
  /** Shown above the box: the chat's latest reply. */
  tray?: React.ReactNode;
  /** Beside Approve: the agent's questions that are still open, and a way to them. */
  questionsNote?: React.ReactNode;
}

function useAutosize(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [ref, value]);
}

export function Dock(p: DockProps) {
  const [mode, setMode] = useState<"change" | "ask">(p.canChange ? "change" : "ask");
  const [text, setText] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const localRef = useRef<HTMLTextAreaElement>(null);
  const ref = p.composeRef ?? localRef;
  useAutosize(ref, text);

  // ⌘↩ approves when you're not typing.
  const { approval, busy, onApprove, approveBlocked } = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !typing(e) && approval && !busy && !rejecting && !approveBlocked) {
        e.preventDefault();
        onApprove();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [approval, busy, rejecting, onApprove, approveBlocked]);

  const qs = p.questions;
  const blockingLeft = qs.filter((x) => x.blocking).length;

  const send = () => {
    const t = text.trim();
    if (!t || p.busy) return;
    const scoped = p.section ? `On \u201c${p.section}\u201d: ${t}` : t;
    if (mode === "change") p.onChange(scoped);
    else p.onAsk(scoped);
    setText("");
    p.onClearSection();
  };
  if (p.editing) {
    return (
      <div className="dock" role="region" aria-label="Editing">
        <div className="dock-main">
          <div className="dock-compose">
            <PenLine size={16} className="muted" aria-hidden />
            <input className="dock-input" aria-label="What did you change? (optional)" placeholder="What did you change? (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </div>
          <div className="dock-decide">
            <span className="dock-who">Editing makes v{p.editing.version}; later stages update.</span>
            <button type="button" className="btn btn-ghost" onClick={p.editing.onCancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={p.busy} onClick={() => p.editing!.onSave(note.trim())}>
              <Check size={15} aria-hidden /> Save as v{p.editing.version}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const ApproveIcon = approval?.kind === "merge" ? GitMerge : approval?.kind === "promote" ? Rocket : Check;
  const showCompose = p.canChange || p.canAsk || !!p.compose;
  if (!showCompose && !qs.length && !approval && !p.waitingOn) return null;

  return (
    <div className="dock" role="region" aria-label="Actions">
      {p.tray}
      {qs.length > 0 && p.onSendAnswers && (
        <div className="dock-tray">
          <QuestionsCard title={p.questionsTitle} questions={qs} busy={p.busy} onSend={p.onSendAnswers} />
        </div>
      )}

      {(showCompose || rejecting || approval || p.waitingOn || !qs.length) && (
      <div className="dock-main">
        {rejecting ? (
          <form
            className="dock-compose"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim()) p.onReject(reason.trim());
            }}
          >
            <X size={16} className="rose-ink" aria-hidden />
            <label className="visually-hidden" htmlFor="reject-reason">
              Why are you rejecting it? This stops the run.
            </label>
            <input id="reject-reason" className="dock-input" placeholder="Why are you rejecting it? This stops the run." value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRejecting(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-sm btn-danger-solid" disabled={!reason.trim() || p.busy}>
              Reject
            </button>
          </form>
        ) : p.compose ? (
          <div className="dock-chat">{p.compose}</div>
        ) : showCompose ? (
          <form
            className="dock-compose"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <div className="seg seg-sm" role="group" aria-label="What to send">
              {p.canChange && (
                <button type="button" aria-pressed={mode === "change"} onClick={() => setMode("change")}>
                  <MessageSquare size={13} aria-hidden /> Change
                </button>
              )}
              {p.canAsk && (
                <button type="button" aria-pressed={mode === "ask"} onClick={() => setMode("ask")}>
                  <MessageCircle size={13} aria-hidden /> Ask
                </button>
              )}
            </div>
            {p.section && (
              <span className="chip section-chip">
                On “{p.section}”
                <button type="button" aria-label="Remove section" onClick={p.onClearSection}>
                  <X size={12} />
                </button>
              </span>
            )}
            <label className="visually-hidden" htmlFor="dock-text">
              {mode === "change" ? "What should change? The agent re-runs with your request and makes a new version." : "Ask about this stage (doesn't change it)"}
            </label>
            <textarea
              id="dock-text"
              ref={ref}
              className="dock-input"
              rows={1}
              placeholder={mode === "change" ? `Ask the agent to change something… it makes v${p.version + 1}` : "Ask why the agent did something… nothing changes"}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  send();
                }
              }}
              maxLength={5000}
            />
            {p.editable && p.canChange && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={p.onEdit} title="Edit by hand">
                <PenLine size={14} aria-hidden /> Edit
              </button>
            )}
            <button type="submit" className="send-btn" aria-label={mode === "change" ? "Send change request" : "Send question"} disabled={!text.trim() || p.busy}>
              <ArrowUp size={16} />
            </button>
          </form>
        ) : (
          <div className="dock-compose muted small">You can view this stage; changes need the stage's role.</div>
        )}

        {!rejecting && (approval || p.waitingOn) && (
          <div className="dock-decide">
            {approval ? (
              <>
                {p.questionsNote ?? (blockingLeft > 0 && <span className="dock-who">{blockingLeft} blocking unanswered</span>)}
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRejecting(true)} disabled={p.busy}>
                  Reject…
                </button>
                <button type="button" className="btn btn-brand" onClick={onApprove} disabled={p.busy || !!approveBlocked} title={approveBlocked}>
                  <ApproveIcon size={15} aria-hidden /> {p.busy ? "Saving…" : approveBlocked ?? p.approveLabel} {!approveBlocked && <kbd>⌘↩</kbd>}
                </button>
              </>
            ) : (
              <span className="dock-who">Waiting on the {p.waitingOn} role</span>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
