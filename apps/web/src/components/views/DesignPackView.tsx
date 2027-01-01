import { CheckCircle2, ClipboardList, Compass, Download, FileText, Gauge, LayoutGrid, Route, ScanSearch, Users, XCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { DesignPack, MeasuredCheck } from "../../api/outputs";
import { Markdown } from "../Markdown";

type Tab = "nfrs" | "understand" | "define" | "structure" | "screens" | "review" | "handoff" | "doc";

const NFR_NAME: Record<string, string> = {
  response_ms_p95: "Response time",
  answer_seconds: "Time to an answer",
  data_sensitivity: "Data",
  concurrent_users: "People at once",
  hosting_regions: "Hosting regions",
  other: "Other",
};

const SOURCE: Record<string, string> = { prd: "PRD", mrd: "MRD", brief: "brief", product: "product", evidence: "evidence", guess: "guess" };

function Src({ s }: { s: string }) {
  return <span className={`chip${s === "guess" ? " t-honey" : ""}`} title="Where this came from">{SOURCE[s] ?? s}</span>;
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card card-pad stack" style={{ gap: 8 }}>
      <h4 style={{ margin: 0, fontSize: 14 }}>{title}</h4>
      {children}
    </div>
  );
}

function Checks({ items }: { items: MeasuredCheck[] }) {
  return (
    <ul className="small" style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
      {items.map((c) => (
        <li key={c.check} className="row" style={{ gap: 6, alignItems: "flex-start" }}>
          {c.ok ? <CheckCircle2 size={14} className="sage-ink" aria-label="passes" /> : <XCircle size={14} className="rose-ink" aria-label="fails" />}
          <span>{c.check} <span className="muted">· {c.detail}</span></span>
        </li>
      ))}
    </ul>
  );
}

/** Download the whole design document as Markdown. */
function download(title: string, doc: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([doc], { type: "text/markdown" }));
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "design"}-design.md`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** The design process's evidence: research, personas and journeys, structure, notes per screen, review and hand-off. */
export function DesignPackView({ pack, doc, title, onComment }: { pack: DesignPack; doc: string; title: string; onComment?: (s: string) => void }) {
  const tabs: [Tab, string, typeof Users, boolean][] = [
    ["nfrs", "Requirements met", Gauge, !!(pack.fast_path?.length || pack.meets_nfrs?.length)],
    ["understand", "Research", Compass, !!pack.understand],
    ["define", "Personas", Users, !!pack.define],
    ["structure", "Structure", LayoutGrid, true],
    ["screens", "Screens", ClipboardList, pack.screens.length > 0],
    ["review", "Review", ScanSearch, !!pack.review],
    ["handoff", "Hand off", Route, !!pack.handoff],
    ["doc", "Document", FileText, true],
  ];
  const shown = tabs.filter((t) => t[3]);
  const [tab, setTab] = useState<Tab>(shown[0][0]);
  const [open, setOpen] = useState<string | null>(pack.screens[0]?.id ?? null);
  const u = pack.understand;
  const d = pack.define;
  const r = pack.review;
  const h = pack.handoff;

  return (
    <section aria-label="Design document" className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div role="tablist" className="tabs" aria-label="Design document parts" style={{ margin: 0, gap: 18 }}>
          {shown.map(([k, label, Icon]) => (
            <button key={k} role="tab" type="button" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              <Icon size={15} aria-hidden /> {label}
              {k === "review" && r && <span className="badge">{r.score}/100</span>}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-sm" onClick={() => download(title, doc)}>
          <Download size={14} aria-hidden /> Download document
        </button>
      </div>
      {pack.quick && <p className="tiny muted" style={{ margin: 0 }}>Quick design for a change: research and personas are carried over from the last version; hand-off was skipped.</p>}

      {tab === "nfrs" && (
        <div className="stack" style={{ gap: 12 }}>
          {!!pack.fast_path?.length && (
            <Box title="Fast to the answer: each key journey">
              <table className="tbl" aria-label="Fast to the answer">
                <thead><tr><th scope="col">Journey</th><th scope="col">Steps</th><th scope="col">Check</th></tr></thead>
                <tbody>
                  {pack.fast_path.map((f) => {
                    const critic = r?.fast_path?.find((x) => x.task === f.task);
                    return (
                      <tr key={f.task}>
                        <td>{f.task}{f.persona && <span className="tiny muted"> · {f.persona}</span>}</td>
                        <td>{f.steps}</td>
                        <td className="small">
                          {f.ok ? <><CheckCircle2 size={14} className="sage-ink" aria-label="passes" /> Gets there quickly</> : <><XCircle size={14} className="rose-ink" aria-label="fails" /> {f.notes.join(" ")}</>}
                          {critic?.quicker && <div className="tiny muted">Quicker: {critic.quicker}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="tiny muted" style={{ margin: 0 }}>At most 3 steps to the job; an answer shows on the first screen, not a list to go and find; answers stream in rather than behind a spinner.</p>
            </Box>
          )}
          {!!pack.meets_nfrs?.length && (
            <Box title="How the design meets the NFRs">
              <ul className="small" style={{ margin: 0 }} aria-label="How the design meets the NFRs">
                {pack.meets_nfrs.map((m) => (
                  <li key={m.statement}><span className="chip">{NFR_NAME[m.nfr] ?? m.nfr}</span> {m.statement}{m.screens?.length ? <span className="tiny muted"> · on {m.screens.join(", ")}</span> : null}</li>
                ))}
              </ul>
            </Box>
          )}
        </div>
      )}

      {tab === "understand" && u && (
        <div className="stack" style={{ gap: 12 }}>
          <Box title="Jobs to be done">
            <ul className="small" style={{ margin: 0 }}>{u.jobs.map((j) => <li key={j.job}>{j.job} <Src s={j.source} /></li>)}</ul>
          </Box>
          <Box title="Context of use">
            <p className="small" style={{ margin: 0 }}>
              {u.context.devices.join(", ")} · {u.context.places.join(", ")} · {u.context.frequency} · {u.context.expertise} <Src s={u.context.source} />
            </p>
          </Box>
          {u.comparables.length > 0 && (
            <Box title="Comparables"><ul className="small" style={{ margin: 0 }}>{u.comparables.map((c) => <li key={c.name}><b>{c.name}</b>: {c.learn}</li>)}</ul></Box>
          )}
          <Box title="Assumptions and risks">
            <ul className="small" style={{ margin: 0 }}>{u.assumptions.map((a) => <li key={a.text}>{a.text} <span className="muted">· {a.risk} risk</span> <Src s={a.source} /></li>)}</ul>
          </Box>
          <Box title="UX success measures">
            <ul className="small" style={{ margin: 0 }}>{u.measures.map((m) => <li key={m.name}><b>{m.name}</b>: {m.target} <span className="muted">· {m.how}</span></li>)}</ul>
          </Box>
        </div>
      )}

      {tab === "define" && d && (
        <div className="stack" style={{ gap: 12 }}>
          <Box title="Problem"><p className="small" style={{ margin: 0 }}>{d.problem}</p></Box>
          <div className="grid" style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            {d.personas.map((p) => (
              <Box key={p.name} title={`${p.name}, ${p.role}`}>
                <p className="small" style={{ margin: 0 }}><b>Goals:</b> {p.goals.join("; ")}</p>
                <p className="small" style={{ margin: 0 }}><b>Pains:</b> {p.pains.join("; ")}</p>
                <p className="small muted" style={{ margin: 0 }}>{p.device} · {p.situation}</p>
                {p.accessibility.length > 0 && <p className="small" style={{ margin: 0 }}><b>Accessibility:</b> {p.accessibility.join(", ")}</p>}
                <span><Src s={p.source} /></span>
              </Box>
            ))}
          </div>
          <Box title="Top tasks (Pareto)"><p className="small" style={{ margin: 0 }}>{d.top_tasks.join(" · ")}</p></Box>
          {d.journeys.map((j) => (
            <Box key={j.task} title={`Journey: ${j.task} (${j.persona})`}>
              <ol className="small" style={{ margin: 0 }}>
                <li className="muted">{j.entry}</li>
                {j.steps.map((s) => <li key={s.step}>{s.step}{s.feeling ? <span className="muted"> · feels {s.feeling}</span> : null}{s.pain ? <span className="rose-ink"> · {s.pain}</span> : null}</li>)}
                <li><b>{j.success}</b></li>
              </ol>
              <p className="small" style={{ margin: 0 }}><b>If it goes wrong:</b> {j.failures.map((f) => `${f.what} → ${f.recovery}`).join("; ")}</p>
            </Box>
          ))}
          <Box title="Principles"><ul className="small" style={{ margin: 0 }}>{d.principles.map((p) => <li key={p.rule}><b>{p.rule}</b>: {p.why}</li>)}</ul></Box>
          <Box title="Concepts">
            <ul className="small" style={{ margin: 0 }}>{d.concepts.map((c) => <li key={c.name}><b>{c.name}{c.name === d.chosen ? " (chosen)" : ""}</b>: {c.idea}</li>)}</ul>
            <p className="small" style={{ margin: 0 }}>Why: {d.why_chosen}</p>
          </Box>
        </div>
      )}

      {tab === "structure" && (
        <div className="stack" style={{ gap: 12 }}>
          <Box title="Navigation"><p className="small" style={{ margin: 0 }}>{pack.structure.nav.join(" · ")}</p></Box>
          {pack.structure.objects.length > 0 && (
            <Box title="Objects">
              <ul className="small" style={{ margin: 0 }}>
                {pack.structure.objects.map((o) => <li key={o.name}><b>{o.name}</b>: {o.fields.join(", ")}{o.states.length > 0 && <span className="muted"> · {o.states.join(" → ")}</span>}</li>)}
              </ul>
            </Box>
          )}
          {pack.structure.flows.map((f) => (
            <Box key={f.task} title={`Flow: ${f.task}`}>
              <ol className="small" style={{ margin: 0 }}>{f.steps.map((s, i) => <li key={i}>{s.step} <span className="chip">{pack.structure.screens.find((x) => x.id === s.screen)?.title ?? s.screen}</span></li>)}</ol>
            </Box>
          ))}
          {pack.structure.interactions.length > 0 && (
            <Box title="Interactions"><ul className="small" style={{ margin: 0 }}>{pack.structure.interactions.map((i, k) => <li key={k}><b>{i.pattern}</b> on {i.screen}: {i.how}</li>)}</ul></Box>
          )}
          {pack.trace.length > 0 && (
            <Box title="Traceability">
              <table className="table small">
                <thead><tr><th scope="col">Requirement</th><th scope="col">Screens</th><th scope="col">Journeys</th><th scope="col">Tests</th></tr></thead>
                <tbody>{pack.trace.map((t) => <tr key={t.id}><td className="mono">{t.id} {t.priority}</td><td>{t.screens.join(", ") || "—"}</td><td>{t.journeys.join(", ") || "—"}</td><td>{t.tests.join(", ") || "—"}</td></tr>)}</tbody>
              </table>
            </Box>
          )}
        </div>
      )}

      {tab === "screens" && (
        <div className="stack" style={{ gap: 10 }}>
          {pack.contrast.length > 0 && <Box title="Contrast (WCAG), from the theme"><Checks items={pack.contrast} /></Box>}
          {pack.targets.large_text && <p className="tiny muted" style={{ margin: 0 }}>Large text is required: a persona or the brand needs it, so small text fails the checks.</p>}
          {pack.screens.map((s) => (
            <details key={s.id} className="card card-pad" open={open === s.id} onToggle={(e) => (e.currentTarget.open ? setOpen(s.id) : open === s.id && setOpen(null))}>
              <summary style={{ cursor: "pointer" }}>
                <b>{s.title}</b> <span className="muted small">· {s.job}</span>{" "}
                {s.checks.some((c) => !c.ok) ? <span className="chip t-honey">{s.checks.filter((c) => !c.ok).length} to look at</span> : <span className="chip t-sage">checks pass</span>}
              </summary>
              <div className="stack" style={{ gap: 10, marginTop: 10 }}>
                {s.notes ? (
                  <>
                    <p className="small" style={{ margin: 0 }}>{s.notes.purpose}{s.notes.persona && <span className="muted"> · for {s.notes.persona}</span>}</p>
                    {s.notes.journey_steps.length > 0 && <p className="small muted" style={{ margin: 0 }}>Journey steps: {s.notes.journey_steps.join("; ")}</p>}
                    <table className="table small">
                      <thead><tr><th scope="col">Rule</th><th scope="col">How it was applied</th></tr></thead>
                      <tbody>
                        {s.notes.rules.map((n) => (
                          <tr key={n.rule}>
                            <td className="mono">{n.rule}{n.applied ? "" : " (n/a)"}</td>
                            <td>
                              {n.how}{" "}
                              {onComment && <button type="button" className="link-btn tiny" onClick={() => onComment(`${s.title} · ${n.rule}: `)}>Comment</button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {s.notes.tradeoffs.length > 0 && <p className="small" style={{ margin: 0 }}><b>Trade-offs:</b> {s.notes.tradeoffs.join("; ")}</p>}
                  </>
                ) : (
                  <p className="small muted" style={{ margin: 0 }}>No design notes: this screen was kept from an earlier version.</p>
                )}
                <div>
                  <p className="tiny muted" style={{ margin: "0 0 4px" }}>Measured in the code, not taken from the notes:</p>
                  <Checks items={s.checks} />
                </div>
              </div>
            </details>
          ))}
        </div>
      )}

      {tab === "review" && r && (
        <div className="stack" style={{ gap: 12 }}>
          <Box title={`Review: ${r.score}/100`}><p className="small" style={{ margin: 0 }}>{r.summary}</p></Box>
          <Box title="Nielsen's 10 heuristics">
            <table className="table small">
              <tbody>{[...r.heuristics].sort((a, b) => a.id - b.id).map((x) => <tr key={x.id}><td>{x.name}</td><td className="num">{x.score}/5</td><td className="muted">{x.note}</td></tr>)}</tbody>
            </table>
          </Box>
          {r.laws.length > 0 && <Box title="UX laws"><Checks items={r.laws.map((l) => ({ check: l.law, ok: l.ok, detail: l.note || (l.ok ? "ok" : "not met"), severity: "medium" }))} /></Box>}
          {r.walkthroughs.length > 0 && <Box title="Journey walkthroughs"><Checks items={r.walkthroughs.map((w) => ({ check: w.task, ok: w.passes, detail: w.passes ? "passes" : `breaks at ${w.breaks_at}`, severity: "high" }))} /></Box>}
          <Box title={r.issues.length ? "Issues still open" : "Issues"}>
            {r.issues.length ? (
              <ul className="small" style={{ margin: 0 }}>{r.issues.map((i, k) => <li key={k}><span className={`chip${i.severity === "high" ? " t-rose" : i.severity === "medium" ? " t-honey" : ""}`}>{i.severity}</span> {i.screen}, {i.rule}: {i.problem} <span className="muted">Fix: {i.fix}</span></li>)}</ul>
            ) : (
              <p className="small muted" style={{ margin: 0 }}>None left: high issues were sent back to their screens and fixed.</p>
            )}
          </Box>
        </div>
      )}

      {tab === "handoff" && h && (
        <div className="stack" style={{ gap: 12 }}>
          <Box title="Decision log">
            <ul className="small" style={{ margin: 0 }}>{h.decisions.map((x) => <li key={x.decision}><b>{x.decision}</b>: chose {x.chosen} over {x.options.filter((o) => o !== x.chosen).join(", ")}. {x.why}</li>)}</ul>
          </Box>
          <Box title="Developer notes"><ul className="small" style={{ margin: 0 }}>{h.dev_notes.map((n) => <li key={n}>{n}</li>)}</ul></Box>
          {h.components.length > 0 && <Box title="Components"><ul className="small" style={{ margin: 0 }}>{h.components.map((c, k) => <li key={k}><b>{c.component}</b>: {c.where} {c.note}</li>)}</ul></Box>}
          {h.ds_gaps.length > 0 && <Box title="Design system gaps"><ul className="small" style={{ margin: 0 }}>{h.ds_gaps.map((g) => <li key={g.need}><b>{g.need}</b>: {g.why}</li>)}</ul></Box>}
          <Box title="Usability test plan"><ul className="small" style={{ margin: 0 }}>{h.test_plan.map((t) => <li key={t.task}><b>{t.task}</b>{t.persona && ` (${t.persona})`}: {t.success} {t.measure && <span className="muted">· {t.measure}</span>}</li>)}</ul></Box>
          <Box title="Analytics events"><ul className="small" style={{ margin: 0 }}>{h.analytics.map((e) => <li key={e.event}><code>{e.event}</code> when {e.when} <span className="muted">→ {e.measure}</span></li>)}</ul></Box>
        </div>
      )}

      {tab === "doc" && <div className="doc-page"><Markdown text={doc} onComment={onComment} /></div>}
    </section>
  );
}
