import { Check, Footprints, Gauge, Globe, Layers, Plus, Target, Trash2, TriangleAlert, Users } from "lucide-react";
import type { ReactNode } from "react";
import type { LeanMarket, LeanRequirementsOutput, ReqJourney, ReqPersona, Requirement } from "../../api/outputs";
import { NFR_LABEL, unconfirmed } from "../../standards/requirements";
import type { NfrKey } from "../../standards/nfr";
import { Markdown } from "../Markdown";
import { NfrForm, NfrTable } from "../NfrTable";
import { SecTitle } from "./common";

const PRIORITY_TONE = { must: "t-rose", should: "t-honey", could: "" } as const;
const SOURCE_CHIP = {
  product: { label: "from the product", tone: "" },
  run: { label: "this run", tone: "t-sky" },
  default: { label: "default: confirm it", tone: "t-honey" },
} as const;

const isHttp = (u: string) => /^https?:\/\//i.test(u);

type Source = { id: string; title: string; url: string };

/** A source id (S1) as a link to that source. Only web links: a source URL comes from web research, so never a
 * javascript: or data: link. */
function SourceLink({ id, src }: { id: string; src: Map<string, Source> }) {
  const s = src.get(id);
  return s && isHttp(s.url)
    ? <a className="tiny" href={s.url} target="_blank" rel="noreferrer noopener" title={s.title}>{id}</a>
    : <span className="tiny muted" title={s?.title}>{id}</span>;
}

/** Text that names sources inline, "(S1, S5)": the ids become links. */
function Cited({ text, src }: { text: string; src: Map<string, Source> }) {
  const parts = text.split(/\b(S\d{1,2})\b/);
  return <>{parts.map((p, i) => (i % 2 === 1 && src.has(p) ? <SourceLink key={i} id={p} src={src} /> : p))}</>;
}

/** The market on page 1 (and on the Research stage): industry, regions, TAM/SAM/SOM with sources, competitors. */
export function MarketView({ m, sources }: { m: LeanMarket; sources?: Source[] }) {
  const src = new Map((sources ?? []).map((s) => [s.id, s]));
  return (
    <div className="card card-pad stack" style={{ gap: 12 }} aria-label="Market">
      <p className="small" style={{ margin: 0 }}>
        <b>{m.industry}</b> · launching in {m.regions.join(", ")}{m.later_regions?.length ? `, later ${m.later_regions.join(", ")}` : ""}
      </p>
      {m.size && (
        <section className="stack" style={{ gap: 4 }}>
          <h4 style={{ margin: 0 }}>Market size</h4>
          <p className="tiny muted" style={{ margin: 0 }}>How big the chance is, from everyone who could use it down to what this product can win.</p>
          <table className="tbl" aria-label="Market size">
            <thead><tr><th scope="col">Size</th><th scope="col">Value</th><th scope="col">How it was worked out</th></tr></thead>
            <tbody>
              {([["tam", "TAM: everyone who could use it"], ["sam", "SAM: who this product can reach"], ["som", "SOM: what it can win in 1 to 3 years"]] as const).map(([k, label]) => {
                const f = m.size![k];
                return (
                  <tr key={k}>
                    <th scope="row" style={{ width: 230 }}>{label}</th>
                    <td><b>{f.value}</b> {f.basis === "estimate" && <span className="chip t-honey" title="Worked out, not found in a source">estimate</span>}</td>
                    <td className="small">
                      <Cited text={f.how} src={src} />{" "}
                      {f.sources.map((id, i) => <span key={id}>{i ? ", " : "("}<SourceLink id={id} src={src} />{i === f.sources.length - 1 ? ")" : ""}</span>)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      {m.internal && (
        <p className="small" style={{ margin: 0 }}>
          <b>Who uses it:</b> {m.internal.teams.join(", ")}, about {m.internal.people.toLocaleString("en-US")} people. Today they use: {m.internal.today}
        </p>
      )}
      {!!m.competitors?.length && (
        <section className="stack" style={{ gap: 4 }}>
          <h4 style={{ margin: 0 }}>Competitors and what people use today</h4>
          <p className="tiny muted" style={{ margin: 0 }}>Who else solves this, what they do well, and the gap this product can fill.</p>
          <table className="tbl" aria-label="Competitors">
            <thead><tr><th scope="col">Name</th><th scope="col">Does well</th><th scope="col">Falls short</th></tr></thead>
            <tbody>
              {m.competitors.map((c) => (
                <tr key={c.name}>
                  <th scope="row" style={{ width: 180 }}>{c.name}</th>
                  <td className="small"><Cited text={c.does_well} src={src} /></td>
                  <td className="small"><Cited text={c.falls_short} src={src} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {!!sources?.length && (
        <details>
          <summary className="small"><b>Sources</b> ({sources.length} web pages it read)</summary>
          <ol className="small" style={{ margin: "6px 0 0" }} aria-label="Sources">
            {sources.map((s) => (
              <li key={s.id} style={{ listStyle: "none" }}>
                <span className="muted">{s.id}</span>{" "}
                {isHttp(s.url) ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.title || s.url}</a> : <span>{s.title}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
      {m.size && !(sources ?? []).length && <p className="tiny muted" style={{ margin: 0 }}>No web sources were available, so these figures are estimates.</p>}
    </div>
  );
}

function Page({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="stack-lg" aria-label={`Page ${n}: ${title}`}>
      <div className="row" style={{ gap: 8, alignItems: "baseline" }}>
        <span className="chip mono">Page {n}</span>
        <h3 style={{ margin: 0 }}>{title}</h3>
      </div>
      {children}
    </section>
  );
}

/** Lean stage 1: the Requirements doc as people read it, in three pages. NFR numbers the agent guessed carry a
 * Confirm button; the PM can't approve until they're all confirmed. */
export function RequirementsView({ out, onConfirm, onComment, busy }: {
  out: LeanRequirementsOutput;
  onConfirm?: (keys: NfrKey[]) => void;
  onComment?: (part: string) => void;
  busy?: boolean;
}) {
  const b = out.research?.fields;
  const todo = unconfirmed(out);
  const marks: Partial<Record<NfrKey, ReactNode>> = {};
  const actions: Partial<Record<NfrKey, ReactNode>> = {};
  for (const [k, src] of Object.entries(out.nfr_sources ?? {}) as [NfrKey, keyof typeof SOURCE_CHIP][]) {
    marks[k] = <span className={`chip ${SOURCE_CHIP[src].tone}`}>{SOURCE_CHIP[src].label}</span>;
    const change = out.nfr_changes.find((c) => c.field === k);
    if (change) actions[k] = <div className="tiny muted">Changed from the product's {String(change.from)}: {change.reason}</div>;
    if (src === "default" && onConfirm)
      actions[k] = <div><button type="button" className="btn btn-sm" style={{ marginTop: 4 }} disabled={busy} onClick={() => onConfirm([k])}><Check size={13} aria-hidden /> Confirm {NFR_LABEL[k].toLowerCase()}</button></div>;
  }
  const comment = (part: string) => onComment && <button type="button" className="link-btn tiny" onClick={() => onComment(part)}>Comment</button>;
  return (
    <div className="stack-lg" aria-label="Requirements">
      {!!out.problems?.blocking.length && (
        <div className="card card-pad small" role="alert" style={{ borderColor: "var(--rose)" }}>
          <TriangleAlert size={14} className="rose-ink" aria-hidden /> <b>Fix before approving:</b> {out.problems.blocking.join(" ")}
        </div>
      )}
      {!!out.problems?.warnings.length && (
        <details className="card card-pad small">
          <summary style={{ cursor: "pointer" }}>{out.problems.warnings.length} thing{out.problems.warnings.length === 1 ? "" : "s"} to check after your edit</summary>
          <ul style={{ margin: "6px 0 0" }}>{out.problems.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </details>
      )}

      <Page n={1} title="Why">
        {b && (
          <div className="card card-pad stack" style={{ gap: 6 }}>
            <p className="small" style={{ margin: 0 }}><b>Problem.</b> {b.problem}</p>
            <p className="small" style={{ margin: 0 }}><b>Who has it.</b> {b.who}</p>
            <p className="small" style={{ margin: 0 }}><b>Why now.</b> {b.why_now}</p>
            <p className="small" style={{ margin: 0 }}><b>Riskiest assumption.</b> {b.riskiest_assumption}</p>
          </div>
        )}
        {out.research?.market && (
          <div>
            <SecTitle icon={Globe}>Market</SecTitle>
            <MarketView m={out.research.market} sources={out.research.sources} />
          </div>
        )}
        <div>
          <SecTitle icon={Target} aside={comment("goals")}>Goals</SecTitle>
          <table className="tbl">
            <thead><tr><th scope="col">Goal</th><th scope="col">Measure</th><th scope="col">Target</th></tr></thead>
            <tbody>{out.goals.map((g) => <tr key={g.id}><td><span className="mono">{g.id}</span> {g.text}</td><td>{g.measure}</td><td><b>{g.target}</b></td></tr>)}</tbody>
          </table>
        </div>
      </Page>

      <Page n={2} title="What">
        <div>
          <SecTitle icon={Users} aside={comment("goals")}>Personas</SecTitle>
          <div className="row-wrap" style={{ gap: 10, alignItems: "stretch" }}>
            {out.personas.map((p) => (
              <div key={p.name} className="card card-pad stack" style={{ gap: 4, flex: "1 1 240px" }}>
                <div className="row" style={{ gap: 6 }}><b>{p.name}</b><span className="chip">{p.device}</span></div>
                <span className="small">{p.who}</span>
                <span className="small"><b>Job:</b> {p.job}</span>
                <span className="small muted"><b>Pain:</b> {p.pain}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <SecTitle icon={Layers} aside={comment("areas")}>Feature areas and requirements</SecTitle>
          <div className="stack" style={{ gap: 10 }}>
            {out.areas.map((a) => (
              <div key={a.name} className="card card-pad stack" style={{ gap: 6 }}>
                <b>{a.name}</b>
                <ul className="rule-list" style={{ paddingLeft: 0, margin: 0 }}>
                  {a.requirements.map((r) => (
                    <li key={r.id} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <span className="mono tiny">{r.id}</span>
                      <span className="grow small">{r.text}</span>
                      <span className={`chip ${PRIORITY_TONE[r.priority]}`}>{r.priority}</span>
                      <span className={`chip ${r.release === "first" ? "t-sky" : ""}`}>{r.release === "first" ? "first release" : "later"}</span>
                      <span className="tiny muted">{r.persona}</span>
                      {comment(r.id)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div>
          <SecTitle icon={Footprints} aside={comment("journeys")}>Key journeys</SecTitle>
          <div className="stack" style={{ gap: 8 }}>
            {out.journeys.map((j) => (
              <div key={j.job} className="card card-pad stack" style={{ gap: 4 }}>
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}><b>{j.job}</b><span className="tiny muted">{j.persona}</span>{j.answer && <span className="chip t-sky" title="Design must give the answer directly">answer</span>}</div>
                <span className="small">{j.steps.join(" → ")}</span>
                <span className="tiny muted">Uses {j.uses.join(", ")}</span>
              </div>
            ))}
          </div>
        </div>
      </Page>

      <Page n={3} title="How well">
        <div>
          <SecTitle icon={Gauge} aside={comment("nfr")}>How well it must work (NFRs)</SecTitle>
          {todo.length > 0 && (
            <div className="card card-pad small row" role="status" style={{ gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
              <span className="grow">The agent guessed {todo.length} number{todo.length === 1 ? "" : "s"}. Confirm {todo.length === 1 ? "it" : "each"} (or change it with Edit) before approving.</span>
              {onConfirm && todo.length > 1 && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onConfirm(todo)}><Check size={13} aria-hidden /> Confirm all {todo.length}</button>}
            </div>
          )}
          <NfrTable value={out.nfr} marks={marks} actions={actions} />
        </div>
        <div>
          <SecTitle icon={Target} aside={comment("scope")}>Scope</SecTitle>
          <div className="card card-pad stack" style={{ gap: 6 }}>
            <p className="small" style={{ margin: 0 }}><b>Out of scope:</b> {out.scope.out_of_scope.join(" · ")}</p>
            {out.scope.open_questions.length > 0 && <p className="small" style={{ margin: 0 }}><b>Open questions:</b> {out.scope.open_questions.join(" · ")}</p>}
            {out.scope.risks.length > 0 && <p className="small" style={{ margin: 0 }}><b>Risks:</b> {out.scope.risks.join(" · ")}</p>}
          </div>
        </div>
      </Page>

      <details className="card card-pad">
        <summary style={{ cursor: "pointer" }}>Show details: the done-when checks for each requirement</summary>
        <ul className="small" style={{ marginTop: 10 }}>
          {out.areas.flatMap((a) => a.requirements).filter((r) => r.done_when.length).map((r) => (
            <li key={r.id}><span className="mono">{r.id}</span> {r.text}<ul className="muted">{r.done_when.map((d) => <li key={d}>{d}</li>)}</ul></li>
          ))}
        </ul>
      </details>
      <details className="card card-pad">
        <summary style={{ cursor: "pointer" }}>The whole document ({out.words} words)</summary>
        <div className="doc-page" style={{ marginTop: 10 }}><Markdown text={out.prd} /></div>
      </details>
    </div>
  );
}

const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);

/** The Requirements as a form: goals, personas, requirements, journeys, NFR numbers and scope. Saving makes a new
 * version; the checks run again on it (no agent). A number typed here counts as confirmed. */
export function RequirementsEditor({ value, onChange }: { value: LeanRequirementsOutput; onChange: (v: LeanRequirementsOutput) => void }) {
  const set = (patch: Partial<LeanRequirementsOutput>) => onChange({ ...value, ...patch });
  const personas = value.personas.map((p) => p.name);
  const setReq = (ai: number, ri: number, patch: Partial<Requirement>) =>
    set({ areas: value.areas.map((a, i) => (i !== ai ? a : { ...a, requirements: a.requirements.map((r, j) => (j === ri ? { ...r, ...patch } : r)) })) });
  const nextId = () => `R-${Math.max(0, ...value.areas.flatMap((a) => a.requirements.map((r) => Number(r.id.slice(2)) || 0))) + 1}`;
  const setPersona = (i: number, patch: Partial<ReqPersona>) => set({ personas: value.personas.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const setJourney = (i: number, patch: Partial<ReqJourney>) => set({ journeys: value.journeys.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <div className="stack-lg" aria-label="Edit the requirements">
      <p className="tiny muted" style={{ margin: 0 }}>Change, add or remove anything. Saving makes a new version and runs the checks again. A number you type in the NFRs counts as confirmed.</p>

      <section className="stack" style={{ gap: 8 }}>
        <SecTitle icon={Target}>Goals</SecTitle>
        {value.goals.map((g, i) => (
          <div key={i} className="row" style={{ gap: 6 }}>
            <span className="mono tiny">{g.id}</span>
            <input className="input grow" aria-label={`${g.id} goal`} value={g.text} onChange={(e) => set({ goals: value.goals.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
            <input className="input" aria-label={`${g.id} measure`} value={g.measure} onChange={(e) => set({ goals: value.goals.map((x, j) => (j === i ? { ...x, measure: e.target.value } : x)) })} />
            <input className="input" style={{ width: 150 }} aria-label={`${g.id} target`} value={g.target} onChange={(e) => set({ goals: value.goals.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)) })} />
            <button type="button" className="tb" aria-label={`Remove ${g.id}`} onClick={() => set({ goals: value.goals.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
          </div>
        ))}
        {value.goals.length < 3 && <div><button type="button" className="btn btn-sm" onClick={() => set({ goals: [...value.goals, { id: `G-${value.goals.length + 1}`, text: "", measure: "", target: "" }] })}><Plus size={13} aria-hidden /> Add a goal</button></div>}
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <SecTitle icon={Users}>Personas</SecTitle>
        {value.personas.map((p, i) => (
          <div key={i} className="row-wrap" style={{ gap: 6 }}>
            <input className="input" style={{ width: 120 }} aria-label={`Persona ${i + 1} name`} value={p.name} onChange={(e) => setPersona(i, { name: e.target.value })} />
            <input className="input grow" aria-label={`${p.name} who`} value={p.who} onChange={(e) => setPersona(i, { who: e.target.value })} />
            <input className="input grow" aria-label={`${p.name} job`} value={p.job} onChange={(e) => setPersona(i, { job: e.target.value })} />
            <select className="input" aria-label={`${p.name} device`} value={p.device} onChange={(e) => setPersona(i, { device: e.target.value as ReqPersona["device"] })}>
              <option value="web">web</option><option value="mobile">mobile</option><option value="both">both</option>
            </select>
          </div>
        ))}
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <SecTitle icon={Layers}>Feature areas and requirements</SecTitle>
        {value.areas.map((a, ai) => (
          <div key={ai} className="card card-pad stack" style={{ gap: 6 }}>
            <input className="input" aria-label={`Area ${ai + 1} name`} value={a.name} onChange={(e) => set({ areas: value.areas.map((x, j) => (j === ai ? { ...x, name: e.target.value } : x)) })} />
            {a.requirements.map((r, ri) => (
              <div key={ri} className="stack" style={{ gap: 4, paddingLeft: 10 }}>
                <div className="row" style={{ gap: 6 }}>
                  <span className="mono tiny">{r.id}</span>
                  <input className="input grow" aria-label={`${r.id} text`} value={r.text} onChange={(e) => setReq(ai, ri, { text: e.target.value })} />
                  <select className="input" aria-label={`${r.id} priority`} value={r.priority} onChange={(e) => setReq(ai, ri, { priority: e.target.value as Requirement["priority"] })}>
                    <option value="must">must</option><option value="should">should</option><option value="could">could</option>
                  </select>
                  <select className="input" aria-label={`${r.id} release`} value={r.release} onChange={(e) => setReq(ai, ri, { release: e.target.value as Requirement["release"] })}>
                    <option value="first">first release</option><option value="later">later</option>
                  </select>
                  <select className="input" aria-label={`${r.id} persona`} value={r.persona} onChange={(e) => setReq(ai, ri, { persona: e.target.value })}>
                    {[...new Set([r.persona, ...personas])].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <button type="button" className="tb" aria-label={`Remove ${r.id}`} onClick={() => set({ areas: value.areas.map((x, j) => (j === ai ? { ...x, requirements: x.requirements.filter((_, k) => k !== ri) } : x)) })}><Trash2 size={14} /></button>
                </div>
                {r.release === "first" && (
                  <textarea className="input" rows={2} aria-label={`${r.id} done when`} placeholder="Done when… (one check per line)" value={r.done_when.join("\n")} onChange={(e) => setReq(ai, ri, { done_when: lines(e.target.value).slice(0, 3) })} />
                )}
              </div>
            ))}
            <div><button type="button" className="btn btn-sm" onClick={() => set({ areas: value.areas.map((x, j) => (j === ai ? { ...x, requirements: [...x.requirements, { id: nextId(), text: "", priority: "should", release: "first", persona: personas[0] ?? "", goals: value.goals.slice(0, 1).map((g) => g.id), done_when: [] }] } : x)) })}><Plus size={13} aria-hidden /> Add a requirement</button></div>
          </div>
        ))}
        <div><button type="button" className="btn btn-sm" onClick={() => set({ areas: [...value.areas, { name: "New area", requirements: [] }] })}><Plus size={13} aria-hidden /> Add a feature area</button></div>
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <SecTitle icon={Footprints}>Key journeys</SecTitle>
        {value.journeys.map((j, i) => (
          <div key={i} className="card card-pad stack" style={{ gap: 4 }}>
            <input className="input" aria-label={`Journey ${i + 1} job`} value={j.job} onChange={(e) => setJourney(i, { job: e.target.value })} />
            <input className="input" aria-label={`Journey ${i + 1} steps`} value={j.steps.join(" → ")} onChange={(e) => setJourney(i, { steps: e.target.value.split("→").map((x) => x.trim()).filter(Boolean) })} />
            <input className="input" aria-label={`Journey ${i + 1} uses`} value={j.uses.join(", ")} onChange={(e) => setJourney(i, { uses: e.target.value.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean) })} />
          </div>
        ))}
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <SecTitle icon={Gauge}>NFRs</SecTitle>
        <NfrForm value={value.nfr} onChange={(nfr) => {
          // A number the person changed is theirs now: no longer a default. Changing the product's number is a
          // change for this run, with a reason, as the worker's recheck records it.
          const src = { ...value.nfr_sources };
          const changes = [...value.nfr_changes];
          for (const k of Object.keys(nfr) as NfrKey[]) {
            if (JSON.stringify(nfr[k]) === JSON.stringify(value.nfr[k])) continue;
            if (src[k] === "product" && !changes.some((c) => c.field === k)) changes.push({ field: k, from: value.nfr[k], to: nfr[k], reason: "Changed by hand for this run" });
            src[k] = "run";
          }
          set({ nfr, nfr_sources: src, nfr_changes: changes });
        }} />
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <SecTitle icon={Target}>Scope</SecTitle>
        <label className="stack" style={{ gap: 4 }}><span className="small">Out of scope (one per line)</span>
          <textarea className="input" rows={3} value={value.scope.out_of_scope.join("\n")} onChange={(e) => set({ scope: { ...value.scope, out_of_scope: lines(e.target.value) } })} /></label>
        <label className="stack" style={{ gap: 4 }}><span className="small">Open questions (one per line)</span>
          <textarea className="input" rows={2} value={value.scope.open_questions.join("\n")} onChange={(e) => set({ scope: { ...value.scope, open_questions: lines(e.target.value) } })} /></label>
      </section>
    </div>
  );
}
