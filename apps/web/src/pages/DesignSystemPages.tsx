// Design systems: a company's reusable branding, component libraries, components and rules, shared by its products.
// Products pin a published version, so publishing never changes a product until its owner upgrades.
import { PageChat } from "../components/Chat";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Blocks, BookOpen, Boxes, Check, CircleAlert, Copy, Info, Layers, ListChecks, Loader2, Lock, Map as MapIcon, MessageCircle, Palette, Plus, Rocket, RotateCcw, Shapes, Sparkles, Target, Trash2, Type, X } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Prototype } from "../api/outputs";
import { missingBrandItems, withoutStaleReasons } from "../standards/brandReasons";
import type { BrandReason, BrandTokens, ComponentStyles, DesignSystem, ProductBrief, SavedBrief, DesignSystemVersion, DomainPack, DSDomain, DSLibraryChoice, LibraryEntry, LibraryKind, NewDesignSystem } from "../api/standards";
import { ComponentPanel, type Pending } from "./ComponentPanel";
import { ProductBriefFields, ProductBriefView } from "../components/ProductBriefFields";
import { emptyBrief } from "../standards/productBrief";
import { ComponentListTab } from "./ComponentListTab";
import { MapsTab } from "./MapsTab";
import { customForGallery, enabledOptional, mapsForPreview, usesMaps } from "../standards/components";
import { AREA_LABEL } from "../standards/brief";
import { draftChangelog } from "../standards/changelog";
import { BY_ID, componentCss, withDefaults } from "../prototype/componentCatalog";
import { DomainTab, DomainPicker, resolveDomains, type ResolvedDomain } from "./DomainTab";
import { OptionsDecision, StatusLegend, StatusTag } from "../components/Standards";
import { Empty, ErrorBox, Skeleton } from "../components/ui";
import { SecTitle } from "../components/views/common";
import { ago, plural } from "../format";
import gallery from "../prototype/gallery/shadcn.gallery.js?raw";
import { brandTheme, COLOUR_SLOTS, contrast, DARK_SLOTS, FONTS, isFontData, isHex, isImageData, type DarkKey, type Theme } from "../prototype/theme";
import { useSession } from "../session";
import { useToast } from "../toast";

// The frame pulls in SQLite and the component foundation (~0.6 MB), so it loads only when a preview is shown.
const LazyFrame = lazy(() => import("../prototype/PrototypeFrame").then((m) => ({ default: m.PrototypeFrame })));
export function PrototypeFrame(props: React.ComponentProps<typeof LazyFrame>) {
  return (
    <Suspense fallback={<Skeleton h={props.height ?? 600} r={14} />}>
      <LazyFrame {...props} />
    </Suspense>
  );
}

export const KINDS: { kind: LibraryKind; label: string; hint: string; optional: boolean }[] = [
  { kind: "primary", label: "Primary foundation", hint: "Buttons, forms, dialogs, navigation: the everyday parts.", optional: false },
  { kind: "tables", label: "Advanced tables", hint: "Sorting, filtering and large datasets.", optional: true },
  { kind: "charts", label: "Charts", hint: "Graphs and visualisations.", optional: true },
  { kind: "editor", label: "Rich-text editor", hint: "Editing formatted text.", optional: true },
  { kind: "diagrams", label: "Workflow diagrams", hint: "Node-based flows.", optional: true },
  { kind: "maps", label: "Maps", hint: "Base maps, markers, routes and zones.", optional: true },
  { kind: "spatial", label: "Spatial data", hint: "Heatmaps, trajectories, hexagons and geofence maths on large data.", optional: true },
];
const STACK = "React"; // from the company's products (Nova Cloud Standard); used for compatibility checks

/** Error text for people: drop HTTP-style prefixes like "Bad request:". */
export const plainError = (e: unknown) => String((e as Error)?.message ?? e).replace(/^(Bad request|Conflict|Forbidden|Not found):\s*/i, "").replace(/^./, (c) => c.toUpperCase());

const libName = (cat: LibraryEntry[], id: string) =>
  id === "agent" ? "Agent decides" : id === "company" ? "Our own library" : id === "none" ? "Not needed" : id.startsWith("other:") ? id.slice(6) : (cat.find((c) => c.id === id)?.name ?? id);

/** Plain-words warnings for one library choice: compatibility, licence, styling and preview support. */
export function libraryWarnings(cat: LibraryEntry[], choice: DSLibraryChoice, all: DSLibraryChoice[]): string[] {
  const lib = cat.find((c) => c.id === choice.library);
  if (!lib) return choice.library.startsWith("other:") ? ["Not in the catalog: agents will check compatibility and licence before using it."] : [];
  const w: string[] = [];
  if (!lib.frameworks.includes(STACK) && !lib.frameworks.includes("Any")) w.push(`Doesn't support ${STACK}, which your products use.`);
  for (const n of lib.notes) if (/paid|commercial|licen[cs]e/i.test(n)) w.push(n);
  if (lib.kind === "headless" || (choice.kind === "primary" && lib.styling === "Headless"))
    w.push("Unstyled: the design system has to define how every component looks, which is more design work.");
  const primary = cat.find((c) => c.id === all.find((a) => a.kind === "primary")?.library);
  if (primary && lib.id !== primary.id && ["Tailwind", "CSS-in-JS"].includes(lib.styling) && ["Tailwind", "CSS-in-JS"].includes(primary.styling) && lib.styling !== primary.styling)
    w.push(`Two styling systems (${primary.styling} and ${lib.styling}): the brand has to be set in both to stay consistent.`);
  if (choice.kind === "primary" && lib.support === "guidance") w.push(`Prototypes show a branded stand-in; agents write real ${lib.name} code at the Build stage.`);
  return w;
}

/** The component library preview. Domain data is handed to the gallery as a constant it reads (see shadcn.gallery.js). */
export function galleryPrototype(
  brand: BrandTokens,
  name: string,
  domains: ResolvedDomain[] = [],
  styles?: ComponentStyles,
  editable = false,
  parts: { enabled?: string[]; custom?: ReturnType<typeof customForGallery>; maps?: ReturnType<typeof mapsForPreview> } = {},
): Prototype {
  const assets = { letters: brand.logo_text, logo_dark: isImageData(brand.logo_dark) ? brand.logo_dark : undefined, app_icon: isImageData(brand.app_icon) ? brand.app_icon : undefined, imagery: brand.imagery };
  const ds = { title: `${name} library`, brand: brand.logo_text, domains, editable, enabled: parts.enabled ?? [], custom: parts.custom ?? [], assets };
  return {
    map_sources: parts.maps,
    component_styles: styles,
    foundation: "shadcn",
    theme: brand,
    title: `${name} library`,
    brand: brand.logo_text,
    schema_sql: "",
    seed_sql: "",
    app_js: `const DS = ${JSON.stringify(ds)};\n${gallery}`,
    screens: [],
    try_this: [],
    principles: [],
  };
}

function PageHead({ eyebrow, title, children, actions }: { eyebrow: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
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

function BrandSwatch({ b }: { b: BrandTokens }) {
  const t = brandTheme(b).vars;
  return (
    <div className="ds-swatch" aria-hidden style={{ fontFamily: t["font-heading"] }}>
      <span className="ds-logo" style={{ background: t.primary, color: t["primary-foreground"], borderRadius: `calc(${t.radius} - 2px)` }}>{b.logo_text}</span>
      <span className="ds-chip" style={{ background: t.primary, borderRadius: t.radius }} />
      <span className="ds-chip" style={{ background: t.accent, borderRadius: t.radius }} />
      <span className="ds-chip" style={{ background: t.muted, borderRadius: t.radius }} />
      <span className="ds-aa">Aa</span>
    </div>
  );
}

// ---------- List ----------
export function DesignSystemsPage() {
  const { api, has } = useSession();
  const q = useQuery({ queryKey: ["design-systems"], queryFn: api.listDesignSystems, refetchInterval: (query) => (query.state.data?.some((d) => d.job?.state === "creating") ? 5000 : false) });
  const cat = useQuery({ queryKey: ["library-catalog"], queryFn: api.libraryCatalog });
  const [creating, setCreating] = useState(false);
  const canCreate = has("design-lead");
  const talks = useQuery({ queryKey: ["talks"], queryFn: api.listTalks, enabled: canCreate });
  const nav = useNavigate();
  return (
    <div className="page page-wide">
      <PageHead
        eyebrow="Company standards"
        title="Design systems"
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)} disabled={!canCreate} title={canCreate ? undefined : "Creating a design system needs the design-lead role."}>
            <Plus size={15} aria-hidden /> New design system
          </button>
        }
      >
        Branding, component libraries and design rules your products share. Optional: a product without one still gets good designs, because agents follow its existing style or propose one.
      </PageHead>
      {!!talks.data?.length && (
        <section className="card" style={{ padding: "14px 18px", marginBottom: 18 }} aria-label="Unfinished talks">
          <div className="small" style={{ marginBottom: 8 }}><MessageCircle size={14} aria-hidden /> <b>Unfinished talks with the agent.</b> Pick up where you left off.</div>
          <div className="row-wrap" style={{ gap: 8 }}>
            {talks.data.map((t) => (
              <button key={t.key} type="button" className="btn btn-sm" onClick={() => nav("/design-systems/new", { state: { name: t.name, description: t.description } })}>
                {t.name} <span className="tiny muted">· {ago(t.updated_at)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {q.isError ? (
        <ErrorBox error={q.error} />
      ) : !q.data ? (
        <div className="ds-grid"><Skeleton h={220} r={18} /><Skeleton h={220} r={18} /></div>
      ) : q.data.length === 0 ? (
        <Empty icon={Palette} title="No design systems yet">
          Create one so every product shares the same look. Agents can propose one from your company goals in about a minute.
        </Empty>
      ) : (
        <div className="ds-grid">
          {q.data.map((d) => {
            const live = d.versions.find((v) => v.version === d.current) ?? d.versions[0];
            const draft = d.versions.find((v) => v.state === "draft");
            return (
              <Link key={d.id} to={`/design-systems/${d.id}`} className="card ds-card">
                <BrandSwatch b={(draft ?? live).brand} />
                <div className="stack" style={{ gap: 4 }}>
                  <h2 className="ds-name">{d.name}</h2>
                  <p className="small muted" style={{ margin: 0 }}>{d.description}</p>
                </div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {live.libraries.filter((l) => l.library !== "none").map((l) => (
                    <span key={l.kind} className="chip">{libName(cat.data ?? [], l.library)}</span>
                  ))}
                </div>
                <div className="ds-card-foot tiny muted">
                  {d.job?.state === "creating" ? (
                    <span className="pill t-lav"><Loader2 className="spin" aria-hidden /> Agent creating…</span>
                  ) : d.job?.state === "failed" ? (
                    <span className="pill t-rose"><CircleAlert aria-hidden /> Agent couldn't finish</span>
                  ) : d.current ? <span>v{d.current} published {ago(live.published_at!)}</span> : <span className="pill t-lav"><Sparkles aria-hidden /> Not published yet</span>}
                  {draft && d.current > 0 && <span className="pill t-honey">Draft v{draft.version}</span>}
                  <span className="grow" />
                  <span>{d.used_by.length ? `Used by ${plural(d.used_by.length, "product")}` : "Not used yet"}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <div className="card card-pad" style={{ marginTop: 28 }}>
        <div className="eyebrow" style={{ marginBottom: 10 }}>What the labels mean</div>
        <StatusLegend />
      </div>
      {creating && <NewDesignSystem onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewDesignSystem({ onClose }: { onClose: () => void }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState<NewDesignSystem>({ name: "", description: "", start: "agent", guidelines: "", preferences: { library: "agent", feel: "" }, domains: ["agent"], product_brief: emptyBrief() });
  const packs = useQuery({ queryKey: ["domain-packs"], queryFn: api.domainPacks });
  const systems = useQuery({ queryKey: ["design-systems"], queryFn: api.listDesignSystems });
  const copyable = (systems.data ?? []).filter((d) => d.current > 0);
  const [err, setErr] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => api.createDesignSystem({ ...f, product_brief: f.start === "copy" ? undefined : f.product_brief }),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["design-systems"] });
      toast(f.start === "agent" ? "The agent proposed a draft. Review each part before publishing." : "Draft created");
      nav(`/design-systems/${d.id}`);
    },
    onError: (e: Error) => setErr(plainError(e)),
  });
  const starts: { id: NewDesignSystem["start"]; title: string; body: string; icon: typeof Sparkles }[] = [
    { id: "agent", title: "Let an agent propose it", body: "Works from your design system brief, then proposes branding and libraries with reasons. You review every part.", icon: Sparkles },
    { id: "import", title: "Bring your own guidelines", body: "Paste brand guidelines, colours, fonts or a link. The agent turns them into a draft you check.", icon: BookOpen },
    { id: "manual", title: "Start from the defaults", body: "The platform's accessible defaults, ready to adjust by hand.", icon: Palette },
    ...(copyable.length ? [{ id: "copy" as const, title: "Start from a copy", body: "Copies another design system's latest version: brand, components, maps and rules. Change what's different, like a darker look for operations.", icon: Copy }] : []),
  ];
  return (
    <div className="drawer-wrap" role="presentation" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-ds-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!f.name.trim()) return setErr("Give the design system a name, like the product family it's for.");
          if (f.start === "copy" && !f.from) return setErr("Pick the design system to copy.");
          if (f.start === "agent" && !f.description.trim()) return setErr("Tell the agent what it's for, in a sentence.");
          setErr(null);
          // The agent talks it through first: what it understood, its questions, then suggestions per area.
          if (f.start === "agent") return nav("/design-systems/new", { state: { name: f.name.trim(), description: f.description.trim(), product_brief: f.product_brief } });
          create.mutate();
        }}
      >
        <div className="row" style={{ alignItems: "flex-start" }}>
          <h2 id="new-ds-title" className="serif grow" style={{ margin: 0, fontSize: 28, fontWeight: 400 }}>New design system</h2>
          <button type="button" className="tb" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <label className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 500 }}>Name</span>
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="CareCircle" autoFocus aria-invalid={!!err && !f.name.trim()} />
        </label>
        <label className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 500 }}>What it's for {f.start !== "agent" && <span className="muted">(optional)</span>}</span>
          <input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Medicine reminders a family caregiver can follow" aria-invalid={!!err && f.start === "agent" && !f.description.trim()} />
        </label>
        {f.start !== "copy" && f.start !== "manual" && <ProductBriefFields name={f.name} description={f.description} value={f.product_brief ?? emptyBrief()} onChange={(product_brief) => setF({ ...f, product_brief })} />}
        <fieldset className="stack" style={{ gap: 8, border: "none", padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 500, marginBottom: 6 }}>How to start</legend>
          {starts.map((s) => (
            <label key={s.id} className={`choice-card${f.start === s.id ? " on" : ""}`}>
              <input type="radio" name="start" value={s.id} checked={f.start === s.id} onChange={() => setF({ ...f, start: s.id, from: s.id === "copy" ? (f.from ?? copyable[0]?.id) : undefined })} />
              <s.icon size={18} aria-hidden />
              <span className="stack" style={{ gap: 2 }}>
                <b>{s.title}{s.id === "agent" && <span className="pill t-grad" style={{ marginLeft: 8 }}>Recommended</span>}</b>
                <span className="small muted">{s.body}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {f.start === "copy" && (
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>Copy</span>
            <select className="input" value={f.from ?? ""} onChange={(e) => setF({ ...f, from: e.target.value })}>
              {copyable.map((d) => <option key={d.id} value={d.id}>{d.name} v{d.current}</option>)}
            </select>
            <span className="tiny muted">The copy is a new draft with its own versions. Changes to the original don't reach it.</span>
          </label>
        )}
        {f.start !== "agent" && f.start !== "copy" && <DomainPicker packs={packs.data ?? []} value={f.domains ?? []} agent={f.start !== "manual"} onChange={(domains) => setF({ ...f, domains })} />}
        {f.start === "agent" && (
          <div className="notice" role="note" style={{ margin: 0 }}>
            <MessageCircle size={15} aria-hidden />
            <span>Next, the agent tells you what it understood, says what it still needs to know, and asks a few designer questions. Then it suggests each part with reasons, and you pick or type your own before anything is created.</span>
          </div>
        )}
        {f.start === "import" && (
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>Your guidelines</span>
            <textarea className="input" rows={6} value={f.guidelines} onChange={(e) => setF({ ...f, guidelines: e.target.value })} placeholder={"Primary colour #1f7a5c, headings in Avenir, rounded corners.\nWe say 'customer', never 'user'."} />
            <span className="tiny muted">Colours, fonts, tone of voice, words to use. Uploading files and reading a website come with the backend.</span>
          </label>
        )}
        {err && <p className="small rose-ink" role="alert" style={{ margin: 0 }}><CircleAlert size={14} aria-hidden style={{ verticalAlign: -2 }} /> {err}</p>}
        <div className="row" style={{ marginTop: "auto", gap: 8 }}>
          <span className="grow tiny muted">{f.start === "manual" ? "You can change everything before publishing." : f.start === "agent" ? "Nothing is created yet." : "Runs on your configured models. Can take a few minutes."}</span>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={create.isPending}>
            {create.isPending ? (f.start === "import" ? "The agent is reading…" : "Creating…") : f.start === "agent" ? "Next: talk it through" : "Create draft"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------- Detail ----------
type Tab = "brief" | "brand" | "libraries" | "domain" | "components" | "list" | "maps" | "rules" | "versions";
export type Work = Pick<DesignSystemVersion, "brand" | "voice" | "libraries" | "rules" | "components" | "domains" | "styles"> & { maps: NonNullable<DesignSystemVersion["maps"]> };
const pick = (v: DesignSystemVersion): Work =>
  structuredClone({ brand: v.brand, voice: v.voice, libraries: v.libraries, rules: v.rules, components: v.components, domains: v.domains ?? [], styles: withDefaults(v.styles), maps: mapsForPreview(v.maps) });

/** The agent creating a design system on the server: progress while it works, why it failed and Retry if it didn't. */
function JobBanner({ job, canRetry, retrying, onRetry, retryError }: { job: NonNullable<DesignSystem["job"]>; canRetry: boolean; retrying: boolean; onRetry: () => void; retryError: unknown }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (job.state !== "creating") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [job.state]);
  if (job.state === "creating") {
    const secs = Math.max(0, Math.round((now - Date.parse(job.started_at)) / 1000));
    return (
      <div className="notice" role="status" aria-live="polite">
        <Loader2 size={15} className="spin" aria-hidden />
        <span className="grow"><b>The agent is creating this design system</b> from your brief ({secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)} min ${secs % 60}s`} so far, usually 1 to 5 minutes). It runs on the server: you can close this page and come back. Until it finishes you see the platform defaults, and nothing can be changed.</span>
      </div>
    );
  }
  return (
    <div className="notice" role="alert" style={{ borderColor: "var(--rose)" }}>
      <CircleAlert size={15} className="rose-ink" aria-hidden />
      <span className="grow">
        <b>The agent couldn't finish.</b> {job.error} Your brief is kept. Retry runs it again; or change the defaults below by hand and publish.
        {retryError ? <span className="rose-ink"> {plainError(retryError)}</span> : null}
      </span>
      {canRetry && (
        <button type="button" className="btn btn-sm btn-primary" onClick={onRetry} disabled={retrying}>
          <RotateCcw size={14} aria-hidden /> {retrying ? "Starting…" : "Retry"}
        </button>
      )}
    </div>
  );
}

export function DesignSystemPage() {
  const { id = "" } = useParams();
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  // While the agent creates it on the server, check every few seconds until it's done.
  const q = useQuery({ queryKey: ["design-system", id], queryFn: () => api.getDesignSystem(id), refetchInterval: (query) => (query.state.data?.job?.state === "creating" ? 4000 : false) });
  const cat = useQuery({ queryKey: ["library-catalog"], queryFn: api.libraryCatalog });
  const packsQ = useQuery({ queryKey: ["domain-packs"], queryFn: api.domainPacks });
  const allQ = useQuery({ queryKey: ["design-systems"], queryFn: api.listDesignSystems });
  const systemsName = (sid: string) => allQ.data?.find((x) => x.id === sid)?.name ?? sid;
  const [tabSel, setTab] = useState<Tab | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [dirty, setDirty] = useState(false);
  const d = q.data;
  const draft = d?.versions.find((v) => v.state === "draft");
  const shown = d ? (d.versions.find((v) => v.version === viewing) ?? draft ?? d.versions.find((v) => v.version === d.current)!) : undefined;
  const creatingNow = d?.job?.state === "creating";
  const editable = !!d && !!shown && !creatingNow && has("design-lead") && (shown.state === "draft" || shown.version === d.current);
  const wasCreating = useRef(false);
  useEffect(() => {
    if (wasCreating.current && d && !d.job) {
      toast("The agent finished. Every part is marked Proposed until you accept it.");
      qc.invalidateQueries({ queryKey: ["design-systems"] });
    }
    wasCreating.current = creatingNow;
  }, [d, creatingNow]); // eslint-disable-line react-hooks/exhaustive-deps -- tell people once, when it finishes
  const retry = useMutation({ mutationFn: () => api.retryDesignSystem(id), onSuccess: (x) => (qc.setQueryData(["design-system", id], x), toast("Trying again. You can leave this page.")) });

  useEffect(() => {
    if (shown && !dirty) setWork(pick(shown));
  }, [shown, dirty]);

  const onSaved = (x: DesignSystem) => {
    qc.setQueryData(["design-system", id], x);
    qc.invalidateQueries({ queryKey: ["design-systems"] });
    setDirty(false);
    setViewing(null);
  };
  const save = useMutation({ mutationFn: (w: Work) => api.saveDesignSystemDraft(id, w), onSuccess: (x) => (onSaved(x), toast("Draft saved")) });
  const discard = useMutation({ mutationFn: () => api.discardDesignSystemDraft(id), onSuccess: (x) => (onSaved(x), toast("Draft discarded")) });
  const decide = useMutation({ mutationFn: ({ dec, opt }: { dec: string; opt: string }) => api.decideDesignSystem(id, dec, opt), onSuccess: (x) => (onSaved(x), toast("Decision saved to the draft")) });

  if (q.isError) return <div className="page"><ErrorBox error={q.error} /></div>;
  if (!d || !shown || !work) return <div className="page page-wide"><Skeleton h={120} r={16} /><div style={{ height: 16 }} /><Skeleton h={480} r={18} /></div>;

  const change = (patch: Partial<Work>) => {
    setWork({ ...work, ...patch });
    setDirty(true);
  };
  const nextVersion = draft ? draft.version : d.current + 1;
  const catalog = cat.data ?? [];
  const packs: DomainPack[] = packsQ.data ?? [];
  const domains = resolveDomains(packs, work.domains);
  const tabs: [Tab, string, typeof Palette][] = [
    ["brand", "Brand", Palette],
    ["libraries", "Libraries", Layers],
    ["domain", "Domain", Blocks],
    ["list", "Choose components", ListChecks],
    ["components", "Style components", Shapes],
    ...(usesMaps(work.components) ? ([["maps", "Maps", MapIcon]] as [Tab, string, typeof Palette][]) : []),
    ["rules", "Rules and words", Type],
    ["versions", "Versions and usage", Rocket],
  ];
  if (d.brief) tabs.unshift(["brief", "Agent's brief", MessageCircle]);
  const openDecisions = d.decisions.filter((x) => x.status === "proposed").length;
  // A tab that went away (Maps, after the last map component is removed) falls back to the component choice.
  const tab: Tab = tabSel && tabs.some(([k]) => k === tabSel) ? tabSel : tabSel ? "list" : d.brief ? "brief" : "brand";

  return (
    <div className="page page-wide">
      <nav className="crumbs small" aria-label="Breadcrumb"><Link to="/design-systems">Design systems</Link> / <span>{d.name}</span></nav>
      <PageHead
        eyebrow={
          <span className="row" style={{ gap: 8 }}>
            Design system · owned by {d.owner}
            {d.source === "agent" && <span className="pill t-lav"><Sparkles aria-hidden /> Started by an agent</span>}
            {d.source === "imported" && <span className="pill t-stone"><BookOpen aria-hidden /> Imported</span>}
            {d.source.startsWith("copy:") && <span className="pill t-stone"><Copy aria-hidden /> Copied from {systemsName(d.source.slice(5))}</span>}
          </span>
        }
        title={d.name}
        actions={
          <>
            <select className="input" style={{ width: "auto" }} aria-label="Version" value={shown.version} onChange={(e) => (setViewing(Number(e.target.value)), setDirty(false))}>
              {[...d.versions].reverse().map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version} · {v.state === "draft" ? "draft" : v.version === d.current ? "published, latest" : "published"}
                </option>
              ))}
            </select>
            {has("design-lead") && draft && !creatingNow && (
              <button type="button" className="btn btn-primary" onClick={() => setTab("versions")}>
                <Rocket size={15} aria-hidden /> Publish v{draft.version}
              </button>
            )}
          </>
        }
      >
        {d.description}
      </PageHead>

      {d.job && <JobBanner job={d.job} canRetry={has("design-lead")} retrying={retry.isPending} onRetry={() => retry.mutate()} retryError={retry.error} />}
      {shown.state === "published" && shown.version !== d.current && (
        <div className="notice" role="status"><Lock size={15} aria-hidden /> You're looking at v{shown.version}, an older version. Products pinned to it keep using it until their owner upgrades. It can't be edited.</div>
      )}
      {!has("design-lead") && <div className="notice" role="status"><Lock size={15} aria-hidden /> Read only: changing a design system needs the design-lead role.</div>}

      <div role="tablist" className="tabs" aria-label="Design system parts" style={{ margin: "8px 0 22px" }}>
        {tabs.map(([k, label, Icon]) => (
          <button key={k} role="tab" type="button" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            <Icon size={15} aria-hidden /> {label}
            {k === "libraries" && openDecisions > 0 && <span className="badge warn">{openDecisions} to decide</span>}
            {k === "domain" && work.domains.length > 0 && <span className="badge">{work.domains.length}</span>}
            {k === "list" && <span className="badge">{work.components.length}</span>}
          </button>
        ))}
      </div>

      {tab === "brief" && d.brief && <BriefTab brief={d.brief} product={d.product_brief} onOpen={setTab} />}
      {tab === "brand" && <BrandTab work={work} name={d.name} domains={domains} editable={editable} onChange={change} />}
      {tab === "libraries" && (
        <LibrariesTab work={work} catalog={catalog} editable={editable} onChange={change}>
          {d.decisions.map((rec) => (
            <OptionsDecision key={rec.id} rec={rec} canDecide={editable} busy={decide.isPending || dirty} onChoose={(opt) => decide.mutate({ dec: rec.id, opt })} />
          ))}
        </LibrariesTab>
      )}
      {tab === "domain" && <DomainTab packs={packs} value={work.domains} editable={editable} onChange={(next: DSDomain[]) => change({ domains: next })} onPreview={() => setTab("components")} />}
      {tab === "components" && <ComponentsTab dsId={d.id} work={work} name={d.name} catalog={catalog} domains={domains} packs={packs} editable={editable} onChange={change} onOpenBrand={() => setTab("brand")} onOpenList={() => setTab("list")} />}
      {tab === "list" && <ComponentListTab dsId={d.id} work={work} requests={d.requests ?? []} editable={editable} onChange={change} onOpenComponents={() => setTab("components")} />}
      {tab === "maps" && <MapsTab work={work} editable={editable} onChange={change} onPreview={() => setTab("components")} />}
      {tab === "rules" && <RulesTab work={work} editable={editable} onChange={change} />}
      {tab === "versions" && <VersionsTab d={d} catalog={catalog} onPublished={onSaved} canPublish={has("design-lead") && !dirty} />}

      <div style={{ marginTop: 28 }}>
        <PageChat
          thread={`design-system.${d.id}`}
          title={`Chat about ${d.name}`}
          intro="Ask why the design system is the way it is, or what a change would affect. To change one component, open it under Components and use its Ask: you see the new settings next to the old before anything is saved."
          placeholder={`Ask about ${d.name}…`}
          canChange={has("design-lead")}
        />
      </div>

      {editable && (dirty || (draft && shown.state === "draft")) && tab !== "versions" && (
        <div className="save-bar" role="region" aria-label="Unsaved changes">
          <span className="grow small">
            {dirty ? <><b>Unsaved changes.</b> Saving puts them in draft v{nextVersion}; products don't change until you publish and their owners upgrade.</> : <>Draft v{draft!.version} has unpublished changes.</>}
          </span>
          {dirty ? (
            <>
              <button type="button" className="btn" onClick={() => (setDirty(false), setWork(pick(shown)))}>Undo changes</button>
              <button type="button" className="btn btn-primary" onClick={() => save.mutate(work)} disabled={save.isPending}>{save.isPending ? "Saving…" : `Save draft v${nextVersion}`}</button>
            </>
          ) : (
            d.current > 0 && <button type="button" className="btn btn-ghost" onClick={() => discard.mutate()} disabled={discard.isPending}><Trash2 size={14} aria-hidden /> Discard draft</button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Brand ----------
function Seg<T extends string>({ label, value, options, onChange, disabled, note }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean; note?: ReactNode }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <span className="small" style={{ fontWeight: 500 }} id={`seg-${label}`}>{label}</span>
      <div className="seg" role="group" aria-labelledby={`seg-${label}`}>
        {options.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} disabled={disabled}>{l}</button>
        ))}
      </div>
      {note}
    </div>
  );
}

function useDebounced<T>(v: T, ms: number) {
  const [out, setOut] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setOut(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return out;
}

function BrandTab({ work, name, domains, editable, onChange }: { work: Work; name: string; domains: ResolvedDomain[]; editable: boolean; onChange: (p: Partial<Work>) => void }) {
  const b = work.brand;
  const [hex, setHex] = useState(b.primary);
  useEffect(() => setHex(b.primary), [b.primary]);
  const set = (p: Partial<BrandTokens>) => onChange({ brand: withoutStaleReasons(b, p) });
  const theme = brandTheme(b);
  const why = (k: BrandReason) => <AgentWhy text={b.why?.[k]} />;
  const [target, level] = b.contrast === "AAA" ? [7, "AAA"] : [4.5, "AA"];
  const preview = useDebounced(b, 400);
  const domainKey = JSON.stringify(domains);
  const [mode, setMode] = useState<"light" | "dark">("light");
  const parts = useMemo(() => ({ enabled: enabledOptional(work.components), custom: customForGallery(work.components), maps: mapsForPreview(work.maps) }), [work.components, work.maps]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- domainKey stands in for domains
  const built = useMemo(() => galleryPrototype(preview, name, domains, work.styles, false, parts), [preview, name, domainKey, work.styles, parts]);
  const proto = useMemo(() => (mode === "dark" ? { ...built, theme_mode: "dark" as const } : built), [built, mode]);
  const onBrand = contrast(theme.vars.primary, theme.vars["primary-foreground"]);
  const asText = contrast(theme.vars.link, "#ffffff");
  return (
    <div className="brand-split">
      <form className="card card-pad stack brand-form" onSubmit={(e) => e.preventDefault()} aria-label="Brand">
        <ForYouToAdd b={b} />
        <div className="stack" style={{ gap: 6 }}>
          <label className="small" style={{ fontWeight: 500 }} htmlFor="brand-hex">Brand colour</label>
          <div className="row" style={{ gap: 8 }}>
            <input type="color" aria-label="Pick the brand colour" value={isHex(b.primary) ? b.primary : "#4f46e5"} onChange={(e) => set({ primary: e.target.value })} disabled={!editable} className="color-pick" />
            <input
              id="brand-hex"
              className="input mono"
              value={hex}
              onChange={(e) => {
                setHex(e.target.value);
                if (isHex(e.target.value)) set({ primary: e.target.value.toLowerCase() });
              }}
              aria-invalid={!isHex(hex)}
              aria-describedby="brand-hex-hint"
              disabled={!editable}
            />
          </div>
          <span id="brand-hex-hint" className={`tiny ${isHex(hex) ? "muted" : "rose-ink"}`}>{isHex(hex) ? "Used for the main action, links and focus. Status colours stay separate." : "Enter a colour like #1f7a5c."}</span>
          {why("primary")}
        </div>
        <ul className="aa-list" aria-label="Accessibility checks">
          <li>
            <span className={`fit ${onBrand >= target ? "fit-good" : "fit-poor"}`} aria-hidden>{onBrand >= target ? <Check /> : <X />}</span>
            <span>Button text on brand colour: <b>{onBrand.toFixed(1)}:1</b> {onBrand >= target ? `(meets ${level})` : `(below ${level} ${target}:1)`}</span>
          </li>
          <li>
            <span className="fit fit-good" aria-hidden><Check /></span>
            <span>
              Brand-coloured text on white: <b>{asText.toFixed(1)}:1</b>
              {theme.vars.link !== theme.vars.primary && <> (uses a deeper shade, <span className="mono">{theme.vars.link}</span>)</>}
            </span>
          </li>
        </ul>
        {theme.notes.map((n) => <p key={n} className="tiny honey-ink" style={{ margin: 0 }}>{n}</p>)}
        <Seg label="Neutral greys" value={b.neutral} options={[["slate", "Cool"], ["zinc", "Neutral"], ["stone", "Warm"]]} onChange={(neutral) => set({ neutral })} disabled={!editable} note={why("neutral")} />
        <ColoursSection b={b} theme={theme} mode={mode} editable={editable} onMode={setMode} onChange={set} />
        <BrandGroup title="Type">
          <div className="two-select">
            {(["font_heading", "font_body"] as const).map((k) => (
              <label key={k} className="stack" style={{ gap: 6 }}>
                <span className="small" style={{ fontWeight: 500 }}>{k === "font_heading" ? "Headings" : "Body text"}</span>
                <select className="input" value={b[k]} onChange={(e) => set({ [k]: e.target.value })} disabled={!editable}>
                  {Object.entries(FONTS).map(([v, f]) => <option key={v} value={v}>{f.label}</option>)}
                </select>
              </label>
            ))}
          </div>
          {why("fonts")}
          <FontFiles b={b} editable={editable} onChange={(fonts) => set({ fonts })} />
          <Seg label="Text size" value={b.text_size ?? "regular"} options={[["small", "Small"], ["regular", "Regular"], ["large", "Large"]]} onChange={(text_size) => set({ text_size })} disabled={!editable} note={why("text_size")} />
        </BrandGroup>
        <BrandGroup title="Shape">
          <Seg label="Corners" value={b.radius} options={[["square", "Square"], ["soft", "Soft"], ["round", "Round"]]} onChange={(radius) => set({ radius })} disabled={!editable} note={why("radius")} />
          <Seg label="Borders" value={b.border ?? "hairline"} options={[["hairline", "Hairline"], ["regular", "Regular"]]} onChange={(border) => set({ border })} disabled={!editable} note={why("border")} />
          <Seg label="Shadows" value={b.shadow ?? "subtle"} options={[["flat", "Flat"], ["subtle", "Subtle"], ["raised", "Raised"]]} onChange={(shadow) => set({ shadow })} disabled={!editable} note={why("shadow")} />
          <Seg label="Density" value={b.density} options={[["compact", "Compact"], ["comfortable", "Comfortable"], ["spacious", "Spacious"]]} onChange={(density) => set({ density })} disabled={!editable} note={why("density")} />
        </BrandGroup>
        <BrandGroup title="Icons and motion">
          <Seg label="Icon style" value={b.icons?.style ?? "outline"} options={[["outline", "Outline"], ["filled", "Soft fill"]]} onChange={(style) => set({ icons: { ...b.icons, style } })} disabled={!editable} />
          <Seg label="Icon lines" value={b.icons?.weight ?? "regular"} options={[["thin", "Thin"], ["regular", "Regular"], ["bold", "Bold"]]} onChange={(weight) => set({ icons: { ...b.icons, weight } })} disabled={!editable} note={why("icons")} />
          <Seg label="Motion" value={b.motion ?? "subtle"} options={[["none", "None"], ["subtle", "Subtle"], ["lively", "Lively"]]} onChange={(motion) => set({ motion })} disabled={!editable} note={why("motion")} />
          <span className="tiny muted">Motion always stops when someone's device asks to reduce motion.</span>
        </BrandGroup>
        <BrandGroup title="Accessibility">
          <Seg label="Contrast target" value={b.contrast ?? "AA"} options={[["AA", "AA (4.5:1)"], ["AAA", "AAA (7:1)"]]} onChange={(contrast) => set({ contrast })} disabled={!editable} note={why("contrast")} />
          <span className="tiny muted">The colour checks above aim for this. AAA suits older readers and low vision.</span>
          <Seg label="Tap size" value={b.tap ?? "standard"} options={[["standard", "Standard (44 px)"], ["large", "Large (48 px)"]]} onChange={(tap) => set({ tap })} disabled={!editable} note={why("tap")} />
          <Seg label="Focus ring" value={b.focus?.colour ?? "brand"} options={[["brand", "Brand colour"], ["high", "High contrast"]]} onChange={(colour) => set({ focus: { ...b.focus, colour } })} disabled={!editable} />
          <Seg label="Focus width" value={b.focus?.width ?? "thin"} options={[["thin", "Thin"], ["thick", "Thick"]]} onChange={(width) => set({ focus: { ...b.focus, width } })} disabled={!editable} note={why("focus")} />
        </BrandGroup>
        <BrandGroup title="Logo">
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>Letters</span>
            <input className="input" value={b.logo_text} maxLength={3} onChange={(e) => set({ logo_text: e.target.value })} disabled={!editable} aria-describedby="logo-hint" />
            <span id="logo-hint" className="tiny muted">Up to 3 letters, used wherever there's no logo file.</span>
          </label>
          <div className="asset-grid">
            <AssetUpload label="Logo" hint="PNG, SVG or WebP" kind="image" value={b.logo_data} editable={editable} onChange={(logo_data) => set({ logo_data })} />
            <AssetUpload label="Logo on dark" hint="For dark mode" kind="image" value={b.logo_dark} editable={editable} dark onChange={(logo_dark) => set({ logo_dark })} />
            <AssetUpload label="App icon" hint="Square, for phones and tabs" kind="image" value={b.app_icon} editable={editable} onChange={(app_icon) => set({ app_icon })} />
          </div>
        </BrandGroup>
        <BrandGroup title="Imagery">
          <Seg label="Pictures" value={(b.imagery?.kind ?? "") as "photos"} options={[["photos", "Photos"], ["illustrations", "Illustrations"], ["none", "None"]]} onChange={(kind) => set({ imagery: { ...b.imagery, kind } })} disabled={!editable} note={why("imagery")} />
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>Style notes</span>
            <input className="input" value={b.imagery?.note ?? ""} maxLength={300} placeholder="Real women, warm light, no stock smiles" onChange={(e) => set({ imagery: { ...b.imagery, note: e.target.value } })} disabled={!editable} />
            <span className="tiny muted">Agents follow this when screens need pictures; the preview shows placeholders in this style.</span>
          </label>
        </BrandGroup>
      </form>
      <div className="stack" style={{ gap: 10, minWidth: 0 }}>
        <div className="row small muted" style={{ gap: 8 }}><Sparkles size={14} aria-hidden /> Live: every component in the library, in this brand{mode === "dark" ? ", in dark mode" : ""}. It updates as you change things.</div>
        <PrototypeFrame p={proto} storageKey={`gallery:${name}`} noData height={720} />
      </div>
    </div>
  );
}

function AgentWhy({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <span className="agent-why tiny">
      <Sparkles size={12} aria-hidden /> <span><b>Agent:</b> {text}</span>
    </span>
  );
}

function ForYouToAdd({ b }: { b: BrandTokens }) {
  const items = missingBrandItems(b);
  if (!items.length) return null;
  return (
    <div className="for-you" role="note" aria-label="For you to add">
      <b className="small">For you to add</b>
      <span className="tiny muted">The agent chose everything else{b.why ? " and says why under each setting" : ""}. These need files or words only you have:</span>
      <ul className="tiny">{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

function BrandGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="stack brand-group" style={{ gap: 12 }} aria-label={title}>
      <h3 className="brand-group-title">{title}</h3>
      {children}
    </section>
  );
}

const MAX_IMAGE = 300_000;
const MAX_FONT = 400_000;
const readData = (f: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });

/** One brand file: a logo, dark logo or app icon. Stored with the design system as a data URL. */
function AssetUpload({ label, hint, value, editable, dark, onChange }: { label: string; hint: string; kind: "image"; value?: string; editable: boolean; dark?: boolean; onChange: (v: string | undefined) => void }) {
  const [error, setError] = useState("");
  const id = `asset-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="asset">
      <div className={`asset-preview${dark ? " asset-dark" : ""}`}>{isImageData(value) ? <img src={value} alt={label} /> : <span className="tiny muted">None</span>}</div>
      <b className="small">{label}</b>
      <span className="tiny muted">{hint}</span>
      {editable && (
        <div className="row" style={{ gap: 6 }}>
          <label className="btn btn-sm" htmlFor={id}>{value ? "Replace" : "Upload"}</label>
          <input id={id} type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" className="visually-hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > MAX_IMAGE) return setError("Keep it under 300 KB.");
              const data = await readData(f);
              if (!isImageData(data)) return setError("Use a PNG, SVG, WebP or JPEG.");
              setError("");
              onChange(data);
            }} />
          {value && <button type="button" className="link-btn tiny" onClick={() => onChange(undefined)}>Remove</button>}
        </div>
      )}
      {error && <span className="tiny rose-ink" role="alert">{error}</span>}
    </div>
  );
}

/** The company's own font files. Uploading needs a tick that the company may embed them in apps. */
function FontFiles({ b, editable, onChange }: { b: BrandTokens; editable: boolean; onChange: (f: BrandTokens["fonts"]) => void }) {
  const fonts = b.fonts ?? {};
  const [error, setError] = useState("");
  const write = (next: BrandTokens["fonts"]) => onChange(next && (next.heading || next.body || next.licensed) ? next : undefined);
  const pick = (k: "heading" | "body") => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > MAX_FONT) return setError("Keep each font file under 400 KB (woff2 is smallest).");
    let data = await readData(f);
    // Browsers often report fonts as application/octet-stream; name the type from the file extension.
    const ext = f.name.toLowerCase().split(".").pop();
    if (ext === "woff2" || ext === "woff") data = data.replace(/^data:[^;]*;/, `data:font/${ext};`);
    if (!isFontData(data)) return setError("Use a .woff2 or .woff font file.");
    setError("");
    write({ ...fonts, [k]: { name: f.name, data } });
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="small" style={{ fontWeight: 500 }}>Your own font files <span className="muted" style={{ fontWeight: 400 }}>· optional</span></span>
      <label className="check tiny">
        <input type="checkbox" checked={!!fonts.licensed} disabled={!editable} onChange={(e) => write({ ...fonts, licensed: e.target.checked })} />
        We have the rights to embed these fonts in our apps
      </label>
      {(["heading", "body"] as const).map((k) => {
        const f = fonts[k];
        const id = `font-${k}`;
        return (
          <div key={k} className="row-wrap" style={{ gap: 8 }}>
            <span className="tiny" style={{ minWidth: 70 }}>{k === "heading" ? "Headings" : "Body text"}</span>
            {f ? <span className="tiny mono">{f.name}</span> : <span className="tiny muted">Built-in style</span>}
            {editable && (
              <>
                <label className={`btn btn-sm${fonts.licensed ? "" : " is-disabled"}`} htmlFor={id} aria-disabled={!fonts.licensed} title={fonts.licensed ? undefined : "Tick the rights box first."}>{f ? "Replace" : "Upload"}</label>
                <input id={id} type="file" accept=".woff2,.woff,font/woff2,font/woff" className="visually-hidden" disabled={!fonts.licensed} onChange={pick(k)} />
                {f && <button type="button" className="link-btn tiny" onClick={() => write({ ...fonts, [k]: undefined })}>Remove</button>}
              </>
            )}
          </div>
        );
      })}
      {error && <span className="tiny rose-ink" role="alert">{error}</span>}
    </div>
  );
}

/** Every colour can be changed, in light and dark mode. Checks say what may go wrong; they never block. */
function ColoursSection({ b, theme, mode, editable, onMode, onChange }: { b: BrandTokens; theme: Theme; mode: "light" | "dark"; editable: boolean; onMode: (m: "light" | "dark") => void; onChange: (p: Partial<BrandTokens>) => void }) {
  const dark = mode === "dark";
  const own: Partial<Record<DarkKey, string>> = (dark ? b.dark : b.colours) ?? {};
  const slots = dark ? DARK_SLOTS : COLOUR_SLOTS;
  const vars = dark ? theme.dark.vars : theme.vars;
  const suggested = dark ? theme.dark.suggested : theme.suggested;
  const checks = [...(dark ? theme.dark.checks : theme.checks), ...(dark ? [] : theme.chart.checks)];
  const changed = slots.filter((s) => own[s.key]).length;
  const write = (next: Partial<Record<DarkKey, string>>) => {
    const clean = Object.keys(next).length ? next : undefined;
    onChange(dark ? { dark: clean } : { colours: clean as BrandTokens["colours"] });
  };
  const setOne = (k: DarkKey, v: string | undefined) => {
    const next = { ...own };
    if (v) next[k] = v;
    else delete next[k];
    write(next);
  };
  const chart = b.chart ?? [];
  const setChart = (i: number, v: string | undefined) => {
    const next = theme.chart.colours.map((_, j) => (j === i ? v ?? "" : chart[j] ?? ""));
    while (next.length && !next[next.length - 1]) next.pop();
    onChange({ chart: next.length ? next : undefined });
  };
  return (
    <div className="stack" style={{ gap: 8 }} aria-label="Colours">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="small" style={{ fontWeight: 500 }}>Colours</span>
        <div className="seg seg-sm" role="group" aria-label="Colour mode">
          <button type="button" aria-pressed={!dark} onClick={() => onMode("light")}>Light</button>
          <button type="button" aria-pressed={dark} onClick={() => onMode("dark")}>Dark</button>
        </div>
      </div>
      <span className="tiny muted">
        {dark ? "For people who use dark mode. Suggested from the light colours, lifted so they read on a dark background." : "Suggested from the brand colour and greys."} Change any of them; the checks below say if a choice may cause trouble.
        {changed > 0 && editable && <> <button type="button" className="link-btn tiny" onClick={() => write({})}>Reset all {changed} to suggested</button></>}
      </span>
      <div className="colour-list">
        {slots.map((s) => (
          <ColourRow key={`${mode}-${s.key}`} id={`colour-${mode}-${s.key}`} label={s.label} use={s.use} value={vars[s.key]} mine={!!own[s.key]} suggested={suggested[s.key] ?? vars[s.key]} editable={editable} onChange={(v) => setOne(s.key, v)} />
        ))}
      </div>
      {!dark && (
        <div className="stack" style={{ gap: 6, marginTop: 4 }} aria-label="Chart colours">
          <span className="small" style={{ fontWeight: 500 }}>Chart colours</span>
          <span className="tiny muted">The order charts use for lines and bars. The first follows the brand colour; the rest stay apart for colour-blind readers. Dark mode lifts them automatically.</span>
          <div className="chart-swatches">
            {theme.chart.colours.map((c, i) => {
              const mine = !!(chart[i] && isHex(chart[i]));
              return (
                <div key={i} className="chart-swatch">
                  <input type="color" className="color-pick color-pick-sm" aria-label={`Pick chart colour ${i + 1}`} value={c} onChange={(e) => setChart(i, e.target.value)} disabled={!editable} />
                  <span className="tiny mono">{i + 1}</span>
                  {mine && editable ? <button type="button" className="link-btn tiny" title={`Suggested: ${theme.chart.suggested[i]}`} onClick={() => setChart(i, undefined)}>Reset</button> : <span className="tiny muted">{mine ? "Set" : "Auto"}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {checks.length > 0 ? (
        <ul className="colour-checks" aria-label="Colour checks">
          {checks.map((c) => (
            <li key={c.text} className={c.level === "warn" ? "honey-ink" : "muted"}>
              {c.level === "warn" ? <CircleAlert size={14} aria-hidden /> : <Info size={14} aria-hidden />}
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tiny muted row" style={{ margin: 0, gap: 6 }}><Check size={14} aria-hidden /> No colour problems found{dark ? " in dark mode" : ""}.</p>
      )}
    </div>
  );
}

function ColourRow({ id, label, use, value, mine, suggested, editable, onChange }: { id: string; label: string; use: string; value: string; mine: boolean; suggested: string; editable: boolean; onChange: (v: string | undefined) => void }) {
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  return (
    <div className="colour-row">
      <input type="color" className="color-pick color-pick-sm" aria-label={`Pick ${label}`} value={isHex(value) ? value : "#ffffff"} onChange={(e) => onChange(e.target.value)} disabled={!editable} />
      <label className="stack" style={{ gap: 0, minWidth: 0 }} htmlFor={id}>
        <span className="small" style={{ fontWeight: 500 }}>{label}</span>
        <span className="tiny muted">{use}</span>
      </label>
      <input
        id={id}
        className="input mono colour-hex"
        value={hex}
        aria-invalid={!isHex(hex)}
        disabled={!editable}
        onChange={(e) => {
          setHex(e.target.value);
          if (isHex(e.target.value)) onChange(e.target.value.toLowerCase());
        }}
      />
      {mine ? (
        editable ? <button type="button" className="link-btn tiny" title={`Suggested: ${suggested}`} onClick={() => onChange(undefined)}>Reset</button> : <span className="tiny muted">Set</span>
      ) : (
        <span className="tiny muted" title="Comes from the brand colour and greys">Suggested</span>
      )}
    </div>
  );
}

// ---------- Libraries ----------
function LibrariesTab({ work, catalog, editable, onChange, children }: { work: Work; catalog: LibraryEntry[]; editable: boolean; onChange: (p: Partial<Work>) => void; children: ReactNode }) {
  const [other, setOther] = useState<LibraryKind | null>(null);
  const otherRef = useRef<HTMLInputElement>(null);
  const setChoice = (kind: LibraryKind, library: string) => {
    const reason = library === "agent" ? "The Design System agent will propose options with reasons." : library === "none" ? "Not needed for these products." : library === "company" ? "Use the company's existing components." : "Chosen by the design lead.";
    const status = library === "agent" ? "proposed" : "guidance";
    // Keep what the agent suggested, so people see what they changed and why the agent thought otherwise.
    const was = work.libraries.find((l) => l.kind === kind);
    const agent = was?.agent_pick ? { agent_pick: was.agent_pick, agent_reason: was.agent_reason } : was?.status === "proposed" && was.library !== "agent" ? { agent_pick: was.library, agent_reason: was.reason } : {};
    onChange({ libraries: [...work.libraries.filter((l) => l.kind !== kind), { kind, library, status, reason, ...agent }] });
  };
  return (
    <div className="stack-lg">
      <section>
        <SecTitle icon={Layers} aside={<span className="tiny muted">{catalog.length} libraries in the catalog</span>}>Chosen libraries</SecTitle>
        <div className="card lib-table">
          {KINDS.map(({ kind, label, hint, optional }) => {
            const c = work.libraries.find((l) => l.kind === kind) ?? { kind, library: optional ? "none" : "agent", status: "proposed" as const, reason: "" };
            const lib = catalog.find((x) => x.id === c.library);
            const warn = libraryWarnings(catalog, c, work.libraries);
            const pool = catalog.filter((x) => x.kind === kind);
            return (
              <div key={kind} className="lib-row">
                <div className="lib-kind">
                  <b>{label}</b>
                  <span className="tiny muted">{hint}</span>
                </div>
                <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                  <div className="row-wrap" style={{ gap: 8 }}>
                    {editable ? (
                      <select
                        className="input"
                        style={{ width: "auto", minWidth: 220 }}
                        aria-label={label}
                        value={c.library.startsWith("other:") ? "other" : c.library}
                        onChange={(e) => {
                          if (e.target.value === "other") {
                            setOther(kind);
                            setTimeout(() => otherRef.current?.focus(), 0);
                          } else setChoice(kind, e.target.value);
                        }}
                      >
                        <option value="agent">Agent decides</option>
                        <optgroup label="Catalog">{pool.map((x) => <option key={x.id} value={x.id}>{x.name}{x.support === "live" ? " · live preview" : ""}</option>)}</optgroup>
                        {kind === "primary" && <optgroup label="Build our own on">{catalog.filter((x) => x.kind === "headless").map((x) => <option key={x.id} value={x.id}>{x.name} (unstyled)</option>)}</optgroup>}
                        <option value="company">Our own library</option>
                        {optional && <option value="none">Not needed</option>}
                        <option value="other">Other…</option>
                      </select>
                    ) : (
                      <b>{libName(catalog, c.library)}</b>
                    )}
                    <StatusTag status={c.status} />
                    {lib && <span className={`pill ${lib.support === "live" ? "t-sage" : "t-stone"}`} title={lib.support === "live" ? "Prototypes render with the real library." : "Agents know it and write it at Build; prototypes use a branded stand-in."}>{lib.support === "live" ? "Live preview" : "Guidance only"}</span>}
                    {lib && <span className="tiny muted">{lib.license} · {lib.frameworks.join(", ")} · {lib.styling}</span>}
                  </div>
                  {other === kind && (
                    <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); const v = otherRef.current?.value.trim(); if (v) { setChoice(kind, `other:${v}`); setOther(null); } }}>
                      <input ref={otherRef} className="input" placeholder="Library name, e.g. Carbon" aria-label="Other library name" style={{ maxWidth: 280 }} />
                      <button type="submit" className="btn btn-sm">Use it</button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOther(null)}>Cancel</button>
                    </form>
                  )}
                  {c.agent_pick && c.agent_pick !== c.library ? (
                    <p className="small" style={{ margin: 0 }}>
                      <span className="pill t-honey" style={{ marginRight: 6 }}>Changed by you</span>
                      <span className="muted">The agent suggested <b>{libName(catalog, c.agent_pick)}</b>{c.agent_reason ? `: ${c.agent_reason}` : "."}</span>
                    </p>
                  ) : c.reason ? (
                    <p className="small" style={{ margin: 0 }}>{c.status === "proposed" && <span className="muted">Agent: </span>}{c.reason}</p>
                  ) : (
                    <p className="small muted" style={{ margin: 0 }}>The agent didn't suggest anything here. Choose one if your apps need it.</p>
                  )}
                  {warn.map((w) => <p key={w} className="tiny honey-ink" style={{ margin: 0 }}><CircleAlert size={12} aria-hidden style={{ verticalAlign: -2 }} /> {w}</p>)}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {children && (
        <section className="stack">
          <SecTitle icon={Sparkles}>Decisions</SecTitle>
          {children}
        </section>
      )}
      <section>
        <SecTitle icon={Boxes}>The catalog</SecTitle>
        <p className="small muted" style={{ marginTop: -4 }}>Every library a design system can use. <b>Live preview</b> means prototypes render with the real library today; <b>guidance only</b> means agents write it at Build while prototypes show a branded stand-in. Being listed doesn't mean it's installed in your products.</p>
        <div className="card" style={{ overflow: "hidden" }}>
          <table className="tbl">
            <thead><tr><th>Library</th><th>For</th><th>Works with</th><th>Licence</th><th>In prototypes</th></tr></thead>
            <tbody>
              {catalog.map((l) => (
                <tr key={l.id}>
                  <td><a href={l.url} target="_blank" rel="noreferrer noopener"><b>{l.name}</b></a><div className="tiny muted">{l.summary}</div>{l.notes.map((n) => <div key={n} className="tiny muted">· {n}</div>)}</td>
                  <td className="small">{KINDS.find((k) => k.kind === l.kind)?.label ?? "Unstyled building blocks"}</td>
                  <td className="small">{l.frameworks.join(", ")}<div className="tiny muted">{l.styling}</div></td>
                  <td className="small">{l.license}</td>
                  <td>{l.support === "live" ? <span className="pill t-sage"><Check aria-hidden /> Live preview</span> : <span className="pill t-stone">Guidance only</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// ---------- Components ----------
function ComponentsTab({
  dsId,
  work,
  name,
  catalog,
  domains,
  packs,
  editable,
  onChange,
  onOpenBrand,
  onOpenList,
}: {
  dsId: string;
  work: Work;
  name: string;
  catalog: LibraryEntry[];
  domains: ResolvedDomain[];
  packs: DomainPack[];
  editable: boolean;
  onChange: (p: Partial<Work>) => void;
  onOpenBrand: () => void;
  onOpenList: () => void;
}) {
  const primary = work.libraries.find((l) => l.kind === "primary");
  const lib = catalog.find((c) => c.id === primary?.library);
  // One menu: the preview's own. The designer opens a page there and clicks a component; its options show here.
  const [selected, setSelected] = useState<string | null>(null);
  const [screen, setScreen] = useState<string | null>(null);
  const [goTo, setGoTo] = useState<{ id: string; n: number } | undefined>(undefined);
  const [highlight, setHighlight] = useState<{ id: string | null; scroll: boolean }>({ id: null, scroll: false });
  const [pending, setPending] = useState<Pending | null>(null);
  const [showBefore, setShowBefore] = useState(false);
  // An Ask suggestion shows in the preview until it's accepted or undone; "Show before" compares with how it is now.
  const shown = pending && !showBefore ? pending.styles : work.styles;
  const liveCss = useMemo(() => componentCss(shown), [shown]);
  const { api } = useSession();
  const maps = useMemo(() => mapsForPreview(work.maps), [work.maps]);
  const liveData = useMemo(() => ({ domains, maps }), [domains, maps]);
  const enabled = enabledOptional(work.components);
  const custom = customForGallery(work.components);
  // The page itself only rebuilds when the brand, which components are in, or which domain groups are on change;
  // styles, map sources and item edits go in live.
  const shape = JSON.stringify([work.brand, name, editable, enabled, custom, domains.map((d) => [d.id, d.name, !!d.tables, !!d.forms, !!d.statuses, !!d.charts, !!d.components, !!d.rules])]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- shape stands in for what the page is built from
  const proto = useMemo(() => galleryPrototype(work.brand, name, domains, work.styles, editable, { enabled, custom, maps }), [shape]);
  const vars = useMemo(() => brandTheme(work.brand).vars, [work.brand]);
  const swatch = (role: string) => vars[{ brand: "primary", dark: "foreground", soft: "accent", grey: "muted", success: "success", warning: "warning", danger: "destructive" }[role] ?? "primary"];

  const select = (id: string, fromPreview: boolean) => {
    if (pending || !BY_ID[id]) return;
    setSelected(id);
    setHighlight({ id, scroll: !fromPreview });
    // Picked from the panel (an "Also follows" link): open the page that shows it.
    if (!fromPreview && BY_ID[id].screen !== screen) setGoTo((g) => ({ id: BY_ID[id].screen, n: (g?.n ?? 0) + 1 }));
  };
  const onScreen = useCallback(
    (s: { id: string }) => {
      setScreen(s.id);
      // A new page: keep the selection only if that component is on it.
      setSelected((cur) => {
        const keep = cur && (BY_ID[cur].screen === s.id || (s.id === "domain" && BY_ID[cur].domain));
        if (!keep) setHighlight({ id: null, scroll: false });
        return keep ? cur : null;
      });
    },
    [],
  );
  const onSelect = useCallback((id: string) => select(id, true), [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack-lg">
      {lib && lib.support !== "live" && (
        <div className="notice" role="status"><CircleAlert size={15} aria-hidden /> {lib.name} has guidance-only support. This preview shows your brand on shadcn/ui components as a stand-in; agents write real {lib.name} code at the Build stage.</div>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        Showing the core set{enabled.length > 0 ? ` plus ${enabled.length} you chose` : ""}. Add more in <button type="button" className="link-btn" onClick={onOpenList}>Choose components</button>; click a component in the preview to style it.
      </p>
      <div className="cp-split">
        <div style={{ minWidth: 0 }}>
          <PrototypeFrame p={proto} storageKey={`gallery:${name}`} noData height={780} goTo={goTo} onScreen={onScreen} onSelect={onSelect} liveCss={liveCss} liveData={liveData} highlight={highlight} loadTile={api.mapTile} />
        </div>
        <ComponentPanel
          dsId={dsId}
          selected={selected}
          screen={screen}
          styles={withDefaults(work.styles)}
          swatch={swatch}
          domains={work.domains}
          packs={packs}
          editable={editable}
          pending={pending}
          showBefore={showBefore}
          onSelect={(id) => select(id, false)}
          onStyles={(styles) => onChange({ styles })}
          onDomains={(next) => onChange({ domains: next })}
          onPending={setPending}
          onShowBefore={setShowBefore}
          onOpenBrand={onOpenBrand}
        />
      </div>
    </div>
  );
}

// ---------- The brief agreed with the agent before it was created ----------
const AREA_TAB: Record<string, Tab> = { direction: "brand", libraries: "libraries", brand: "brand", forms: "components", tables: "components", domain: "domain", words: "rules" };
function BriefTab({ brief, product, onOpen }: { brief: SavedBrief; product?: ProductBrief; onOpen: (t: Tab) => void }) {
  return (
    <div className="stack-lg">
      {product && (
        <section className="card card-pad stack">
          <SecTitle icon={Target}>Design system brief</SecTitle>
          <ProductBriefView b={product} />
        </section>
      )}
      <section className="card card-pad stack">
        <SecTitle icon={Sparkles}>What the agent understood</SecTitle>
        <p style={{ margin: 0, lineHeight: 1.55 }}>{brief.understanding}</p>
        {brief.fit && <p className="small muted" style={{ margin: 0 }}>{brief.fit.note}</p>}
      </section>
      <section className="stack" style={{ gap: 12 }}>
        <SecTitle icon={MessageCircle}>What was agreed, and why</SecTitle>
        <div className="two-col" style={{ alignItems: "start" }}>
          {Object.entries(brief.choices).map(([area, p]) => p && (
            <article key={area} className="card card-pad brief-s">
              <div className="eyebrow">{AREA_LABEL[area as keyof typeof AREA_LABEL] ?? area}</div>
              <h3 className="brief-s-title">{p.custom || p.label || p.title}</h3>
              {p.custom ? <p className="small muted" style={{ margin: 0 }}>Your own words.</p> : p.bullets?.length ? <ul className="brief-bullets">{p.bullets.map((b) => <li key={b}>{b}</li>)}</ul> : null}
              {p.why && <p className="small brief-why"><b>Why:</b> {p.why}</p>}
              {AREA_TAB[area] && <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => onOpen(AREA_TAB[area])}>See it in {AREA_TAB[area] === "rules" ? "Rules and words" : AREA_TAB[area][0].toUpperCase() + AREA_TAB[area].slice(1)}</button>}
            </article>
          ))}
        </div>
      </section>
      {brief.answers.length > 0 && (
        <section className="card card-pad">
          <SecTitle icon={Check}>Your answers</SecTitle>
          <dl className="brief-saved small" style={{ margin: 0 }}>
            {brief.answers.map((a) => <div key={a.question}><dt>{a.question}</dt><dd>{a.answer}</dd></div>)}
          </dl>
        </section>
      )}
      <p className="tiny muted">{brief.model ? `Agreed with the Design System agent (${brief.model}). ` : ""}To change a part, use its tab, or Ask on any component.</p>
    </div>
  );
}

// ---------- Rules and words ----------
function RulesTab({ work, editable, onChange }: { work: Work; editable: boolean; onChange: (p: Partial<Work>) => void }) {
  const [rule, setRule] = useState("");
  const [tone, setTone] = useState("");
  const [say, setSay] = useState({ say: "", avoid: "" });
  const platform = work.rules.filter((r) => r.source === "platform");
  const own = work.rules.filter((r) => r.source === "company");
  return (
    <div className="two-col" style={{ alignItems: "start" }}>
      <section className="stack">
        <SecTitle icon={Lock}>Platform rules</SecTitle>
        <p className="small muted" style={{ marginTop: -4 }}>Shipyard applies these to every design system. Agents and the design checker enforce them.</p>
        <ol className="rule-list card card-pad">{platform.map((r) => <li key={r.id}>{r.text}</li>)}</ol>
        <SecTitle icon={BookOpen}>Your rules</SecTitle>
        <ul className="rule-list card card-pad own">
          {own.length === 0 && <li className="muted">No company rules yet. Add things like "Never show a full card number".</li>}
          {own.map((r) => (
            <li key={r.id}>
              <span className="grow">{r.text}</span>
              <StatusTag status={r.status} />
              {editable && <button type="button" className="tb" aria-label={`Remove rule: ${r.text}`} onClick={() => onChange({ rules: work.rules.filter((x) => x.id !== r.id) })}><X size={14} /></button>}
            </li>
          ))}
        </ul>
        {editable && (
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (!rule.trim()) return; onChange({ rules: [...work.rules, { id: `c${Date.now()}`, text: rule.trim(), source: "company", status: "guidance" }] }); setRule(""); }}>
            <input className="input" value={rule} onChange={(e) => setRule(e.target.value)} placeholder="Add a rule, e.g. Refunds always show a minus sign" aria-label="New rule" />
            <button type="submit" className="btn" disabled={!rule.trim()}><Plus size={14} aria-hidden /> Add</button>
          </form>
        )}
      </section>
      <section className="stack">
        <SecTitle icon={Type}>Tone of voice</SecTitle>
        <div className="row-wrap" style={{ gap: 6 }}>
          {work.voice.tone.map((t) => (
            <span key={t} className="chip">
              {t}
              {editable && <button type="button" className="chip-x" aria-label={`Remove ${t}`} onClick={() => onChange({ voice: { ...work.voice, tone: work.voice.tone.filter((x) => x !== t) } })}><X size={11} /></button>}
            </span>
          ))}
          {editable && (
            <form onSubmit={(e) => { e.preventDefault(); if (!tone.trim() || work.voice.tone.includes(tone.trim())) return; onChange({ voice: { ...work.voice, tone: [...work.voice.tone, tone.trim()] } }); setTone(""); }}>
              <input className="input input-chip" value={tone} onChange={(e) => setTone(e.target.value)} placeholder="Add a word" aria-label="Add a tone word" />
            </form>
          )}
        </div>
        <SecTitle icon={Type}>Words to use</SecTitle>
        <div className="card" style={{ overflow: "hidden" }}>
          <table className="tbl">
            <thead><tr><th>Say</th><th>Not</th><th className="hide-sm">Why</th>{editable && <th aria-label="Remove" />}</tr></thead>
            <tbody>
              {work.voice.use.map((u, i) => (
                <tr key={u.say + i}>
                  <td><b>{u.say}</b></td>
                  <td className="muted">{u.avoid}</td>
                  <td className="small muted hide-sm">{u.why ?? ""}</td>
                  {editable && <td><button type="button" className="tb" aria-label={`Remove ${u.say}`} onClick={() => onChange({ voice: { ...work.voice, use: work.voice.use.filter((_, j) => j !== i) } })}><X size={14} /></button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editable && (
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (!say.say.trim() || !say.avoid.trim()) return; onChange({ voice: { ...work.voice, use: [...work.voice.use, { say: say.say.trim(), avoid: say.avoid.trim() }] } }); setSay({ say: "", avoid: "" }); }}>
            <input className="input" value={say.say} onChange={(e) => setSay({ ...say, say: e.target.value })} placeholder="Say…" aria-label="Word to use" />
            <input className="input" value={say.avoid} onChange={(e) => setSay({ ...say, avoid: e.target.value })} placeholder="Instead of…" aria-label="Word to avoid" />
            <button type="submit" className="btn" disabled={!say.say.trim() || !say.avoid.trim()}><Plus size={14} aria-hidden /> Add</button>
          </form>
        )}
      </section>
    </div>
  );
}

// ---------- Versions and usage ----------
function VersionsTab({ d, catalog, onPublished, canPublish }: { d: DesignSystem; catalog: LibraryEntry[]; onPublished: (x: DesignSystem) => void; canPublish: boolean }) {
  const { api, has } = useSession();
  const toast = useToast();
  const draft = d.versions.find((v) => v.state === "draft");
  // Filled in from what's in the draft, for the person to check and edit; their edits are kept.
  const suggested = useMemo(() => draftChangelog(d, catalog).join("\n"), [d, catalog]);
  const [log, setLog] = useState(suggested);
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    if (!edited) setLog(suggested);
  }, [suggested, edited]);
  const [err, setErr] = useState<string | null>(null);
  const lines = log.split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
  const publish = useMutation({
    mutationFn: () => api.publishDesignSystem(d.id, lines),
    onSuccess: (x) => {
      onPublished(x);
      setEdited(false);
      toast(`v${x.current} published. Products stay on their version until their owners upgrade.`);
    },
    onError: (e: Error) => setErr(plainError(e)),
  });
  const behind = d.used_by.filter((u) => u.version < d.current);
  return (
    <div className="stack-lg">
      {draft && has("design-lead") && (
        <section className="card card-pad stack publish-card">
          <SecTitle icon={Rocket}>Publish v{draft.version}</SecTitle>
          <p className="small" style={{ margin: 0 }}>
            Publishing makes v{draft.version} available. <b>No product changes automatically.</b> Each product owner sees what changed and chooses to stay, upgrade, or upgrade gradually; an upgrade becomes a short PRD in their Inbox.
          </p>
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>What changed (one line each)</span>
            <span className="tiny muted">Filled in from the draft{d.agent_draft && !d.current ? ", with the agent's picks and your changes kept apart" : ""}. Check it, edit anything, then publish.</span>
            <textarea className="input" rows={Math.min(12, Math.max(4, lines.length + 1))} value={log} onChange={(e) => (setLog(e.target.value), setEdited(true))} placeholder={"New brand colour\nCharts: Recharts added for the history view"} aria-invalid={!!err} />
            {edited && <button type="button" className="btn btn-sm btn-ghost" style={{ alignSelf: "flex-start" }} onClick={() => setEdited(false)}>Fill in again from the draft</button>}
          </label>
          {err && <p className="small rose-ink" role="alert" style={{ margin: 0 }}>{err}</p>}
          <div className="row" style={{ gap: 8 }}>
            <span className="grow tiny muted">{plural(d.used_by.length, "product")} will see this as an available upgrade.</span>
            <button type="button" className="btn btn-primary" onClick={() => (lines.length ? (setErr(null), publish.mutate()) : setErr("Say what changed, so product owners can decide whether to upgrade."))} disabled={!canPublish || publish.isPending} title={canPublish ? undefined : "Save or undo your changes first."}>
              {publish.isPending ? "Publishing…" : `Publish v${draft.version}`}
            </button>
          </div>
        </section>
      )}
      <section>
        <SecTitle icon={Boxes}>Products using it</SecTitle>
        {d.used_by.length === 0 ? (
          <p className="small muted">No products use this design system yet. A product picks it on its own page.</p>
        ) : (
          <div className="card" style={{ overflow: "hidden" }}>
            <table className="tbl">
              <thead><tr><th>Product</th><th>On version</th><th>Status</th></tr></thead>
              <tbody>
                {d.used_by.map((u) => (
                  <tr key={u.product}>
                    <td><Link to={`/products/${u.product}`}><b>{u.name}</b></Link></td>
                    <td>v{u.version}</td>
                    <td>{u.version >= d.current ? <span className="pill t-sage"><Check aria-hidden /> Up to date</span> : <span className="pill t-honey">v{d.current} available · owner decides</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {behind.length > 0 && <p className="tiny muted" style={{ marginTop: 8 }}>Pinned versions keep working. Nothing changes for {behind.map((b) => b.name).join(" and ")} until {behind.length === 1 ? "its owner upgrades" : "their owners upgrade"}.</p>}
      </section>
      <section>
        <SecTitle icon={Rocket}>History</SecTitle>
        <ol className="version-list">
          {[...d.versions].reverse().map((v) => (
            <li key={v.version} className="card card-pad">
              <div className="row-wrap" style={{ gap: 8 }}>
                <b>v{v.version}</b>
                {v.state === "draft" ? <span className="pill t-honey">Draft</span> : v.version === d.current ? <span className="pill t-sage">Published, latest</span> : <span className="pill t-stone">Published</span>}
                <span className="tiny muted">{v.published_at ? `${v.published_by ?? ""} · ${ago(v.published_at)}` : "not published"}</span>
              </div>
              {v.changelog.length > 0 && <ul className="small" style={{ margin: "8px 0 0", paddingLeft: 18 }}>{v.changelog.map((c) => <li key={c}>{c}</li>)}</ul>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
