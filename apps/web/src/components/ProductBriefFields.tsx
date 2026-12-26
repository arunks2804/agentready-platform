import { useMutation } from "@tanstack/react-query";
import { Check, Circle, Sparkles } from "lucide-react";
import { useState } from "react";
import type { ProductBrief, ProductBriefLine } from "../api/standards";
import { BRIEF_LINES, briefStatus, filled } from "../standards/productBrief";
import { useSession } from "../session";

/** Shown below "What it's for": ticks fill in as lines are written; the agent can draft them for you to correct. */
export function ProductBriefFields({ name, description, value, onChange }: { name: string; description: string; value: ProductBrief; onChange: (b: ProductBrief) => void }) {
  const { api } = useSession();
  const [open, setOpen] = useState(() => filled(value) > 0);
  const [assumed, setAssumed] = useState<ProductBriefLine[]>([]);
  const draft = useMutation({
    mutationFn: () => api.draftProductBrief({ name: name.trim(), description: description.trim(), product_brief: value }),
    onSuccess: (d) => {
      onChange({ ...value, who: d.who, promise: d.promise, feel: d.feel, apps: d.apps, focus: d.focus });
      setAssumed(d.assumed ?? []);
      setOpen(true);
    },
  });
  const canDraft = !!name.trim() && description.trim().length >= 5;
  return (
    <div className="stack" style={{ gap: 8 }} aria-label="What you're building">
      <span className="tiny muted" role="status">{briefStatus(value)}</span>
      <ul className="row-wrap" style={{ gap: "4px 14px", listStyle: "none", padding: 0, margin: 0 }}>
        {BRIEF_LINES.map((l) => {
          const ok = value[l.id].trim().length >= 3;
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
        {!open && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(true)}>Fill them myself</button>}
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
              <input className="input" value={value[l.id]} placeholder={l.placeholder} maxLength={400}
                onChange={(e) => { onChange({ ...value, [l.id]: e.target.value }); setAssumed((a) => a.filter((x) => x !== l.id)); }} />
            </label>
          ))}
          <label className="check tiny">
            <input type="checkbox" checked={!!value.use_company} onChange={(e) => onChange({ ...value, use_company: e.target.checked })} />
            Also use the company's goals and products (for a design system the whole company shares)
          </label>
        </div>
      )}
    </div>
  );
}

/** The brief as people read it, for the design system's "Agent's brief" tab. */
export function ProductBriefView({ b }: { b: ProductBrief }) {
  return (
    <dl className="stack" style={{ gap: 6, margin: 0 }}>
      {BRIEF_LINES.filter((l) => b[l.id]).map((l) => (
        <div key={l.id} className="row" style={{ gap: 10, alignItems: "baseline" }}>
          <dt className="tiny muted" style={{ minWidth: 150 }}>{l.label}</dt>
          <dd className="small" style={{ margin: 0 }}>{b[l.id]}</dd>
        </div>
      ))}
      {b.use_company && <div className="tiny muted">The agent also used the company's goals and products.</div>}
    </dl>
  );
}
