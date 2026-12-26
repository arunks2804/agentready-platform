// The shadcn/ui foundation for prototypes: React + shadcn/ui components + a SQLite database, as one script that
// runs inside the sandboxed frame. It speaks the same messages as kit.js (proto:ready/init/save/screen/error/go),
// so the host (PrototypeFrame) doesn't care which foundation a prototype uses.
// Agents write screens with `html` (htm: JSX-like tagged templates, no build step).
import htm from "htm";
import * as Icons from "./icons";
import * as React from "react";
import { createRoot } from "react-dom/client";
import * as C from "./components";
import * as Spatial from "./spatial";
import * as Content from "./content";
import * as Nav from "./nav";
import * as Inputs from "./inputs";
import * as AppKit from "./appkit";

// Agents write plain HTML attributes (class, for); React and the components expect className and htmlFor.
function h(type: React.ElementType, props: Record<string, unknown> | null, ...children: React.ReactNode[]) {
  if (props && ("class" in props || "for" in props)) {
    const { class: cls, for: htmlFor, ...rest } = props;
    props = { ...rest, ...(cls !== undefined ? { className: cls } : {}), ...(htmlFor !== undefined ? { htmlFor } : {}) };
  }
  return React.createElement(type, props, ...children);
}
const html = htm.bind(h);
type Params = Record<string, unknown>;
type Screen = { title: string; nav?: string; render: (params: Params) => React.ReactNode };
type NavItem = { id: string; label: string; icon?: keyof typeof Icons; count?: () => number };
type AppConfig = { title: string; brand?: string; user?: string; home: string; nav: NavItem[] };

declare global {
  interface Window {
    initSqlJs: (o: { wasmBinary: ArrayBuffer }) => Promise<{ Database: new (b?: Uint8Array) => SqlDb }>;
    __APP__?: (ui: unknown) => void;
    /** the design system's map sources, for prototypes (the gallery gets them live from the host) */
    __MAPS__?: Spatial.MapSource[];
  }
}
interface SqlDb {
  exec(sql: string, params?: unknown[]): { columns: string[]; values: unknown[][] }[];
  run(sql: string, params?: unknown[]): void;
  export(): Uint8Array;
}

const post = (msg: unknown, transfer?: Transferable[]) => parent.postMessage(msg, "*", transfer);

// ---------- database: every write saves (debounced) and re-renders the screens that read it ----------
let sql: SqlDb | null = null;
let version = 0;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const changed = () => {
  version++;
  listeners.forEach((l) => l());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!sql) return;
    const bytes = sql.export();
    post({ type: "proto:save", bytes }, [bytes.buffer]);
  }, 250);
};
const rows = (q: string, params: unknown[] = []) => {
  if (!sql) return [];
  const [r] = sql.exec(q, params);
  return r ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]))) : [];
};
const db = {
  all: rows,
  get: (q: string, p: unknown[] = []) => rows(q, p)[0] ?? null,
  value: (q: string, p: unknown[] = []) => {
    const r = rows(q, p)[0];
    return r ? Object.values(r)[0] : null;
  },
  /** Runs a write, saves, and returns the new row id. */
  run: (q: string, p: unknown[] = []) => {
    sql!.run(q, p);
    const id = rows("SELECT last_insert_rowid() AS id")[0]?.id as number;
    changed();
    return id;
  },
};
/** Re-runs `read` whenever the database changes. */
function useDb<T>(read: () => T): T {
  const v = React.useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    () => version,
  );
  // `read` is a fresh closure each render; the database version is what decides when to re-read.
  return React.useMemo(read, [v]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------- navigation ----------
let config: AppConfig | null = null;
const screens: Record<string, Screen> = {};
let route = { id: "", params: {} as Params };
const routeListeners = new Set<() => void>();
function go(id: string, params: Params = {}) {
  if (!screens[id]) return;
  route = { id, params };
  routeListeners.forEach((l) => l());
  post({ type: "proto:screen", id, title: screens[id].title });
  document.getElementById("main")?.scrollTo?.({ top: 0 });
}
const useRoute = () => React.useSyncExternalStore((cb) => (routeListeners.add(cb), () => routeListeners.delete(cb)), () => route);

// ---------- toasts ----------
type Toast = { id: number; text: string; tone: "default" | "success" | "destructive" };
let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
function toast(text: string, opts: { tone?: Toast["tone"] } = {}) {
  const t = { id: Date.now() + Math.random(), text, tone: opts.tone ?? "default" };
  toasts = [...toasts, t];
  toastListeners.forEach((l) => l());
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    toastListeners.forEach((l) => l());
  }, 3800);
}
function Toaster() {
  const list = React.useSyncExternalStore((cb) => (toastListeners.add(cb), () => toastListeners.delete(cb)), () => toasts);
  return (
    <div data-slot="toaster" className="pointer-events-none fixed right-4 bottom-4 z-[60] flex flex-col gap-2 max-md:right-3 max-md:bottom-20 max-md:left-3" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} data-slot="toast" data-tone={t.tone} className={C.cn("pointer-events-auto flex items-center gap-2 rounded-lg border px-4 py-3 text-sm shadow-lg", t.tone === "destructive" ? "border-destructive/30 bg-destructive-soft text-destructive" : t.tone === "success" ? "border-success/30 bg-success-soft text-success" : "border-border bg-popover text-popover-foreground")}>
          {t.tone === "destructive" ? <Icons.CircleAlert className="size-4" /> : <Icons.CircleCheck className="size-4" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}

// ---------- app shell: sidebar on desktop, bottom tabs on phones ----------
function Shell() {
  const r = useRoute();
  useDb(() => null); // nav counts follow the data
  if (!config) return null;
  const screen = screens[r.id];
  const active = screen?.nav ?? r.id;
  const Icon = (name?: keyof typeof Icons) => {
    const I = (name && (Icons[name] as React.ComponentType<{ className?: string }>)) || Icons.Circle;
    return <I className="size-4" />;
  };
  return (
    <div className="flex h-dvh bg-background font-body text-foreground">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-sidebar md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div data-slot="brand-mark" aria-hidden="true" className="flex size-8 items-center justify-center rounded-md bg-primary font-heading text-sm font-semibold text-primary-foreground">{config.brand ?? config.title[0]}</div>
          <div className="font-heading font-semibold">{config.title}</div>
        </div>
        <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
          {config.nav.map((n) => {
            const count = n.count?.() || 0;
            return (
              <button key={n.id} onClick={() => go(n.id)} aria-current={active === n.id ? "page" : undefined} className={C.cn("flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", active === n.id ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}>
                {Icon(n.icon)}
                <span className="flex-1 text-left">{n.label}</span>
                {count > 0 && <C.Badge variant="destructive" className="px-1.5">{count}</C.Badge>}
              </button>
            );
          })}
        </nav>
        {config.user && (
          <div className="mt-auto flex items-center gap-2.5 border-t border-border px-5 py-4 text-sm">
            <C.Avatar name={config.user} />
            <span className="truncate">{config.user}</span>
          </div>
        )}
      </aside>
      <main id="main" className="min-w-0 flex-1 overflow-y-auto pb-20 md:pb-0">
        <div className="mx-auto w-full max-w-6xl px-5 py-7 md:px-8">{screen ? screen.render(r.params) : null}</div>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background md:hidden" aria-label="Main">
        {config.nav.map((n) => (
          <button key={n.id} onClick={() => go(n.id)} aria-current={active === n.id ? "page" : undefined} className={C.cn("flex flex-1 cursor-pointer flex-col items-center gap-1 py-2.5 text-[11px]", active === n.id ? "font-medium text-link" : "text-muted-foreground")}>
            {Icon(n.icon)}
            {n.label}
          </button>
        ))}
      </nav>
      <Toaster />
    </div>
  );
}

const fmt = {
  money: (cents: number, cur = "EUR") => new Intl.NumberFormat("en-GB", { style: "currency", currency: cur }).format((cents || 0) / 100),
  date: (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""),
  time: (iso?: string) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""),
  ago: (iso?: string) => {
    if (!iso) return "";
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    return s < 45 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
  },
  plural: (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`,
  pct: (x: number) => `${Math.round(x * 100)}%`,
};

const ui = {
  foundation: "shadcn" as const,
  React,
  html,
  ...C,
  ...Spatial,
  ...Content,
  ...Nav,
  ...Inputs,
  ...AppKit,
  icons: Icons,
  db,
  useDb,
  fmt,
  toast,
  go,
  /** Gallery only: tell the host which component the designer wants to edit. */
  select: (id: string) => post({ type: "proto:select", id }),
  /** Gallery only: data the host updates live (e.g. edited domain items), with a fallback until it arrives. */
  useHost,
  now: () => new Date().toISOString(),
  sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)),
  /** Defines the app shell and its navigation. */
  app(c: AppConfig) {
    config = c;
  },
  /** Defines a screen. `render(params)` returns markup made with `html`. */
  screen(id: string, s: Screen) {
    screens[id] = { ...s, render: (p) => React.createElement(Render, { s, p, key: id }) };
  },
};
// Each screen renders as its own component, so it can use hooks (useState, useDb).
function Render({ s, p }: { s: Screen; p: Params }) {
  return <>{s.render(p)}</>;
}

// ---------- host updates for the component library: live styles, data and the selected component ----------
// These change the running page without a reload, so the designer keeps their place while editing.
const host: Record<string, unknown> = {};
const hostListeners = new Set<() => void>();
function useHost<T>(key: string, fallback: T): T {
  const v = React.useSyncExternalStore((cb) => (hostListeners.add(cb), () => hostListeners.delete(cb)), () => host[key]);
  return (v as T) ?? fallback;
}
// Map tiles: the sandbox has no network, so it asks the host, which fetches them through the platform and hands
// back data: URLs. Each tile is asked for once.
const tiles = new Map<string, Promise<string | null>>();
const tileWaiters = new Map<string, (url: string | null) => void>();
Spatial.configureSpatial({
  tile: (source, z, x, y) => {
    const key = `${source}/${z}/${x}/${y}`;
    let p = tiles.get(key);
    if (!p) {
      p = new Promise((resolve) => {
        tileWaiters.set(key, resolve);
        setTimeout(() => tileWaiters.get(key)?.(null), 20000);
      });
      tiles.set(key, p);
      post({ type: "proto:tile", key, source, z, x, y });
    }
    return p;
  },
  useSources: () => useHost<Spatial.MapSource[]>("maps", window.__MAPS__ ?? DEFAULT_MAPS),
});
const DEFAULT_MAPS: Spatial.MapSource[] = [
  { id: "world", name: "World (offline)", kind: "builtin", use: "map", builtin: "world" },
  { id: "sample_floor", name: "Sample floor", kind: "builtin", use: "floor", builtin: "sample_floor" },
];
function styleTag(id: string) {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = id;
    document.head.appendChild(el);
  }
  return el;
}
function highlight(id: string | null, scroll: boolean) {
  const safe = id && /^[a-z][a-z0-9-]*$/.test(id) ? id : null;
  styleTag("ds-selected").textContent = safe
    ? `[data-component="${safe}"]>.ds-demo{outline:2px solid var(--ds-ring);outline-offset:3px}[data-component="${safe}"] .ds-name{color:var(--ds-link)}`
    : "";
  if (!safe || !scroll) return;
  let tries = 0;
  const find = () => {
    const el = document.querySelector(`[data-component="${safe}"]`);
    if (el) el.scrollIntoView({ block: "start" });
    else if (tries++ < 180) requestAnimationFrame(find); // the app may still be starting
  };
  requestAnimationFrame(find);
}

window.addEventListener("message", async (e) => {
  if (e.source !== parent || !e.data) return;
  if (e.data.type === "proto:go") return go(e.data.id);
  if (e.data.type === "proto:tile" && typeof e.data.key === "string") {
    const url = typeof e.data.url === "string" && e.data.url.startsWith("data:image/") ? e.data.url : null;
    tileWaiters.get(e.data.key)?.(url);
    return void tileWaiters.delete(e.data.key);
  }
  if (e.data.type === "proto:css") return void (styleTag("ds-components").textContent = String(e.data.css ?? ""));
  if (e.data.type === "proto:highlight") return highlight(e.data.id ?? null, !!e.data.scroll);
  if (e.data.type === "proto:data" && e.data.key) {
    host[String(e.data.key)] = e.data.value;
    return hostListeners.forEach((l) => l());
  }
  if (e.data.type !== "proto:init") return;
  const { wasm, bytes, schema, seed, screen } = e.data;
  try {
    const SQL = await window.initSqlJs({ wasmBinary: wasm });
    sql = new SQL.Database(bytes ?? undefined);
    if (!bytes) {
      if (schema) sql.exec(schema);
      if (seed) sql.exec(seed);
    }
    window.__APP__?.(ui);
    if (!config) throw new Error("The prototype never called ui.app(...)");
    const start = screen && screens[screen] ? screen : config.home;
    createRoot(document.getElementById("app")!).render(<Shell />);
    go(start);
    if (!bytes) changed();
  } catch (err) {
    post({ type: "proto:error", message: String((err as Error)?.message || err) });
  }
});
styleTag("ds-spatial").textContent = Spatial.SPATIAL_CSS + Inputs.INPUTS_CSS;
// Component styles come after the spatial defaults, so a style option wins.
document.head.appendChild(styleTag("ds-components"));
post({ type: "proto:ready" });
