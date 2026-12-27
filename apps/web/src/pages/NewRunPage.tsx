import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Box, Check, Eye, FileText, Flag, Globe, Layers, Lightbulb, Link2, Package, Puzzle, Search, SlidersHorizontal, Upload, Zap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { CreateRun, Mode, RunKind, StartFrom } from "../api/client";
import { ErrorBox } from "../components/ui";
import { PRD_TEMPLATE, titleFromPrd } from "../prdTemplate";
import { useSession } from "../session";
import { STAGES } from "../stages";
import { useToast } from "../toast";
import { parseMarkets, readPrefill } from "../newRunLink";

const MAX_PRD = 200_000;
const MAX_BRIEF = 5000;
// Where "Custom" pauses by default: the human checkpoints.
const DEFAULT_PAUSE = [0, 1, 2, 3, 6, 11, 12];

const KINDS: { key: RunKind; title: string; text: string; Icon: typeof Eye }[] = [
  { key: "product", title: "A new product", text: "Something new to the company. Usually starts with market research.", Icon: Box },
  { key: "initiative", title: "An initiative", text: "A bigger push toward a company goal, made of several features.", Icon: Layers },
  { key: "feature", title: "A feature", text: "One feature of an existing product. Most go straight to the PRD.", Icon: Puzzle },
];

const STARTS: { key: StartFrom; title: string; text: string; Icon: typeof Eye }[] = [
  { key: "idea", title: "Research the market first", text: "The Research Agent searches the web and writes the MRD section by section (market size, segments, personas and more). Then the PRD is written from it.", Icon: Search },
  { key: "brief", title: "Straight to the PRD", text: "No market research. The agent writes the PRD from your idea, the product and the goal, and marks what it inferred as assumptions for you to confirm.", Icon: Lightbulb },
  { key: "prd", title: "I have a PRD", text: "Paste or load a PRD. The agent maps it into the PRD template and fills any gaps as assumptions.", Icon: FileText },
];

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Where each kind of run usually starts. People can pick any start. */
const suggestedStart = (k: RunKind): StartFrom => (k === "feature" ? "brief" : "idea");

const MODES: { key: Mode; title: string; text: string; Icon: typeof Eye }[] = [
  { key: "review", title: "Review each stage", text: "Pauses after every stage. Change anything before it moves on.", Icon: Eye },
  { key: "autopilot", title: "Autopilot", text: "Runs end to end. Still stops when information is missing.", Icon: Zap },
  { key: "custom", title: "Custom", text: "You choose where it pauses for approval.", Icon: SlidersHorizontal },
];

export function NewRunPage() {
  const { api, has } = useSession();
  const nav = useNavigate();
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
  const [goalId, setGoalId] = useState(pre.goal ?? "");
  const [marketsText, setMarketsText] = useState(pre.markets?.join(", ") ?? "");
  const [prd, setPrdRaw] = useState(PRD_TEMPLATE);
  const setPrd = (text: string) => {
    setPrdRaw(text);
    const t = titleFromPrd(text);
    if (!titleTyped && t) setTitleRaw(t);
  };
  const [mode, setMode] = useState<Mode>("review");
  const [pauseAfter, setPauseAfter] = useState<number[]>(DEFAULT_PAUSE);
  const products = useQuery({ queryKey: ["products"], queryFn: api.listProducts });
  const systems = useQuery({ queryKey: ["design-systems"], queryFn: api.listDesignSystems });
  const company = useQuery({ queryKey: ["company"], queryFn: api.getCompany });
  const goals = company.data?.goals ?? [];
  const origin = useQuery({ queryKey: ["run", pre.fromRun], queryFn: () => api.getRun(pre.fromRun!), enabled: !!pre.fromRun });
  const [productId, setProductId] = useState(pre.product ?? "");
  const product = products.data?.find((p) => p.id === productId);
  const kind: RunKind = kindPicked ?? (product?.kind === "new" ? "product" : "feature");
  const startFrom: StartFrom = startPicked ?? suggestedStart(kind);
  const markets = parseMarkets(marketsText);
  const fromIdea = startFrom !== "prd";
  const productDS = product?.design_system && systems.data?.find((d) => d.id === product.design_system!.id);
  const m = useMutation({
    mutationFn: (body: CreateRun) => api.createRun(body),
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
    if (!ok) return;
    const body: CreateRun = { title: title.trim(), start_from: startFrom, mode, kind };
    if (productId) body.product_id = productId;
    if (fromIdea) body.brief = brief.trim();
    else body.prd = prd;
    if (goalId) body.goal_id = goalId;
    if (markets.length) body.markets = markets;
    if (pre.fromRun || pre.note) body.origin = { ...(pre.fromRun ? { run_id: pre.fromRun } : {}), ...(pre.note ? { note: pre.note } : {}) };
    if (mode === "custom") body.pause_after = pauseAfter;
    m.mutate(body);
  }
  const togglePause = (n: number) => setPauseAfter((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n].sort((a, b) => a - b)));
  const untouched = prd.trim() === PRD_TEMPLATE.trim();
  const words = prd.trim() ? prd.trim().split(/\s+/).length : 0;
  const needsProduct = (products.data?.length ?? 0) > 0 && !productId;
  const ok =
    !needsProduct &&
    !!title.trim() &&
    (fromIdea ? brief.trim().length >= 10 && brief.length <= MAX_BRIEF : !!prd.trim() && !untouched && prd.length <= MAX_PRD);
  const missing = needsProduct ? "Pick the product" : !title.trim() ? "Give it a title" : fromIdea ? (brief.trim().length < 10 ? "Describe the idea" : "") : untouched ? "Fill in the PRD" : "";
  const suggested = suggestedStart(kind);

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

      <div className="card card-pad stack" style={{ marginTop: 28, gap: 8 }}>
        <label className="stack" style={{ gap: 6 }} htmlFor="product">
          <span className="small" style={{ fontWeight: 500 }}><Package size={14} aria-hidden style={{ verticalAlign: -2 }} /> Which product is it for?</span>
          <select id="product" className="input" value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="" disabled>Pick a product</option>
            {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {product && (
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
        How should it start?
      </h2>
      <div className="choices choices-3" role="group" aria-label="How it starts" style={{ marginTop: 10 }}>
        {STARTS.map((o) => (
          <button key={o.key} type="button" className="choice" aria-pressed={startFrom === o.key} onClick={() => setStartPicked(o.key)}>
            <span className="tick">{startFrom === o.key && <Check size={13} aria-hidden />}</span>
            <span className="choice-icon">
              <o.Icon size={20} aria-hidden />
            </span>
            <h3>{o.title}</h3>
            {o.key === suggested && <span className="pill t-lav choice-tag">Suggested for {lowerFirst(KINDS.find((k) => k.key === kind)!.title)}</span>}
            <p>{o.text}</p>
          </button>
        ))}
      </div>

      <div className="card card-pad" style={{ marginTop: 18 }}>
        <label className="visually-hidden" htmlFor="title">
          Title
        </label>
        <input id="title" className="input input-title" placeholder="Untitled run" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus />
        <div className="divider" />
        {fromIdea ? (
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
              placeholder="Who has the problem, and what is it? For example: online merchants can't send customers a receipt for a card payment, so support re-sends them by hand."
            />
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
            <textarea id="prd" className="input mono" style={{ marginTop: 8 }} rows={20} value={prd} onChange={(e) => setPrd(e.target.value)} aria-describedby="prd-help" />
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
        <label className="stack" style={{ gap: 6 }} htmlFor="goal">
          <span className="small" style={{ fontWeight: 500 }}><Flag size={14} aria-hidden style={{ verticalAlign: -2 }} /> Which company goal does it serve?</span>
          <select id="goal" className="input" value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-describedby="goal-help">
            <option value="">Let the agent pick</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
          <span id="goal-help" className="tiny muted">Optional. Left to the agent, it picks the goal this serves most and says which.</span>
        </label>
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
          {STAGES.filter((s) => startFrom === "idea" || s.number > 0).map((s) => (
            <label key={s.number} className="check">
              <input type="checkbox" checked={pauseAfter.includes(s.number)} onChange={() => togglePause(s.number)} />
              {s.number} · {s.name}
            </label>
          ))}
        </div>
      )}

      {m.isError && (
        <div style={{ marginTop: 16 }}>
          <ErrorBox error={m.error} />
        </div>
      )}
      <div className="row" style={{ marginTop: 28, justifyContent: "flex-end" }}>
        {missing && <span className="small muted">{missing} to start</span>}
        <button className="btn btn-brand btn-lg" type="submit" disabled={m.isPending || !ok}>
          {m.isPending ? "Starting…" : "Start run"} <ArrowRight size={16} aria-hidden />
        </button>
      </div>
      <p className="tiny muted" style={{ textAlign: "right", marginTop: 8 }}>
        <kbd>⌘</kbd> <kbd>Enter</kbd> to start
      </p>
    </form>
  );
}

