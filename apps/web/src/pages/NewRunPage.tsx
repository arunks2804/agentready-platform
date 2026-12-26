import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Eye, FileText, Lightbulb, Package, SlidersHorizontal, Upload, Zap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { CreateRun, Mode } from "../api/client";
import { ErrorBox } from "../components/ui";
import { PRD_TEMPLATE, titleFromPrd } from "../prdTemplate";
import { useSession } from "../session";
import { STAGES } from "../stages";
import { useToast } from "../toast";

const MAX_PRD = 200_000;
const MAX_BRIEF = 5000;
// Where "Custom" pauses by default: the human checkpoints.
const DEFAULT_PAUSE = [0, 1, 2, 3, 6, 11, 12];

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
  const [startFrom, setStartFrom] = useState<"idea" | "prd">(params.get("from") === "prd" ? "prd" : "idea");
  const [title, setTitleRaw] = useState("");
  const [titleTyped, setTitleTyped] = useState(false); // once people type a title, the PRD no longer fills it
  const setTitle = (t: string) => (setTitleRaw(t), setTitleTyped(true));
  const [brief, setBrief] = useState("");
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
  const [productId, setProductId] = useState(params.get("product") ?? "");
  const product = products.data?.find((p) => p.id === productId);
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
    const body: CreateRun = { title: title.trim(), start_from: startFrom, mode };
    if (productId) body.product_id = productId;
    if (startFrom === "idea") body.brief = brief.trim();
    else body.prd = prd;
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
    (startFrom === "idea" ? brief.trim().length >= 10 && brief.length <= MAX_BRIEF : !!prd.trim() && !untouched && prd.length <= MAX_PRD);
  const missing = needsProduct ? "Pick the product" : !title.trim() ? "Give it a title" : startFrom === "idea" ? (brief.trim().length < 10 ? "Describe the idea" : "") : untouched ? "Fill in the PRD" : "";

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

      <div className="choices" role="group" aria-label="Start from" style={{ marginTop: 18 }}>
        <button type="button" className="choice" aria-pressed={startFrom === "idea"} onClick={() => setStartFrom("idea")}>
          <span className="tick">{startFrom === "idea" && <Check size={13} aria-hidden />}</span>
          <span className="choice-icon">
            <Lightbulb size={20} aria-hidden />
          </span>
          <h3>An idea</h3>
          <p>The Research Agent searches the web and writes the MRD section by section (market size, segments, personas and more). Then the PRD is written from it.</p>
        </button>
        <button type="button" className="choice" aria-pressed={startFrom === "prd"} onClick={() => setStartFrom("prd")}>
          <span className="tick">{startFrom === "prd" && <Check size={13} aria-hidden />}</span>
          <span className="choice-icon">
            <FileText size={20} aria-hidden />
          </span>
          <h3>A PRD</h3>
          <p>Paste or load a PRD. The agent maps it into the PRD template and fills any gaps as assumptions.</p>
        </button>
      </div>

      <div className="card card-pad" style={{ marginTop: 18 }}>
        <label className="visually-hidden" htmlFor="title">
          Title
        </label>
        <input id="title" className="input input-title" placeholder="Untitled run" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus />
        <div className="divider" />
        {startFrom === "idea" ? (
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

