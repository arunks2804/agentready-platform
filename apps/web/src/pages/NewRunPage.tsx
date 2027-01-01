import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useChatPanel, usePageChat } from "../components/chatPanelContext";
import { ArrowRight, Coins, MessageCircle, Plus, PencilLine, X, Box, Check, Eye, FileText, Flag, Globe, Layers, Lightbulb, Link2, Package, Puzzle, Search, SlidersHorizontal, Upload, Zap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { CreateRun, Mode, RunKind, StartFrom } from "../api/client";
import { estimate } from "../budget";
import { ErrorBox } from "../components/ui";
import { PRD_TEMPLATE, titleFromPrd } from "../prdTemplate";
import { useSession } from "../session";
import { stagesFor } from "../stages";
import { useToast } from "../toast";
import { parseMarkets, readPrefill } from "../newRunLink";
import type { ChatEntry } from "../api/client";
import { GOAL_CATEGORIES, type GoalCategory } from "../api/standards";

const MAX_PRD = 200_000;
const MAX_BRIEF = 5000;
// Where "Custom" pauses by default: the human checkpoints.
const DEFAULT_PAUSE = [0, 1, 2, 3, 4, 7, 12, 13];
/** Lean asks people 6 times: the brief, spec, design, tech plan, merge and production (like the worker's LeanPauseAfter). */
const LEAN_PAUSE = [1, 2, 4, 12, 13];

const KINDS: { key: RunKind; title: string; text: string; Icon: typeof Eye }[] = [
  { key: "product", title: "A new product", text: "Something new to the company. Usually starts with market research.", Icon: Box },
  { key: "initiative", title: "An initiative", text: "A bigger push toward a company goal, made of several features.", Icon: Layers },
  { key: "feature", title: "A feature", text: "One feature of an existing product. Most go straight to the PRD.", Icon: Puzzle },
  { key: "change", title: "A change to a feature", text: "Change something already built. Revises its approved PRD instead of writing a new one.", Icon: PencilLine },
];

type TypedGoal = { category: GoalCategory; text: string; main: boolean };

const STARTS: { key: StartFrom; title: string; text: string; Icon: typeof Eye }[] = [
  { key: "idea", title: "Research the market first", text: "The Research Agent searches the web and writes the MRD section by section (market size, segments, personas and more). Then the PRD is written from it.", Icon: Search },
  { key: "brief", title: "Straight to the PRD", text: "No market research. The agent writes the PRD from your idea, the product and the goal, and marks what it inferred as assumptions for you to confirm.", Icon: Lightbulb },
  { key: "prd", title: "I have a PRD", text: "Paste or load a PRD. The agent maps it into the PRD template and fills any gaps as assumptions.", Icon: FileText },
];

/** How each start reads in the lean flow: research and the Requirements doc instead of the MRD and full PRD. */
const LEAN_STARTS: Record<StartFrom, string> = {
  idea: "The agent researches your idea (the problem, the market and competitors), then writes the Requirements doc from it for you to approve.",
  brief: "No research. The agent writes the Requirements doc straight from your idea: goals, personas, feature areas, journeys and NFRs.",
  prd: "Paste or load a PRD. The agent turns it into the Requirements doc: goals, personas, feature areas, journeys and NFRs.",
};
const LEAN_START_TITLE: Record<StartFrom, string> = { idea: "Research the idea first", brief: "Straight to the requirements", prd: "I have a PRD" };

type FlowKey = "lean" | "full";
const FLOWS: { key: FlowKey; title: string; text: string }[] = [
  { key: "lean", title: "Lean", text: "6 stages: Research, Requirements, Design, Tech plan, Build, Ship. A Requirements doc of up to three pages, a working prototype, a tech plan, then code. You approve 5 times: requirements, design, tech plan, merge and production." },
  { key: "full", title: "Full", text: "Every stage and document: the MRD with market research, the full PRD, the design document, architecture and backlog approval." },
];

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Where each kind of run usually starts. People can pick any start. */
const suggestedStart = (k: RunKind): StartFrom => (k === "feature" ? "brief" : "idea");

const MODES: { key: Mode; title: string; text: string; Icon: typeof Eye }[] = [
  { key: "review", title: "Review each stage", text: "Pauses at every stage a person checks (automatic checks move on by themselves). Change anything before it moves on.", Icon: Eye },
  { key: "autopilot", title: "Autopilot", text: "Runs end to end. Still stops when information is missing, or when tests or security checks fail.", Icon: Zap },
  { key: "custom", title: "Custom", text: "You choose where it pauses for approval.", Icon: SlidersHorizontal },
];

export function NewRunPage() {
  const { api, has } = useSession();
  const nav = useNavigate();
  const panel = useChatPanel();
  usePageChat({
    thread: "new-run",
    title: "Describe what you want to build",
    intro: "Say what you want to build, for whom and where. I'll work out what kind of run it is and fill in the form; you check it and start.",
    placeholder: "For example: let gyms in India book trainers, for people aged 18 to 50…",
    canChange: has("pm"),
    ctx: { fillsForm: true },
    noModes: true,
    openFirstTime: true,
    onReply: (e) => fill(e), // fill is defined below; it runs only after a reply
  });
  const qc = useQueryClient();
  const toast = useToast();
  const [params] = useSearchParams();
  const [pre] = useState(() => readPrefill(params));
  // The kind follows the product (a product with no code yet is a new product) until people pick one; the start
  // follows the kind until people pick one.
  const [kindPicked, setKindPicked] = useState<RunKind | null>(pre.kind ?? null);
  const [startPicked, setStartPicked] = useState<StartFrom | null>(pre.start ?? null);
  const [title, setTitleRaw] = useState(pre.title ?? "");
  const [titleTyped, setTitleTyped] = useState(false); // once people type a title, the PRD no longer fills it
  const setTitle = (t: string) => (setTitleRaw(t), setTitleTyped(true));
  const [brief, setBrief] = useState(pre.idea ?? "");
  const [typedGoals, setTypedGoals] = useState<TypedGoal[]>([]);
  const [goalPrefilled, setGoalPrefilled] = useState(!pre.goal);
  const [featureId, setFeatureId] = useState(pre.feature ?? "");
  const [marketsText, setMarketsText] = useState(pre.markets?.join(", ") ?? "");
  const [prd, setPrdRaw] = useState(PRD_TEMPLATE);
  const setPrd = (text: string) => {
    setPrdRaw(text);
    const t = titleFromPrd(text);
    if (!titleTyped && t) setTitleRaw(t);
  };
  const [mode, setMode] = useState<Mode>("review");
  const [flow, setFlow] = useState<FlowKey>("lean");
  const [pauseAfter, setPauseAfter] = useState<number[]>(LEAN_PAUSE);
  const products = useQuery({ queryKey: ["products"], queryFn: api.listProducts });
  const systems = useQuery({ queryKey: ["design-systems"], queryFn: api.listDesignSystems });
  const company = useQuery({ queryKey: ["company"], queryFn: api.getCompany });
  const goals = (company.data?.goals ?? []).filter((g) => g.category !== "engineering");
  const principles = (company.data?.goals ?? []).filter((g) => g.category === "engineering");
  // A link that names a company goal (such as from a chat) adds it as the main goal, once the goals have loaded.
  if (!goalPrefilled && company.data) {
    const g = company.data.goals.find((x) => x.id === pre.goal);
    if (g) setTypedGoals([{ category: g.category && g.category !== "engineering" ? g.category : "business", text: g.title, main: true }]);
    setGoalPrefilled(true);
  }
  const runs = useQuery({ queryKey: ["runs"], queryFn: () => api.listRuns() });
  const origin = useQuery({ queryKey: ["run", pre.fromRun], queryFn: () => api.getRun(pre.fromRun!), enabled: !!pre.fromRun });
  const [productId, setProductId] = useState(pre.product ?? "");
  const product = products.data?.find((p) => p.id === productId);
  const kind: RunKind = kindPicked ?? (product?.kind === "new" ? "product" : "feature");
  const isChange = kind === "change";
  // Features of this product that can be changed: its runs whose PRD was approved.
  const features = (runs.data ?? []).filter((r) => (!productId || r.product_id === productId) && (r.current_stage ?? 0) > 1);
  const startFrom: StartFrom = isChange ? "brief" : (startPicked ?? suggestedStart(kind));
  const markets = parseMarkets(marketsText);
  const fromIdea = startFrom !== "prd";
  const productDS = product?.design_system && systems.data?.find((d) => d.id === product.design_system!.id);
  // "A new product" names the product here, and starting the run creates it. People can still pick one already set up.
  const [pickExisting, setPickExisting] = useState(!!pre.product);
  const [newNameRaw, setNewName] = useState<string | null>(null); // null: follows the title
  const creatingNew = kindPicked === "product" && !pickExisting;
  const newName = (newNameRaw ?? title).trim();
  const sameName = creatingNew && newName ? products.data?.find((p) => p.name.toLowerCase() === newName.toLowerCase()) : undefined;
  const [tried, setTried] = useState(false); // after a click on Start run with something missing, say what at the field
  const m = useMutation({
    mutationFn: async (body: CreateRun) => {
      if (creatingNew) {
        if (sameName) body.product_id = sameName.id;
        else {
          const idea = brief.trim();
          const description = idea.length >= 10 ? (idea.length > 500 ? `${idea.slice(0, idea.lastIndexOf(" ", 497))}…` : idea) : `${newName}: a new product.`;
          const p = await api.createProduct({ name: newName, description, kind: "new", repos: [] });
          qc.invalidateQueries({ queryKey: ["products"] });
          body.product_id = p.id;
        }
      }
      return api.createRun(body);
    },
    onSuccess: (run) => {
      qc.invalidateQueries({ queryKey: ["runs"] });
      toast(`Started “${run.title}”`);
      nav(`/runs/${run.id}`);
    },
  });
  if (!has("pm")) return <ErrorBox error={new Error("Starting a run needs the product manager (pm) role.")} />;

  async function loadFile(f: File | undefined) {
    if (!f) return;
    const text = await f.text();
    setPrd(text);
    if (!title && !titleFromPrd(text)) setTitleRaw(f.name.replace(/\.(md|markdown|txt)$/i, ""));
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (m.isPending) return;
    if (!ok) {
      setTried(true);
      const el = missingField && document.getElementById(missingField);
      if (el) {
        el.scrollIntoView?.({ block: "center", behavior: "smooth" });
        el.focus({ preventScroll: true });
      }
      return;
    }
    const body: CreateRun = { start_from: startFrom, mode, kind, flow };
    if (title.trim()) body.title = title.trim(); // optional: the server names it from the idea
    if (productId && !creatingNew) body.product_id = productId;
    if (isChange) {
      body.feature = featureId;
      body.brief = brief.trim(); // the server starts it from the feature's approved PRD
    } else if (fromIdea) body.brief = brief.trim();
    else body.prd = prd;
    const filled = typedGoals.filter((g) => g.text.trim()).map((g) => ({ category: g.category, text: g.text.trim(), ...(g.main ? { main: true } : {}) }));
    if (filled.length) body.goals = filled;
    if (markets.length) body.markets = markets;
    if (pre.fromRun || pre.note) body.origin = { ...(pre.fromRun ? { run_id: pre.fromRun } : {}), ...(pre.note ? { note: pre.note } : {}) };
    if (mode === "custom") body.pause_after = pauseAfter;
    m.mutate(body);
  }
  const togglePause = (n: number) => setPauseAfter((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n].sort((a, b) => a - b)));
  const untouched = prd.trim() === PRD_TEMPLATE.trim();
  const words = prd.trim() ? prd.trim().split(/\s+/).length : 0;
  const needsProduct = creatingNew ? !newName : (products.data?.length ?? 0) > 0 && !productId;
  const ok =
    !needsProduct &&
    (isChange
      ? !!featureId && !!brief.trim() && brief.length <= MAX_BRIEF
      : fromIdea
        ? brief.trim().length >= 10 && brief.length <= MAX_BRIEF
        : !!prd.trim() && !untouched && prd.length <= MAX_PRD);
  const missing = needsProduct
    ? creatingNew ? "Name the new product" : "Pick the product this is for"
    : isChange
      ? !featureId
        ? "Pick the feature to change"
        : !brief.trim()
          ? "Say what should change"
          : ""
      : fromIdea
        ? brief.trim().length < 10
          ? "Describe the idea"
          : ""
        : untouched
          ? "Fill in the PRD"
          : "";
  // The field to point at when something is missing.
  const missingField = !missing ? "" : needsProduct ? (creatingNew ? "new-product" : "product") : isChange ? (!featureId ? "feature" : "brief") : fromIdea ? "brief" : "prd";
  const fieldError = (id: string) =>
    tried && missingField === id ? <p className="field-error" id={`${id}-error`} role="alert">{missing}{id === "brief" && brief.trim() && !isChange ? " (at least 10 characters)" : ""}.</p> : null;
  const invalid = (id: string) => (tried && missingField === id ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {});
  const setGoal = (i: number, patch: Partial<TypedGoal>) =>
    setTypedGoals((gs) => gs.map((g, j) => (j === i ? { ...g, ...patch } : patch.main ? { ...g, main: false } : g)));
  const suggested = suggestedStart(kind);

  // The chat fills in the form from what people type; they check it and start.
  const fill = (e: ChatEntry) => {
    const nr = e.reply.new_run;
    if (!nr) return;
    if (nr.kind === "change" && nr.feature_run) {
      setKindPicked("change");
      setFeatureId(nr.feature_run);
    } else if (nr.kind && nr.kind !== "change") setKindPicked(nr.kind);
    if (nr.start) setStartPicked(nr.start);
    if (nr.title) setTitleRaw(nr.title);
    if (nr.idea) setBrief(nr.idea);
    if (nr.markets?.length) setMarketsText(nr.markets.join(", "));
    toast("Filled in from the chat: check it, then start");
  };
  return (
    <form onSubmit={submit} className="page-narrow" onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && submit(e)}>
      <div className="crumbs">
        <Link to="/runs">Runs</Link> <span>/</span> <span>New run</span>
      </div>
      <h1 className="display">
        What are we <em>building</em>?
      </h1>
      <p className="lead" style={{ marginTop: 10 }}>
        Before each agent starts, it checks it has what it needs. If something is missing, it asks you instead of guessing.
      </p>
      {(pre.fromRun || pre.note) && (
        <p className="small muted origin-note" style={{ marginTop: 14 }}>
          <Link2 size={14} aria-hidden style={{ verticalAlign: -2 }} /> {pre.note || "Suggested from another run"}
          {pre.fromRun && <>{" · "}<Link to={`/runs/${pre.fromRun}`}>{origin.data?.title ?? "Open that run"}</Link></>}
        </p>
      )}

      <p className="small muted" style={{ marginTop: 14 }}>
        <MessageCircle size={14} aria-hidden style={{ verticalAlign: -2 }} /> Or describe it in the chat: it works out what kind of run this is and fills in the form for you to check.{" "}
        <button type="button" className="link-btn" onClick={() => panel.setOpen(true)}>Open the chat</button>
      </p>

      <div className="card card-pad stack" style={{ marginTop: 28, gap: 8 }}>
        {creatingNew ? (
          <>
            <label className="stack" style={{ gap: 6 }} htmlFor="new-product">
              <span className="small" style={{ fontWeight: 500 }}><Package size={14} aria-hidden style={{ verticalAlign: -2 }} /> Name the new product</span>
              <input id="new-product" className="input" value={newNameRaw ?? title} maxLength={80} placeholder="For example: Fitness freak" onChange={(e) => setNewName(e.target.value)} {...invalid("new-product")} />
            </label>
            {fieldError("new-product")}
            <p className="tiny muted" style={{ margin: 0 }}>
              {sameName
                ? <>{sameName.name} is already a product: the run is filed under it.</>
                : <>Starting the run adds it to Products. Its design system and repos can be set later.</>}{" "}
              <button type="button" className="link-btn" onClick={() => setPickExisting(true)}>Pick a product that's already set up</button>
            </p>
          </>
        ) : (
          <>
            <label className="stack" style={{ gap: 6 }} htmlFor="product">
              <span className="small" style={{ fontWeight: 500 }}><Package size={14} aria-hidden style={{ verticalAlign: -2 }} /> Which product is it for?</span>
              <select id="product" className="input" value={productId} onChange={(e) => setProductId(e.target.value)} {...invalid("product")}>
                <option value="" disabled>Pick a product</option>
                {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            {fieldError("product")}
            {kindPicked === "product" && (
              <p className="tiny muted" style={{ margin: 0 }}>
                <button type="button" className="link-btn" onClick={() => setPickExisting(false)}>Name a new product instead</button>
              </p>
            )}
          </>
        )}
        {product && !creatingNew && (
          <p className="tiny muted" style={{ margin: 0 }}>
            {productDS
              ? <>Designed with {productDS.name} v{product.design_system!.version}{product.addons?.length ? `, plus ${product.addons.length} add-on${product.addons.length > 1 ? "s" : ""}` : ""}{product.adjustments?.some((a) => a.approved_by) ? " and its own changes" : ""}. The run keeps this look even if the product changes later. <Link to={`/products/${product.id}`}>See the look</Link></>
              : <>{product.name} has no design system: the Design agent follows its existing screens, or the platform's defaults for a new product.</>}
          </p>
        )}
      </div>

      <h2 className="h2" style={{ marginTop: 26 }}>
        What is this?
      </h2>
      <div className="modes" role="group" aria-label="What is this?" style={{ marginTop: 10 }}>
        {KINDS.map((o) => (
          <button key={o.key} type="button" className="mode" aria-pressed={kind === o.key} onClick={() => setKindPicked(o.key)}>
            <b>
              <o.Icon size={15} aria-hidden /> {o.title}
            </b>
            <span>{o.text}</span>
          </button>
        ))}
      </div>

      <h2 className="h2" style={{ marginTop: 26 }}>
        Which flow?
      </h2>
      <div className="modes" role="group" aria-label="Which flow">
        {FLOWS.map((o) => (
          <button key={o.key} type="button" className="mode" aria-pressed={flow === o.key} onClick={() => { setFlow(o.key); setPauseAfter(o.key === "lean" ? LEAN_PAUSE : DEFAULT_PAUSE); }}>
            <b>{o.title}{o.key === "lean" && <span className="chip t-sage" style={{ marginLeft: 6 }}>Recommended</span>}</b>
            <span>{o.text}</span>
          </button>
        ))}
      </div>

      {isChange ? (
        <div className="card card-pad stack" style={{ marginTop: 18, gap: 8 }}>
          <label className="stack" style={{ gap: 6 }} htmlFor="feature">
            <span className="small" style={{ fontWeight: 500 }}>Which feature?</span>
            <select id="feature" className="input" value={featureId} onChange={(e) => setFeatureId(e.target.value)} {...invalid("feature")}>
              <option value="" disabled>Pick a feature</option>
              {features.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select>
          </label>
          {fieldError("feature")}
          <span className="tiny muted">{features.length ? "The run starts from the feature's approved PRD: the agent changes only what you ask, keeps the rest, and the run shows what changed." : "No feature of this product has an approved PRD yet."}</span>
        </div>
      ) : (<>
      <h2 className="h2" style={{ marginTop: 26 }}>
        How should it start?
      </h2>
      <div className="choices choices-3" role="group" aria-label="How it starts" style={{ marginTop: 10 }}>
        {STARTS.map((o) => (
          <button key={o.key} type="button" className="choice" aria-pressed={startFrom === o.key} onClick={() => setStartPicked(o.key)}>
            <span className="tick">{startFrom === o.key && <Check size={13} aria-hidden />}</span>
            <span className="choice-icon">
              <o.Icon size={20} aria-hidden />
            </span>
            <h3>{flow === "lean" ? LEAN_START_TITLE[o.key] : o.title}</h3>
            {o.key === suggested && <span className="pill t-lav choice-tag">Suggested for {lowerFirst(KINDS.find((k) => k.key === kind)!.title)}</span>}
            <p>{flow === "lean" ? LEAN_STARTS[o.key] : o.text}</p>
          </button>
        ))}
      </div>
      </>)}

      <div className="card card-pad" style={{ marginTop: 18 }}>
        <label className="visually-hidden" htmlFor="title">
          Title
        </label>
        <input id="title" className="input input-title" placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-describedby="title-help" />
        <p id="title-help" className="tiny muted" style={{ margin: "4px 0 0" }}>Left empty, the run is named from {fromIdea ? "the idea" : "the PRD's first heading"}.</p>
        <div className="divider" />
        {isChange ? (
          <>
            <label className="field" htmlFor="brief" style={{ marginTop: 0 }}>
              What should change?
            </label>
            <textarea id="brief" className="input" rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="For example: show the receipt number on every receipt and let merchants search by it." {...invalid("brief")} />
            {fieldError("brief")}
          </>
        ) : fromIdea ? (
          <>
            <label className="field" htmlFor="brief" style={{ marginTop: 0 }}>
              The idea
            </label>
            <textarea
              id="brief"
              className="input"
              rows={5}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              aria-describedby="brief-help"
              {...invalid("brief")}
              placeholder="Who has the problem, and what is it? For example: online merchants can't send customers a receipt for a card payment, so support re-sends them by hand."
            />
            {fieldError("brief")}
            <p id="brief-help" className="help">
              A few sentences are enough: who has the problem, and what it costs them. <span className="num">{brief.length.toLocaleString()} / {MAX_BRIEF.toLocaleString()}</span>
            </p>
          </>
        ) : (
          <>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <label className="field" htmlFor="prd" style={{ margin: 0 }}>
                PRD (Markdown)
              </label>
              <label className="btn btn-sm btn-ghost">
                <Upload size={14} aria-hidden /> Load a file
                <input type="file" accept=".md,.markdown,.txt" className="visually-hidden" onChange={(e) => loadFile(e.target.files?.[0])} />
              </label>
            </div>
            <textarea id="prd" className="input mono" style={{ marginTop: 8 }} rows={20} value={prd} onChange={(e) => setPrd(e.target.value)} aria-describedby="prd-help" {...invalid("prd")} />
            {fieldError("prd")}
            <p id="prd-help" className="help">
              <span className="num">{words.toLocaleString()} words</span>
              {words > 2000 ? (
                <span style={{ color: "var(--honey)" }}> · Over 2,000 words. The review will ask you to shorten it, because very long PRDs make agents miss details.</span>
              ) : words > 1200 ? (
                <span> · Long but fine.</span>
              ) : null}
              {prd.length > MAX_PRD && <span style={{ color: "var(--rose)" }}> Too long.</span>}
            </p>
          </>
        )}
      </div>

      <div className="card card-pad stack" style={{ marginTop: 18, gap: 14 }}>
        <div className="stack" style={{ gap: 8 }} role="group" aria-labelledby="goals-label">
          <span id="goals-label" className="small" style={{ fontWeight: 500 }}><Flag size={14} aria-hidden style={{ verticalAlign: -2 }} /> What should it achieve?</span>
          {typedGoals.map((g, i) => (
            <div key={i} className="row goal-row" style={{ gap: 8 }}>
              <select className="input" style={{ width: "auto" }} aria-label={`Goal ${i + 1} category`} value={g.category} onChange={(e) => setGoal(i, { category: e.target.value as GoalCategory })}>
                {GOAL_CATEGORIES.filter((c) => c.key !== "engineering").map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
              <input className="input grow" aria-label={`Goal ${i + 1}`} value={g.text} maxLength={200} placeholder={GOAL_CATEGORIES.find((c) => c.key === g.category)!.hint} onChange={(e) => setGoal(i, { text: e.target.value })} />
              <label className="check tiny" title="The goal the PRD measures success by">
                <input type="radio" name="main-goal" checked={g.main} onChange={() => setGoal(i, { main: true })} /> Main
              </label>
              <button type="button" className="tb" aria-label={`Remove goal ${i + 1}`} onClick={() => setTypedGoals((gs) => gs.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>
          ))}
          <div className="row-wrap" style={{ gap: 6 }}>
            {typedGoals.length < 10 && (
              <button type="button" className="btn btn-sm" onClick={() => setTypedGoals((gs) => [...gs, { category: "business", text: "", main: gs.length === 0 }])}>
                <Plus size={13} aria-hidden /> Add a goal
              </button>
            )}
            {goals.filter((g) => !typedGoals.some((t) => t.text === g.title)).slice(0, 5).map((g) => (
              <button key={g.id} type="button" className="chip" title={g.why} onClick={() => setTypedGoals((gs) => [...gs, { category: g.category ?? "business", text: g.title, main: gs.length === 0 }])}>
                <Plus size={12} aria-hidden /> {g.title}
              </button>
            ))}
          </div>
          <span className="tiny muted">
            Optional. Type your own or add a company goal. Left empty, the agent picks the company goal this serves most and says which.
            {principles.length > 0 && <> Every run also meets the engineering principles ({principles.map((p) => p.title).join(", ")}): they set the bar for the NFRs.</>}
          </span>
        </div>
        <label className="stack" style={{ gap: 6 }} htmlFor="markets">
          <span className="small" style={{ fontWeight: 500 }}><Globe size={14} aria-hidden style={{ verticalAlign: -2 }} /> Which markets?</span>
          <input id="markets" className="input" value={marketsText} onChange={(e) => setMarketsText(e.target.value)} placeholder="For example: India, UK" aria-describedby="markets-help" />
          <span id="markets-help" className="tiny muted">Optional. Separate them with commas. Left empty, the agent works them out from the idea and the product.</span>
          {markets.length > 0 && (
            <span className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Markets">
              {markets.map((m) => <span key={m} className="pill t-stone">{m}</span>)}
            </span>
          )}
        </label>
      </div>

      <h2 className="h2" style={{ marginTop: 30 }}>
        How should it run?
      </h2>
      <p className="small muted" style={{ margin: "4px 0 12px" }}>
        You can pause or switch at any time.
      </p>
      <div className="modes" role="group" aria-label="How the run proceeds">
        {MODES.map((o) => (
          <button key={o.key} type="button" className="mode" aria-pressed={mode === o.key} onClick={() => setMode(o.key)}>
            <b>
              <o.Icon size={15} aria-hidden /> {o.title}
            </b>
            <span>{o.text}</span>
          </button>
        ))}
      </div>
      {mode === "custom" && (
        <div className="pause-grid" role="group" aria-label="Pause after these stages">
          {stagesFor(flow).filter((s) => s.live && (startFrom === "idea" || s.number > 0)).map((s) => (
            <label key={s.number} className="check">
              <input type="checkbox" checked={pauseAfter.includes(s.number)} onChange={() => togglePause(s.number)} />
              {s.number} · {s.name}
            </label>
          ))}
          <p className="tiny muted" style={{ gridColumn: "1 / -1", margin: 0 }}>
            Architecture and the stages after it are coming soon. For now a run finishes when Design is approved.
          </p>
        </div>
      )}

      <CostEstimate />
      {m.isError && (
        <div style={{ marginTop: 16 }}>
          <ErrorBox error={m.error} />
        </div>
      )}
      <div className="row" style={{ marginTop: 28, justifyContent: "flex-end" }}>
        {missing && <span className={tried ? "small missing-note" : "small muted"}>{missing} to start</span>}
        <button className="btn btn-brand btn-lg" type="submit" disabled={m.isPending} aria-disabled={!ok || undefined}>
          {m.isPending ? "Starting…" : "Start run"} <ArrowRight size={16} aria-hidden />
        </button>
      </div>
      <p className="tiny muted" style={{ textAlign: "right", marginTop: 8 }}>
        <kbd>⌘</kbd> <kbd>Enter</kbd> to start
      </p>
    </form>
  );
}


/** What this run will likely cost, before it starts. Hidden if the budget can't be read. */
function CostEstimate() {
  const { api } = useSession();
  const q = useQuery({ queryKey: ["budget"], queryFn: api.getBudget, retry: false });
  if (!q.data) return null;
  const e = estimate(q.data);
  return (
    <div className="row small" style={{ marginTop: 24, gap: 10, alignItems: "flex-start" }} aria-label="Cost estimate">
      <Coins size={16} aria-hidden style={{ flex: "none", marginTop: 2, color: "var(--ink-3)" }} />
      <span>
        <b>Cost: {e.headline}</b>
        <span className="muted"> · {e.detail}</span>
      </span>
    </div>
  );
}
