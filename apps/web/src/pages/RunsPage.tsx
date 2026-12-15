import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useSession } from "../session";
import { ErrorBox, StatusTag } from "../components/ui";
import { ago, money } from "../format";

export function RunsPage() {
  const { api, has } = useSession();
  const q = useQuery({ queryKey: ["runs"], queryFn: api.listRuns, refetchInterval: 5000 });
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Runs</h1>
          <p className="sub">Each run takes one PRD through the 13 stages.</p>
        </div>
        {has("pm") && (
          <Link className="btn primary" to="/runs/new">
            + New run from PRD
          </Link>
        )}
      </div>
      {q.isPending && <p className="muted">Loading runs…</p>}
      {q.isError && <ErrorBox error={q.error} />}
      {q.data && q.data.length === 0 && (
        <div className="empty">
          <p>No runs yet.</p>
          {has("pm") ? <Link to="/runs/new">Start one from a PRD.</Link> : <p className="muted">A product manager starts runs.</p>}
        </div>
      )}
      {q.data && q.data.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Run</th>
              <th>Stage</th>
              <th>Status</th>
              <th>Started by</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {q.data.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link to={`/runs/${r.id}`}>
                    <b>{r.title}</b>
                  </Link>
                  <div className="muted small">{ago(r.created_at)}</div>
                </td>
                <td>{r.current_stage} of 13</td>
                <td>
                  <StatusTag status={r.status} />
                </td>
                <td>{r.created_by}</td>
                <td>{money(r.cost_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
