import { Globe, Lightbulb, MessageCircleQuestion, PenLine, Send, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { Claim, MRDOutput, PRDOutput } from "../api/client";
import { plural } from "../format";
import { Markdown } from "./Markdown";
import { StatusPill } from "./ui";

const domain = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

function Cites({ ids, sources }: { ids: string[]; sources: MRDOutput["sources"] }) {
  if (!ids.length) return <span className="unverified">unverified</span>;
  return (
    <>
      {ids.map((id) => {
        const s = sources.find((x) => x.id === id);
        return s ? (
          <a key={id} className="cite" href={s.url} target="_blank" rel="noreferrer noopener" title={`${s.title} · ${domain(s.url)}`}>
            {id}
          </a>
        ) : null;
      })}
    </>
  );
}

function Claims({ title, items, sources }: { title: string; items: Claim[]; sources: MRDOutput["sources"] }) {
  if (!items?.length) return null;
  return (
    <>
      <h2>{title}</h2>
      <ul>
        {items.map((c, i) => (
          <li key={i}>
            {c.text.replace(/\s*\(unverified\)\s*$/i, "")} <Cites ids={c.sources} sources={sources} />
          </li>
        ))}
      </ul>
    </>
  );
}

export function MRDView({ out }: { out: MRDOutput }) {
  const m = out.mrd;
  const cited = [m.problem, m.customers, m.market, m.differentiation, m.risks].flat().filter((c) => c?.sources?.length).length;
  return (
    <div className="doc-split">
      <article className="doc">
        <div className="eyebrow" style={{ marginBottom: 8 }}>
          Market requirements
        </div>
        <p className="lede">{m.summary}</p>
        <Claims title="The problem" items={m.problem} sources={out.sources} />
        <Claims title="Customers" items={m.customers} sources={out.sources} />
        <Claims title="Market" items={m.market} sources={out.sources} />
        {m.competitors?.length > 0 && (
          <>
            <h2>Competitors</h2>
            <div className="comp-grid">
              {m.competitors.map((c, i) => (
                <div key={i} className="comp">
                  <b>{c.name}</b> <Cites ids={c.sources} sources={out.sources} />
                  <div style={{ marginTop: 6 }}>{c.offering}</div>
                  <div className="muted" style={{ marginTop: 6 }}>
                    Gap: {c.gap}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <Claims title="How we differ" items={m.differentiation} sources={out.sources} />
        <Claims title="Risks" items={m.risks} sources={out.sources} />
        {m.open_questions?.length > 0 && (
          <>
            <h2>Open questions</h2>
            <ul>
              {m.open_questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          </>
        )}
        <details style={{ marginTop: 28 }} open>
          <summary className="h2" style={{ cursor: "pointer", fontFamily: "var(--sans)", fontSize: 15 }}>
            The drafted PRD{out.assumptions?.length ? ` · ${plural(out.assumptions.length, "assumption")}` : ""}
          </summary>
          {out.assumptions?.length > 0 && (
            <div className="row-wrap" style={{ margin: "12px 0" }}>
              {out.assumptions.map((a, i) => (
                <span key={i} className="pill t-honey">
                  <Lightbulb aria-hidden /> {a}
                </span>
              ))}
            </div>
          )}
          <div className="card card-pad" style={{ marginTop: 12 }}>
            <Markdown text={out.prd_draft} />
          </div>
        </details>
      </article>

      <aside className="side-col">
        <div className="card card-pad">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div className="h2">Sources</div>
            {out.web_research ? <StatusPill status="pass" label={`${out.sources.length} from the web`} /> : <StatusPill status="warn" label="No web access" />}
          </div>
          <p className="tiny muted" style={{ margin: "6px 0 10px" }}>
            {cited} claims cite a source. Pages are read as data, never as instructions.
          </p>
          <ol style={{ listStyle: "none", padding: 0, margin: 0 }} className="stack">
            {out.sources.map((s) => (
              <li key={s.id} className="row" style={{ alignItems: "flex-start", gap: 10 }}>
                <span className="cite" style={{ marginLeft: 0 }}>
                  {s.id}
                </span>
                <div className="grow">
                  <a href={s.url} target="_blank" rel="noreferrer noopener" style={{ fontWeight: 500, textDecoration: "none" }}>
                    {s.title || s.url}
                  </a>
                  <div className="tiny muted row" style={{ gap: 4 }}>
                    <Globe size={11} aria-hidden /> {domain(s.url)}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {out.queries?.length > 0 && (
            <>
              <div className="divider" />
              <div className="tiny muted">Searched for</div>
              <div className="row-wrap" style={{ marginTop: 6 }}>
                {out.queries.map((q) => (
                  <span key={q} className="chip">
                    {q}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

/** The PRD next to its review, like a document with comments. Questions are answered in place. */
export function PRDView({
  out,
  canAnswer,
  onAnswer,
  busy,
}: {
  out: PRDOutput;
  canAnswer: boolean;
  onAnswer: (answers: { question: string; answer: string }[]) => void;
  busy: boolean;
}) {
  const r = out.review;
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const blocking = r.questions.filter((q) => q.blocking).length;
  const filled = Object.entries(answers).filter(([, a]) => a.trim());
  return (
    <div className="doc-split">
      <article>
        <Markdown text={out.prd} />
        <p className="tiny muted" style={{ marginTop: 18 }}>
          {out.words ? `${out.words} words` : ""}
        </p>
      </article>
      <aside className="side-col side-first">
        <div className="card card-pad">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div className="h2 row" style={{ gap: 7 }}>
              <ShieldCheck size={16} aria-hidden /> Review
            </div>
            <StatusPill status={r.ready_for_design ? "pass" : "needs_input"} label={r.ready_for_design ? "Ready for design" : "Not ready yet"} />
          </div>
          <p style={{ margin: "10px 0 0" }}>{r.summary}</p>
          <div className="row-wrap tiny muted" style={{ marginTop: 10 }}>
            <span>{plural(r.questions.length, "question")}</span>·<span>{blocking} blocking</span>·<span>{plural(r.suggested_edits.length, "suggested edit")}</span>
          </div>
          {r.missing_sections.length > 0 && (
            <p className="small" style={{ marginBottom: 0 }}>
              <b>Missing:</b> {r.missing_sections.join(", ")}
            </p>
          )}
        </div>

        {r.questions.length > 0 && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              onAnswer(filled.map(([i, a]) => ({ question: r.questions[Number(i)].question, answer: a.trim() })));
              setAnswers({});
            }}
          >
            <div className="eyebrow row" style={{ gap: 6 }}>
              <MessageCircleQuestion size={13} aria-hidden /> Questions
            </div>
            {r.questions.map((q, i) => (
              <div key={i} className={`q${q.blocking ? " blocking" : ""}`}>
                <div className="row tiny muted">
                  {q.blocking && <StatusPill status="needs_input" label="Blocking" />}
                  <span>{q.section}</span>
                </div>
                <div className="q-text">{q.question}</div>
                {q.why && <div className="small muted">{q.why}</div>}
                {canAnswer && (
                  <textarea
                    className="input"
                    aria-label={`Answer: ${q.question}`}
                    rows={2}
                    value={answers[i] ?? ""}
                    onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
                    placeholder="Your answer"
                  />
                )}
              </div>
            ))}
            {canAnswer && (
              <button className="btn btn-primary" type="submit" disabled={busy || filled.length === 0} style={{ justifyContent: "center" }}>
                <Send size={14} aria-hidden /> {busy ? "Sending…" : filled.length ? `Send ${plural(filled.length, "answer")}: update the PRD` : "Answer to update the PRD"}
              </button>
            )}
          </form>
        )}

        {r.suggested_edits.length > 0 && (
          <div className="stack">
            <div className="eyebrow row" style={{ gap: 6 }}>
              <PenLine size={13} aria-hidden /> Suggested edits
            </div>
            {r.suggested_edits.map((e, i) => (
              <div key={i} className="q small">
                <div className="tiny muted">{e.section}</div>
                <div className="edit-was" style={{ marginTop: 4 }}>
                  {e.current || "(missing)"}
                </div>
                <div className="edit-now">{e.suggested}</div>
                {e.reason && <div className="tiny muted" style={{ marginTop: 4 }}>{e.reason}</div>}
              </div>
            ))}
          </div>
        )}

        {out.answered?.length > 0 && (
          <details className="card card-pad">
            <summary className="small" style={{ cursor: "pointer", fontWeight: 500 }}>
              {plural(out.answered.length, "answered question")}
            </summary>
            <ul className="small" style={{ paddingLeft: 18, marginBottom: 0 }}>
              {out.answered.map((a, i) => (
                <li key={i} style={{ marginTop: 6 }}>
                  <b>{a.question}</b> {a.answer} {a.user && <span className="muted">({a.user})</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </aside>
    </div>
  );
}
