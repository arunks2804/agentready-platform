// The design system's component list: what it has and what's coming. Designers add components from the catalog, mark
// ones as needed later, or describe their own and let the Design System agent draft a spec. Products ask for components
// from their own page; those requests show here for the design team to act on. The gap check suggests what's missing.
import { useMutation, useQuery } from "@tanstack/react-query";
import { BarChart3, Blocks, CircleAlert, Inbox, Image as ImageIcon, ListChecks, Map as MapIcon, Plus, Radio, Search, Shapes, Sparkles, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { ComponentGap, ComponentSpec, ComponentStage, DSComponent, GapCheck, Product, ProductRequest } from "../api/standards";
import { BY_ID, COMPONENTS, FAMILIES, isOptional } from "../prototype/componentCatalog";
import { customId, familyOf, fromCatalog, stageOf, STAGE_LABEL, STAGES, withStage } from "../standards/components";
import { SecTitle } from "../components/views/common";
import { ago, plural } from "../format";
import { useSession } from "../session";
import { useToast } from "../toast";
import type { Work } from "./DesignSystemPages";

const FAMILY_ICON: Record<string, typeof Shapes> = { core: Shapes, charts: BarChart3, maps: MapIcon, live: Radio, media: ImageIcon };
const STAGE_CLS: Record<ComponentStage, string> = { later: "t-stone", planned: "t-stone", proposed: "t-lav", approved: "t-sage", built: "t-sage" };
const errText = (e: unknown) => String((e as Error)?.message ?? e).replace(/^(Bad request|Conflict|Forbidden|Not found):\s*/i, "");

export function ComponentListTab({ dsId, work, requests, editable, onChange, onOpenComponents }: { dsId: string; work: Work; requests: ProductRequest[]; editable: boolean; onChange: (p: Partial<Work>) => void; onOpenComponents: () => void }) {
  const { api, user } = useSession();
  const toast = useToast();
  const productsQ = useQuery({ queryKey: ["products"], queryFn: api.listProducts });
  const products = productsQ.data ?? [];
  const list = work.components;
  const set = (next: DSComponent[]) => onChange({ components: next });
  const update = (id: string, f: (c: DSComponent) => DSComponent) => set(list.map((c) => (c.id === id ? f(c) : c)));
  const remove = (id: string) => set(list.filter((c) => c.id !== id));
  const add = (c: DSComponent) => set([...list.filter((x) => x.id !== c.id), { added_by: user, ...c }]);
  const [adding, setAdding] = useState(false);

  const gaps = useMutation({ mutationFn: () => api.gapCheck(dsId, list) });
  const counts = STAGES.map((s) => [s, list.filter((c) => stageOf(c) === s.id).length] as const).filter(([, n]) => n > 0);
  const have = new Set(list.map((c) => c.id));
  // Who asked for each component: products' requests, plus links made before products asked for themselves.
  const askedBy = (c: DSComponent) => {
    const names = requests.filter((q) => q.component === c.id).map((q) => q.product_name);
    for (const id of c.products ?? []) {
      const n = products.find((p) => p.id === id)?.name;
      if (n && !names.includes(n)) names.push(n);
    }
    return names;
  };

  return (
    <div className="stack-lg">
      <section className="card card-pad stack" style={{ gap: 12 }}>
        <div className="row-wrap" style={{ gap: 10, justifyContent: "space-between" }}>
          <div className="stack" style={{ gap: 4 }}>
            <SecTitle icon={ListChecks}>What this design system has, and what's coming</SecTitle>
            <span className="small muted">
              The core UI is always in. Add charts, maps, media, booking, social, AI and other families when a product needs them, mark them <b>Needed later</b> to plan ahead, or describe a component of your own.
            </span>
          </div>
          {editable && (
            <div className="row-wrap" style={{ gap: 8 }}>
              <button type="button" className="btn" onClick={() => gaps.mutate()} disabled={gaps.isPending}><Sparkles size={15} aria-hidden /> {gaps.isPending ? "Checking the products…" : "Check for gaps"}</button>
              <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)} aria-expanded={adding}><Plus size={15} aria-hidden /> Add a component</button>
            </div>
          )}
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          {counts.map(([s, n]) => <span key={s.id} className={`pill ${STAGE_CLS[s.id]}`} title={s.hint}>{n} {s.label.toLowerCase()}</span>)}
        </div>
        {gaps.isError && <div className="notice" role="alert"><CircleAlert size={15} aria-hidden /> The agent couldn't check: {errText(gaps.error)}</div>}
      </section>

      {requests.length > 0 && <Requests requests={requests} have={have} editable={editable} onAdd={(c) => { add(c); toast(`${c.name} added`); }} />}
      {gaps.data && <GapResults result={gaps.data} have={have} products={products} editable={editable} onAdd={add} onClose={() => gaps.reset()} />}
      {adding && editable && <AddPanel dsId={dsId} list={list} onAdd={(c) => { add(c); toast(`${c.name} added`); }} onClose={() => setAdding(false)} />}

      {FAMILIES.map((f) => {
        const rows = list.filter((c) => !c.custom && BY_ID[c.id] && familyOf(BY_ID[c.id]) === f.id);
        const notYet = f.id === "core" ? [] : COMPONENTS.filter((c) => familyOf(c) === f.id && !have.has(c.id));
        return (
          <section key={f.id} className="stack" style={{ gap: 10 }}>
            <SecTitle icon={FAMILY_ICON[f.id] ?? Shapes} aside={<span className="tiny muted">{f.id === "core" ? "Always in" : plural(rows.length, "component") + " added"}</span>}>{f.name}</SecTitle>
            <p className="small muted" style={{ margin: 0 }}>
              {f.about}{" "}
              {f.id === "core" && <>All {COMPONENTS.filter((c) => !isOptional(c)).length} are in every prototype; <button type="button" className="link-btn" onClick={onOpenComponents}>style them in Style components</button>. The ones below are tracked for building.</>}
              {f.id === "maps" && (rows.length > 0 ? "The Maps tab sets which map they're drawn on." : "Adding one also adds a Maps tab, to choose which map they're drawn on.")}
            </p>
            {rows.length > 0 && <Rows rows={rows} core={f.id === "core"} askedBy={askedBy} editable={editable} onStage={(id, s) => update(id, (c) => withStage(c, s))} onRemove={f.id === "core" ? undefined : remove} />}
            {editable && notYet.length > 0 && (
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className="tiny muted">Not added:</span>
                {notYet.map((c) => (
                  <button key={c.id} type="button" className="opt" title={c.about} onClick={() => add(fromCatalog(c.id, "approved"))}>
                    <Plus size={12} aria-hidden /> {c.title}
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}

      <section className="stack" style={{ gap: 10 }}>
        <SecTitle icon={Blocks} aside={<span className="tiny muted">{plural(list.filter((c) => c.custom).length, "component")}</span>}>Your own components</SecTitle>
        <p className="small muted" style={{ margin: 0 }}>Components the catalog doesn't have, described by your team. The agent drafts a spec; agents build them at the Build stage.</p>
        {list.filter((c) => c.custom).length === 0 && <div className="card card-pad small muted">None yet. Use <b>Add a component</b> and <b>Describe your own</b>, for example "UTV trajectory replay with speed colouring".</div>}
        <div className="stack" style={{ gap: 12 }}>
          {list.filter((c) => c.custom).map((c) => (
            <CustomCard key={c.id} dsId={dsId} c={c} askedBy={askedBy(c)} editable={editable} onChange={(next) => update(c.id, () => next)} onRemove={() => remove(c.id)} />
          ))}
        </div>
      </section>

    </div>
  );
}

function Rows({ rows, core, askedBy, editable, onStage, onRemove }: { rows: DSComponent[]; core: boolean; askedBy: (c: DSComponent) => string[]; editable: boolean; onStage: (id: string, s: ComponentStage) => void; onRemove?: (id: string) => void }) {
  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <table className="tbl">
        <thead><tr><th style={{ paddingLeft: 16 }}>Component</th><th>Stage</th><th>Why it's here</th><th>Asked for by</th><th aria-label="Actions" /></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td style={{ paddingLeft: 16 }}><b>{c.name}</b><div className="tiny muted">{c.about ?? BY_ID[c.id]?.about ?? c.note ?? ""}</div></td>
              <td><StageSelect value={stageOf(c)} editable={editable} label={c.name} onChange={(s) => onStage(c.id, s)} /></td>
              <td style={{ maxWidth: 280 }}><WhyHere c={c} core={core} /></td>
              <td><AskedBy names={askedBy(c)} /></td>
              <td style={{ textAlign: "right" }}>{editable && onRemove && <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${c.name}`} onClick={() => onRemove(c.id)}><Trash2 size={14} aria-hidden /></button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Why a component is in the design system, and who put it there. */
function WhyHere({ c, core }: { c: DSComponent; core: boolean }) {
  const why = c.why ?? (core ? "Core: every product uses it" : undefined);
  const who = c.added_by === "agent" ? "Agent" : c.added_by ? `Added by ${c.added_by}` : undefined;
  if (!why && !who) return <span className="tiny muted">—</span>;
  return (
    <div className="stack" style={{ gap: 2 }}>
      {why && <span className="small">{why}</span>}
      {who && <span className="tiny muted">{who}</span>}
    </div>
  );
}

/** Read only: products ask for components on their own page. */
function AskedBy({ names }: { names: string[] }) {
  if (!names.length) return <span className="tiny muted">—</span>;
  return <div className="row-wrap" style={{ gap: 4 }}>{names.map((n) => <span key={n} className="pill t-stone">{n}</span>)}</div>;
}

function StageSelect({ value, editable, label, onChange }: { value: ComponentStage; editable: boolean; label: string; onChange: (s: ComponentStage) => void }) {
  if (!editable) return <span className={`pill ${STAGE_CLS[value]}`}>{STAGE_LABEL[value]}</span>;
  return (
    <select className="input" style={{ width: "auto", height: 32, padding: "4px 28px 4px 10px", fontSize: 13, lineHeight: "22px" }} aria-label={`Stage of ${label}`} value={value} onChange={(e) => onChange(e.target.value as ComponentStage)} title={STAGES.find((s) => s.id === value)?.hint}>
      {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  );
}

// ---------- Add: from the catalog, or describe a new one ----------
const FAMILY_CHOICES = [...FAMILIES.map((f) => [f.id, f.name] as const), ["other", "Something else"] as const];
function AddPanel({ dsId, list, onAdd, onClose }: { dsId: string; list: DSComponent[]; onAdd: (c: DSComponent) => void; onClose: () => void }) {
  const { api } = useSession();
  const [mode, setMode] = useState<"catalog" | "own">("catalog");
  const [q, setQ] = useState("");
  const [fam, setFam] = useState<string>("all");
  const [name, setName] = useState("");
  const [family, setFamily] = useState("maps");
  const [about, setAbout] = useState("");
  const [spec, setSpec] = useState<(ComponentSpec & { model?: string }) | null>(null);
  const draft = useMutation({ mutationFn: () => api.componentSpec(dsId, { name: name.trim(), family, about: about.trim(), products: [] }), onSuccess: setSpec });
  const have = new Set(list.map((c) => c.id));
  const words = q.trim().toLowerCase();
  const pool = COMPONENTS.filter((c) => !have.has(c.id) && isOptional(c) && (fam === "all" || familyOf(c) === fam) && (!words || [c.title, c.about, ...c.names].join(" ").toLowerCase().includes(words)));
  const addOwn = (stage: ComponentStage) => {
    const c: DSComponent = { id: customId(name, list), name: name.trim(), from: "custom", custom: true, family, about: about.trim(), stage, status: "proposed", ...(spec ? { spec: strip(spec), model: spec.model } : {}) };
    onAdd(withStage(c, stage));
    setName("");
    setAbout("");
    setSpec(null);
  };
  return (
    <section className="card card-pad stack" style={{ gap: 14 }} aria-label="Add a component">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="seg" role="group" aria-label="How to add">
          <button type="button" aria-pressed={mode === "catalog"} onClick={() => setMode("catalog")}>From the catalog</button>
          <button type="button" aria-pressed={mode === "own"} onClick={() => setMode("own")}>Describe your own</button>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" aria-label="Close" onClick={onClose}><X size={15} aria-hidden /></button>
      </div>
      {mode === "catalog" ? (
        <>
          <div className="row-wrap" style={{ gap: 8 }}>
            <label className="row" style={{ gap: 6, flex: "1 1 240px" }}>
              <Search size={15} aria-hidden className="muted" />
              <input className="input" placeholder="Search: heatmap, floor plan, alerts…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the catalog" />
            </label>
            <div className="row-wrap" style={{ gap: 4 }}>
              {[["all", "All"] as const, ...FAMILIES.filter((f) => f.id !== "core").map((f) => [f.id, f.name] as const)].map(([id, label]) => (
                <button key={id} type="button" className={`opt${fam === id ? " on" : ""}`} aria-pressed={fam === id} onClick={() => setFam(id)}>{label}</button>
              ))}
            </div>
          </div>
          {pool.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>{words ? <>Nothing in the catalog matches. <button type="button" className="link-btn" onClick={() => { setMode("own"); setName(q); }}>Describe "{q}" as your own</button></> : "Everything in this family is already added."}</p>
          ) : (
            <div className="add-grid">
              {pool.map((c) => (
                <div key={c.id} className="add-item">
                  <div className="stack" style={{ gap: 2 }}>
                    <b className="small">{c.title}</b>
                    <span className="tiny muted">{FAMILIES.find((f) => f.id === familyOf(c))?.name} · {c.about}</span>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => onAdd(fromCatalog(c.id, "approved"))}>Add now</button>
                    <button type="button" className="btn btn-sm" onClick={() => onAdd(fromCatalog(c.id, "later"))} title="Products will need it; it stays out of prototypes for now.">Needed later</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (name.trim() && about.trim()) draft.mutate(); }}>
          <div className="two-col" style={{ gap: 12 }}>
            <label className="stack" style={{ gap: 6 }}>
              <span className="small" style={{ fontWeight: 500 }}>Name</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. UTV trajectory replay" maxLength={80} required />
            </label>
            <label className="stack" style={{ gap: 6 }}>
              <span className="small" style={{ fontWeight: 500 }}>Family</span>
              <select className="input" value={family} onChange={(e) => setFamily(e.target.value)}>{FAMILY_CHOICES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
            </label>
          </div>
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>What it does, in your words</span>
            <textarea className="input" rows={3} value={about} onChange={(e) => setAbout(e.target.value)} maxLength={1500} required placeholder="e.g. Shows where each UTV drove today on the site map, coloured by speed, with a timeline to replay it and stops marked." />
          </label>
          {draft.isError && <div className="notice" role="alert"><CircleAlert size={15} aria-hidden /> The agent couldn't draft it: {errText(draft.error)}</div>}
          {spec && <SpecView spec={spec} />}
          <div className="row-wrap" style={{ gap: 8 }}>
            <button type="submit" className="btn btn-primary" disabled={!name.trim() || !about.trim() || draft.isPending}><Sparkles size={15} aria-hidden /> {draft.isPending ? "The agent is drafting…" : spec ? "Draft again" : "Draft the spec with the agent"}</button>
            {spec && <button type="button" className="btn" onClick={() => addOwn("proposed")}>Add with this spec</button>}
            <button type="button" className="btn btn-ghost" disabled={!name.trim()} onClick={() => addOwn("later")}>Add as needed later, no spec yet</button>
          </div>
        </form>
      )}
    </section>
  );
}
const strip = ({ model: _m, ...s }: ComponentSpec & { model?: string }): ComponentSpec => s; // eslint-disable-line @typescript-eslint/no-unused-vars

function SpecView({ spec }: { spec: ComponentSpec & { model?: string } }) {
  const parts: [string, string[]][] = [["Parts", spec.parts], ["States", spec.states], ["Data it shows", spec.data], ["Interactions", spec.interactions], ["Accessibility", spec.accessibility], ["On phones", spec.mobile]];
  return (
    <div className="spec stack" style={{ gap: 10 }}>
      <p className="small" style={{ margin: 0 }}><b>Purpose:</b> {spec.purpose}</p>
      <div className="spec-grid">
        {parts.filter(([, v]) => v?.length).map(([t, v]) => (
          <div key={t}><div className="eyebrow">{t}</div><ul className="brief-bullets">{v.map((x) => <li key={x}>{x}</li>)}</ul></div>
        ))}
        {spec.options?.length > 0 && (
          <div><div className="eyebrow">Style options</div><ul className="brief-bullets">{spec.options.map((o) => <li key={o.name}>{o.name}: {o.values.join(", ")}</li>)}</ul></div>
        )}
      </div>
      {(spec.similar || spec.notes) && <p className="tiny muted" style={{ margin: 0 }}>{spec.similar && BY_ID[spec.similar] ? `Builds on ${BY_ID[spec.similar].title}. ` : ""}{spec.notes}</p>}
      {spec.model && <p className="tiny muted" style={{ margin: 0 }}>Drafted by the Design System agent ({spec.model}).</p>}
    </div>
  );
}

function CustomCard({ dsId, c, askedBy, editable, onChange, onRemove }: { dsId: string; c: DSComponent; askedBy: string[]; editable: boolean; onChange: (c: DSComponent) => void; onRemove: () => void }) {
  const { api } = useSession();
  const [open, setOpen] = useState(false);
  const draft = useMutation({
    mutationFn: () => api.componentSpec(dsId, { name: c.name, family: c.family ?? "other", about: c.about ?? "", products: c.products ?? [] }),
    onSuccess: (s) => {
      onChange(withStage({ ...c, spec: strip(s), model: s.model }, stageOf(c) === "later" || stageOf(c) === "planned" ? "proposed" : stageOf(c)));
      setOpen(true);
    },
  });
  return (
    <article className="card card-pad stack" style={{ gap: 10 }}>
      <div className="row-wrap" style={{ gap: 10, justifyContent: "space-between" }}>
        <div className="stack" style={{ gap: 2 }}>
          <b>{c.name}</b>
          <span className="tiny muted">{FAMILY_CHOICES.find(([id]) => id === c.family)?.[1] ?? "Something else"} · {c.about}</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <StageSelect value={stageOf(c)} editable={editable} label={c.name} onChange={(s) => onChange(withStage(c, s))} />
          {editable && <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${c.name}`} onClick={onRemove}><Trash2 size={14} aria-hidden /></button>}
        </div>
      </div>
      {(c.why || c.added_by) && <div className="row" style={{ gap: 6, alignItems: "flex-start" }}><span className="tiny muted" style={{ flex: "none" }}>Why it's here</span><WhyHere c={c} core={false} /></div>}
      {askedBy.length > 0 && <div className="row" style={{ gap: 6 }}><span className="tiny muted">Asked for by</span><AskedBy names={askedBy} /></div>}
      {draft.isError && <div className="notice" role="alert"><CircleAlert size={15} aria-hidden /> The agent couldn't draft it: {errText(draft.error)}</div>}
      <div className="row-wrap" style={{ gap: 8 }}>
        {c.spec && <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide the spec" : "See the spec"}</button>}
        {editable && <button type="button" className="btn btn-sm" onClick={() => draft.mutate()} disabled={draft.isPending}><Sparkles size={14} aria-hidden /> {draft.isPending ? "Drafting…" : c.spec ? "Draft again" : "Draft the spec with the agent"}</button>}
      </div>
      {open && c.spec && <SpecView spec={{ ...c.spec, model: c.model }} />}
    </article>
  );
}

// ---------- The agent's gap check ----------
function GapResults({ result, have, products, editable, onAdd, onClose }: { result: GapCheck; have: Set<string>; products: Product[]; editable: boolean; onAdd: (c: DSComponent) => void; onClose: () => void }) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const name = (g: ComponentGap) => (g.component && BY_ID[g.component] ? BY_ID[g.component].title : g.custom?.name ?? "Component");
  const take = (i: number, g: ComponentGap, stage: ComponentStage) => {
    const from = { why: g.why, added_by: "agent" };
    if (g.component && BY_ID[g.component]) onAdd({ ...fromCatalog(g.component, stage, g.products), ...from });
    else if (g.custom) onAdd(withStage({ id: customId(g.custom.name, []), name: g.custom.name, from: "custom", custom: true, family: g.custom.family, about: g.custom.about, products: g.products, stage, status: "proposed", ...from }, stage));
    setDone((s) => new Set(s).add(i));
  };
  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? id;
  return (
    <section className="card card-pad stack" style={{ gap: 12 }} aria-label="Gap check">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <SecTitle icon={Sparkles}>What the products need that this doesn't have</SecTitle>
        <button type="button" className="btn btn-sm btn-ghost" aria-label="Close" onClick={onClose}><X size={15} aria-hidden /></button>
      </div>
      <p className="small" style={{ margin: 0 }}>{result.summary}</p>
      {result.gaps.length === 0 && <p className="small muted" style={{ margin: 0 }}>No gaps found.</p>}
      <div className="stack" style={{ gap: 8 }}>
        {result.gaps.map((g, i) => {
          const added = done.has(i) || (!!g.component && have.has(g.component));
          return (
            <div key={i} className="add-item">
              <div className="stack" style={{ gap: 3 }}>
                <span className="row-wrap" style={{ gap: 6 }}>
                  <b className="small">{name(g)}</b>
                  {g.custom && <span className="pill t-lav">New component</span>}
                  <span className={`pill ${g.when === "now" ? "t-sage" : "t-stone"}`}>{g.when === "now" ? "Needed now" : "Needed later"}</span>
                </span>
                <span className="tiny muted">{g.why}{g.products.length ? ` · for ${g.products.map(productName).join(", ")}` : ""}</span>
              </div>
              {editable && (added ? <span className="tiny muted">Added</span> : (
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => take(i, g, g.custom ? "planned" : "approved")}>Add now</button>
                  <button type="button" className="btn btn-sm" onClick={() => take(i, g, "later")}>Needed later</button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {result.model && <p className="tiny muted" style={{ margin: 0 }}>Checked by the Design System agent ({result.model}).</p>}
    </section>
  );
}

// ---------- What products asked for ----------
function Requests({ requests, have, editable, onAdd }: { requests: ProductRequest[]; have: Set<string>; editable: boolean; onAdd: (c: DSComponent) => void }) {
  const [added, setAdded] = useState<Set<string>>(new Set());
  const take = (q: ProductRequest, stage: ComponentStage) => {
    if (q.component && BY_ID[q.component]) onAdd({ ...fromCatalog(q.component, stage, [q.product]), why: q.about || `${q.product_name} asked for it` });
    else onAdd(withStage({ id: customId(q.name, []), name: q.name, from: "custom", custom: true, family: "other", about: q.about, products: [q.product], stage, status: "proposed" }, stage));
    setAdded((s) => new Set(s).add(q.id));
  };
  return (
    <section className="card card-pad stack" style={{ gap: 12 }} aria-label="Asked for by products">
      <SecTitle icon={Inbox} aside={<span className="tiny muted">{plural(requests.length, "request")}</span>}>Asked for by products</SecTitle>
      <p className="small muted" style={{ margin: 0 }}>Products using this design system asked its design team for these, from their own page. Add them now, or plan them as needed later.</p>
      <div className="stack" style={{ gap: 8 }}>
        {requests.map((q) => {
          const done = added.has(q.id) || (!!q.component && have.has(q.component));
          return (
            <div key={q.id} className="add-item">
              <div className="stack" style={{ gap: 3 }}>
                <span className="row-wrap" style={{ gap: 6 }}>
                  <b className="small">{q.name}</b>
                  {!q.component && <span className="pill t-lav">New component</span>}
                  <span className="pill t-stone">{q.product_name}</span>
                </span>
                <span className="tiny muted">{q.about ? `${q.about} · ` : ""}{q.by}, {ago(q.at)}</span>
              </div>
              {done ? <span className="tiny muted">In the list</span> : editable && (
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => take(q, q.component ? "approved" : "planned")}>Add now</button>
                  <button type="button" className="btn btn-sm" onClick={() => take(q, "later")}>Needed later</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
