// Small, dependency-free charts. Palettes validated with the dataviz skill's validator (light surface #ffffff):
// runs per day #00a06b / #7c3aed / #e0306e, agent vs waiting #7c3aed / #f2a600. Every chart has hover
// details and a table view, so nothing is read from colour alone.
import { Table2, ChartColumn } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export const SERIES = { violet: "#7c3aed", green: "#00a06b", magenta: "#e0306e", amber: "#f2a600" };

type Series = { key: string; label: string; color: string };

export function ChartCard({ title, hint, series, table, children }: { title: string; hint?: string; series?: Series[]; table: { head: string[]; rows: (string | number)[][] }; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="card card-pad chart-card" aria-label={title}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          <h3 className="chart-title">{title}</h3>
          {hint && <div className="tiny muted">{hint}</div>}
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
          {asTable ? <ChartColumn size={14} aria-hidden /> : <Table2 size={14} aria-hidden />} {asTable ? "Chart" : "Table"}
        </button>
      </div>
      {series && series.length > 1 && !asTable && (
        <div className="legend" aria-hidden>
          {series.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} /> {s.label}
            </span>
          ))}
        </div>
      )}
      {asTable ? (
        <table className="tbl" style={{ marginTop: 12 }}>
          <thead>
            <tr>{table.head.map((h) => <th key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === "number" ? "num" : undefined}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="chart-body">{children}</div>
      )}
    </section>
  );
}

/** Vertical stacked bars with 2px gaps and a per-bar tooltip. */
export function StackedBars({ data, series, height = 180 }: { data: { label: string; values: Record<string, number> }[]; series: Series[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => series.reduce((t, s) => t + (d.values[s.key] ?? 0), 0)));
  return (
    <div className="vbars" style={{ height: height + 22 }} onMouseLeave={() => setHover(null)}>
      {data.map((d, i) => {
        const total = series.reduce((t, s) => t + (d.values[s.key] ?? 0), 0);
        const parts = series.filter((s) => (d.values[s.key] ?? 0) > 0);
        return (
          <div key={d.label} className="vbar-col" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${d.label}: ${series.map((s) => `${s.label} ${d.values[s.key] ?? 0}`).join(", ")}`}>
            <div className="vbar-stack" style={{ height: (total / max) * height }}>
              {parts.map((s, j) => (
                <i key={s.key} style={{ flexGrow: d.values[s.key], background: s.color, borderRadius: j === parts.length - 1 ? "4px 4px 0 0" : 0 }} />
              ))}
            </div>
            <span className="vbar-label">{d.label}</span>
            {hover === i && (
              <div className="tip" role="tooltip">
                <b>{d.label}</b>
                {series.map((s) => (
                  <div key={s.key}>
                    <i style={{ background: s.color }} /> {s.label} <span className="num">{d.values[s.key] ?? 0}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Horizontal bars, stacked when there is more than one series. */
export function HBars({ rows, series, format = (v) => String(v), labelWidth = 120 }: { rows: { label: string; values: Record<string, number> }[]; series: Series[]; format?: (v: number) => string; labelWidth?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...rows.map((r) => series.reduce((t, s) => t + (r.values[s.key] ?? 0), 0)));
  return (
    <div className="hbars" onMouseLeave={() => setHover(null)}>
      {rows.map((r, i) => {
        const total = series.reduce((t, s) => t + (r.values[s.key] ?? 0), 0);
        const parts = series.filter((s) => (r.values[s.key] ?? 0) > 0);
        return (
          <div key={r.label} className="hbar-row" style={{ gridTemplateColumns: `${labelWidth}px 1fr auto` }} onMouseEnter={() => setHover(i)} tabIndex={0} onFocus={() => setHover(i)} aria-label={`${r.label}: ${series.map((s) => `${s.label} ${format(r.values[s.key] ?? 0)}`).join(", ")}`}>
            <span className="hbar-label">{r.label}</span>
            <div className="hbar-track">
              <div className="hbar-stack" style={{ width: `${(total / max) * 100}%` }}>
                {parts.map((s, j) => (
                  <i key={s.key} style={{ flexGrow: r.values[s.key], background: s.color, borderRadius: j === parts.length - 1 ? "0 4px 4px 0" : 0 }} />
                ))}
              </div>
            </div>
            <span className="tiny muted num">{format(total)}</span>
            {hover === i && series.length > 1 && (
              <div className="tip" role="tooltip" style={{ left: labelWidth + 8 }}>
                <b>{r.label}</b>
                {series.map((s) => (
                  <div key={s.key}>
                    <i style={{ background: s.color }} /> {s.label} <span className="num">{format(r.values[s.key] ?? 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A line over time with a crosshair; optional dashed baseline and threshold. */
export function Line({ values, labels, unit = "", baseline, threshold, height = 120, color = SERIES.violet, name }: { values: number[]; labels?: string[]; unit?: string; baseline?: number; threshold?: number; height?: number; color?: string; name: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const W = 600;
  const refs = [baseline, threshold].filter((v): v is number => typeof v === "number" && v > 0);
  const lo = Math.min(...values, ...refs) * 0.9;
  const hi = Math.max(...values, ...refs) * 1.08;
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * W;
  const y = (v: number) => height - ((v - lo) / Math.max(1e-9, hi - lo)) * height;
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <div
      className="line-chart"
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setHover(Math.round(((e.clientX - r.left) / r.width) * (values.length - 1)));
      }}
      onMouseLeave={() => setHover(null)}
    >
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" width="100%" height={height} role="img" aria-labelledby={id}>
        <title id={id}>{`${name}: from ${values[0]}${unit} to ${values.at(-1)}${unit}`}</title>
        {baseline !== undefined && <line x1={0} x2={W} y1={y(baseline)} y2={y(baseline)} stroke="#b9b2c4" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
        {threshold !== undefined && threshold > 0 && threshold < hi && <line x1={0} x2={W} y1={y(threshold)} y2={y(threshold)} stroke="#e0306e" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
        <path d={d} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={height} stroke="#17131f" strokeOpacity={0.25} vectorEffect="non-scaling-stroke" />}
      </svg>
      {hover !== null && (
        <>
          <span className="dot" style={{ left: `${(hover / Math.max(1, values.length - 1)) * 100}%`, top: y(values[hover]), background: color }} />
          <div className="tip" role="tooltip" style={{ left: `min(calc(${(hover / Math.max(1, values.length - 1)) * 100}% + 10px), calc(100% - 140px))`, top: 0 }}>
            <b>{labels?.[hover] ?? `#${hover + 1}`}</b>
            <div className="num">
              {values[hover]}
              {unit}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** A single score out of 100, as a ring. One hue; the number carries the value. */
export function ScoreRing({ score, size = 76, label = "Readiness" }: { score: number; size?: number; label?: string }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  return (
    <div className="score-ring" style={{ width: size, height: size }} role="img" aria-label={`${label} ${score} out of 100`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunk)" strokeWidth={7} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#ringgrad)" strokeWidth={7} strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        <defs>
          <linearGradient id="ringgrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7c3aed" />
            <stop offset="1" stopColor="#d6246e" />
          </linearGradient>
        </defs>
      </svg>
      <span className="score-num num">{score}</span>
    </div>
  );
}
