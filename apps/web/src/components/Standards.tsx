// Shared pieces for company standards: status tags and the options decision used by design systems,
// tech profiles and products alike.
import { BookOpen, Check, ChevronDown, Code2, Minus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import type { DecisionRecord, Fit, ItemStatus } from "../api/standards";

const STATUS: Record<ItemStatus, { label: string; cls: string; icon: typeof Check; tip: string }> = {
  proposed: { label: "Proposed", cls: "t-lav", icon: Sparkles, tip: "An agent suggested this. Nobody has approved it yet." },
  guidance: { label: "Saved as guidance", cls: "t-honey", icon: BookOpen, tip: "Approved by a person. Agents follow it, but no shared code exists yet." },
  implemented: { label: "Implemented", cls: "t-sage", icon: Code2, tip: "Code exists in a repository and products can use it." },
};
export function StatusTag({ status }: { status: ItemStatus }) {
  const s = STATUS[status];
  return (
    <span className={`pill ${s.cls}`} title={s.tip}>
      <s.icon aria-hidden /> {s.label}
    </span>
  );
}
export function StatusLegend() {
  return (
    <div className="row-wrap tiny muted" style={{ gap: 14 }}>
      {(Object.keys(STATUS) as ItemStatus[]).map((k) => (
        <span key={k} className="row" style={{ gap: 6 }}>
          <StatusTag status={k} /> {STATUS[k].tip}
        </span>
      ))}
    </div>
  );
}

const FIT: Record<Fit, { icon: typeof Check; cls: string; word: string }> = {
  good: { icon: Check, cls: "fit-good", word: "Good fit" },
  medium: { icon: Minus, cls: "fit-medium", word: "Partial fit" },
  poor: { icon: X, cls: "fit-poor", word: "Poor fit" },
};

/** One decision: the top options in full, every other candidate with its reason, and a way to choose any of them. */
export function OptionsDecision({ rec, canDecide, onChoose, busy }: { rec: DecisionRecord; canDecide: boolean; onChoose: (option: string) => void; busy?: boolean }) {
  const [showOthers, setShowOthers] = useState(false);
  const decided = rec.status === "decided";
  const chosenTitle = [...rec.options, ...rec.others].find((o) => o.id === rec.chosen)?.title;
  return (
    <section className="decision card">
      <header className="decision-head">
        <div className="stack" style={{ gap: 6 }}>
          <div className="row-wrap" style={{ gap: 8 }}>
            {decided ? (
              <span className="pill t-sage">
                <Check aria-hidden /> Decided
              </span>
            ) : (
              <span className="pill t-lav">
                <Sparkles aria-hidden /> Proposed, waiting for a decision
              </span>
            )}
            <span className="tiny muted">
              {rec.model ? `Options by an agent on ${rec.model}` : "Options"}
              {decided && rec.decided_by ? ` · ${rec.decided_by} chose ${chosenTitle}` : ""}
            </span>
          </div>
          <h3 className="decision-q">{rec.question}</h3>
          <p className="decision-why">
            <b>Recommended: {rec.options.find((o) => o.id === rec.recommended)?.title}.</b> {rec.why}
          </p>
        </div>
      </header>
      <div className="option-grid">
        {rec.options.map((o) => {
          const isRec = o.id === rec.recommended;
          const isChosen = o.id === rec.chosen;
          return (
            <article key={o.id} className={`option${isChosen ? " chosen" : ""}${isRec ? " rec" : ""}`} aria-label={o.title}>
              <div className="row" style={{ gap: 8, alignItems: "flex-start" }}>
                <h4 className="grow">{o.title}</h4>
                {isChosen ? <span className="pill t-sage"><Check aria-hidden /> Chosen</span> : isRec ? <span className="pill t-grad">Recommended</span> : null}
              </div>
              <p className="small muted" style={{ margin: 0 }}>{o.summary}</p>
              <ul className="fits">
                {o.fits.map((f) => {
                  const F = FIT[f.fit];
                  return (
                    <li key={f.goal}>
                      <span className={`fit ${F.cls}`} role="img" aria-label={F.word}>
                        <F.icon aria-hidden />
                      </span>
                      <span>
                        <b>{f.label}.</b> {f.reason}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {o.problems.length > 0 && (
                <div className="problems">
                  <div className="eyebrow">Problems</div>
                  <ul>{o.problems.map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
              )}
              <dl className="facts">
                <dt>Lock-in</dt><dd>{o.lock_in}</dd>
                <dt>Effort</dt><dd>{o.effort}</dd>
                <dt>Cost</dt><dd>{o.cost}</dd>
                <dt>Team fit</dt><dd>{o.team_fit}</dd>
              </dl>
              {o.changes_if && <p className="tiny muted" style={{ margin: 0 }}><b>Better choice if:</b> {o.changes_if}</p>}
              {canDecide && !isChosen && (
                <button type="button" className={`btn btn-sm ${isRec && !decided ? "btn-primary" : ""}`} style={{ alignSelf: "flex-start", marginTop: "auto" }} onClick={() => onChoose(o.id)} disabled={busy}>
                  {decided ? "Switch to this" : "Choose this"}
                </button>
              )}
            </article>
          );
        })}
      </div>
      {rec.others.length > 0 && (
        <div className="others">
          <button type="button" className="others-toggle" aria-expanded={showOthers} onClick={() => setShowOthers((v) => !v)}>
            <ChevronDown aria-hidden style={{ transform: showOthers ? "rotate(180deg)" : undefined }} />
            Also considered: {rec.others.length} more, and why they weren't shortlisted
          </button>
          {showOthers && (
            <ul className="others-list">
              {rec.others.map((o) => (
                <li key={o.id} className={o.id === rec.chosen ? "chosen" : undefined}>
                  <b>{o.title}</b>
                  <span className="muted grow">{o.reason}</span>
                  {o.id === rec.chosen ? (
                    <span className="pill t-sage"><Check aria-hidden /> Chosen</span>
                  ) : (
                    canDecide && (
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChoose(o.id)} disabled={busy}>
                        Choose instead
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {rec.assumptions.length > 0 && (
        <p className="tiny muted decision-assume">
          <b>Assumptions to check:</b> {rec.assumptions.join(" ")}
        </p>
      )}
    </section>
  );
}
