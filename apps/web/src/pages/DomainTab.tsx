// Domains on a design system: business-specific parts added on top of the basic components, chosen per component group.
// Basic elements (buttons, inputs, dialogs) never change by domain, so they aren't in the checklist.
import { Building2, Car, ChevronDown, CreditCard, Factory, Leaf, Eye, HeartPulse, LayoutDashboard, Plus, ShoppingBag, Sparkles, Truck, X, Zap } from "lucide-react";
import { useState } from "react";
import type { DomainArea, DomainPack, DSDomain, Tone } from "../api/standards";
import { StatusTag } from "../components/Standards";

const ICONS: Record<string, typeof Zap> = { CreditCard, ShoppingBag, HeartPulse, Zap, Truck, LayoutDashboard, Car, Building2, Leaf, Factory };
const PackIcon = ({ name, size = 16 }: { name: string; size?: number }) => {
  const I = ICONS[name] ?? LayoutDashboard;
  return <I size={size} aria-hidden />;
};

export const AREAS: { id: DomainArea; label: string; off: string }[] = [
  { id: "tables", label: "Tables", off: "Tables use plain text columns." },
  { id: "forms", label: "Forms", off: "Forms use the basic fields only." },
  { id: "statuses", label: "Status badges", off: "Statuses use the generic badges." },
  { id: "charts", label: "Charts", off: "No domain charts." },
  { id: "components", label: "Domain components", off: "No domain components added." },
  { id: "rules", label: "Rules and words", off: "Agents don't get this domain's rules and words." },
];
const ALL_ON = (): Record<DomainArea, boolean> => ({ tables: true, forms: true, statuses: true, charts: true, components: true, rules: true });
const TONE: Record<Tone, string> = { success: "t-sage", warning: "t-honey", destructive: "t-rose", secondary: "t-stone", outline: "t-stone", default: "t-lav" };

/** A domain with only the groups that are switched on: what the preview and the agents receive. */
export type ResolvedDomain = { id: string; name: string } & Partial<Pick<DomainPack, "tables" | "forms" | "statuses" | "charts" | "components" | "rules" | "words">>;

export function resolveDomains(packs: DomainPack[], chosen: DSDomain[]): ResolvedDomain[] {
  return chosen.flatMap((c) => {
    const p = packs.find((x) => x.id === c.pack);
    if (!p) return [];
    const e = c.edits ?? {};
    // Apply the designer's edits, and leave out hidden items.
    const apply = <T extends { id: string }>(items: T[], edits?: Record<string, Partial<T> & { hidden?: boolean }>) =>
      items.flatMap((it) => {
        const ed = edits?.[it.id];
        if (ed?.hidden) return [];
        const { hidden: _h, ...rest } = ed ?? {};
        return [{ ...it, ...rest } as T];
      });
    const r: ResolvedDomain = { id: p.id, name: p.name };
    if (c.areas.tables) r.tables = apply(p.tables, e.tables as never);
    if (c.areas.forms) r.forms = apply(p.forms, e.forms as never);
    if (c.areas.statuses) r.statuses = apply(p.statuses, e.statuses as never);
    if (c.areas.charts) r.charts = p.charts;
    if (c.areas.components) r.components = apply(p.components, e.components as never);
    if (c.areas.rules) (r.rules = p.rules), (r.words = p.words);
    return [r];
  });
}

function itemsFor(p: DomainPack, a: DomainArea): string[] {
  switch (a) {
    case "tables": return p.tables.map((t) => t.name);
    case "forms": return p.forms.map((f) => f.label);
    case "statuses": return p.statuses.map((s) => s.label);
    case "charts": return p.charts.map((c) => c.name);
    case "components": return p.components.map((c) => c.name);
    case "rules": return [`${p.rules.length} rules`, `${p.words.length} word choices`];
  }
}

function AreaDetail({ p, a }: { p: DomainPack; a: DomainArea }) {
  if (a === "tables")
    return <dl className="dom-dl">{p.tables.map((t) => <div key={t.id}><dt>{t.name} <span className="tiny muted">· {t.align === "right" ? "right-aligned" : "left-aligned"}</span></dt><dd>{t.format} <span className={`muted${t.mono ? " mono" : ""}`}>e.g. {t.samples.slice(0, 2).join(", ")}</span></dd></div>)}</dl>;
  if (a === "forms")
    return <dl className="dom-dl">{p.forms.map((f) => <div key={f.id}><dt>{f.label}</dt><dd>{f.hint}</dd></div>)}</dl>;
  if (a === "statuses")
    return <dl className="dom-dl">{p.statuses.map((s) => <div key={s.id}><dt><span className={`pill ${TONE[s.tone]}`}>{s.label}</span></dt><dd>{s.meaning}</dd></div>)}</dl>;
  if (a === "charts")
    return <dl className="dom-dl">{p.charts.map((c) => <div key={c.id}><dt>{c.name}</dt><dd>{c.unit ? `In ${c.unit}` : "A count"}, by {c.labels.length > 6 ? "day" : "period"}.</dd></div>)}</dl>;
  if (a === "components")
    return <dl className="dom-dl">{p.components.map((c) => <div key={c.id}><dt>{c.name}</dt><dd>{c.purpose}</dd></div>)}</dl>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{p.rules.map((r) => <li key={r}>{r}</li>)}</ul>
      <p className="tiny muted" style={{ margin: 0 }}>Say {p.words.map((w) => `"${w.say}" not "${w.avoid}"`).join(" · ")}</p>
    </div>
  );
}

export function DomainTab({ packs, value, editable, onChange, onPreview }: { packs: DomainPack[]; value: DSDomain[]; editable: boolean; onChange: (next: DSDomain[]) => void; onPreview: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const set = (pack: string, patch: Partial<DSDomain>) => onChange(value.map((d) => (d.pack === pack ? { ...d, ...patch } : d)));
  const remaining = packs.filter((p) => !value.some((d) => d.pack === p.id));
  return (
    <div className="stack-lg">
      <p className="small muted" style={{ margin: 0, maxWidth: "78ch" }}>
        A domain adds parts made for your business on top of the basic components. Buttons, inputs and dialogs never change. Choose which component groups each domain changes; agents use only what's ticked when they design screens.
      </p>
      {value.length === 0 && (
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <b>No domain yet</b>
          <span className="small muted">The design system uses the basic components only. Add a domain below to get tables, forms and statuses made for your business.</span>
        </div>
      )}
      {value.map((d) => {
        const p = packs.find((x) => x.id === d.pack);
        if (!p) return null;
        const onCount = AREAS.filter((a) => d.areas[a.id]).length;
        return (
          <section key={d.pack} className="card dom-card" aria-labelledby={`dom-${d.pack}`}>
            <header className="dom-head">
              <span className="dom-icon"><PackIcon name={p.icon} size={18} /></span>
              <div className="stack grow" style={{ gap: 2 }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <h3 id={`dom-${d.pack}`} className="dom-name">{p.name}</h3>
                  <StatusTag status={d.status} />
                  <span className="tiny muted">{onCount} of {AREAS.length} groups on</span>
                </div>
                <span className="small muted">{d.reason}</span>
              </div>
              {editable && d.status === "proposed" && (
                <button type="button" className="btn btn-sm" onClick={() => set(d.pack, { status: "guidance", reason: "Accepted from the agent's proposal." })}>Accept</button>
              )}
              {editable && (
                <button type="button" className="tb" aria-label={`Remove ${p.name}`} onClick={() => onChange(value.filter((x) => x.pack !== d.pack))}><X size={16} /></button>
              )}
            </header>
            <ul className="dom-areas">
              {AREAS.map((a) => {
                const on = d.areas[a.id];
                const key = `${d.pack}:${a.id}`;
                const items = itemsFor(p, a.id);
                return (
                  <li key={a.id} className={on ? "" : "off"}>
                    <label className="dom-check">
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={!editable}
                        onChange={(e) => set(d.pack, { areas: { ...d.areas, [a.id]: e.target.checked }, status: "guidance", reason: d.status === "proposed" ? "Adjusted from the agent's proposal." : d.reason })}
                      />
                      <b>{a.label}</b>
                    </label>
                    <div className="stack grow" style={{ gap: 6, minWidth: 0 }}>
                      {on ? (
                        <div className="row-wrap" style={{ gap: 6 }}>{items.map((i) => <span key={i} className="chip">{i}</span>)}</div>
                      ) : (
                        <span className="small muted">Off. {a.off}</span>
                      )}
                      {open === key && <AreaDetail p={p} a={a.id} />}
                    </div>
                    <button type="button" className="btn btn-sm btn-ghost" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
                      {open === key ? "Hide" : "Details"} <ChevronDown size={14} aria-hidden style={{ transform: open === key ? "rotate(180deg)" : undefined }} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <div className="row-wrap" style={{ gap: 8 }}>
        {value.length > 0 && <button type="button" className="btn" onClick={onPreview}><Eye size={15} aria-hidden /> See them in the preview</button>}
        {editable && remaining.length > 0 && (
          <div className="row-wrap" style={{ gap: 6 }} role="group" aria-label="Add a domain">
            <span className="small muted" style={{ marginLeft: value.length ? 8 : 0 }}>Add a domain:</span>
            {remaining.map((p) => (
              <button key={p.id} type="button" className="chip chip-btn" onClick={() => onChange([...value, { pack: p.id, areas: ALL_ON(), status: "guidance", reason: "Added by the design lead." }])}>
                <Plus size={12} aria-hidden /> {p.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="tiny muted" style={{ margin: 0 }}>
        Packs are starting points: change anything after adding one. Regulatory rules (PCI DSS, GDPR, HIPAA) are common practice, not legal advice; have your compliance team confirm them. A business that isn't listed can be described to the agent once the backend is connected.
      </p>
    </div>
  );
}

/** "What's your business?" in the New design system dialog. */
export function DomainPicker({ packs, value, agent, onChange }: { packs: DomainPack[]; value: string[]; agent: boolean; onChange: (v: string[]) => void }) {
  const agentOn = agent && (value.length === 0 || value.includes("agent"));
  const toggle = (id: string) => {
    const picked = value.filter((v) => v !== "agent");
    onChange(picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id]);
  };
  return (
    <fieldset className="stack" style={{ gap: 8, border: "none", padding: 0, margin: 0 }}>
      <legend className="small" style={{ fontWeight: 500, marginBottom: 6 }}>What's your business? <span className="muted">(optional, pick any)</span></legend>
      <div className="row-wrap" style={{ gap: 6 }}>
        {agent && (
          <button type="button" className={`chip chip-btn${agentOn ? " on" : ""}`} aria-pressed={agentOn} onClick={() => onChange(["agent"])}>
            <Sparkles size={12} aria-hidden /> Agent decides
          </button>
        )}
        {packs.map((p) => {
          const on = value.includes(p.id);
          return (
            <button key={p.id} type="button" className={`chip chip-btn${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(p.id)}>
              <PackIcon name={p.icon} size={12} /> {p.name}
            </button>
          );
        })}
      </div>
      <span className="tiny muted">
        Adds tables, forms, statuses and components made for that business. Buttons and inputs stay the same. You choose which groups it changes after creating.
      </span>
    </fieldset>
  );
}
