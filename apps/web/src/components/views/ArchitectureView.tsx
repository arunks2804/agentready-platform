import { Database, Goal, TriangleAlert } from "lucide-react";
import type { ArchitectureOutput } from "../../api/outputs";
import { Markdown } from "../Markdown";
import { SecTitle } from "./common";
import { ArchitectureParts } from "./DesignView";

const RUNTIME = { node: "Node.js", python: "Python", go: "Go" } as const;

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
      {out.goal_map.length > 0 && (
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
