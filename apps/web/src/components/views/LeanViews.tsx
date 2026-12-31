import { Download, Gauge, ListChecks, Target, Users } from "lucide-react";
import type { ReactNode } from "react";
import type { LeanBriefOutput, LeanSpecOutput } from "../../api/outputs";
import { Markdown } from "../Markdown";
import { SecTitle } from "./common";

function save(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brief";

function Guess({ on }: { on: boolean }) {
  return on ? <span className="chip t-honey" title="The idea didn't say this: check it">guess</span> : null;
}

/** Lean flow, Idea: the one-page brief, guesses marked, with the brief and slides to download. */
export function BriefView({ out, editor }: { out: LeanBriefOutput; editor?: ReactNode }) {
  if (editor) return <div className="doc-page">{editor}</div>;
  const f = out.fields;
  const g = new Set(out.guesses);
  const rows: [string, string, ReactNode][] = [
    ["problem", "Problem", f.problem],
    ["who", "Who has it", f.who],
    ["why_now", "Why now", f.why_now],
    ["alternatives", "What they use today", f.alternatives.join(" · ")],
    ["success", "Success looks like", f.success],
    ["riskiest_assumption", "Riskiest assumption", f.riskiest_assumption],
  ];
  return (
    <section aria-label="One-page brief" className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h3 style={{ margin: 0 }}>{out.title}</h3>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => save(`${slug(out.title)}-brief.md`, out.brief)}><Download size={14} aria-hidden /> Brief</button>
          <button type="button" className="btn btn-sm" onClick={() => save(`${slug(out.title)}-slides.md`, out.slides)}><Download size={14} aria-hidden /> Slides</button>
        </div>
      </div>
      <div className="card card-pad">
        <table className="table small">
          <tbody>
            {rows.map(([k, label, v]) => (
              <tr key={k}>
                <th scope="row" style={{ width: 190 }}>{label}</th>
                <td>{v} <Guess on={g.has(k)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {g.size > 0 && <p className="tiny muted" style={{ margin: 0 }}>Fields marked guess weren't in your idea. Check them before you approve, or ask for a change in the chat.</p>}
    </section>
  );
}

const PRIORITY_TONE = { must: "t-rose", should: "t-honey", could: "" } as const;

/** Lean flow, Spec: the one-page PRD as people read it: goals, user stories with criteria, NFRs and scope. */
export function SpecView({ out, onComment }: { out: LeanSpecOutput; onComment?: (s: string) => void }) {
  const n = out.nfr;
  const guess = new Set(n.guesses);
  const epics = new Map(out.epics.map((e) => [e.id, e.title]));
  const nfr: [string, string, string][] = [
    ["users_at_launch", "Users at launch", n.users_at_launch.toLocaleString()],
    ["users_in_a_year", "Users in a year", n.users_in_a_year.toLocaleString()],
    ["peak_requests_per_second", "Peak load", `${n.peak_requests_per_second} requests per second`],
    ["data_sensitivity", "Data sensitivity", n.data_sensitivity],
    ["uptime_percent", "Uptime", `${n.uptime_percent}%`],
    ["regions", "Regions", n.regions.join(", ")],
  ];
  return (
    <div className="stack-lg" aria-label="One-page spec">
      <section>
        <SecTitle icon={Users}>Users and goals</SecTitle>
        <div className="card card-pad stack" style={{ gap: 8 }}>
          <ul className="small" style={{ margin: 0 }}>{out.users.map((u) => <li key={u.name}><b>{u.name}</b>: {u.need}</li>)}</ul>
          <table className="table small">
            <thead><tr><th scope="col">Goal</th><th scope="col">Measure</th><th scope="col">Target</th></tr></thead>
            <tbody>{out.goals.map((g) => <tr key={g.id}><td><span className="mono">{g.id}</span> {g.text}</td><td>{g.measure}</td><td><b>{g.target}</b></td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section>
        <SecTitle icon={ListChecks} aside={<span className="tiny muted">{out.stories.length} stories</span>}>User stories</SecTitle>
        <div className="stack" style={{ gap: 8 }}>
          {out.stories.map((s) => (
            <div key={s.id} className="card card-pad stack" style={{ gap: 6 }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <span className="mono">{s.id}</span>
                <span className={`chip ${PRIORITY_TONE[s.priority]}`}>{s.priority}</span>
                {s.epic && epics.has(s.epic) && <span className="chip">{epics.get(s.epic)}</span>}
                <span className="tiny muted">serves {s.goals.join(", ")}</span>
                {onComment && <button type="button" className="link-btn tiny" onClick={() => onComment(s.id)}>Comment</button>}
              </div>
              <p className="small" style={{ margin: 0 }}>As <b>{s.as_a}</b>, I can <b>{s.i_can}</b>, so that {s.so_that}.</p>
              <ul className="small muted" style={{ margin: 0 }}>{s.criteria.map((c, i) => <li key={i}>Given {c.given}, when {c.when}, then {c.then}.</li>)}</ul>
            </div>
          ))}
        </div>
      </section>
      <section>
        <SecTitle icon={Gauge}>Non-functional requirements</SecTitle>
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <table className="table small">
            <tbody>{nfr.map(([k, label, v]) => <tr key={k}><th scope="row" style={{ width: 190 }}>{label}</th><td>{v} {guess.has(k) && <span className="chip t-honey" title="A default: change it if it's wrong">default</span>}</td></tr>)}</tbody>
          </table>
          {n.other.length > 0 && <ul className="small" style={{ margin: 0 }}>{n.other.map((o) => <li key={o}>{o}</li>)}</ul>}
          <p className="tiny muted" style={{ margin: 0 }}>These numbers decide the architecture: big ones add a queue or cache, so check the defaults.</p>
        </div>
      </section>
      <section>
        <SecTitle icon={Target}>Scope</SecTitle>
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <p className="small" style={{ margin: 0 }}><b>Out of scope:</b> {out.scope.out_of_scope.join(" · ")}</p>
          {out.scope.open_questions.length > 0 && <p className="small" style={{ margin: 0 }}><b>Open questions:</b> {out.scope.open_questions.join(" · ")}</p>}
          {out.scope.risks.length > 0 && <p className="small" style={{ margin: 0 }}><b>Risks:</b> {out.scope.risks.join(" · ")}</p>}
        </div>
      </section>
      <details className="card card-pad">
        <summary style={{ cursor: "pointer" }}>The spec as one page ({out.words} words)</summary>
        <div className="doc-page" style={{ marginTop: 10 }}><Markdown text={out.prd} /></div>
      </details>
    </div>
  );
}
