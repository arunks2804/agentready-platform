import { Database, Footprints, Lock, Network, Server } from "lucide-react";
import { useState } from "react";
import type { ArchNode, NfrPlanRow, TechDiagrams as Diagrams } from "../../api/outputs";
import { NFR_LABEL } from "../../standards/requirements";
import type { NfrKey } from "../../standards/nfr";
import { Architecture } from "./DesignView";

const TESTED_AT: Record<NfrPlanRow["tested_at"], string> = {
  build: "Build: endpoints timed before the merge",
  security: "Security checks",
  preview: "Preview: a short load test",
  after_production: "Checked after production",
};

/** The Tech plan's "How each NFR is met" table: every NFR, its target, how it's met and where it's tested. */
export function NfrPlanTable({ rows }: { rows: NfrPlanRow[] }) {
  return (
    <table className="tbl" aria-label="How each NFR is met">
      <thead><tr><th scope="col">NFR</th><th scope="col">Target</th><th scope="col">How</th><th scope="col">Tested at</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.nfr}>
            <th scope="row">{NFR_LABEL[r.nfr as NfrKey] ?? r.nfr}</th>
            <td><b>{r.target}</b></td>
            <td className="small">{r.how}</td>
            <td className="small">{TESTED_AT[r.tested_at]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ARCH_KIND: Record<string, ArchNode["kind"]> = { client: "client", service: "service", store: "store", cache: "store", queue: "queue", external: "external" };

/** One journey as a sequence: the person and each part in a lane, the calls between them top to bottom. */
function JourneyFlow({ j }: { j: Diagrams["journeys"][number] }) {
  const lanes = [...new Set(j.steps.flatMap((s) => [s.from, s.to]))];
  const laneW = 170;
  const W = lanes.length * laneW;
  const rowH = 44;
  const H = 46 + j.steps.length * rowH + 16;
  const x = (name: string) => lanes.indexOf(name) * laneW + laneW / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W }} role="img" aria-label={`System flow: ${j.journey}`}>
      <defs>
        <marker id="seq-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--ink-2)" />
        </marker>
      </defs>
      {lanes.map((l) => (
        <g key={l}>
          <rect x={x(l) - 74} y={4} width={148} height={30} rx={6} fill="var(--surface-2)" stroke="var(--line)" />
          <text x={x(l)} y={23} textAnchor="middle" fontSize="12" fill="var(--ink)">{l.length > 22 ? `${l.slice(0, 21)}…` : l}</text>
          <line x1={x(l)} y1={34} x2={x(l)} y2={H - 6} stroke="var(--line)" strokeDasharray="3 4" />
        </g>
      ))}
      {j.steps.map((s, i) => {
        const y = 60 + i * rowH;
        const a = x(s.from);
        const b = x(s.to);
        return (
          <g key={i}>
            <line x1={a} y1={y} x2={b + (b > a ? -4 : 4)} y2={y} stroke="var(--ink-2)" strokeWidth="1.5" markerEnd="url(#seq-arrow)" />
            {s.label && <text x={(a + b) / 2} y={y - 7} textAnchor="middle" fontSize="11" fill="var(--ink-2)" className="mono">{s.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

type Tab = "architecture" | "flows" | "data" | "deployment" | "sensitive";

/** The Tech plan's diagrams, each drawn by code from the plan: nothing in them can differ from what's built. */
export function TechDiagramsView({ d }: { d: Diagrams }) {
  const tabs: [Tab, string, typeof Network, boolean][] = [
    ["architecture", "Architecture", Network, true],
    ["flows", "System flow", Footprints, d.journeys.length > 0],
    ["data", "Data model", Database, d.data_model.length > 0],
    ["deployment", "Deployment", Server, true],
    ["sensitive", "Sensitive data", Lock, !!d.sensitive],
  ];
  const shown = tabs.filter((t) => t[3]);
  const [tab, setTab] = useState<Tab>("architecture");
  const arch = {
    nodes: d.architecture.nodes.map((n) => ({ id: n.id, label: n.label, kind: ARCH_KIND[n.kind] ?? "service", change: "new" as const })),
    edges: d.architecture.edges.map((e) => ({ ...e, change: "new" as const })),
  };
  return (
    <div className="card card-pad stack" style={{ gap: 12 }} aria-label="Diagrams">
      <div role="tablist" className="tabs" aria-label="Diagrams" style={{ margin: 0, gap: 16 }}>
        {shown.map(([k, label, Icon]) => (
          <button key={k} role="tab" type="button" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            <Icon size={14} aria-hidden /> {label}
          </button>
        ))}
      </div>
      {tab === "architecture" && <Architecture a={arch} />}
      {tab === "flows" && (
        <div className="stack" style={{ gap: 14 }}>
          {d.journeys.map((j) => (
            <div key={j.journey} className="stack" style={{ gap: 4 }}>
              <b className="small">{j.journey} <span className="tiny muted">· {j.persona} · {j.requirement}</span></b>
              <JourneyFlow j={j} />
            </div>
          ))}
        </div>
      )}
      {tab === "data" && (
        <div className="row-wrap" style={{ gap: 10, alignItems: "flex-start" }} aria-label="Data model">
          {d.data_model.map((t) => (
            <div key={t.table} className="card" style={{ minWidth: 170, overflow: "hidden" }}>
              <div className="mono small" style={{ padding: "6px 10px", background: "var(--surface-2)", borderBottom: "1px solid var(--line)" }}><b>{t.table}</b></div>
              <ul className="mono tiny" style={{ margin: 0, padding: "6px 10px", listStyle: "none" }}>{t.columns.map((c) => <li key={c}>{c}</li>)}</ul>
              {t.refs.length > 0 && <div className="tiny muted" style={{ padding: "0 10px 6px" }}>→ {t.refs.join(", ")}</div>}
            </div>
          ))}
        </div>
      )}
      {tab === "deployment" && (
        <div className="stack" style={{ gap: 8 }}>
          <p className="small" style={{ margin: 0 }}><b>Regions:</b> {d.deployment.regions.length ? d.deployment.regions.join(", ") : "the host's default"}</p>
          <table className="tbl" aria-label="Deployment">
            <thead><tr><th scope="col">Part</th><th scope="col">Runs on</th><th scope="col">Copies</th></tr></thead>
            <tbody>{d.deployment.units.map((u) => <tr key={u.part}><td>{u.label}</td><td className="small">{u.runs_on}</td><td>{u.copies}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {tab === "sensitive" && d.sensitive && (
        <div className="stack" style={{ gap: 8 }}>
          <p className="small" style={{ margin: 0 }}>Where the <b>{d.sensitive.kind}</b> data goes, and how it's protected.</p>
          <ul className="small" style={{ margin: 0 }} aria-label="Sensitive data hops">{d.sensitive.hops.map((h) => <li key={`${h.from}-${h.to}`}>{h.from} → {h.to}: {h.protection}</li>)}</ul>
          <ul className="small muted" style={{ margin: 0 }}>{d.sensitive.parts.map((p) => <li key={p.part}><b>{p.part}</b>: {p.protection}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
