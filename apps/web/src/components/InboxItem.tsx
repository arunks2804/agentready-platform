import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, CircleHelp, Clock3, RotateCcw, Rocket, GitMerge } from "lucide-react";
import { Link } from "react-router-dom";
import type { Approval } from "../api/client";
import { ago } from "../format";
import { useSession } from "../session";
import { stageNameIn } from "../stages";
import { useToast } from "../toast";

export const KIND = {
  approval: { label: "Review and approve", Icon: Clock3, tone: "t-honey" },
  needs_input: { label: "Agent needs information", Icon: CircleHelp, tone: "t-rose" },
  failed: { label: "Agent failed", Icon: RotateCcw, tone: "t-rose" },
  merge: { label: "Merge pull request", Icon: GitMerge, tone: "t-lav" },
  promote: { label: "Promote to production", Icon: Rocket, tone: "t-lav" },
} as const;

export const stageLink = (a: Approval) => `/runs/${a.run_id}?stage=${a.stage}${a.story_id ? `&story=${a.story_id}` : ""}`;
export const actLabel = (a: Approval) => (a.kind === "merge" ? "Merge" : a.kind === "promote" ? "Promote" : "Approve");
export const decidable = (a: Approval) => a.kind === "approval" || a.kind === "merge" || a.kind === "promote";

export function useApprove() {
  const { api } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (a: Approval) => api.decide(a.id, { decision: "approve" }),
    onSuccess: (_d, a) => {
      toast(`${a.kind === "merge" ? "Merged" : a.kind === "promote" ? "Promoted" : "Approved"} ${stageNameIn(a.run_flow, a.stage)}${a.story_id ? ` · ${a.story_id}` : a.version ? ` v${a.version}` : ""} · ${a.run_title}`);
      qc.invalidateQueries({ queryKey: ["inbox"] });
      qc.invalidateQueries({ queryKey: ["runs"] });
      qc.invalidateQueries({ queryKey: ["run", a.run_id] });
      qc.invalidateQueries({ queryKey: ["stage", a.run_id] });
    },
  });
}

/** One thing waiting on a person, with the quickest way to act on it. */
export function InboxRow({ a, compact = false, selected, onSelect }: { a: Approval; compact?: boolean; selected?: boolean; onSelect?: () => void }) {
  const { has } = useSession();
  const approve = useApprove();
  const k = KIND[a.kind] ?? KIND.approval;
  const mine = has(a.role);
  const body = (
    <>
      <span className={`item-icon ${k.tone}`}>
        <k.Icon aria-hidden />
      </span>
      <div className="grow">
        <div className="item-title">{a.run_title}</div>
        <div className="item-sub">
          {k.label} · {stageNameIn(a.run_flow, a.stage)}
          {a.story_id ? ` · ${a.story_id}` : a.version ? ` v${a.version}` : ""} {a.summary && `· ${a.summary}`}
        </div>
      </div>
      <span className="tiny muted num" style={{ whiteSpace: "nowrap" }}>
        {ago(a.created_at)}
      </span>
    </>
  );
  return (
    <div className={`item hoverable${selected ? " sel" : ""}`} onClick={onSelect} aria-current={selected || undefined}>
      {onSelect ? (
        <button type="button" className="row grow" style={{ all: "unset", display: "flex", alignItems: "center", gap: 14, flex: 1, minWidth: 0, cursor: "pointer" }} aria-label={`${k.label}: ${a.run_title}, ${stageNameIn(a.run_flow, a.stage)}`}>
          {body}
        </button>
      ) : (
        <Link to={stageLink(a)} className="row grow" style={{ textDecoration: "none", gap: 14, minWidth: 0 }} aria-label={`${k.label}: ${a.run_title}, ${stageNameIn(a.run_flow, a.stage)}`}>
          {body}
        </Link>
      )}
      {!compact && mine && (
        <div className="row" onClick={(e) => e.stopPropagation()}>
          {decidable(a) ? (
            <>
              <Link className="btn btn-sm btn-ghost" to={stageLink(a)}>
                Review
              </Link>
              <button className="btn btn-sm btn-primary" type="button" onClick={() => approve.mutate(a)} disabled={approve.isPending}>
                <Check size={14} aria-hidden /> {actLabel(a)}
              </button>
            </>
          ) : (
            <Link className="btn btn-sm btn-primary" to={stageLink(a)}>
              {a.kind === "needs_input" ? "Answer" : "Open"} <ArrowRight size={14} aria-hidden />
            </Link>
          )}
        </div>
      )}
      {!compact && !mine && <span className="chip">For {a.role}</span>}
    </div>
  );
}
