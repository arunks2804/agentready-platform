// A product's look: its main design system, parts of other design systems it adds (add-ons), small changes for this
// product only (adjustments) and components it asks its design team for. The product page shows the combined look
// in a live preview; the Design agent designs the product's prototypes with exactly this.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Layers, MessageSquarePlus, MousePointerClick, Plus, SlidersHorizontal, Trash2, Undo2, Upload } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import type { Adjustment, ComponentStyles, DesignSystem, Family, Product } from "../api/standards";
import { SecTitle } from "../components/views/common";
import { ago } from "../format";
import { BY_ID, COMPONENTS, FAMILIES, componentCss, defaultsFor, isOptional, withDefaults } from "../prototype/componentCatalog";
import { customForGallery, enabledOptional, familyOf, mapsForPreview, stageOf } from "../standards/components";
import { resolveLook } from "../standards/resolve";
import { useSession } from "../session";
import { useToast } from "../toast";
import { galleryPrototype, plainError, PrototypeFrame } from "./DesignSystemPages";
import { resolveDomains } from "./DomainTab";

const familyName = (f: string) => FAMILIES.find((x) => x.id === f)?.name ?? f;

/** Families a design system version has ready to use (not only "needed later"), with how many components each. */
function familiesIn(d: DesignSystem, version: number): [Family, number][] {
  const v = d.versions.find((x) => x.version === version);
  const n: Record<string, number> = {};
  for (const c of v?.components ?? []) {
    if (stageOf(c) === "later") continue;
    const f = c.family ?? (BY_ID[c.id] ? familyOf(BY_ID[c.id]) : "core");
    n[f] = (n[f] ?? 0) + 1;
  }
  return Object.entries(n) as [Family, number][];
}

export function ProductLook({ p, systems }: { p: Product; systems: DesignSystem[] }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const packs = useQuery({ queryKey: ["domain-packs"], queryFn: api.domainPacks });
  const canChange = has("pm") || has("tech-lead") || has("design-lead");
  const lead = has("design-lead");
  const saved = (next: Product, msg: string) => {
    qc.setQueryData(["product", p.id], next);
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["design-systems"] });
    toast(msg);
  };
  const patch = useMutation({
    mutationFn: (body: Parameters<typeof api.setProductStandards>[1]) => api.setProductStandards(p.id, body),
    onSuccess: (next) => saved(next, "Saved. The product's next prototypes use this."),
    onError: (e) => toast(plainError(e)),
  });
  const approve = useMutation({
    mutationFn: (component: string) => api.approveAdjustment(p.id, component),
    onSuccess: (next) => saved(next, "Approved. Prototypes use it from now on."),
    onError: (e) => toast(plainError(e)),
  });
  const moveUp = useMutation({
    // A design lead moves a product's change into the main design system's draft, for every product, and drops it here.
    mutationFn: async (a: Adjustment) => {
      const d = systems.find((x) => x.id === p.design_system!.id)!;
      const v = d.versions.find((x) => x.state === "draft") ?? d.versions.find((x) => x.version === d.current)!;
      await api.saveDesignSystemDraft(d.id, { styles: { ...v.styles, [a.component]: { ...(v.styles?.[a.component] ?? {}), ...a.options } } });
      return api.setProductStandards(p.id, { adjustments: (p.adjustments ?? []).filter((x) => x.component !== a.component) });
    },
    onSuccess: (next) => saved(next, "Moved into the design system's draft. It reaches products when the design system is published."),
    onError: (e) => toast(plainError(e)),
  });

  const base = useMemo(() => resolveLook({ ...p, adjustments: [] }, systems), [p, systems]);
  const look = useMemo(() => resolveLook(p, systems), [p, systems]);
  const [selected, setSelected] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ component: string; options: Record<string, string>; why: string } | null>(null);
  if (!p.design_system || !base || !look) return null;

  // The preview shows every adjustment, approved or waiting, plus the one being edited.
  const shown: ComponentStyles = withDefaults(base.styles);
  for (const a of p.adjustments ?? []) shown[a.component] = { ...shown[a.component], ...a.options };
  if (edit) shown[edit.component] = { ...shown[edit.component], ...edit.options };

  const main = systems.find((x) => x.id === p.design_system!.id)!;
  const others = systems.filter((d) => d.id !== main.id && d.current > 0 && !(p.addons ?? []).some((a) => a.id === d.id));

  return (
    <section className="stack" style={{ marginTop: 28, gap: 18 }}>
      <SecTitle icon={Layers}>Look and components</SecTitle>
      <p className="small muted" style={{ margin: 0, maxWidth: 760 }}>
        This product looks like <b>{main.name} v{p.design_system.version}</b>. You can add parts of other design systems, change how a component looks for this product only, and ask the design team for components it doesn't have. Agents design this product's prototypes with exactly what the preview shows.
      </p>

      <Addons p={p} systems={systems} others={others} canChange={canChange} busy={patch.isPending} onSave={(addons) => patch.mutate({ addons })} />

      <div className="card card-pad stack">
        <div className="row" style={{ gap: 8 }}>
          <SlidersHorizontal size={16} aria-hidden />
          <b className="grow">Preview of {p.name}</b>
          <span className="tiny muted">{canChange ? <><MousePointerClick size={13} aria-hidden /> Click a component to change it for this product</> : "Read only"}</span>
        </div>
        <div className="cp-split">
          <div style={{ minWidth: 0 }}>
            <Preview p={p} look={look} packs={packs.data ?? []} styles={shown} editable={canChange} onSelect={(id) => { setSelected(id); setEdit(null); }} />
          </div>
          <AdjustPanel
            key={selected ?? "none"}
            component={selected}
            base={withDefaults(base.styles)}
            current={(p.adjustments ?? []).find((a) => a.component === selected)}
            edit={edit}
            canChange={canChange}
            busy={patch.isPending}
            onEdit={setEdit}
            onSave={(a) => {
              const rest = (p.adjustments ?? []).filter((x) => x.component !== a.component);
              patch.mutate({ adjustments: Object.keys(a.options).length ? [...rest, a] : rest }, { onSuccess: () => setEdit(null) });
            }}
          />
        </div>
      </div>

      <div className="two-col" style={{ alignItems: "start" }}>
        <ComponentsFrom look={look} canChange={canChange} onOpen={(c) => { setSelected(c); setEdit(null); document.getElementById("product-adjust")?.scrollIntoView({ block: "nearest" }); }} />
        <div className="stack" style={{ gap: 18 }}>
          <Adjustments
            p={p}
            lead={lead}
            canChange={canChange}
            busy={patch.isPending || approve.isPending || moveUp.isPending}
            onApprove={(c) => approve.mutate(c)}
            onRemove={(c) => patch.mutate({ adjustments: (p.adjustments ?? []).filter((x) => x.component !== c) })}
            onMoveUp={(a) => moveUp.mutate(a)}
            onOpen={(c) => { setSelected(c); setEdit(null); }}
            mainName={main.name}
          />
          <Requests p={p} have={new Set(look.components.map((c) => c.id))} canChange={canChange} mainName={main.name} onSaved={saved} />
        </div>
      </div>
    </section>
  );
}

function Preview({ p, look, packs, styles, editable, onSelect }: { p: Product; look: NonNullable<ReturnType<typeof resolveLook>>; packs: Parameters<typeof resolveDomains>[0]; styles: ComponentStyles; editable: boolean; onSelect: (id: string) => void }) {
  const { api } = useSession();
  const domains = useMemo(() => resolveDomains(packs, look.domains), [packs, look.domains]);
  const maps = useMemo(() => mapsForPreview(look.maps), [look.maps]);
  const enabled = enabledOptional(look.components);
  const custom = customForGallery(look.components);
  const shape = JSON.stringify([look.brand, p.name, editable, enabled, custom, domains.map((d) => d.id), maps.map((m) => m.id)]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- shape stands in for what the page is built from
  const proto = useMemo(() => galleryPrototype(look.brand, p.name, domains, styles, editable, { enabled, custom, maps }), [shape]);
  const liveCss = useMemo(() => componentCss(styles), [styles]);
  const liveData = useMemo(() => ({ domains, maps }), [domains, maps]);
  const select = useCallback((id: string) => BY_ID[id] && onSelect(id), [onSelect]);
  return <PrototypeFrame p={proto} storageKey={`product:${p.id}`} noData height={640} onSelect={select} liveCss={liveCss} liveData={liveData} loadTile={api.mapTile} />;
}

function AdjustPanel({ component, base, current, edit, canChange, busy, onEdit, onSave }: {
  component: string | null;
  base: ComponentStyles;
  current?: Adjustment;
  edit: { component: string; options: Record<string, string>; why: string } | null;
  canChange: boolean;
  busy: boolean;
  onEdit: (e: { component: string; options: Record<string, string>; why: string } | null) => void;
  onSave: (a: Adjustment) => void;
}) {
  const def = component ? BY_ID[component] : undefined;
  if (!component || !def) {
    return (
      <aside id="product-adjust" className="card cp stack" style={{ gap: 8, padding: 16 }} aria-label="Change a component">
        <b>Change a component for this product</b>
        <p className="small muted" style={{ margin: 0 }}>Click a table, button, map or any other component in the preview, or its name in the list below. Its options show here. A change applies to this product only and needs a reason; a design lead approves it before prototypes use it.</p>
      </aside>
    );
  }
  const from = { ...defaultsFor(def), ...base[component] };
  const e = edit?.component === component ? edit : { component, options: { ...(current?.options ?? {}) }, why: current?.why ?? "" };
  const value = (k: string) => e.options[k] ?? from[k];
  const set = (k: string, v: string) => {
    const options = { ...e.options };
    if (v === from[k]) delete options[k];
    else options[k] = v;
    onEdit({ ...e, options });
  };
  const changed = Object.keys(e.options).length > 0;
  const dirty = JSON.stringify(e.options) !== JSON.stringify(current?.options ?? {}) || e.why.trim() !== (current?.why ?? "");
  const whyOk = !changed || e.why.trim().length >= 5;
  return (
    <aside id="product-adjust" className="card cp stack" style={{ gap: 12, padding: 16 }} aria-label={`Change ${def.title}`}>
      <div className="stack" style={{ gap: 2 }}>
        <b>{def.title}</b>
        <span className="tiny muted">{def.about}</span>
      </div>
      {def.opts.map((o) => (
        <label key={o.key} className="stack" style={{ gap: 4 }}>
          <span className="small" style={{ fontWeight: 500 }}>
            {o.label} {e.options[o.key] && <span className="pill t-lav">changed</span>}
          </span>
          <select className="input" value={value(o.key)} disabled={!canChange || busy} onChange={(ev) => set(o.key, ev.target.value)}>
            {o.values.map(([v, label]) => <option key={v} value={v}>{label}{v === from[o.key] ? " (design system)" : ""}</option>)}
          </select>
        </label>
      ))}
      {changed && (
        <label className="stack" style={{ gap: 4 }}>
          <span className="small" style={{ fontWeight: 500 }}>Why does this product need it?</span>
          <textarea className="input" rows={3} maxLength={500} value={e.why} disabled={!canChange || busy} placeholder="For example: operators wear gloves, so buttons need to be bigger." onChange={(ev) => onEdit({ ...e, why: ev.target.value })} />
          {!whyOk && <span className="tiny honey-ink">Say why in a few words, so the design team can decide.</span>}
        </label>
      )}
      {canChange && (
        <div className="row" style={{ gap: 8 }}>
          {dirty && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(null)}><Undo2 size={14} aria-hidden /> Undo</button>}
          <span className="grow" />
          <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || !whyOk || busy} onClick={() => onSave({ component, options: e.options, why: e.why.trim() })}>
            {changed ? "Save for this product" : current ? "Remove the change" : "Save"}
          </button>
        </div>
      )}
    </aside>
  );
}

function Addons({ p, systems, others, canChange, busy, onSave }: { p: Product; systems: DesignSystem[]; others: DesignSystem[]; canChange: boolean; busy: boolean; onSave: (a: NonNullable<Product["addons"]>) => void }) {
  const [adding, setAdding] = useState<{ id: string; version: number; families: Family[] } | null>(null);
  const addons = p.addons ?? [];
  const pick = (id: string) => {
    const d = others.find((x) => x.id === id);
    setAdding(d ? { id, version: d.current, families: [] } : null);
  };
  const addD = adding && others.find((x) => x.id === adding.id);
  return (
    <div className="card card-pad stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 8 }}>
        <Plus size={16} aria-hidden />
        <b className="grow">Parts of other design systems</b>
        {canChange && !adding && others.length > 0 && <button type="button" className="btn btn-sm" onClick={() => pick(others[0].id)}>Add from another design system</button>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Bring whole component families, like maps or live operations, from another design system. They're drawn in this product's brand: colours, fonts, rules and words always come from the main design system. If both have the same component, the main one wins.</p>
      {addons.length === 0 && !adding && <p className="small" style={{ margin: 0 }}>None. Everything comes from the main design system.</p>}
      {addons.map((a) => {
        const d = systems.find((x) => x.id === a.id);
        return (
          <div key={a.id} className="row-wrap" style={{ gap: 8 }}>
            <b>{d?.name ?? a.id} v{a.version}</b>
            {a.families.map((f) => <span key={f} className="chip">{familyName(f)}</span>)}
            {d && a.version < d.current && <span className="pill t-honey">v{d.current} available</span>}
            <span className="grow" />
            {canChange && d && a.version < d.current && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onSave(addons.map((x) => (x.id === a.id ? { ...x, version: d.current } : x)))}>Move to v{d.current}</button>}
            {canChange && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`Remove ${d?.name ?? a.id}`} onClick={() => onSave(addons.filter((x) => x.id !== a.id))}><Trash2 size={14} aria-hidden /></button>}
          </div>
        );
      })}
      {adding && addD && (
        <div className="stack upgrade" style={{ gap: 10 }}>
          <div className="row-wrap" style={{ gap: 8 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span className="small" style={{ fontWeight: 500 }}>Design system</span>
              <select className="input" value={adding.id} onChange={(e) => pick(e.target.value)}>
                {others.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="small" style={{ fontWeight: 500 }}>Version</span>
              <select className="input" value={adding.version} onChange={(e) => setAdding({ ...adding, version: Number(e.target.value), families: [] })}>
                {addD.versions.filter((v) => v.state === "published").map((v) => <option key={v.version} value={v.version}>v{v.version}{v.version === addD.current ? " (latest)" : ""}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="stack" style={{ gap: 6, border: "none", padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 500, marginBottom: 4 }}>Which families?</legend>
            {familiesIn(addD, adding.version).length === 0 && <span className="small muted">This version has no components ready to use.</span>}
            {familiesIn(addD, adding.version).map(([f, n]) => (
              <label key={f} className="row" style={{ gap: 8 }}>
                <input type="checkbox" checked={adding.families.includes(f)} onChange={(e) => setAdding({ ...adding, families: e.target.checked ? [...adding.families, f] : adding.families.filter((x) => x !== f) })} />
                <span className="small">{familyName(f)} <span className="muted">({n} component{n === 1 ? "" : "s"})</span></span>
              </label>
            ))}
          </fieldset>
          <div className="row" style={{ gap: 8 }}>
            <span className="grow" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!adding.families.length || busy} onClick={() => { onSave([...addons, adding]); setAdding(null); }}>Add to {p.name}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ComponentsFrom({ look, canChange, onOpen }: { look: NonNullable<ReturnType<typeof resolveLook>>; canChange: boolean; onOpen: (c: string) => void }) {
  const rows = [...look.components].sort((a, b) => (a.source.kind === b.source.kind ? a.name.localeCompare(b.name) : a.source.kind === "main" ? -1 : 1));
  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <table className="tbl">
        <thead><tr><th>Component</th><th>From</th></tr></thead>
        <tbody>
          {rows.map((c) => {
            const adjusted = look.style_sources[c.id]?.kind === "adjusted";
            return (
              <tr key={c.id}>
                <td>{canChange && BY_ID[c.id] ? <button type="button" className="link-btn" onClick={() => onOpen(c.id)}>{c.name}</button> : c.name}</td>
                <td className="small">
                  {c.source.name} v{c.source.version}
                  {c.source.kind === "addon" && <span className="pill t-lav" style={{ marginLeft: 6 }}>add-on</span>}
                  {adjusted && <span className="pill t-honey" style={{ marginLeft: 6 }}>adjusted</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function optionText(a: Adjustment) {
  const def = BY_ID[a.component];
  return Object.entries(a.options)
    .map(([k, v]) => {
      const o = def?.opts.find((x) => x.key === k);
      return `${o?.label ?? k}: ${o?.values.find(([x]) => x === v)?.[1] ?? v}`;
    })
    .join(", ");
}

function Adjustments({ p, lead, canChange, busy, mainName, onApprove, onRemove, onMoveUp, onOpen }: {
  p: Product; lead: boolean; canChange: boolean; busy: boolean; mainName: string;
  onApprove: (c: string) => void; onRemove: (c: string) => void; onMoveUp: (a: Adjustment) => void; onOpen: (c: string) => void;
}) {
  const list = p.adjustments ?? [];
  return (
    <div className="card card-pad stack" style={{ gap: 10 }}>
      <b>Changes for this product only</b>
      {list.length === 0 && <p className="small muted" style={{ margin: 0 }}>None. Click a component in the preview to change it.</p>}
      {list.map((a) => (
        <div key={a.component} className="stack" style={{ gap: 4, paddingBottom: 10, borderBottom: "1px solid var(--line-2)" }}>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="link-btn" onClick={() => onOpen(a.component)}><b>{BY_ID[a.component]?.title ?? a.component}</b></button>
            <span className="grow" />
            {a.approved_by ? <span className="pill t-sage"><Check aria-hidden /> Approved by {a.approved_by}</span> : <span className="pill t-honey">Waiting for a design lead</span>}
          </div>
          <span className="small">{optionText(a)}</span>
          <span className="small muted">“{a.why}”{a.by && <> · {a.by}{a.at && `, ${ago(a.at)}`}</>}</span>
          {canChange && (
            <div className="row-wrap" style={{ gap: 6 }}>
              {lead && !a.approved_by && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onApprove(a.component)}><Check size={14} aria-hidden /> Approve</button>}
              {lead && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} title={`Make it part of ${mainName} for every product`} onClick={() => onMoveUp(a)}><Upload size={14} aria-hidden /> Move into {mainName}</button>}
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onRemove(a.component)}><Trash2 size={14} aria-hidden /> Remove</button>
            </div>
          )}
        </div>
      ))}
      {list.some((a) => !a.approved_by) && <p className="tiny muted" style={{ margin: 0 }}>Waiting changes show in the preview above, but prototypes use them only once a design lead approves.</p>}
    </div>
  );
}

function Requests({ p, have, canChange, mainName, onSaved }: { p: Product; have: Set<string>; canChange: boolean; mainName: string; onSaved: (p: Product, msg: string) => void }) {
  const { api } = useSession();
  const toast = useToast();
  const [form, setForm] = useState<{ component: string; name: string; about: string } | null>(null);
  const add = useMutation({
    mutationFn: (b: { component?: string; name: string; about: string }) => api.addComponentRequest(p.id, b),
    onSuccess: (next) => { onSaved(next, `Sent to the ${mainName} design team. It shows on their component list.`); setForm(null); },
    onError: (e) => toast(plainError(e)),
  });
  const remove = useMutation({
    mutationFn: (rid: string) => api.removeComponentRequest(p.id, rid),
    onSuccess: (next) => onSaved(next, "Request removed"),
    onError: (e) => toast(plainError(e)),
  });
  const asked = new Set((p.requests ?? []).map((q) => q.component).filter(Boolean));
  const choices = COMPONENTS.filter((c) => isOptional(c) && !have.has(c.id) && !asked.has(c.id)); // the core UI is always in
  const own = form?.component === "";
  const ok = form && (own ? form.name.trim().length > 0 && form.about.trim().length >= 10 : !!form.component);
  return (
    <div className="card card-pad stack" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 8 }}>
        <b className="grow">Asked of the design team</b>
        {canChange && !form && <button type="button" className="btn btn-sm" onClick={() => setForm({ component: choices[0]?.id ?? "", name: "", about: "" })}><MessageSquarePlus size={14} aria-hidden /> Ask for a component</button>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Need something {mainName} doesn't have? Ask its design team. It shows on their component list, and they decide whether and when to add it.</p>
      {(p.requests ?? []).length === 0 && !form && <p className="small" style={{ margin: 0 }}>Nothing asked yet.</p>}
      {(p.requests ?? []).map((q) => (
        <div key={q.id} className="row" style={{ gap: 8 }}>
          <span className="grow small"><b>{q.name}</b>{q.about && <span className="muted"> · {q.about}</span>}<span className="tiny muted"> · {q.by}, {ago(q.at)}</span></span>
          {have.has(q.component ?? "") && <span className="pill t-sage"><Check aria-hidden /> Added</span>}
          {canChange && <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove request ${q.name}`} disabled={remove.isPending} onClick={() => remove.mutate(q.id)}><Trash2 size={14} aria-hidden /></button>}
        </div>
      ))}
      {form && (
        <div className="stack upgrade" style={{ gap: 8 }}>
          <label className="stack" style={{ gap: 4 }}>
            <span className="small" style={{ fontWeight: 500 }}>Component</span>
            <select className="input" value={form.component} onChange={(e) => setForm({ ...form, component: e.target.value })}>
              {FAMILIES.map((f) => {
                const list = choices.filter((c) => f.groups.includes(c.group));
                return list.length ? <optgroup key={f.id} label={f.name}>{list.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</optgroup> : null;
              })}
              <option value="">Something else: describe it</option>
            </select>
          </label>
          {own && (
            <label className="stack" style={{ gap: 4 }}>
              <span className="small" style={{ fontWeight: 500 }}>Name</span>
              <input className="input" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="For example: Shift handover card" />
            </label>
          )}
          <label className="stack" style={{ gap: 4 }}>
            <span className="small" style={{ fontWeight: 500 }}>What it's for{own ? "" : " (optional)"}</span>
            <textarea className="input" rows={2} maxLength={1500} value={form.about} onChange={(e) => setForm({ ...form, about: e.target.value })} placeholder="Who uses it and what they need to see or do." />
          </label>
          <div className="row" style={{ gap: 8 }}>
            <span className="grow" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!ok || add.isPending} onClick={() => add.mutate({ component: form.component || undefined, name: own ? form.name.trim() : BY_ID[form.component].title, about: form.about.trim() })}>Send to the design team</button>
          </div>
        </div>
      )}
    </div>
  );
}
