import { Check, CircleDashed, ExternalLink, GitMerge, GitPullRequest, Loader2, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { PR, TraceStep } from "../../api/outputs";

export function SecTitle({ icon: Icon, children, aside }: { icon: LucideIcon; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="sec-title">
      <Icon size={15} aria-hidden />
      <span className="grow">{children}</span>
      {aside}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "sage" | "rose" | "honey" | "lav" }) {
  return (
    <div className={`stat${tone ? ` stat-${tone}` : ""}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value num">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

const PR_TONE: Record<PR["status"], string> = { open: "t-lav", draft: "t-stone", merged: "t-sage", closed: "t-rose" };

export function PRCard({ pr, children }: { pr: PR; children?: ReactNode }) {
  const Icon = pr.status === "merged" ? GitMerge : GitPullRequest;
  return (
    <div className="pr-card">
      <span className={`item-icon ${PR_TONE[pr.status]}`}>
        <Icon aria-hidden />
      </span>
      <div className="grow" style={{ minWidth: 0 }}>
        {pr.url ? (
          <a href={pr.url} target="_blank" rel="noreferrer noopener" className="pr-title">
            {pr.title} <ExternalLink size={12} aria-hidden />
          </a>
        ) : (
          <span className="pr-title">{pr.title}</span>
        )}
        <div className="tiny muted mono" style={{ marginTop: 2 }}>
          {pr.repo}
          {pr.number > 0 ? ` #${pr.number}` : " · pull request not opened yet"} · {pr.branch}
        </div>
        {children}
      </div>
      <div className="pr-meta">
        <span className={`pill ${PR_TONE[pr.status]}`}>{pr.status === "open" ? "Open" : pr.status === "merged" ? "Merged" : pr.status === "draft" ? "Draft" : "Closed"}</span>
        <span className="tiny num">
          <span className="add">+{pr.additions}</span> <span className="del">−{pr.deletions}</span> · {pr.files} files
        </span>
        <CheckState state={pr.checks === "passing" ? "passed" : pr.checks === "failing" ? "failed" : "running"} label={pr.checks === "passing" ? "Checks pass" : pr.checks === "failing" ? "Checks fail" : "Checks running"} />
      </div>
    </div>
  );
}

export function CheckState({ state, label }: { state: "passed" | "failed" | "running" | "queued" | "skipped"; label?: string }) {
  const m: Record<string, [LucideIcon, string, string]> = {
    passed: [Check, "ok", "Passed"],
    failed: [X, "bad", "Failed"],
    running: [Loader2, "run", "Running"],
    queued: [CircleDashed, "idle", "Queued"],
    skipped: [CircleDashed, "idle", "Skipped"],
  };
  const [Icon, cls, word] = m[state];
  return (
    <span className={`check-state ${cls}`}>
      <Icon size={13} aria-hidden className={state === "running" ? "spin" : undefined} /> {label ?? word}
    </span>
  );
}

const TOOL_LABEL: Record<string, string> = {
  plan: "Planned",
  search: "Searched",
  read_file: "Read",
  write_file: "Wrote",
  run: "Ran",
  github: "GitHub",
  recheck: "Checked again",
  deploy: "Deployed",
};

/** How the agent worked: every tool call in order, with its result. */
export function TraceView({ steps }: { steps: TraceStep[] }) {
  return (
    <ol className="trace">
      {steps.map((s, i) => (
        <li key={i} className={s.ok ? "" : "bad"}>
          <span className="trace-t num">{s.t}s</span>
          <span className="trace-dot" aria-hidden />
          <div className="grow" style={{ minWidth: 0 }}>
            <div>
              <b>{TOOL_LABEL[s.tool] ?? s.tool}</b> <span className="mono small">{s.input}</span>
            </div>
            <div className={`small ${s.ok ? "muted" : ""}`} style={s.ok ? undefined : { color: "var(--rose-ink)" }}>
              {s.ok ? "→" : "✕"} {s.result}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Diff({ text }: { text: string }) {
  return (
    <pre className="diff code-diff" aria-label="Code change">
      {text.split("\n").map((l, i) => (
        <div key={i} className={`dl ${l.startsWith("+") && !l.startsWith("+++") ? "dl-add" : l.startsWith("-") && !l.startsWith("---") ? "dl-del" : l.startsWith("@@") ? "dl-hunk" : ""}`}>
          {l || " "}
        </div>
      ))}
    </pre>
  );
}
