// Edit the component selected in the preview: its options, its business-specific items, and an Ask box scoped to it.
// Options apply straight to the draft; an Ask suggestion is previewed first and needs Accept.
import { Check, Eye, EyeOff, MessageSquareText, MousePointerClick, Palette, RotateCcw, Sparkles, Undo2 } from "lucide-react";
import { useState } from "react";
import type { ComponentStyles, DomainEdits, DomainPack, DSDomain, Tone } from "../api/standards";
import { BY_ID, defaultsFor, type ComponentDef } from "../prototype/componentCatalog";
import { useSession } from "../session";
import { changesFor, type AskResult } from "./componentAsk";

export interface Pending extends AskResult {
  text: string;
  component: string;
  reply?: string;
  model?: string;
}

const TONES: [Tone, string][] = [["secondary", "Grey"], ["default", "Brand"], ["success", "Green"], ["warning", "Amber"], ["destructive", "Red"], ["outline", "Outline"]];

export function ComponentPanel({
  dsId,
  selected,
  screen,
  styles,
  swatch,
  domains,
  packs,
  editable,
  pending,
  showBefore,
  onSelect,
  onStyles,
  onDomains,
  onPending,
  onShowBefore,
  onOpenBrand,
}: {
  /** the design system, for asking its agent */
  dsId: string;
  selected: string | null;
  screen: string | null;
  styles: ComponentStyles;
  /** colour role -> hex, for swatches */
  swatch: (role: string) => string;
  domains: DSDomain[];
  packs: DomainPack[];
  editable: boolean;
  pending: Pending | null;
  showBefore: boolean;
  onSelect: (id: string) => void;
  onStyles: (s: ComponentStyles) => void;
  onDomains: (d: DSDomain[]) => void;
  onPending: (p: Pending | null) => void;
  onShowBefore: (v: boolean) => void;
  onOpenBrand: () => void;
}) {
  const def = selected ? BY_ID[selected] : null;
  if (!def)
    return (
      <aside className="card cp" aria-label="Edit a component">
        <div className="cp-body cp-empty">
          {screen === "foundations" ? (
            <>
              <Palette size={22} aria-hidden />
              <h3 className="cp-title">Foundations</h3>
              <p className="small muted">Colours, fonts, corners and spacing come from the brand, so every component stays in step.</p>
              <button type="button" className="btn btn-sm" onClick={onOpenBrand}>Open the Brand tab</button>
            </>
          ) : (
            <>
              <MousePointerClick size={22} aria-hidden />
              <h3 className="cp-title">Click a component</h3>
              <p className="small muted">Click any component in the preview to change how it looks. {screen === "patterns" ? "Patterns are made of components, so they follow the component settings." : ""}</p>
            </>
          )}
        </div>
      </aside>
    );
  return <Panel key={def.id} {...{ dsId, def, styles, swatch, domains, packs, editable, pending, showBefore, onSelect, onStyles, onDomains, onPending, onShowBefore }} />;
}

function Panel({
  dsId,
  def,
  styles,
  swatch,
  domains,
  packs,
  editable,
  pending,
  showBefore,
  onSelect,
  onStyles,
  onDomains,
  onPending,
  onShowBefore,
}: {
  dsId: string;
  def: ComponentDef;
  styles: ComponentStyles;
  swatch: (role: string) => string;
  domains: DSDomain[];
  packs: DomainPack[];
  editable: boolean;
  pending: Pending | null;
  showBefore: boolean;
  onSelect: (id: string) => void;
  onStyles: (s: ComponentStyles) => void;
  onDomains: (d: DSDomain[]) => void;
  onPending: (p: Pending | null) => void;
  onShowBefore: (v: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const { api } = useSession();
  const values = styles[def.id] ?? {};
  const name = def.title.toLowerCase();
  const busy = !!pending || asking;
  const defaults = defaultsFor(def);
  const changed = def.opts.some((o) => (values[o.key] ?? o.default) !== o.default);
  const set = (key: string, v: string) => onStyles({ ...styles, [def.id]: { ...values, [key]: v } });

  // The Design System agent answers on the configured models (the demo matches the options' words instead).
  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (!q || asking) return;
    setAsking(true);
    setReply(null);
    try {
      const a = await api.askComponent(dsId, def.id, q, values);
      const after = { ...values, ...a.settings };
      const changes = changesFor(def.id, values, after);
      if (changes.length) {
        onPending({ styles: { ...styles, [def.id]: after }, changes, text: q, component: def.id, reply: a.reply, model: a.model });
        setText("");
      } else setReply(a.reply);
    } catch (err) {
      setReply(err instanceof Error ? `The agent couldn't answer: ${err.message}` : "The agent couldn't answer. Try again.");
    } finally {
      setAsking(false);
    }
  };

  return (
    <aside className="card cp" aria-label={`Edit ${name}`}>
      <div className="cp-body">
        <div className="stack" style={{ gap: 4 }}>
          <span className="cp-legend" style={{ margin: 0 }}>{def.group}</span>
          <h3 className="cp-title">{def.title}</h3>
          <span className="small muted">{def.about}</span>
          <span className="tiny muted">Changes every {name} in every product using this design system, once published.</span>
          {def.follows && (
            <span className="tiny muted">
              Also follows{" "}
              {def.follows.map((f, i) => (
                <span key={f}>
                  {i > 0 && " and "}
                  <button type="button" className="link-btn" onClick={() => onSelect(f)}>{BY_ID[f].title}</button>
                </span>
              ))}
              .
            </span>
          )}
        </div>

        <fieldset className="cp-opts" disabled={!editable || busy}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <legend className="cp-legend">Options</legend>
            {changed && (
              <button type="button" className="link-btn tiny" onClick={() => onStyles({ ...styles, [def.id]: defaults })}>
                <RotateCcw size={12} aria-hidden /> Reset
              </button>
            )}
          </div>
          {def.opts.map((o) => {
            const cur = values[o.key] ?? o.default;
            const id = `cp-${def.id}-${o.key}`;
            return (
              <div key={o.key} className="cp-opt">
                <span className="small" id={id}>{o.label}</span>
                {o.kind === "colour" ? (
                  <div className="cp-swatches" role="radiogroup" aria-labelledby={id}>
                    {o.values.map(([v, label]) => (
                      <button key={v} type="button" role="radio" aria-checked={cur === v} className="cp-swatch" onClick={() => set(o.key, v)}>
                        <span className="cp-dot" style={{ background: swatch(v) }} aria-hidden />
                        {label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="seg seg-sm" role="group" aria-labelledby={id}>
                    {o.values.map(([v, label]) => (
                      <button key={v} type="button" aria-pressed={cur === v} onClick={() => set(o.key, v)}>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {def.opts.some((o) => o.kind === "colour") && <span className="tiny muted">Colours are the brand's own, so a brand change carries through.</span>}
        </fieldset>

        {def.domain && <DomainItems def={def} domains={domains} packs={packs} disabled={!editable || busy} onDomains={onDomains} />}

        <div className="cp-ask">
          <div className="cp-legend"><MessageSquareText size={14} aria-hidden /> Ask about this {name}</div>
          {pending ? (
            <div className="cp-pending" role="status">
              <div className="row" style={{ gap: 6 }}><Sparkles size={14} aria-hidden /><b className="small">Suggested change</b></div>
              <p className="tiny muted" style={{ margin: 0 }}>"{pending.text}"</p>
              {pending.reply && <p className="small" style={{ margin: 0 }}>{pending.reply}{pending.model && <span className="tiny muted"> · {pending.model}</span>}</p>}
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
                disabled={!editable || asking}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), e.currentTarget.form?.requestSubmit())}
                placeholder={`e.g. ${def.example}`}
                aria-label={`Ask about this ${name}`}
              />
              <div className="row" style={{ gap: 8 }}>
                <span className="grow tiny muted">Only changes this {name}. You'll see it before it's applied.</span>
                <button type="submit" className="btn btn-sm" disabled={!editable || !text.trim() || asking}>{asking ? "Asking…" : "Ask"}</button>
              </div>
              {reply && <p className="small cp-reply" role="status" style={{ margin: 0 }}>{reply}</p>}
            </form>
          )}
        </div>
      </div>
    </aside>
  );
}

/** The business-specific versions of this component, from each domain, with their items editable. */
function DomainItems({ def, domains, packs, disabled, onDomains }: { def: ComponentDef; domains: DSDomain[]; packs: DomainPack[]; disabled: boolean; onDomains: (d: DSDomain[]) => void }) {
  const area = def.domain!;
  const update = (pack: string, f: (d: DSDomain) => DSDomain) => onDomains(domains.map((d) => (d.pack === pack ? { ...f(d), status: "guidance" } : d)));
  const edit = <K extends keyof DomainEdits>(d: DSDomain, group: K, item: string, patch: Record<string, unknown>) =>
    update(d.pack, (x) => {
      const e = x.edits ?? {};
      const g = { ...(e[group] ?? {}) } as Record<string, Record<string, unknown>>;
      g[item] = { ...(g[item] ?? {}), ...patch };
      return { ...x, edits: { ...e, [group]: g } };
    });
  const reset = (d: DSDomain, group: keyof DomainEdits) => update(d.pack, (x) => ({ ...x, edits: { ...(x.edits ?? {}), [group]: undefined } }));
  const groupName = { tables: "columns", forms: "fields", statuses: "statuses", components: "components", charts: "charts", rules: "rules" }[area];

  return (
    <fieldset className="cp-opts" disabled={disabled}>
      <legend className="cp-legend">Business {groupName}</legend>
      {domains.length === 0 && <span className="small muted">No business domain yet. Add one in the Domain tab to get {groupName} made for your business, like Amount or IBAN.</span>}
      {domains.map((d) => {
        const p = packs.find((x) => x.id === d.pack);
        if (!p) return null;
        const on = d.areas[area];
        const e = d.edits ?? {};
        return (
          <div key={d.pack} className="cp-domain">
            <label className="cp-dom">
              <input type="checkbox" checked={on} onChange={(ev) => update(d.pack, (x) => ({ ...x, areas: { ...x.areas, [area]: ev.target.checked } }))} />
              <span className="small"><b>Use {p.name} {groupName}</b></span>
            </label>
            {on && area === "forms" && (
              <ul className="cp-items">
                {p.forms.map((f) => {
                  const ed = e.forms?.[f.id] ?? {};
                  return (
                    <li key={f.id} className={ed.hidden ? "off" : ""}>
                      <div className="row" style={{ gap: 8 }}>
                        <input className="input input-sm grow" aria-label={`${f.label}: label`} value={ed.label ?? f.label} onChange={(ev) => edit(d, "forms", f.id, { label: ev.target.value })} />
                        {f.kind === "money" && (
                          <select className="input input-sm" style={{ width: 64 }} aria-label={`${f.label}: currency`} value={ed.prefix ?? f.prefix ?? "€"} onChange={(ev) => edit(d, "forms", f.id, { prefix: ev.target.value })}>
                            {["€", "£", "$", "CHF", "kr", "zł"].map((c) => <option key={c}>{c}</option>)}
                          </select>
                        )}
                        <Show on={!ed.hidden} label={f.label} toggle={(v) => edit(d, "forms", f.id, { hidden: !v })} />
                      </div>
                      <input className="input input-sm" aria-label={`${f.label}: hint`} value={ed.hint ?? f.hint} placeholder="Hint below the field" onChange={(ev) => edit(d, "forms", f.id, { hint: ev.target.value })} />
                    </li>
                  );
                })}
              </ul>
            )}
            {on && area === "tables" && (
              <ul className="cp-items">
                {p.tables.map((c) => {
                  const ed = e.tables?.[c.id] ?? {};
                  return (
                    <li key={c.id} className={ed.hidden ? "off" : ""}>
                      <div className="row" style={{ gap: 8 }}>
                        <input className="input input-sm grow" aria-label={`${c.name}: column name`} value={ed.name ?? c.name} onChange={(ev) => edit(d, "tables", c.id, { name: ev.target.value })} />
                        <Show on={!ed.hidden} label={c.name} toggle={(v) => edit(d, "tables", c.id, { hidden: !v })} />
                      </div>
                      <span className="tiny muted">{c.format}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {on && area === "statuses" && (
              <ul className="cp-items">
                {p.statuses.map((st) => {
                  const ed = e.statuses?.[st.id] ?? {};
                  return (
                    <li key={st.id} className={ed.hidden ? "off" : ""}>
                      <div className="row" style={{ gap: 8 }}>
                        <input className="input input-sm grow" aria-label={`${st.label}: label`} value={ed.label ?? st.label} onChange={(ev) => edit(d, "statuses", st.id, { label: ev.target.value })} />
                        <select className="input input-sm" style={{ width: 96 }} aria-label={`${st.label}: colour`} value={ed.tone ?? st.tone} onChange={(ev) => edit(d, "statuses", st.id, { tone: ev.target.value })}>
                          {TONES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}
                        </select>
                        <Show on={!ed.hidden} label={st.label} toggle={(v) => edit(d, "statuses", st.id, { hidden: !v })} />
                      </div>
                      <span className="tiny muted">{ed.meaning ?? st.meaning}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {on && area === "components" && (
              <ul className="cp-items">
                {p.components.map((c) => {
                  const ed = e.components?.[c.id] ?? {};
                  return (
                    <li key={c.id} className={ed.hidden ? "off" : ""}>
                      <div className="row" style={{ gap: 8 }}>
                        <span className="small grow"><b>{c.name}</b> <span className="muted">· {c.purpose}</span></span>
                        <Show on={!ed.hidden} label={c.name} toggle={(v) => edit(d, "components", c.id, { hidden: !v })} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {on && e[area as keyof DomainEdits] && (
              <button type="button" className="link-btn tiny" onClick={() => reset(d, area as keyof DomainEdits)}>
                <RotateCcw size={12} aria-hidden /> Back to the {p.name} originals
              </button>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

const Show = ({ on, label, toggle }: { on: boolean; label: string; toggle: (v: boolean) => void }) => (
  <label className="cp-show tiny">
    <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} aria-label={`Show ${label}`} />
    Show
  </label>
);

