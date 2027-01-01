// Products, technology profiles and company goals. A product optionally pins a design system and a tech profile;
// company goals are what every agent's recommendation is reasoned against.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Boxes, Check, Compass, Cpu, Gauge, Globe, Layers, Package, PencilLine, Palette, Plus, Rocket, Sparkles, Target, X } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { GOAL_CATEGORIES, type CompanyContext, type DesignSystem, type Goal, type GoalCategory, type Product, type ProductPersona, type TechChoice, type TechProfile } from "../api/standards";
import { OptionsDecision, StatusTag } from "../components/Standards";
import { Empty, ErrorBox, Skeleton } from "../components/ui";
import { SecTitle } from "../components/views/common";
import { ago, plural } from "../format";
import { useSession } from "../session";
import { useToast } from "../toast";
import { plainError } from "./DesignSystemPages";
import { NewProduct } from "./NewProduct";
import { usePageChat } from "../components/chatPanelContext";
import { newRunLink } from "../newRunLink";
import { ProductLook } from "./ProductLook";
import { NfrTable } from "../components/NfrTable";
import type { NFRs } from "../standards/nfr";

function Head({ eyebrow, title, children, actions }: { eyebrow: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head ds-head">
      <div className="stack" style={{ gap: 6 }}>
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="display">{title}</h1>
        {children && <p className="lead">{children}</p>}
      </div>
      {actions && <div className="row-wrap" style={{ gap: 8 }}>{actions}</div>}
    </header>
  );
}
const Loading = () => <div className="page page-wide"><Skeleton h={120} r={16} /><div style={{ height: 16 }} /><Skeleton h={360} r={18} /></div>;

// ---------- Products ----------
export function ProductsPage() {
  const { api, has } = useSession();
  const [adding, setAdding] = useState(false);
  const q = useQuery({ queryKey: ["products"], queryFn: api.listProducts });
  const ds = useQuery({ queryKey: ["design-systems"], queryFn: api.listDesignSystems });
  const tp = useQuery({ queryKey: ["tech-profiles"], queryFn: api.listTechProfiles });
  if (q.isError) return <div className="page"><ErrorBox error={q.error} /></div>;
  return (
    <div className="page page-wide">
      <Head eyebrow="Company" title="Products" actions={(has("pm") || has("platform-admin")) && <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={15} aria-hidden /> New product</button>}>
        Each product can pick a design system and a tech profile. Both are optional, and a product stays on the version it picked until someone upgrades it.
      </Head>
      {!q.data ? (
        <div className="ds-grid"><Skeleton h={200} r={18} /><Skeleton h={200} r={18} /></div>
      ) : (
        <div className="ds-grid">
          {q.data.map((p) => {
            const d = ds.data?.find((x) => x.id === p.design_system?.id);
            const t = tp.data?.find((x) => x.id === p.tech_profile?.id);
            const open = p.decisions.filter((x) => x.status === "proposed").length;
            return (
              <Link key={p.id} to={`/products/${p.id}`} className="card ds-card">
                <div className="row" style={{ gap: 8 }}>
                  <h2 className="ds-name grow">{p.name}</h2>
                  {p.kind === "new" ? <span className="pill t-lav"><Sparkles aria-hidden /> New: no code yet</span> : <span className="pill t-stone">{plural(p.repos.length, "repo")}</span>}
                </div>
                <p className="small muted" style={{ margin: 0 }}>{p.description}</p>
                <dl className="facts" style={{ borderTop: "none", paddingTop: 0 }}>
                  <dt>Design system</dt>
                  <dd>{d ? <>{d.name} v{p.design_system!.version} {p.design_system!.version < d.current && <span className="pill t-honey">v{d.current} available</span>}</> : <span className="muted">None: agents follow its style or propose one</span>}</dd>
                  <dt>Tech</dt>
                  <dd>{t ? `${t.name} v${p.tech_profile!.version}` : <span className="muted">{p.stack.source === "repos" ? "Read from its repos" : p.stack.source === "company" ? "From company norms" : "Not set"}</span>}</dd>
                </dl>
                <div className="ds-card-foot tiny muted">
                  <span>{plural(p.runs, "run")}</span>
                  <span className="grow" />
                  {open > 0 && <span className="pill t-lav">{plural(open, "decision")} to make</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {adding && <NewProduct onClose={() => setAdding(false)} />}
    </div>
  );
}

export function ProductPage() {
  const { id = "" } = useParams();
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["product", id], queryFn: () => api.getProduct(id) });
  const ds = useQuery({ queryKey: ["design-systems"], queryFn: api.listDesignSystems });
  const tp = useQuery({ queryKey: ["tech-profiles"], queryFn: api.listTechProfiles });
  const done = (p: Product, msg: string) => {
    qc.setQueryData(["product", id], p);
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["design-systems"] });
    toast(msg);
  };
  const pin = useMutation({
    mutationFn: (body: Parameters<typeof api.setProductStandards>[1]) => api.setProductStandards(id, body),
    onSuccess: (p) => done(p, "Saved. Agents use this for the product's next runs."),
    onError: (e) => toast(plainError(e)),
  });
  const decide = useMutation({ mutationFn: ({ dec, opt }: { dec: string; opt: string }) => api.decideProduct(id, dec, opt), onSuccess: (p) => done(p, "Decision saved") });
  const pname = q.data?.name ?? "this product";
  usePageChat({
    thread: `product.${id}`,
    title: `Chat about ${pname}`,
    intro: "Ask about this product, or say what you'd like to build or change. New work gets its own run: the chat opens New Run with your words filled in.",
    placeholder: `Ask about ${pname}, or describe a feature or a change…`,
    canChange: has("pm") || has("tech-lead"),
    ctx: { productId: id },
  });
  if (q.isError) return <div className="page"><ErrorBox error={q.error} /></div>;
  const p = q.data;
  if (!p || !ds.data || !tp.data) return <Loading />;
  const canEdit = has("pm") || has("tech-lead");
  const d = ds.data.find((x) => x.id === p.design_system?.id);
  const t = tp.data.find((x) => x.id === p.tech_profile?.id);
  return (
    <div className="page page-wide">
      <nav className="crumbs small" aria-label="Breadcrumb"><Link to="/products">Products</Link> / <span>{p.name}</span></nav>
      <Head
        eyebrow={p.kind === "new" ? "New product · no code yet" : `Product · ${p.repos.join(", ")}`}
        title={p.name}
        actions={has("pm") && <Link className="btn btn-primary" to={`/runs/new?product=${encodeURIComponent(p.id)}`}><Rocket size={15} aria-hidden /> Start a run</Link>}
      >
        {p.description}
      </Head>
      {!canEdit && <div className="notice" role="status">Read only: changing a product's standards needs the PM or tech-lead role.</div>}
      <div className="two-col" style={{ alignItems: "start" }}>
        <section className="card card-pad stack">
          <SecTitle icon={Palette}>Design system</SecTitle>
          <DsPicker p={p} systems={ds.data} disabled={!canEdit || pin.isPending} onPick={(v) => pin.mutate({ design_system: v })} />
          {d && p.design_system && p.design_system.version < d.current && <UpgradePanel p={p} d={d} canEdit={canEdit} onUpgrade={() => pin.mutate({ design_system: { id: d.id, version: d.current } })} />}
          {!d && <p className="small muted" style={{ margin: 0 }}>{p.kind === "new" ? "No design system yet: the UX agent will propose one using the platform's rules, or you can pick one above." : "No design system: the UX agent follows this product's existing screens and the platform's rules."}</p>}
        </section>
        <section className="card card-pad stack">
          <SecTitle icon={Cpu}>Technology</SecTitle>
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>Tech profile</span>
            <select className="input" value={p.tech_profile ? `${p.tech_profile.id}@${p.tech_profile.version}` : ""} disabled={!canEdit || pin.isPending} onChange={(e) => {
              const [tid, v] = e.target.value.split("@");
              pin.mutate({ tech_profile: tid ? { id: tid, version: Number(v) } : null });
            }}>
              <option value="">None</option>
              {tp.data.flatMap((x) => x.versions.filter((v) => v.state === "published").map((v) => <option key={`${x.id}@${v.version}`} value={`${x.id}@${v.version}`}>{x.name} v{v.version}{v.version === x.current ? " (latest)" : ""}</option>))}
            </select>
          </label>
          <div className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>Stack agents will use</span>
            <div className="row-wrap" style={{ gap: 6 }}>{(t ? t.versions.find((v) => v.version === p.tech_profile!.version)!.choices.map((c) => c.choice) : p.stack.items).map((s) => <span key={s} className="chip">{s}</span>)}</div>
            <p className="tiny muted" style={{ margin: 0 }}>{t ? `From ${t.name} v${p.tech_profile!.version}.` : p.stack.note}</p>
          </div>
        </section>
      </div>
      <MarketsAndPersonas p={p} canEdit={has("pm")} />
      <ProductNfrs p={p} canEdit={has("pm") || has("tech-lead")} />
      <ProductFeatures productId={p.id} canStart={has("pm")} />
      {p.design_system && <ProductLook p={p} systems={ds.data} />}
      {p.decisions.length > 0 && (
        <section className="stack" style={{ marginTop: 28 }}>
          <SecTitle icon={Sparkles}>Decisions</SecTitle>
          {p.decisions.map((rec) => <OptionsDecision key={rec.id} rec={rec} canDecide={canEdit} busy={decide.isPending} onChoose={(opt) => decide.mutate({ dec: rec.id, opt })} />)}
        </section>
      )}
    </div>
  );
}

/** Where the product is sold and who it's for so far. The next MRD starts from these: it plans entry only for new
 * markets and reuses the personas that still fit. */
function MarketsAndPersonas({ p, canEdit }: { p: Product; canEdit: boolean }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [market, setMarket] = useState("");
  const save = useMutation({
    mutationFn: (body: { markets?: string[]; personas?: ProductPersona[] }) => api.setProductStandards(p.id, body),
    onSuccess: (x) => (qc.setQueryData(["product", p.id], x), toast("Saved. The next MRD starts from these.")),
    onError: (e) => toast(plainError(e)),
  });
  const markets = p.markets ?? [];
  const personas = p.personas ?? [];
  return (
    <section className="card card-pad stack" style={{ marginTop: 20 }} aria-label="Markets and personas">
      <SecTitle icon={Globe}>Markets and personas</SecTitle>
      <p className="small muted" style={{ margin: 0 }}>The next MRD starts from these: it plans entry only for markets beyond them and reuses the personas that still fit.</p>
      <div className="row-wrap" style={{ gap: 6 }} aria-label="Markets">
        {markets.map((m) => (
          <span key={m} className="chip">
            {m}
            {canEdit && <button type="button" className="tb" aria-label={`Remove ${m}`} disabled={save.isPending} onClick={() => save.mutate({ markets: markets.filter((x) => x !== m) })}><X size={12} /></button>}
          </span>
        ))}
        {!markets.length && <span className="small muted">No markets yet.</span>}
      </div>
      {canEdit && (
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); const v = market.trim(); if (!v || markets.some((x) => x.toLowerCase() === v.toLowerCase())) return; save.mutate({ markets: [...markets, v] }); setMarket(""); }}>
          <input className="input" aria-label="Add a market" placeholder="e.g. India" value={market} maxLength={60} onChange={(e) => setMarket(e.target.value)} />
          <button type="submit" className="btn"><Plus size={14} aria-hidden /> Add</button>
        </form>
      )}
      {personas.length > 0 && (
        <ul className="rule-list own" style={{ paddingLeft: 0 }} aria-label="Personas">
          {personas.map((x) => (
            <li key={x.name}>
              <span className="grow"><b>{x.name}</b> · {x.segment}{x.summary && <span className="small muted">. {x.summary}</span>}</span>
              {canEdit && <button type="button" className="tb" aria-label={`Remove ${x.name}`} disabled={save.isPending} onClick={() => save.mutate({ personas: personas.filter((y) => y.name !== x.name) })}><X size={14} /></button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** How well the product must work. Every run starts from these; a run may change one for itself, with a reason. */
function ProductNfrs({ p, canEdit }: { p: Product; canEdit: boolean }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: (nfrs: NFRs) => api.setProductStandards(p.id, { nfrs: Object.keys(nfrs).length ? nfrs : null }),
    onSuccess: (x) => (qc.setQueryData(["product", p.id], x), toast("Saved. New runs start from these NFRs.")),
    onError: (e) => toast(plainError(e)),
  });
  return (
    <section className="card card-pad stack" style={{ marginTop: 20 }} aria-label="How well it must work">
      <SecTitle icon={Gauge}>How well it must work (NFRs)</SecTitle>
      <p className="small muted" style={{ margin: 0 }}>Every run starts from these. A number left empty is proposed by the agent in the run, for the PM to confirm.</p>
      <NfrTable value={p.nfrs ?? {}} onSave={canEdit ? (v) => save.mutate(v) : undefined} busy={save.isPending} empty="No NFRs yet: each run proposes them." />
    </section>
  );
}

/** The product's runs: what was built or is being built, each one a feature people can change in a new run. */
function ProductFeatures({ productId, canStart }: { productId: string; canStart: boolean }) {
  const { api } = useSession();
  const runs = useQuery({ queryKey: ["runs"], queryFn: () => api.listRuns() });
  const mine = (runs.data ?? []).filter((r) => r.product_id === productId);
  if (!mine.length) return null;
  return (
    <section className="card card-pad stack" style={{ marginTop: 20 }} aria-label="Features">
      <SecTitle icon={Layers}>Features</SecTitle>
      <ul className="feature-list">
        {mine.map((r) => (
          <li key={r.id} className="row" style={{ gap: 10 }}>
            <Link className="grow" to={`/runs/${r.id}`}>{r.title}</Link>
            <span className="tiny muted">{r.status === "completed" ? "Built" : `Stage ${r.current_stage}`}</span>
            {canStart && (r.current_stage ?? 0) > 1 && (
              <Link className="btn btn-sm" to={newRunLink({ product: productId, kind: "change", feature: r.id })}>
                <PencilLine size={13} aria-hidden /> Change this feature
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function DsPicker({ p, systems, disabled, onPick }: { p: Product; systems: DesignSystem[]; disabled: boolean; onPick: (v: { id: string; version: number } | null) => void }) {
  return (
    <label className="stack" style={{ gap: 6 }}>
      <span className="small" style={{ fontWeight: 500 }}>Uses</span>
      <select className="input" value={p.design_system ? `${p.design_system.id}@${p.design_system.version}` : ""} disabled={disabled} onChange={(e) => {
        const [id, v] = e.target.value.split("@");
        onPick(id ? { id, version: Number(v) } : null);
      }}>
        <option value="">None</option>
        {systems.flatMap((d) => d.versions.filter((v) => v.state === "published").map((v) => <option key={`${d.id}@${v.version}`} value={`${d.id}@${v.version}`}>{d.name} v{v.version}{v.version === d.current ? " (latest)" : ""}</option>))}
      </select>
    </label>
  );
}

function UpgradePanel({ p, d, canEdit, onUpgrade }: { p: Product; d: DesignSystem; canEdit: boolean; onUpgrade: () => void }) {
  const [choice, setChoice] = useState<"stay" | "all" | "gradual">("stay");
  const from = p.design_system!.version;
  const changes = d.versions.filter((v) => v.state === "published" && v.version > from).flatMap((v) => v.changelog.map((c) => `v${v.version}: ${c}`));
  const libChanged = JSON.stringify(d.versions.find((v) => v.version === from)?.libraries.map((l) => l.library)) !== JSON.stringify(d.versions.find((v) => v.version === d.current)?.libraries.map((l) => l.library));
  return (
    <div className="upgrade stack">
      <div className="row" style={{ gap: 8 }}><Rocket size={16} aria-hidden /><b>{d.name} v{d.current} is available</b><span className="tiny muted">you're on v{from}</span></div>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{changes.map((c) => <li key={c}>{c}</li>)}</ul>
      <fieldset className="stack" style={{ gap: 8, border: "none", padding: 0, margin: 0 }} disabled={!canEdit}>
        <legend className="small" style={{ fontWeight: 500, marginBottom: 6 }}>What should happen?</legend>
        {([
          ["stay", "Stay on v" + from, "Nothing changes. New features keep the current look."],
          ["all", "Upgrade the whole product", "Creates a run with a pre-filled, short PRD. Agents restyle the screens; you approve a before-and-after."],
          ["gradual", "New features first, the rest over time", libChanged ? "Not recommended: the libraries changed, so old and new screens would look inconsistent." : "Fine for colour and type changes."],
        ] as const).map(([k, title, body]) => (
          <label key={k} className={`choice-card${choice === k ? " on" : ""}`}>
            <input type="radio" name="upgrade" checked={choice === k} onChange={() => setChoice(k)} />
            <span className="stack" style={{ gap: 2 }}><b>{title}</b><span className={`small ${k === "gradual" && libChanged ? "honey-ink" : "muted"}`}>{body}</span></span>
          </label>
        ))}
      </fieldset>
      {canEdit && choice !== "stay" && (
        <div className="row" style={{ gap: 8 }}>
          <span className="grow tiny muted">The pre-filled upgrade PRD and its run are created by the platform backend, which isn't connected in the demo. This moves the pin only.</span>
          <button type="button" className="btn btn-primary" onClick={onUpgrade}>Move to v{d.current}</button>
        </div>
      )}
    </div>
  );
}

// ---------- Tech profiles ----------
export function TechProfilesPage() {
  const { api } = useSession();
  const q = useQuery({ queryKey: ["tech-profiles"], queryFn: api.listTechProfiles });
  if (q.isError) return <div className="page"><ErrorBox error={q.error} /></div>;
  return (
    <div className="page page-wide">
      <Head eyebrow="Company standards" title="Tech profiles">
        How products are built and run: cloud, languages, data, delivery and security. Optional: without one, agents read a product's repos, or follow the company's other products and propose options.
      </Head>
      {!q.data ? <Skeleton h={200} r={18} /> : q.data.length === 0 ? (
        <Empty icon={Cpu} title="No tech profiles yet">Agents still work: they read each product's repos or follow your other products.</Empty>
      ) : (
        <div className="ds-grid">
          {q.data.map((t) => {
            const v = t.versions.find((x) => x.version === t.current)!;
            return (
              <Link key={t.id} to={`/tech-profiles/${t.id}`} className="card ds-card">
                <h2 className="ds-name">{t.name}</h2>
                <p className="small muted" style={{ margin: 0 }}>{t.description}</p>
                <dl className="facts" style={{ borderTop: "none", paddingTop: 0 }}>{v.choices.slice(0, 4).map((c) => <Fragment key={c.area}><dt>{c.area}</dt><dd>{c.choice}</dd></Fragment>)}</dl>
                <div className="ds-card-foot tiny muted"><span>v{t.current} published {ago(v.published_at!)}</span><span className="grow" /><span>Used by {plural(t.used_by.length, "product")}</span></div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TechProfilePage() {
  const { id = "" } = useParams();
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["tech-profile", id], queryFn: () => api.getTechProfile(id) });
  const [rows, setRows] = useState<TechChoice[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [log, setLog] = useState("");
  const t = q.data;
  const draft = t?.versions.find((v) => v.state === "draft");
  const shown = t ? (draft ?? t.versions.find((v) => v.version === t.current)!) : undefined;
  useEffect(() => {
    if (shown && !dirty) setRows(structuredClone(shown.choices));
  }, [shown, dirty]);
  const saved = (x: TechProfile, msg: string) => (qc.setQueryData(["tech-profile", id], x), qc.invalidateQueries({ queryKey: ["tech-profiles"] }), setDirty(false), toast(msg));
  const save = useMutation({ mutationFn: (c: TechChoice[]) => api.saveTechProfileDraft(id, c), onSuccess: (x) => saved(x, "Draft saved") });
  const publish = useMutation({ mutationFn: () => api.publishTechProfile(id, log.split("\n").map((l) => l.trim()).filter(Boolean)), onSuccess: (x) => (setLog(""), saved(x, `v${x.current} published. Products stay on their version until they upgrade.`)), onError: (e) => toast(plainError(e)) });
  if (q.isError) return <div className="page"><ErrorBox error={q.error} /></div>;
  if (!t || !shown || !rows) return <Loading />;
  const canEdit = has("tech-lead");
  const set = (i: number, patch: Partial<TechChoice>) => (setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))), setDirty(true));
  return (
    <div className="page page-wide">
      <nav className="crumbs small" aria-label="Breadcrumb"><Link to="/tech-profiles">Tech profiles</Link> / <span>{t.name}</span></nav>
      <Head eyebrow={`Tech profile · owned by ${t.owner} · ${draft ? `draft v${draft.version}` : `v${t.current} published`}`} title={t.name}>{t.description}</Head>
      {!canEdit && <div className="notice" role="status">Read only: changing a tech profile needs the tech-lead role.</div>}
      <section>
        <SecTitle icon={Boxes}>Choices</SecTitle>
        <div className="card" style={{ overflow: "hidden" }}>
          <table className="tbl">
            <thead><tr><th>Area</th><th>Choice</th><th>Status</th><th>Why</th>{canEdit && <th aria-label="Remove" />}</tr></thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={i}>
                  <td><b>{canEdit ? <input className="input" value={c.area} aria-label="Area" onChange={(e) => set(i, { area: e.target.value })} /> : c.area}</b></td>
                  <td>{canEdit ? <input className="input" value={c.choice} aria-label={`${c.area} choice`} onChange={(e) => set(i, { choice: e.target.value })} /> : c.choice}</td>
                  <td>{canEdit ? (
                    <select className="input" value={c.status} aria-label={`${c.area} status`} onChange={(e) => set(i, { status: e.target.value as TechChoice["status"] })}>
                      <option value="proposed">Proposed</option><option value="guidance">Saved as guidance</option><option value="implemented">Implemented</option>
                    </select>
                  ) : <StatusTag status={c.status} />}</td>
                  <td className="small muted" style={{ minWidth: 260 }}>{canEdit ? <input className="input" value={c.reason} aria-label={`${c.area} reason`} onChange={(e) => set(i, { reason: e.target.value })} /> : c.reason}</td>
                  {canEdit && <td><button type="button" className="tb" aria-label={`Remove ${c.area}`} onClick={() => (setRows(rows.filter((_, j) => j !== i)), setDirty(true))}><X size={14} /></button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canEdit && (
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => (setRows([...rows, { area: "", choice: "", status: "proposed", reason: "" }]), setDirty(true))}><Plus size={14} aria-hidden /> Add a choice</button>
            <span className="grow" />
            {dirty && <button type="button" className="btn" onClick={() => setDirty(false)}>Undo changes</button>}
            {dirty && <button type="button" className="btn btn-primary" onClick={() => save.mutate(rows.filter((r) => r.area.trim() && r.choice.trim()))} disabled={save.isPending}>Save draft v{draft ? draft.version : t.current + 1}</button>}
          </div>
        )}
      </section>
      {draft && canEdit && !dirty && (
        <section className="card card-pad stack publish-card" style={{ marginTop: 24 }}>
          <SecTitle icon={Rocket}>Publish v{draft.version}</SecTitle>
          <textarea className="input" rows={3} value={log} onChange={(e) => setLog(e.target.value)} placeholder="What changed, one line each" aria-label="What changed" />
          <div className="row"><span className="grow tiny muted">Products stay on their version until someone upgrades them.</span><button type="button" className="btn btn-primary" disabled={!log.trim() || publish.isPending} onClick={() => publish.mutate()}>Publish v{draft.version}</button></div>
        </section>
      )}
      {t.decisions.length > 0 && (
        <section className="stack" style={{ marginTop: 28 }}>
          <SecTitle icon={Sparkles}>Decisions</SecTitle>
          {t.decisions.map((rec) => <OptionsDecision key={rec.id} rec={rec} canDecide={false} onChoose={() => {}} />)}
        </section>
      )}
      <section style={{ marginTop: 28 }}>
        <SecTitle icon={Package}>Products using it</SecTitle>
        <div className="row-wrap" style={{ gap: 8 }}>{t.used_by.map((u) => <Link key={u.product} to={`/products/${u.product}`} className="chip">{u.name} · v{u.version}</Link>)}</div>
      </section>
    </div>
  );
}

// ---------- Company goals ----------
export function CompanyPage() {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["company"], queryFn: api.getCompany });
  const [c, setC] = useState<CompanyContext | null>(null);
  const [dirty, setDirty] = useState(false);
  const [newItem, setNewItem] = useState({ constraint: "", team: "" });
  useEffect(() => {
    if (q.data && !dirty) setC(structuredClone(q.data));
  }, [q.data, dirty]);
  const save = useMutation({
    mutationFn: (body: CompanyContext) => api.updateCompany(body),
    onSuccess: (x) => (qc.setQueryData(["company"], x), setDirty(false), toast("Saved. Agents use these goals from their next recommendation.")),
    onError: (e) => toast(plainError(e)),
  });
  if (q.isError) return <div className="page"><ErrorBox error={q.error} /></div>;
  if (!c) return <Loading />;
  const canEdit = has("pm") || has("tech-lead");
  const edit = (patch: Partial<CompanyContext>) => (setC({ ...c, ...patch }), setDirty(true));
  const setGoal = (id: string, patch: Partial<Goal>) => edit({ goals: c.goals.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const move = (i: number, by: number) => {
    const g = [...c.goals];
    [g[i], g[i + by]] = [g[i + by], g[i]];
    edit({ goals: g });
  };
  const list = (key: "constraints" | "team", label: string, placeholder: string) => (
    <section className="card card-pad stack">
      <SecTitle icon={key === "constraints" ? Check : Boxes}>{label}</SecTitle>
      <ul className="rule-list own" style={{ paddingLeft: 0 }}>
        {c[key].map((x) => (
          <li key={x}><span className="grow">{x}</span>{canEdit && <button type="button" className="tb" aria-label={`Remove ${x}`} onClick={() => edit({ [key]: c[key].filter((y) => y !== x) })}><X size={14} /></button>}</li>
        ))}
      </ul>
      {canEdit && (
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); const v = newItem[key === "constraints" ? "constraint" : "team"].trim(); if (!v) return; edit({ [key]: [...c[key], v] }); setNewItem({ ...newItem, [key === "constraints" ? "constraint" : "team"]: "" }); }}>
          <input className="input" placeholder={placeholder} aria-label={`Add to ${label}`} value={newItem[key === "constraints" ? "constraint" : "team"]} onChange={(e) => setNewItem({ ...newItem, [key === "constraints" ? "constraint" : "team"]: e.target.value })} />
          <button type="submit" className="btn"><Plus size={14} aria-hidden /> Add</button>
        </form>
      )}
    </section>
  );
  return (
    <div className="page page-wide">
      <Head eyebrow="Company" title="Goals and context">
        Every agent reads this. Recommendations explain themselves against these goals, in this order, so when two goals pull in different directions the ranking decides. Engineering quality goals are principles: every run meets them, and they set the bar for each PRD's NFRs.
      </Head>
      {!canEdit && <div className="notice" role="status">Read only: changing company goals needs the PM or tech-lead role.</div>}
      <section className="card card-pad stack north-star" style={{ marginBottom: 22 }}>
        <SecTitle icon={Compass}>North star</SecTitle>
        <p className="small muted" style={{ margin: 0 }}>One sentence every product must serve. Agents check each new product and design system against it first.</p>
        {canEdit ? (
          <textarea className="input serif north-star-text" rows={2} value={c.north_star ?? ""} aria-label="North star" placeholder="e.g. Help our customers become emission-free." onChange={(e) => edit({ north_star: e.target.value })} />
        ) : (
          <p className="serif north-star-text" style={{ margin: 0 }}>{c.north_star || <span className="muted">Not set yet.</span>}</p>
        )}
      </section>
      <section className="card card-pad stack">
        <SecTitle icon={Target} aside={c.updated_at ? <span className="tiny muted">Updated by {c.updated_by} {ago(c.updated_at)}</span> : undefined}>Goals, most important first</SecTitle>
        <ol className="goal-list">
          {c.goals.map((g, i) => (
            <li key={g.id}>
              <span className="goal-rank">{i + 1}</span>
              <div className="stack grow" style={{ gap: 4 }}>
                {canEdit ? (
                  <>
                    <input className="input" value={g.title} aria-label={`Goal ${i + 1}`} onChange={(e) => setGoal(g.id, { title: e.target.value })} />
                    <input className="input small" value={g.why} aria-label={`Why goal ${i + 1} matters`} placeholder="Why it matters" onChange={(e) => setGoal(g.id, { why: e.target.value })} />
                    <div className="row goal-measure" style={{ gap: 6 }}>
                      <select className="input small" style={{ width: "auto" }} aria-label={`Goal ${i + 1} category`} value={g.category ?? ""} onChange={(e) => setGoal(g.id, { category: (e.target.value || undefined) as GoalCategory | undefined })}>
                        <option value="">No category</option>
                        {GOAL_CATEGORIES.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                      </select>
                      <input className="input small grow" value={g.measure ?? ""} aria-label={`How goal ${i + 1} is measured`} placeholder="Measured by, e.g. Weekly active merchants" onChange={(e) => setGoal(g.id, { measure: e.target.value })} />
                      <input className="input small" style={{ width: 150 }} value={g.target ?? ""} aria-label={`Goal ${i + 1} target`} placeholder="Target, e.g. 60%" onChange={(e) => setGoal(g.id, { target: e.target.value })} />
                    </div>
                  </>
                ) : (
                  <>
                    <b>{g.title}</b>
                    <span className="small muted">{g.why}</span>
                    {(g.category || g.measure) && (
                      <span className="tiny muted">
                        {g.category && <span className="pill t-stone" style={{ marginRight: 6 }}>{GOAL_CATEGORIES.find((k) => k.key === g.category)?.label}</span>}
                        {g.measure}{g.target && <> · target {g.target}</>}
                      </span>
                    )}
                  </>
                )}
              </div>
              {canEdit && (
                <div className="row" style={{ gap: 2 }}>
                  <button type="button" className="tb" aria-label={`Move ${g.title} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
                  <button type="button" className="tb" aria-label={`Move ${g.title} down`} disabled={i === c.goals.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
                  <button type="button" className="tb" aria-label={`Remove ${g.title}`} onClick={() => edit({ goals: c.goals.filter((x) => x.id !== g.id) })}><X size={15} /></button>
                </div>
              )}
            </li>
          ))}
        </ol>
        {canEdit && <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => edit({ goals: [...c.goals, { id: `g${Date.now()}`, title: "", why: "" }] })}><Plus size={14} aria-hidden /> Add a goal</button>}
      </section>
      <div className="two-col" style={{ marginTop: 22, alignItems: "start" }}>
        {list("constraints", "Constraints", "e.g. Data stays in the EU")}
        {list("team", "Team", "e.g. Two mobile developers (Swift)")}
      </div>
      <section className="card card-pad stack" style={{ marginTop: 22 }}>
        <label className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 500 }}>Scale</span>
          <input className="input" value={c.scale} disabled={!canEdit} onChange={(e) => edit({ scale: e.target.value })} />
        </label>
      </section>
      {dirty && (
        <div className="save-bar" role="region" aria-label="Unsaved changes">
          <span className="grow small"><b>Unsaved changes.</b> Agents keep using the saved goals until you save.</span>
          <button type="button" className="btn" onClick={() => setDirty(false)}>Undo changes</button>
          <button type="button" className="btn btn-primary" disabled={save.isPending || c.goals.some((g) => !g.title.trim())} onClick={() => save.mutate({ name: c.name, north_star: (c.north_star ?? "").trim(), goals: c.goals.filter((g) => g.title.trim()), constraints: c.constraints, team: c.team, scale: c.scale })}>Save goals</button>
        </div>
      )}
    </div>
  );
}
