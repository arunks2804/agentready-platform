// Runs an agent-built prototype safely: a sandboxed iframe (scripts only, opaque origin, so it can't touch this
// app, its cookies or its storage) with a Content-Security-Policy that blocks every network request. The frame loads
// public/proto-frame.html, which has its own strict rules (nginx.conf), and writes in the document this side sends.
// The host hands it SQLite (WebAssembly) and its saved database; the prototype sends each change back,
// and the host keeps it in IndexedDB so the data survives reloads.
import { Maximize2, Minimize2, Monitor, MousePointerClick, RotateCcw, Smartphone } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import type { Prototype } from "../api/outputs";
import { buildSrcdoc } from "./srcdoc";

const DESKTOP_W = 1024;

// ---- tiny IndexedDB store for prototype databases ----
const DB = "agentready-prototypes";
function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("dbs");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function load(key: string): Promise<Uint8Array | undefined> {
  try {
    const d = await idb();
    return await new Promise((res) => {
      const q = d.transaction("dbs").objectStore("dbs").get(key);
      q.onsuccess = () => res(q.result as Uint8Array | undefined);
      q.onerror = () => res(undefined);
    });
  } catch {
    return undefined;
  }
}
async function store(key: string, bytes: Uint8Array | null) {
  try {
    const d = await idb();
    const s = d.transaction("dbs", "readwrite").objectStore("dbs");
    if (bytes) s.put(bytes, key);
    else s.delete(key);
  } catch {
    /* storage unavailable: the prototype still works for this visit */
  }
}

// ---- map tiles: the sandbox can't reach the network, so the host fetches tiles through the platform ----
export type TileLoader = (provider: string, z: number, x: number, y: number) => Promise<string | null>;
const tileCache = new Map<string, Promise<string | null>>();
let inFlight = 0;
const queue: (() => void)[] = [];
function limited<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise((resolve) => {
    const run = () => {
      inFlight++;
      void fn().then(resolve).finally(() => {
        inFlight--;
        queue.shift()?.();
      });
    };
    if (inFlight < 6) run();
    else queue.push(run);
  });
}
function cachedTile(load: TileLoader, provider: string, z: number, x: number, y: number) {
  const key = `${provider}/${z}/${x}/${y}`;
  let p = tileCache.get(key);
  if (!p) {
    p = limited(() => load(provider, z, x, y));
    tileCache.set(key, p);
    if (tileCache.size > 800) tileCache.delete(tileCache.keys().next().value!);
  }
  return p;
}
const isInt = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

let wasmCache: Promise<ArrayBuffer> | null = null;
const wasm = () => (wasmCache ??= fetch(wasmUrl).then((r) => r.arrayBuffer()));

export function PrototypeFrame({
  p,
  storageKey,
  onScreen,
  height,
  noData,
  goTo,
  onSelect,
  liveCss,
  liveData,
  highlight,
  loadTile,
}: {
  p: Prototype;
  storageKey: string;
  onScreen?: (screen: { id: string; title: string }) => void;
  height?: number;
  noData?: boolean;
  /** Open this screen in the prototype (the component library uses it to show the component being edited). */
  goTo?: { id: string; n: number };
  /** The component library's Edit buttons report which component to edit. */
  onSelect?: (id: string) => void;
  /** Component styles applied to the running page without a reload, so the designer keeps their place. */
  liveCss?: string;
  /** Data the gallery reads live (ui.useHost), e.g. edited domain items. */
  liveData?: Record<string, unknown>;
  /** The component to outline in the gallery; scroll brings it into view. */
  highlight?: { id: string | null; scroll: boolean };
  /** Fetches map tiles for the preview's maps (through the platform); without it, maps use their offline base. */
  loadTile?: TileLoader;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 }); // the stage's size, to scale a desktop preview that doesn't fit
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [full, setFull] = useState(false);
  const [boot, setBoot] = useState(0); // bump to restart with fresh data
  const [screen, setScreen] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());
  const srcdoc = useMemo(() => buildSrcdoc(p), [p]);
  const docKey = useMemo(() => hash(srcdoc), [srcdoc]); // a new prototype reloads the frame
  const lastScreen = useRef<string | undefined>(undefined);
  const live = useRef({ liveCss, liveData, highlight });
  live.current = { liveCss, liveData, highlight };
  const send = useCallback((msg: unknown) => frame.current?.contentWindow?.postMessage(msg, "*"), []);
  const sendLive = useCallback(() => {
    const { liveCss: css, liveData: data, highlight: hl } = live.current;
    if (css !== undefined) send({ type: "proto:css", css });
    for (const [key, value] of Object.entries(data ?? {})) send({ type: "proto:data", key, value });
    if (hl) send({ type: "proto:highlight", id: hl.id, scroll: true }); // after a restart, bring the selected component back into view
  }, [send]);

  const init = useCallback(async () => {
    const win = frame.current?.contentWindow;
    if (!win) return;
    const [bin, saved] = await Promise.all([wasm(), load(storageKey)]);
    const copy = bin.slice(0);
    win.postMessage({ type: "proto:init", wasm: copy, bytes: saved ?? null, schema: p.schema_sql, seed: p.seed_sql, screen: lastScreen.current }, "*", [copy]);
  }, [p, storageKey]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data.type !== "string") return;
      const d = e.data as { type: string; id?: string; title?: string; bytes?: Uint8Array; message?: string };
      if (d.type === "proto:frame") {
        // The preview's page is up: hand it the prototype to write in (see public/proto-frame.html).
        send({ type: "proto:doc", html: srcdoc });
        return;
      }
      if (d.type === "proto:ready") {
        sendLive();
        void init();
      }
      else if (d.type === "proto:save" && d.bytes instanceof Uint8Array) void store(storageKey, d.bytes);
      else if (d.type === "proto:screen" && d.id) {
        const s = { id: d.id, title: String(d.title ?? d.id) };
        lastScreen.current = s.id;
        setScreen(s);
        onScreen?.(s);
      } else if (d.type === "proto:select" && d.id) onSelect?.(d.id);
      else if (d.type === "proto:tile") {
        const t = e.data as { key?: unknown; source?: unknown; z?: unknown; x?: unknown; y?: unknown };
        if (typeof t.key !== "string" || typeof t.source !== "string" || !/^[a-z0-9-]{1,40}$/.test(t.source) || !isInt(t.z, 19)) return;
        const max = 2 ** (t.z as number) - 1;
        if (!isInt(t.x, max) || !isInt(t.y, max)) return;
        const reply = (url: string | null) => send({ type: "proto:tile", key: t.key, url });
        if (!loadTile) return reply(null);
        void cachedTile(loadTile, t.source, t.z as number, t.x as number, t.y as number).then(reply);
      }
      else if (d.type === "proto:error") setError(String(d.message));
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [init, storageKey, onScreen, onSelect, sendLive, loadTile, send, srcdoc]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => void (liveCss !== undefined && send({ type: "proto:css", css: liveCss })), [liveCss, send]);
  useEffect(() => {
    for (const [key, value] of Object.entries(liveData ?? {})) send({ type: "proto:data", key, value });
  }, [liveData, send]);
  useEffect(() => void (highlight && send({ type: "proto:highlight", id: highlight.id, scroll: highlight.scroll })), [highlight, send]);

  useEffect(() => {
    if (!goTo) return;
    lastScreen.current = goTo.id; // also where the next restart lands
    frame.current?.contentWindow?.postMessage({ type: "proto:go", id: goTo.id }, "*");
  }, [goTo]);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  const reset = async () => {
    await store(storageKey, null);
    lastScreen.current = undefined;
    setError(null);
    setBoot((b) => b + 1);
  };

  // "Desktop" means a desktop layout: below DESKTOP_W the page would switch to its phone layout, so render it at
  // DESKTOP_W and scale it down to fit instead. Clicks still land where they look.
  const scale = device === "desktop" && box.w > 0 && box.w < DESKTOP_W ? box.w / DESKTOP_W : 1;
  const frameH = full ? box.h : (height ?? 720);
  const frameStyle: React.CSSProperties | undefined =
    device !== "desktop" ? undefined
    : scale < 1 ? { width: DESKTOP_W, height: frameH / scale, transform: `scale(${scale})`, transformOrigin: "top left", flex: "none", transition: "none" }
    : height && !full ? { height }
    : undefined;
  return (
    <div className={`proto${full ? " proto-full" : ""}`}>
      <div className="proto-bar">
        <span className="proto-dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <span className="proto-url mono" title="Runs in your browser with its own SQLite database. No network.">
          {p.title.toLowerCase().replace(/\s+/g, "-")}{noData ? "" : ".prototype"}{screen ? ` / ${screen.title}` : ""}
        </span>
        <div className="seg seg-sm" role="group" aria-label="Device">
          <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}>
            <Monitor size={13} aria-hidden /> Desktop
          </button>
          <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}>
            <Smartphone size={13} aria-hidden /> Mobile
          </button>
        </div>
        {!noData && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={reset} title="Start again with the sample data">
            <RotateCcw size={14} aria-hidden /> Reset data
          </button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFull(!full)} aria-label={full ? "Exit full screen" : "Full screen"}>
          {full ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
        </button>
      </div>
      <div ref={stage} className={`proto-stage ${device}${scale < 1 ? " scaled" : ""}`} style={scale < 1 && !full ? { height: frameH } : undefined}>
        {error && <div className="proto-error">The prototype stopped: {error}</div>}
        <iframe key={`${boot}-${docKey}`} ref={frame} title={`${p.title} prototype`} sandbox="allow-scripts allow-forms" src="/proto-frame.html" className="proto-frame" style={frameStyle} />
      </div>
      {!full && p.try_this.length > 0 && (
        <div className="proto-try">
          <div className="proto-try-head">
            <MousePointerClick size={15} aria-hidden /> <b>Try this</b>
            <span className="tiny muted">
              {done.size} of {p.try_this.length} · the data is real and stays when you reload
            </span>
          </div>
          <ol>
            {p.try_this.map((t, i) => (
              <li key={i}>
                <label>
                  <input type="checkbox" checked={done.has(i)} onChange={() => setDone((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} /> {t}
                </label>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

/** A short fingerprint of the document (FNV-1a), to tell one prototype from the next. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
