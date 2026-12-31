import { Database, Download, FileCode, Goal, TriangleAlert } from "lucide-react";
import type { ArchitectureOutput } from "../../api/outputs";
import { Markdown } from "../Markdown";
import { SecTitle } from "./common";
import { ArchitectureParts } from "./DesignView";

const RUNTIME = { node: "Node.js", python: "Python", go: "Go" } as const;

function save(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Lean flow: the rough cost, what was added beyond one service and one database (and the NFR that needs it), and
 * the contract files every story builds against. */
function LeanPlan({ out }: { out: ArchitectureOutput }) {
  const c = out.contracts;
  const files: [string, string][] = c ? [["schema.sql", c.schema_sql], ["openapi.yaml", c.openapi_yaml]] : [];
  return (
    <section aria-label="Build plan">
      <div className="card card-pad stack" style={{ gap: 8 }}>
        {out.cost && (
          <p className="small" style={{ margin: 0 }}>
            About <b>${out.cost.monthly_usd.toLocaleString()} a month</b>: {out.cost.note}
          </p>
        )}
        {(out.additions ?? []).length ? (
          <ul className="small" style={{ margin: 0 }} aria-label="Added for the NFRs">
            {out.additions!.map((x) => (
              <li key={x.part}><b>{x.part}</b>, for {x.nfr.replaceAll("_", " ")}: {x.why}</li>
            ))}
          </ul>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>One service and one database: the NFR numbers don't need more.</p>
        )}
      </div>
      {c && (
        <>
          <SecTitle icon={FileCode}>Contract files</SecTitle>
          <p className="tiny muted" style={{ margin: "0 0 8px" }}>Every story builds against these. Handlers and migrations are generated from them; {c.migration} is the first migration.</p>
          <div className="stack" style={{ gap: 8 }}>
            {files.map(([name, text]) => (
              <details key={name} className="card card-pad">
                <summary className="row" style={{ cursor: "pointer", gap: 8 }}>
                  <span className="mono grow">{name}</span>
                  <button type="button" className="btn btn-sm" onClick={(e) => { e.preventDefault(); save(name, text); }}><Download size={14} aria-hidden /> Download</button>
                </summary>
                <pre className="mono tiny" style={{ whiteSpace: "pre-wrap", margin: "10px 0 0", maxHeight: 360, overflow: "auto" }}>{text}</pre>
              </details>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** Stage 3: how the approved design will be built: the parts, decisions, API and data changes, and which goal each part serves. */
export function ArchitectureView({ out, onComment, editor }: { out: ArchitectureOutput; onComment?: (s: string) => void; editor?: React.ReactNode }) {
  const labels = new Map(out.architecture.nodes.map((n) => [n.id, n.label]));
  return (
    <div className="stack-lg design-col">
      <p className="small muted" style={{ margin: 0 }}>
        Built with <b>{RUNTIME[out.runtime] ?? out.runtime}</b>. The code stages use it to build, test and start the code in each story's sandbox.
      </p>
      <div className="doc-page">{editor ?? <Markdown text={out.doc} onComment={onComment} />}</div>
      {out.problems && out.problems.length > 0 && (
        <div className="card card-pad small" role="status" style={{ borderColor: "var(--rose)" }}>
          <div className="row" style={{ gap: 8 }}>
            <TriangleAlert size={15} className="rose-ink" aria-hidden /> <b>The checks still found problems after one retry.</b> Request changes to fix them.
          </div>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {out.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      {out.flow === "lean" && <LeanPlan out={out} />}
      <ArchitectureParts a={out} />
      {out.data_model.length > 0 && (
        <section>
          <SecTitle icon={Database}>Data</SecTitle>
          <div className="card" style={{ overflow: "hidden" }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Fields</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {out.data_model.map((t) => (
                  <tr key={t.name}>
                    <td className="mono small">{t.name}</td>
                    <td className="small">
                      <span className="mono">{t.fields.join(", ")}</span>
                      {t.note && <div className="tiny muted">{t.note}</div>}
                    </td>
                    <td>
                      <span className={`pill ${t.change === "new" ? "t-lav" : "t-honey"}`}>{t.change === "new" ? "New" : "Changed"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {(out.goal_map ?? []).length > 0 && (
        <section>
          <SecTitle icon={Goal}>Goals and the parts that serve them</SecTitle>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {out.goal_map.map((g) => (
              <li key={g.goal}>
                {g.goal} <span className="muted">→ {(g.covered_by ?? []).map((id) => labels.get(id) ?? id).join(", ") || "no part yet"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="tiny muted" style={{ margin: 0 }}>Approving the architecture lets the Planning Agent break it into stories.</p>
    </div>
  );
}
