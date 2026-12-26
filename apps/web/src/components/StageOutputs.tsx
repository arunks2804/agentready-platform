import { Check, Globe, Lightbulb, MessageCircleQuestion, PenLine, ShieldCheck, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import type { Claim, MRDOutput, PRDOutput } from "../api/client";
import { isTemplatedMRD, type TemplatedMRD } from "../api/mrd";
import { MRDSections } from "./MRDSections";
import { isTemplatedPRD } from "../api/prd";
import { PRDSections, ReadinessPanel } from "./PRDSections";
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

/** The short MRD older runs have. */
function LegacyMRD({ out }: { out: MRDOutput }) {
  const m = out.mrd;
  return (
    <>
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
    </>
  );
}

/** How many lists of sources in the MRD cite at least one source. */
function countCited(v: unknown): number {
  if (Array.isArray(v)) return v.reduce((n: number, x) => n + countCited(x), 0);
  if (v && typeof v === "object") {
    return Object.entries(v).reduce((n, [k, x]) => n + (k === "sources" ? (Array.isArray(x) && x.length ? 1 : 0) : countCited(x)), 0);
  }
  return 0;
}

export function MRDView({ out, onComment, editor }: { out: MRDOutput; onComment?: (s: string) => void; editor?: ReactNode }) {
  const cited = countCited(out.mrd);
  return (
    <div className="doc-split">
      <article className="doc">
        <div className="eyebrow" style={{ marginBottom: 8 }}>
          Market requirements
        </div>
        {isTemplatedMRD(out) ? editor ?? <MRDSections m={out.mrd as unknown as TemplatedMRD} sources={out.sources} /> : <LegacyMRD out={out} />}
        {out.prd_draft && (
        <details style={{ marginTop: 28 }} open={!!editor || undefined}>
          <summary className="h2" style={{ cursor: "pointer", fontFamily: "var(--sans)", fontSize: 15 }}>
            The drafted PRD{out.assumptions?.length ? ` · ${plural(out.assumptions.length, "assumption")}` : ""}
          </summary>
          {(out.assumptions?.length ?? 0) > 0 && (
            <div className="row-wrap" style={{ margin: "12px 0" }}>
              {out.assumptions!.map((a, i) => (
                <span key={i} className="pill t-honey">
                  <Lightbulb aria-hidden /> {a}
                </span>
              ))}
            </div>
          )}
          <div className="doc-page" style={{ marginTop: 12 }}>
            {(!isTemplatedMRD(out) && editor) || <Markdown text={out.prd_draft} onComment={onComment} />}
          </div>
        </details>
        )}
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

/** The PRD as a full-width document. The review sits above it; its questions are answered in the dock below. */
export function PRDView({ out, onComment, editor, onApply, busy }: { out: PRDOutput; onComment?: (s: string) => void; editor?: ReactNode; onApply?: (current: string, suggested: string) => void; busy?: boolean }) {
  const r = out.review;
  const blocking = r.questions.filter((q) => q.blocking).length;
  const templated = isTemplatedPRD(out);
  return (
    <div className="stack-lg doc-col">
      {!editor && templated && <ReadinessPanel r={out.readiness} review={r} words={out.words} />}
      {!editor && !templated && (
        <div className={`review-banner ${r.ready_for_design ? "ok" : "warn"}`}>
          <span className="item-icon t-lav">
            <ShieldCheck aria-hidden />
          </span>
          <div className="grow">
            <div className="row" style={{ gap: 10 }}>
              <b>The reviewer's verdict</b>
              <StatusPill status={r.ready_for_design ? "pass" : "needs_input"} label={r.ready_for_design ? "Ready for design" : "Not ready yet"} />
            </div>
            <p style={{ margin: "6px 0 0" }}>{r.summary}</p>
            <div className="tiny muted" style={{ marginTop: 6 }}>
              {plural(r.questions.length, "question")} ({blocking} blocking) · {plural(r.suggested_edits.length, "suggested edit")}
              {out.words ? ` · ${out.words} words` : ""}
              {r.missing_sections.length > 0 && ` · missing: ${r.missing_sections.join(", ")}`}
            </div>
          </div>
        </div>
      )}

      <div className="doc-page">
        {editor ??
          (templated ? (
            <article className="doc">
              <div className="eyebrow" style={{ marginBottom: 8 }}>
                Product requirements
              </div>
              <h1 className="prd-title">{out.title}</h1>
              <PRDSections s={out.sections} onComment={onComment} />
            </article>
          ) : (
            <Markdown text={out.prd} onComment={onComment} />
          ))}
      </div>

      {!editor && r.suggested_edits.length > 0 && (
        <section>
          <div className="sec-title">
            <PenLine size={15} aria-hidden /> <span className="grow">Suggested edits</span>
          </div>
          <div className="stack">
            {r.suggested_edits.map((e, i) => (
              <div key={i} className="suggest">
                <div className="tiny muted">{e.section}</div>
                {e.current && <div className="del">{e.current}</div>}
                <div className="add">{e.suggested}</div>
                {e.reason && <div className="tiny muted" style={{ marginTop: 4 }}>{e.reason}</div>}
                {onApply && e.current && out.prd.includes(e.current) && (
                  <button type="button" className="btn btn-sm" style={{ marginTop: 10 }} disabled={busy} onClick={() => onApply(e.current!, e.suggested)}>
                    <Check size={14} aria-hidden /> Apply as a new version
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {!editor && out.answered?.length > 0 && (
        <section>
          <div className="sec-title">
            <MessageCircleQuestion size={15} aria-hidden /> <span className="grow">Answered</span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {out.answered.map((a, i) => (
              <div key={i} className="answered">
                <div className="small" style={{ fontWeight: 500 }}>{a.question}</div>
                <div className="small" style={{ color: "var(--ink-2)", marginTop: 2 }}>
                  <Sparkles size={12} aria-hidden style={{ verticalAlign: -1 }} /> {a.answer}
                  {a.user ? <span className="muted"> · {a.user}</span> : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
