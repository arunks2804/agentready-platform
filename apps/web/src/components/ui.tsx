import {
  AlertCircle,
  Check,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CirclePause,
  Clock3,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Stage } from "../api/client";
import { COMING_SOON, groupsFor, progressIn, STAGES, stagesFor, workWord } from "../stages";

type Tone = "sage" | "honey" | "rose" | "lav" | "stone" | "grad";
const STATUS: Record<string, { label: string; tone: Tone; Icon: LucideIcon }> = {
  running: { label: "Agent working", tone: "grad", Icon: Sparkles },
  checking: { label: "Checking readiness", tone: "lav", Icon: ShieldCheck },
  waiting: { label: "Awaiting approval", tone: "honey", Icon: Clock3 },
  needs_input: { label: "Needs input", tone: "rose", Icon: CircleHelp },
  completed: { label: "Completed", tone: "sage", Icon: Check },
  done: { label: "Done", tone: "sage", Icon: Check },
  approved: { label: "Approved", tone: "sage", Icon: Check },
  rejected: { label: "Rejected", tone: "rose", Icon: X },
  failed: { label: "Failed", tone: "rose", Icon: AlertCircle },
  pending: { label: "Not started", tone: "stone", Icon: CircleDashed },
  stale: { label: "Out of date", tone: "honey", Icon: RotateCcw },
  skipped: { label: "Skipped", tone: "stone", Icon: CircleDashed },
  paused: { label: "Paused", tone: "stone", Icon: CirclePause },
  partial: { label: "In progress", tone: "lav", Icon: CircleDot },
  resolved: { label: "Resolved", tone: "sage", Icon: Check },
  superseded: { label: "Superseded", tone: "stone", Icon: CircleDot },
  pass: { label: "Ready", tone: "sage", Icon: Check },
  fail: { label: "Missing", tone: "rose", Icon: X },
  warn: { label: "Warning", tone: "honey", Icon: TriangleAlert },
  accepted: { label: "Risk accepted", tone: "honey", Icon: ShieldCheck },
};
const meta = (s: string) => STATUS[s] ?? { label: s, tone: "stone" as Tone, Icon: CircleDot };

/** Status as icon + word + colour: never colour alone. */
export function StatusPill({ status, label }: { status: string; label?: string }) {
  const m = meta(status);
  return (
    <span className={`pill t-${m.tone}`}>
      <m.Icon aria-hidden /> {label ?? m.label}
    </span>
  );
}

const AVATAR = ["#7c3aed", "#d6246e", "#f2643a", "#0f766e", "#2563eb", "#a16207", "#be185d"];
export function Avatar({ name, ring = false, size = 28 }: { name: string; ring?: boolean; size?: number }) {
  const bg = AVATAR[[...name].reduce((t, c) => t + c.charCodeAt(0), 0) % AVATAR.length];
  const a = (
    <span className="avatar" style={{ background: bg, width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
      {name.slice(0, 2)}
    </span>
  );
  return ring ? <span className="avatar-ring">{a}</span> : a;
}


const RING_ICON: Record<string, LucideIcon> = { done: Check, rejected: X, failed: X, stale: RotateCcw, needs_input: CircleHelp };
const PRIORITY = ["needs_input", "failed", "rejected", "waiting", "checking", "running", "stale"];

export interface RailNode {
  number: number;
  name: string;
  status: string;
  done: number;
  total: number;
  version: number;
}

/** One node per stage: per-story stages combine their stories (the most urgent status wins). */
export function railNodes(stages: Stage[], flow?: string | null): RailNode[] {
  return stagesFor(flow).map((d) => {
    const all = stages.filter((s) => s.number === d.number);
    const real = all.filter((s) => !d.perStory || s.story_id);
    const list = real.length ? real : all;
    const done = list.filter((s) => s.status === "done").length;
    const urgent = PRIORITY.find((p) => list.some((s) => s.status === p));
    const status = list.length && done === list.length ? "done" : urgent ?? (done > 0 ? "partial" : (list[0]?.status ?? "pending"));
    return { number: d.number, name: d.short, status, done, total: real.length, version: Math.max(0, ...list.map((s) => s.current_version)) };
  });
}

/** The pipeline as story rings: a gradient ring marks where the run is, and what needs you. */
export function Rail({ stages, selected, onSelect, flow }: { stages: Stage[]; selected?: number; onSelect?: (n: number) => void; flow?: string | null }) {
  const nodes = railNodes(stages, flow);
  const defs = stagesFor(flow);
  const reached = Math.max(...nodes.filter((s) => s.status !== "pending").map((s) => s.number), 0);
  return (
    <nav aria-label="Pipeline stages" className="rail-wrap">
      <div>
        <div className="rail-groups" aria-hidden>
          {groupsFor(flow).map((g) => (
            <div key={g.label} className={`rail-group${STAGES.slice(g.from, g.from + g.span).some((d) => d.live) ? "" : " soon"}`} style={{ gridColumn: `${g.from + 1} / span ${g.span}` }}>
              {g.label}
            </div>
          ))}
        </div>
        <ol className="rail" style={{ listStyle: "none", margin: 0 }}>
          {nodes.map((s) => {
            const Icon = RING_ICON[s.status];
            const live = ["running", "checking"].includes(s.status);
            const soon = !STAGES[s.number].live;
            const label = soon ? "coming soon" : s.status === "partial" ? `${s.done} of ${s.total} ${workWord(flow)} done` : meta(s.status).label;
            return (
              <li key={s.number} style={{ display: "contents" }}>
                <button
                  type="button"
                  className={`node n-${s.status}${selected === s.number ? " sel" : ""}${s.number <= reached ? " reached" : ""}${s.status === "pending" ? " future" : ""}${soon ? " soon" : ""}`}
                  onClick={() => onSelect?.(s.number)}
                  disabled={soon}
                  title={soon ? COMING_SOON : undefined}
                  aria-current={selected === s.number ? "step" : undefined}
                  aria-label={`Stage ${s.number}, ${defs[s.number].name}: ${label}`}
                >
                  <span className="ring">
                    <span className="ring-in">{live ? <Sparkles aria-hidden /> : Icon ? <Icon aria-hidden /> : s.number}</span>
                  </span>
                  <span className="node-name">{s.name}</span>
                  {soon && <span className="node-soon">Soon</span>}
                  {s.total > 1 ? (
                    <span className="node-ver num">
                      {s.done}/{s.total}
                    </span>
                  ) : (
                    s.version > 1 && <span className="node-ver">v{s.version}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

/** A status as a small ring with its icon, for dense grids. The label is always available to assistive tech. */
export function StatusDot({ status }: { status: string }) {
  const m = meta(status);
  return (
    <span className={`sdot sd-${status}`} title={m.label}>
      <m.Icon aria-hidden />
      <span className="visually-hidden">{m.label}</span>
    </span>
  );
}

/** A compact progress strip for run cards and lists. */
export function MiniRail({ current: stage, status, flow }: { current: number; status: string; flow?: string | null }) {
  const { at, of } = progressIn(flow, stage);
  const current = at - 1;
  return (
    <div className="mini" aria-label={`Stage ${at} of ${of}`} role="img">
      {Array.from({ length: of }, (_, i) => {
        const cls = i < current || (i === current && status === "completed") ? "done" : i === current ? (["needs_input", "rejected", "failed"].includes(status) ? "block" : "now") : "";
        return <i key={i} className={cls} />;
      })}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <p className="error" role="alert">
      <AlertCircle size={17} aria-hidden /> {error instanceof Error ? error.message : "Something went wrong."}
    </p>
  );
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="blob">
        <Icon size={26} aria-hidden />
      </div>
      <div className="serif" style={{ fontSize: 22, color: "var(--ink)" }}>
        {title}
      </div>
      {children && <div style={{ marginTop: 6 }}>{children}</div>}
    </div>
  );
}

export function Skeleton({ h = 16, w = "100%", r }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skel" style={{ height: h, width: w, borderRadius: r }} aria-hidden />;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="stack" aria-busy="true" aria-label={label}>
      <Skeleton h={34} w="40%" />
      <Skeleton h={14} w="60%" />
      <Skeleton h={180} r={18} />
    </div>
  );
}
