import { useMutation } from "@tanstack/react-query";
import { Check, ChevronUp, Circle, PenLine, Sparkles } from "lucide-react";
import { useState } from "react";
import type { BriefScope, ProductBrief, ProductBriefLine } from "../api/standards";
import { BRIEF_LINES, briefStatus, filled, OLD_LINES, SCOPES, scopeOf } from "../standards/productBrief";
import { useSession } from "../session";

/**
 * The design system brief, shown below "What it's for". Everything is optional: who it serves (default: just this
 * design system), then lines that tick as they're written. The agent can draft them; Hide folds them away, keeping
 * what was typed.
 */
export function ProductBriefFields({ name, description, value, onChange }: { name: string; description: string; value: ProductBrief; onChange: (b: ProductBrief) => void }) {
  const { api } = useSession();
  const [open, setOpen] = useState(() => filled(value) > 0);
  const [assumed, setAssumed] = useState<ProductBriefLine[]>([]);
  const draft = useMutation({
    mutationFn: () => api.draftProductBrief({ name: name.trim(), description: description.trim(), product_brief: value }),
    onSuccess: (d) => {
      onChange({ ...value, who: d.who, feel: d.feel, apps: d.apps, must: d.must, avoid: d.avoid });
      setAssumed(d.assumed ?? []);
      setOpen(true);
    },
  });
  const canDraft = !!name.trim() && description.trim().length >= 5;
  const scope = scopeOf(value);
  const setScope = (s: BriefScope) => onChange({ ...value, scope: s, use_company: s === "company" });
  return (
    <div className="stack" style={{ gap: 10 }} aria-label="Design system brief">
      <div className="stack" style={{ gap: 2 }}>
        <span className="small" style={{ fontWeight: 500 }}>Design system brief <span className="muted" style={{ fontWeight: 400 }}>· optional</span></span>
        <span className="tiny muted">Why this design system exists and how its screens should feel. The agent works to it.</span>
      </div>

      <div className="stack" style={{ gap: 6 }} role="radiogroup" aria-label="Who it serves">
        <span className="tiny" style={{ fontWeight: 500 }}>Who it serves</span>
        <div className="row-wrap" style={{ gap: 6 }}>
          {SCOPES.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={scope === s.id} className={`opt${scope === s.id ? " on" : ""}`} onClick={() => setScope(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <span className="tiny muted">{SCOPES.find((s) => s.id === scope)?.hint}</span>
      </div>

      <span className="tiny muted" role="status">{briefStatus(value)}</span>
      <ul className="row-wrap" style={{ gap: "4px 14px", listStyle: "none", padding: 0, margin: 0 }}>
        {BRIEF_LINES.map((l) => {
          const ok = (value[l.id] ?? "").trim().length >= 3;
          return (
            <li key={l.id} className={`tiny ${ok ? "sage-ink" : "muted"}`}>
              {ok ? <Check size={12} aria-hidden /> : <Circle size={10} aria-hidden />} {l.label}
              <span className="visually-hidden">{ok ? ": filled" : ": not yet"}</span>
            </li>
          );
        })}
      </ul>
      <div className="row-wrap" style={{ gap: 8 }}>
        <button type="button" className="btn btn-sm" onClick={() => draft.mutate()} disabled={!canDraft || draft.isPending} title={canDraft ? undefined : "Write a name and a sentence first."}>
          <Sparkles size={14} aria-hidden /> {draft.isPending ? "Drafting…" : "Help me fill these"}
        </button>
        {open ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)} aria-expanded>
            <ChevronUp size={14} aria-hidden /> Hide{filled(value) > 0 ? " (kept)" : ""}
          </button>
        ) : (
          <button type="button" className="btn btn-sm" onClick={() => setOpen(true)} aria-expanded={false}>
            <PenLine size={14} aria-hidden /> Fill them myself
          </button>
        )}
      </div>
      {draft.isError && <span className="tiny rose-ink" role="alert">The agent couldn't draft them just now. Fill them yourself, or try again.</span>}
      {open && (
        <div className="stack" style={{ gap: 8 }}>
          {assumed.length > 0 && <span className="tiny honey-ink">The agent guessed the lines marked "guessed". Correct them if they're wrong.</span>}
          {BRIEF_LINES.map((l) => (
            <label key={l.id} className="stack" style={{ gap: 4 }}>
              <span className="tiny" style={{ fontWeight: 500 }}>
                {l.label} {assumed.includes(l.id) && <span className="pill t-honey" style={{ marginLeft: 4 }}>guessed</span>}
                <span className="muted" style={{ fontWeight: 400 }}> · {l.weak}</span>
              </span>
              <input className="input" value={value[l.id] ?? ""} placeholder={l.placeholder} maxLength={400}
                onChange={(e) => { onChange({ ...value, [l.id]: e.target.value }); setAssumed((a) => a.filter((x) => x !== l.id)); }} />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** The brief as people read it, for the design system's "Agent's brief" tab. */
export function ProductBriefView({ b }: { b: ProductBrief }) {
  const scope = SCOPES.find((s) => s.id === scopeOf(b));
  const rows = [...BRIEF_LINES.filter((l) => b[l.id]).map((l) => [l.id, l.label, b[l.id]] as const), ...OLD_LINES.filter((l) => b[l.id]).map((l) => [l.id, l.label, b[l.id] ?? ""] as const)];
  return (
    <dl className="stack" style={{ gap: 6, margin: 0 }}>
      <div className="row" style={{ gap: 10, alignItems: "baseline" }}>
        <dt className="tiny muted" style={{ minWidth: 150 }}>Who it serves</dt>
        <dd className="small" style={{ margin: 0 }}>{scope?.label}</dd>
      </div>
      {rows.map(([id, label, text]) => (
        <div key={id} className="row" style={{ gap: 10, alignItems: "baseline" }}>
          <dt className="tiny muted" style={{ minWidth: 150 }}>{label}</dt>
          <dd className="small" style={{ margin: 0 }}>{text}</dd>
        </div>
      ))}
      {scopeOf(b) === "company" && <div className="tiny muted">The agent also used the company's goals and products.</div>}
      {scopeOf(b) === "group" && <div className="tiny muted">The agent also saw the company's products, not its goals.</div>}
    </dl>
  );
}
