import { Boxes, Download, Flag, Gauge, Globe, Layers, ListChecks, Network, ShieldAlert, Target, Users } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { BreakdownOutput, BugKind, LeanBriefOutput, LeanSpecOutput } from "../../api/outputs";
import { Markdown } from "../Markdown";
import { SecTitle } from "./common";
import { plural } from "../../format";
import { MarketView } from "./RequirementsView";
import { NfrPlanTable, TechDiagramsView } from "./TechDiagrams";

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

/** Lean flow, Research: the problem (guesses marked) and the market, with the research and slides to download. It
 * becomes page 1 of the Requirements doc. Older runs show a one-page brief with no market. */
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
    <section aria-label={out.market ? "Research" : "One-page brief"} className="stack" style={{ gap: 12 }}>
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
      {g.size > 0 && <p className="tiny muted" style={{ margin: 0 }}>Fields marked guess weren't in your idea. Check them on the Requirements page, or ask for a change in the chat.</p>}
      {out.market && (
        <div>
          <SecTitle icon={Globe}>Market</SecTitle>
          <MarketView m={out.market} sources={out.sources} />
        </div>
      )}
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

const KIND_LABEL: Record<string, string> = { client: "client", service: "service", store: "database", queue: "queue", external: "outside service" };

/** Lean flow, Tech plan: what people approve (the parts, key choices, stack, APIs, milestones and risks). The stories
 * are the agents' to split: they're under "Show details", with their acceptance checks. */
const FIX_IN: Record<BugKind, string> = { code: "Code", design: "Design", architecture: "Architecture", spec: "Spec" };

export function TechPlanView({ out, details, onChangeArchitecture, onTriage, busy }: { out: BreakdownOutput; details?: ReactNode; onChangeArchitecture?: (text: string) => void; onTriage?: (kind: BugKind) => void; busy?: boolean }) {
  const p = out.plan ?? {};
  const byId = new Map(out.stories.map((s) => [s.id, s]));
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  return (
    <div className="stack-lg" aria-label="Tech plan">
      {out.triage && (
        <div className="card card-pad small stack" role="note" style={{ gap: 6 }}>
          <div>
            <b>{out.triage.confirmed ? `A ${out.triage.kind} fix.` : `The triage says: a ${out.triage.kind} fix.`}</b> {out.triage.why}
          </div>
          {!out.triage.confirmed && onTriage && (
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="muted">Approve to start there, or fix it in:</span>
              {(Object.keys(FIX_IN) as BugKind[]).filter((k) => k !== out.triage!.kind).map((k) => (
                <button key={k} type="button" className="btn btn-sm" disabled={busy} onClick={() => onTriage(k)}>{FIX_IN[k]}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {!!p.nfr_plan?.length && (
        <section>
          <SecTitle icon={Gauge}>How each NFR is met</SecTitle>
          <div className="card" style={{ overflow: "hidden" }}><NfrPlanTable rows={p.nfr_plan} /></div>
        </section>
      )}
      {p.diagrams && (
        <section>
          <SecTitle icon={Network}>Diagrams</SecTitle>
          <TechDiagramsView d={p.diagrams} />
        </section>
      )}
      <section>
        <SecTitle icon={Network} aside={p.runtime ? <span className="chip">Built with {p.runtime}</span> : undefined}>The app's parts</SecTitle>
        <div className="card card-pad stack" style={{ gap: 8 }}>
          {p.parts?.length ? (
            <ul className="small" style={{ margin: 0 }}>
              {p.parts.map((x) => <li key={x.label}><b>{x.label}</b> <span className="tiny muted">({KIND_LABEL[x.kind] ?? x.kind})</span>{x.note ? `: ${x.note}` : ""}</li>)}
            </ul>
          ) : <p className="small muted" style={{ margin: 0 }}>The architecture is kept from the feature.</p>}
          {!!p.links?.length && <p className="tiny muted" style={{ margin: 0 }}>{p.links.map((l) => `${l.from} → ${l.to}${l.label ? ` (${l.label})` : ""}`).join(" · ")}</p>}
          {!!p.additions?.length && <p className="tiny muted" style={{ margin: 0 }}>Beyond one service and one database: {p.additions.map((a) => `${a.part}, for ${a.nfr}`).join(" · ")}</p>}
          {p.cost && <p className="small" style={{ margin: 0 }}>About <b>${p.cost.monthly_usd.toLocaleString()} a month</b>: {p.cost.note}</p>}
        </div>
      </section>
      {!!p.choices?.length && (
        <section>
          <SecTitle icon={Layers}>Key choices</SecTitle>
          <ul className="card card-pad small stack" style={{ gap: 4, margin: 0, paddingLeft: 28 }}>
            {p.choices.map((c) => <li key={c.title}><b>{c.title}.</b> {c.decision}{c.why ? <span className="muted"> Why: {c.why}</span> : null}</li>)}
          </ul>
        </section>
      )}
      {!!p.apis?.length && (
        <section>
          <SecTitle icon={Boxes} aside={<span className="tiny muted">{p.apis.length} APIs{p.tables?.length ? `, ${p.tables.length} tables` : ""}</span>}>APIs</SecTitle>
          <ul className="card card-pad small mono" style={{ margin: 0, paddingLeft: 28 }}>{p.apis.map((a) => <li key={a}>{a}</li>)}</ul>
        </section>
      )}
      <section>
        <SecTitle icon={Flag} aside={<span className="tiny muted">{out.milestones?.length ?? 0} milestones · {plural(out.stories.length, "piece of work", "pieces of work")}</span>}>Milestones, in build order</SecTitle>
        <ol className="stack" style={{ gap: 8, margin: 0, paddingLeft: 0, listStyle: "none" }}>
          {(out.milestones ?? []).map((m, i) => (
            <li key={m.id} className="card card-pad stack" style={{ gap: 4 }}>
              <div className="row" style={{ gap: 8 }}><span className="mono tiny muted">{i + 1}</span><b>{m.title}</b></div>
              <p className="small" style={{ margin: 0 }}>{m.goal}</p>
              <p className="tiny muted" style={{ margin: 0 }}>{m.stories.map((id) => byId.get(id)?.title ?? id).join(" · ")}</p>
            </li>
          ))}
        </ol>
      </section>
      {!!out.risks?.length && (
        <section>
          <SecTitle icon={ShieldAlert}>Risks</SecTitle>
          <ul className="card card-pad small" style={{ margin: 0, paddingLeft: 28 }}>{out.risks.map((r) => <li key={r}>{r}</li>)}</ul>
        </section>
      )}
      {onChangeArchitecture && (
        <div className="card card-pad stack" style={{ gap: 8 }}>
          {asking ? (
            <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 5) onChangeArchitecture(text.trim()); }}>
              <label className="small" htmlFor="arch-change"><b>What should change in the architecture?</b> The pieces of work are redone from it, and you approve the new tech plan.</label>
              <textarea id="arch-change" className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: use NATS instead of Kafka" />
              <div className="row" style={{ gap: 8 }}>
                <button type="submit" className="btn btn-sm btn-primary" disabled={busy || text.trim().length < 5}>Change the architecture</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(false)}>Cancel</button>
              </div>
            </form>
          ) : (
            <p className="small" style={{ margin: 0 }}>To change the milestones or the pieces of work, ask for a change below. To change the parts or key choices, <button type="button" className="link-btn" onClick={() => setAsking(true)}>change the architecture</button>.</p>
          )}
        </div>
      )}
      {details && (
        <details className="card card-pad">
          <summary style={{ cursor: "pointer" }}>Show details: the {out.stories.length} stories and their checks</summary>
          <div style={{ marginTop: 10 }}>{details}</div>
        </details>
      )}
    </div>
  );
}
