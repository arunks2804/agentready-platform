// Edit one component: its style options, whether a domain applies to it, and an Ask box scoped to it.
// Options apply straight to the draft; an Ask suggestion is previewed first and needs Accept.
import { Check, Eye, EyeOff, MessageSquareText, Sparkles, Undo2 } from "lucide-react";
import { useState } from "react";
import type { ComponentKey, ComponentStyles, DomainArea, DomainPack, DSDomain } from "../api/standards";
import { askComponent, OPTIONS, type AskResult } from "./componentAsk";

const DOMAIN_AREA: Partial<Record<ComponentKey, { area: DomainArea; what: (p: DomainPack) => string }>> = {
  table: { area: "tables", what: (p) => `${p.tables.map((t) => t.name).join(", ")} columns` },
  input: { area: "forms", what: (p) => `${p.forms.map((f) => f.label).join(", ")} fields` },
  badge: { area: "statuses", what: (p) => `${p.statuses.map((s) => s.label).join(", ")}` },
  card: { area: "components", what: (p) => `${p.components.map((c) => c.name).join(", ")}` },
};

export interface Pending extends AskResult {
  text: string;
  component: ComponentKey;
}

export function ComponentPanel({
  selected,
  onSelect,
  styles,
  domains,
  packs,
  editable,
  pending,
  showBefore,
  onStyles,
  onDomains,
  onPending,
  onShowBefore,
}: {
  selected: ComponentKey;
  onSelect: (c: ComponentKey) => void;
  styles: ComponentStyles;
  domains: DSDomain[];
  packs: DomainPack[];
  editable: boolean;
  pending: Pending | null;
  showBefore: boolean;
  onStyles: (s: ComponentStyles) => void;
  onDomains: (d: DSDomain[]) => void;
  onPending: (p: Pending | null) => void;
  onShowBefore: (v: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const spec = OPTIONS[selected];
  const values = styles[selected] as Record<string, string | boolean>;
  const dom = DOMAIN_AREA[selected];
  const busy = !!pending;

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const r = askComponent(selected, text, styles);
    if (r.changes.length) {
      onPending({ ...r, text: text.trim(), component: selected });
      setReply(null);
      setText("");
    } else if (r.outOfScope) setReply(r.outOfScope);
    else if (r.unknown) setReply(`In the demo I understand style requests like "${spec.example}". With the backend connected, the agent understands any wording on your configured models.`);
    else setReply(`The ${spec.title.toLowerCase()} already looks like that.`);
  };

  return (
    <aside className="card cp" aria-label="Edit a component">
      <div className="cp-pick" role="tablist" aria-label="Component">
        {(Object.keys(OPTIONS) as ComponentKey[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={selected === k} className={`chip chip-btn${selected === k ? " on" : ""}`} disabled={busy && k !== selected} onClick={() => (onSelect(k), setReply(null))}>
            {OPTIONS[k].title}
          </button>
        ))}
      </div>

      <div className="cp-body">
        <div className="stack" style={{ gap: 2 }}>
          <h3 className="cp-title">{spec.title}</h3>
          <span className="tiny muted">Changes every {spec.title.toLowerCase()} in every product using this design system, once published.</span>
        </div>

        <fieldset className="cp-opts" disabled={!editable || busy}>
          <legend className="cp-legend">Options</legend>
          {spec.opts.map((o) => (
            <div key={o.key} className="cp-opt">
              <span className="small" id={`cp-${selected}-${o.key}`}>{o.label}</span>
              <div className="seg seg-sm" role="group" aria-labelledby={`cp-${selected}-${o.key}`}>
                {Object.entries(o.values).map(([v, label]) => {
                  const cur = String(values[o.key]) === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={cur}
                      onClick={() => onStyles({ ...styles, [selected]: { ...values, [o.key]: v === "true" ? true : v === "false" ? false : v } } as ComponentStyles)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </fieldset>

        {dom && (
          <fieldset className="cp-opts" disabled={!editable || busy}>
            <legend className="cp-legend">Domain</legend>
            {domains.length === 0 ? (
              <span className="small muted">No domain yet. Add one in the Domain tab to get {spec.title.toLowerCase()}s made for your business.</span>
            ) : (
              domains.map((d) => {
                const p = packs.find((x) => x.id === d.pack);
                if (!p) return null;
                return (
                  <label key={d.pack} className="cp-dom">
                    <input
                      type="checkbox"
                      checked={d.areas[dom.area]}
                      onChange={(e) => onDomains(domains.map((x) => (x.pack === d.pack ? { ...x, areas: { ...x.areas, [dom.area]: e.target.checked }, status: "guidance" } : x)))}
                    />
                    <span className="stack" style={{ gap: 2 }}>
                      <span className="small"><b>Use {p.name}</b></span>
                      <span className="tiny muted">{dom.what(p)}</span>
                    </span>
                  </label>
                );
              })
            )}
          </fieldset>
        )}

        <div className="cp-ask">
          <div className="cp-legend"><MessageSquareText size={14} aria-hidden /> Ask about this {spec.title.toLowerCase()}</div>
          {pending ? (
            <div className="cp-pending" role="status">
              <div className="row" style={{ gap: 6 }}><Sparkles size={14} aria-hidden /><b className="small">Suggested change</b></div>
              <p className="tiny muted" style={{ margin: 0 }}>"{pending.text}"</p>
              <ul className="cp-changes">
                {pending.changes.map((c) => (
                  <li key={c.key}><span>{c.label}</span><span className="muted">{c.from}</span><span aria-hidden>→</span><b>{c.to}</b></li>
                ))}
              </ul>
              <p className="tiny muted" style={{ margin: 0 }}>{showBefore ? "The preview shows how it looks now." : "The preview shows the change."}</p>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => (onStyles(pending.styles), onPending(null), onShowBefore(false))}><Check size={14} aria-hidden /> Accept</button>
                <button type="button" className="btn btn-sm" onClick={() => (onPending(null), onShowBefore(false))}><Undo2 size={14} aria-hidden /> Undo</button>
                <button type="button" className="btn btn-sm btn-ghost" aria-pressed={showBefore} onClick={() => onShowBefore(!showBefore)}>
                  {showBefore ? <><Eye size={14} aria-hidden /> Show after</> : <><EyeOff size={14} aria-hidden /> Show before</>}
                </button>
              </div>
            </div>
          ) : (
            <form className="stack" style={{ gap: 6 }} onSubmit={ask}>
              <textarea
                className="input"
                rows={2}
                value={text}
                disabled={!editable}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), e.currentTarget.form?.requestSubmit())}
                placeholder={`e.g. ${spec.example}`}
                aria-label={`Ask about this ${spec.title.toLowerCase()}`}
              />
              <div className="row" style={{ gap: 8 }}>
                <span className="grow tiny muted">Only changes this {spec.title.toLowerCase()}. You'll see it before it's applied.</span>
                <button type="submit" className="btn btn-sm" disabled={!editable || !text.trim()}>Ask</button>
              </div>
              {reply && <p className="small cp-reply" role="status" style={{ margin: 0 }}>{reply}</p>}
            </form>
          )}
        </div>
      </div>
    </aside>
  );
}
