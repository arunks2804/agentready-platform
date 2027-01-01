import { Boxes, Database, FileCode2, Globe, Layers, LayoutPanelTop, Mail, Monitor, Network, Scale, Smartphone, Workflow } from "lucide-react";
import { Check, ListChecks, MessageSquarePlus, MousePointerClick, TriangleAlert } from "lucide-react";
import { Fragment, lazy, Suspense, useState } from "react";

const PrototypeFrame = lazy(() => import("../../prototype/PrototypeFrame").then((m) => ({ default: m.PrototypeFrame })));
import type { ArchNode, DesignOutput, Prototype } from "../../api/outputs";
import { ScoreRing } from "../charts";
import { Markdown } from "../Markdown";
import { SecTitle } from "./common";
import { DesignPackView } from "./DesignPackView";

const KIND_ICON = { client: Monitor, service: Boxes, store: Database, external: Globe, queue: Workflow };
const COLS: ArchNode["kind"][][] = [["client"], ["service", "queue"], ["store", "external"]];

/** The architecture as three columns (clients → services and events → stores and outside services), with what changes highlighted. */
export function Architecture({ a }: { a: DesignOutput["architecture"] }) {
  const cols = COLS.map((kinds) => a.nodes.filter((n) => kinds.includes(n.kind)));
  const W = 940;
  const colX = [10, 360, 710];
  const boxW = 220;
  const boxH = 64;
  const pos = new Map<string, { x: number; y: number }>();
  const H = Math.max(...cols.map((c) => c.length)) * 104 + 20;
  cols.forEach((c, ci) => c.forEach((n, ri) => pos.set(n.id, { x: colX[ci], y: 20 + ri * 104 + (H - 20 - c.length * 104) / 2 })));
  // Spread each box's connections along its side so lines and labels don't pile up on one point.
  const ends = new Map<string, number[]>();
  a.edges.forEach((e, i) => {
    for (const id of [e.from, e.to]) ends.set(id, [...(ends.get(id) ?? []), i]);
  });
  const anchor = (id: string, i: number) => {
    const list = ends.get(id) ?? [i];
    return ((list.indexOf(i) + 1) / (list.length + 1)) * boxH;
  };
  return (
    <div className="arch">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Architecture: ${a.nodes.map((n) => n.label).join(", ")}`}>
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#8b8496" />
          </marker>
          <marker id="arrow-new" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#7c3aed" />
          </marker>
        </defs>
        {a.edges.map((e, i) => {
          const f = pos.get(e.from);
          const t = pos.get(e.to);
          if (!f || !t) return null;
          const same = f.x === t.x;
          const x1 = same ? f.x + boxW : f.x < t.x ? f.x + boxW : f.x;
          const x2 = same ? t.x + boxW : f.x < t.x ? t.x : t.x + boxW;
          const y1 = f.y + anchor(e.from, i);
          const y2 = t.y + anchor(e.to, i);
          const mx = same ? x1 + 70 : (x1 + x2) / 2;
          const path = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
          const isNew = e.change === "new";
          return (
            <g key={i}>
              <path d={path} fill="none" stroke={isNew ? "#7c3aed" : "#b9b2c4"} strokeWidth={isNew ? 2 : 1.5} strokeDasharray={isNew ? undefined : "4 4"} markerEnd={`url(#${isNew ? "arrow-new" : "arrow"})`} />
              {e.label && (
                <text x={same ? mx - 12 : mx} y={(y1 + y2) / 2 + 4} textAnchor={same ? "start" : "middle"} className="arch-edge-label">
                  {e.label}
                </text>
              )}
            </g>
          );
        })}
        {a.nodes.map((n) => {
          const p = pos.get(n.id)!;
          return (
            <g key={n.id} transform={`translate(${p.x},${p.y})`}>
              <rect width={boxW} height={boxH} rx={14} className={`arch-box ${n.change}`} />
              <text x={16} y={27} className="arch-label">
                {n.label}
              </text>
              {n.note && (
                <text x={16} y={46} className="arch-note">
                  {n.note.length > 34 ? n.note.slice(0, 33) + "…" : n.note}
                </text>
              )}
              {n.change !== "same" && (
                <text x={boxW - 6} y={-6} textAnchor="end" className={`arch-tag ${n.change}`}>
                  {n.change === "new" ? "NEW" : "CHANGED"}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span>
          <i style={{ background: "#7c3aed" }} /> New connection
        </span>
        <span>
          <i style={{ background: "#b9b2c4" }} /> Unchanged
        </span>
        <span>
          <i className="sq changed" /> Changed part
        </span>
        <span>
          <i className="sq new" /> New part
        </span>
      </div>
      <ul className="visually-hidden">
        {a.nodes.map((n) => {
          const Icon = KIND_ICON[n.kind];
          return (
            <li key={n.id}>
              <Icon aria-hidden /> {n.label} ({n.kind}, {n.change}){n.note ? `: ${n.note}` : ""}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const DEVICE_ICON = { desktop: Monitor, mobile: Smartphone, email: Mail };

/** Low-fidelity wireframes: enough to agree the flow, not a visual design. */
function Wireframes({ ux }: { ux: DesignOutput["ux"] }) {
  return (
    <div className="wires">
      {ux.screens.map((s, i) => {
        const Icon = DEVICE_ICON[s.device];
        const flow = ux.flow.find((f) => f.from === s.id);
        return (
          <Fragment key={s.id}>
            <figure className={`wire wire-${s.device}`}>
              <div className="wire-bar">
                <Icon size={12} aria-hidden /> {s.title}
              </div>
              <div className="wire-body">
                {s.elements.map((e, j) => (
                  <div key={j} className={`wf wf-${e.kind}`}>
                    {e.kind === "toggle" && <span className="wf-switch" aria-hidden />}
                    <span>{e.label}</span>
                  </div>
                ))}
              </div>
              <figcaption className="tiny muted">{s.purpose}</figcaption>
            </figure>
            {i < ux.screens.length - 1 && (
              <div className="wire-arrow" aria-label={flow?.label ? `then ${flow.label}` : "then"}>
                <span>→</span>
                {flow?.label && <small>{flow.label}</small>}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

function PrototypeSection({ p, storageKey, onComment }: { p: Prototype; storageKey: string; onComment?: (s: string) => void }) {
  const [screen, setScreen] = useState<{ id: string; title: string } | null>(null);
  const c = p.critique;
  return (
    <section className="proto-section">
      <SecTitle
        icon={MousePointerClick}
        aside={
          onComment && screen ? (
            <button type="button" className="btn btn-sm" onClick={() => onComment(`Prototype · ${screen.title}`)}>
              <MessageSquarePlus size={14} aria-hidden /> Comment on {screen.title}
            </button>
          ) : (
            <span className="tiny muted">Works with real data, saved in your browser</span>
          )
        }
      >
        Working prototype
      </SecTitle>
      <Suspense fallback={<div className="proto skeleton-block" style={{ height: 760 }} aria-label="Loading the prototype" />}>
        <PrototypeFrame p={p} storageKey={storageKey} onScreen={setScreen} />
      </Suspense>
      <div className="proto-meta">
        <div className="card card-pad">
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            Screens and their one job
          </div>
          <ol className="proto-screens">
            {p.screens.map((s) => (
              <li key={s.id} className={screen?.id === s.id ? "on" : undefined}>
                <b>{s.title}</b> <span className="muted">{s.job}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="card card-pad">
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            Design principles applied
          </div>
          <ul className="proto-principles">
            {p.principles.map((x) => (
              <li key={x.rule}>
                <b>{x.rule}</b> {x.how}
              </li>
            ))}
          </ul>
        </div>
        {c && (
          <div className="card card-pad">
            <div className="row" style={{ marginBottom: 10 }}>
              <span className="eyebrow grow">Design critic</span>
              <ScoreRing score={c.score} size={52} label="Design score" />
            </div>
            <ul className="proto-principles">
              {c.passed.map((x) => (
                <li key={x}>
                  <Check size={13} className="ok-ink" aria-hidden /> {x}
                </li>
              ))}
              {c.issues.map((x) => (
                <li key={x.detail}>
                  <TriangleAlert size={13} className={x.severity === "high" ? "rose-ink" : "honey-ink"} aria-label={`${x.severity} severity`} /> <b>{x.rule}:</b> {x.detail}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/** Which requirements each screen supports, and the design readiness checked before the screens were written. */
function RequirementMap({ out }: { out: DesignOutput }) {
  const gaps = out.readiness?.checks.filter((c) => !c.ok) ?? [];
  return (
    <section aria-label="Requirements on screens">
      <SecTitle icon={ListChecks}>Requirements on screens</SecTitle>
      <div className="card card-pad stack" style={{ gap: 10 }}>
        <table className="table small">
          <thead><tr><th scope="col">Screen</th><th scope="col">Requirements it supports</th></tr></thead>
          <tbody>
            {out.requirement_map!.map((r) => (
              <tr key={r.id}><td>{r.screen}</td><td className="mono">{r.covers.join(", ") || "None"}</td></tr>
            ))}
            {(out.not_on_screen ?? []).map((r) => (
              <tr key={r.id}><td className="muted">No screen</td><td><span className="mono">{r.id}</span> <span className="muted">· {r.why}</span></td></tr>
            ))}
          </tbody>
        </table>
        <p className="tiny muted" style={{ margin: 0 }}>Checked in code: every P1 to P3 requirement has a screen, or says why it needs none.</p>
        {out.readiness && (
          <p className="tiny muted" style={{ margin: 0 }}>
            Design readiness: {out.readiness.verdict === "ready" ? "ready" : `started with ${gaps.length} gap${gaps.length === 1 ? "" : "s"}`}
            {gaps.length > 0 && <>: {gaps.map((g) => g.note || g.check).join("; ")}</>}
          </p>
        )}
      </div>
    </section>
  );
}

export function DesignView({ out, onComment, editor, storageKey = "design" }: { out: DesignOutput; onComment?: (s: string) => void; editor?: React.ReactNode; storageKey?: string }) {
  return (
    <div className="stack-lg design-col">
      {out.prototype && !editor && <PrototypeSection p={out.prototype} storageKey={storageKey} onComment={onComment} />}
      {editor ? (
        <div className="doc-page">{editor}</div>
      ) : out.pack ? (
        <DesignPackView pack={out.pack} doc={out.doc} title={out.prototype?.title ?? "design"} onComment={onComment} />
      ) : (
        <div className="doc-page"><Markdown text={out.doc} onComment={onComment} /></div>
      )}

      {out.requirement_map && out.requirement_map.length > 0 && <RequirementMap out={out} />}
      {out.design_system && (
        <p className="tiny muted" style={{ margin: 0 }}>
          Designed with {out.design_system.name} v{out.design_system.version}: its brand, component styles and maps are applied by the platform, not chosen by the agent.
        </p>
      )}
      {out.lint && !out.lint.ok && (
        <div className="card card-pad small row" role="status" style={{ gap: 8, borderColor: "var(--rose)" }}>
          <TriangleAlert size={15} className="rose-ink" aria-hidden /> The design checks still found serious problems after one retry. See the Design critic, and request changes.
        </div>
      )}
      {out.architecture?.nodes.length > 0 && <ArchitectureParts a={out} />}
      {!out.prototype && out.ux?.screens.length > 0 && (
        <section>
          <SecTitle icon={LayoutPanelTop}>UX flow</SecTitle>
          <div className="card card-pad">
            <Wireframes ux={out.ux} />
          </div>
        </section>
      )}

      <p className="tiny muted" style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <Layers size={13} aria-hidden /> Approving the design lets the Architect plan how it will be built.
      </p>
    </div>
  );
}

/** The architecture, its decisions and API changes: the Architecture stage's output (older runs had them in Design). */
export function ArchitectureParts({ a }: { a: Pick<DesignOutput, "architecture" | "decisions" | "api_changes"> }) {
  const out = a;
  return (
    <>
      <section>
        <SecTitle icon={Network}>Architecture</SecTitle>
        <div className="card card-pad">
          <Architecture a={out.architecture} />
        </div>
      </section>

      <section>
        <SecTitle icon={Scale} aside={<span className="tiny muted">{out.decisions.filter((d) => d.status === "proposed").length} proposed</span>}>
          Decisions
        </SecTitle>
        <div className="adr-grid">
          {out.decisions.map((d) => (
            <article key={d.id} className="card card-pad adr">
              <div className="row" style={{ gap: 8 }}>
                <span className="chip mono">{d.id}</span>
                <span className={`pill ${d.status === "accepted" ? "t-sage" : "t-honey"}`}>{d.status === "accepted" ? "Accepted" : "Proposed"}</span>
              </div>
              <h4 className="serif" style={{ fontSize: 21, margin: "10px 0 6px", fontWeight: 400 }}>
                {d.title}
              </h4>
              <p className="small muted" style={{ margin: 0 }}>
                {d.context}
              </p>
              <p className="small" style={{ margin: "10px 0 6px" }}>
                <b>Decision.</b> {d.decision}
              </p>
              <ul className="small" style={{ margin: 0, paddingLeft: 18, color: "var(--ink-2)" }}>
                {d.consequences.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section>
        <SecTitle icon={FileCode2}>API changes</SecTitle>
        <div className="card" style={{ overflow: "hidden" }}>
          <table className="tbl api-tbl">
            <thead>
              <tr>
                <th>Service</th>
                <th>Endpoint</th>
                <th>What it does</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {out.api_changes.map((c) => (
                <tr key={c.method + c.path}>
                  <td className="small">{c.service}</td>
                  <td className="mono small">
                    <span className={`method m-${c.method.toLowerCase()}`}>{c.method}</span> {c.path}
                  </td>
                  <td className="small">{c.summary}</td>
                  <td>
                    <span className={`pill ${c.change === "new" ? "t-lav" : c.change === "changed" ? "t-honey" : "t-rose"}`}>{c.change === "new" ? "New" : c.change === "changed" ? "Changed" : "Removed"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
