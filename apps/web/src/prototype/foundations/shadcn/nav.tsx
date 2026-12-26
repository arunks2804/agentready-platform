// More navigation and overlays: website bars and footers, phone app bars and tab bars, rails, drawers, sheets, swipe
// rows, command palette, context menus and trees. Overlays open inside the nearest positioned box (`relative`), so a
// phone frame in the gallery keeps them inside the phone. Every part has a data-slot marker for the design system.
import * as React from "react";
import { cn } from "./components";
import * as I from "./icons";

type Icon = React.ComponentType<{ className?: string }>;
type NavItem = { id: string; label: string; icon?: Icon; badge?: number };
const useEsc = (open: boolean, close: () => void) =>
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, close]);

/** A phone-sized box for showing phone patterns on a wide screen. */
export const PhoneFrame = ({ children, label = "Phone", height = 560 }: { children: React.ReactNode; label?: string; height?: number }) => (
  <div aria-label={label} style={{ height }} className="relative mx-auto flex w-[300px] shrink-0 flex-col overflow-hidden rounded-[2rem] border-[6px] border-foreground/85 bg-background shadow-lg">{children}</div>
);

// ---------- web ----------
/** The bar across the top of a website: logo, main links, search and account. */
export function TopNav({ brand, items, active, onSelect, right }: { brand: React.ReactNode; items: NavItem[]; active?: string; onSelect?: (id: string) => void; right?: React.ReactNode }) {
  return (
    <header data-slot="top-nav" className="flex h-14 items-center gap-6 border-b border-border bg-background px-4">
      <div className="font-heading font-semibold">{brand}</div>
      <nav aria-label="Main" className="flex items-center gap-1">
        {items.map((it) => (
          <button key={it.id} type="button" data-slot="top-nav-link" aria-current={it.id === active ? "page" : undefined} onClick={() => onSelect?.(it.id)} className={cn("h-8 cursor-pointer rounded-md px-3 text-sm font-medium text-muted-foreground hover:text-foreground", it.id === active && "text-foreground")}>
            {it.label}
          </button>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2">{right}</div>
    </header>
  );
}

/** The bottom of a website: grouped links, legal line and language. */
export function Footer({ brand, columns, legal }: { brand: React.ReactNode; columns: { title: string; links: string[] }[]; legal: string }) {
  return (
    <footer data-slot="footer" className="grid gap-8 border-t border-border bg-muted/40 px-6 py-8">
      <div className="grid gap-8 sm:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="font-heading font-semibold">{brand}</div>
        {columns.map((c) => (
          <div key={c.title} className="grid content-start gap-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{c.title}</h3>
            {c.links.map((l) => <a key={l} href="#" onClick={(e) => e.preventDefault()} className="text-sm hover:underline">{l}</a>)}
          </div>
        ))}
      </div>
      <div data-slot="footer-legal" className="flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground"><span>{legal}</span><span className="inline-flex items-center gap-1"><I.Globe className="size-3.5" />English</span></div>
    </footer>
  );
}

/** List on the left, the chosen item on the right; on phones they become two screens. */
export function SplitView({ list, detail }: { list: React.ReactNode; detail: React.ReactNode }) {
  return (
    <div data-slot="split-view" className="grid min-h-72 overflow-hidden rounded-xl border border-border md:grid-cols-[minmax(14rem,34%)_1fr]">
      <div data-slot="split-list" className="border-b border-border bg-muted/30 md:border-r md:border-b-0">{list}</div>
      <div className="p-5">{detail}</div>
    </div>
  );
}

/** Press ⌘K, type, and jump to a page or run an action. */
export function CommandPalette({ open, onOpenChange, items }: { open: boolean; onOpenChange: (o: boolean) => void; items: { label: string; group: string; icon?: Icon; keys?: string; run?: () => void }[] }) {
  const [q, setQ] = React.useState("");
  const [at, setAt] = React.useState(0);
  const close = React.useCallback(() => onOpenChange(false), [onOpenChange]);
  useEsc(open, close);
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onOpenChange]);
  if (!open) return null;
  const shown = items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()));
  const groups = [...new Set(shown.map((i) => i.group))];
  const runAt = (i: number) => { shown[i]?.run?.(); close(); };
  return (
    <div className="absolute inset-0 z-50 grid place-items-start justify-center bg-black/40 pt-16" onClick={close}>
      <div data-slot="command" role="dialog" aria-label="Search commands" className="w-[min(32rem,92%)] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-3"><I.Search className="size-4 text-muted-foreground" />
          <input autoFocus aria-label="Type a command or search" placeholder="Type a command or search…" value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }}
            onKeyDown={(e) => { if (e.key === "ArrowDown") setAt((a) => Math.min(shown.length - 1, a + 1)); if (e.key === "ArrowUp") setAt((a) => Math.max(0, a - 1)); if (e.key === "Enter") runAt(at); }}
            className="h-11 flex-1 bg-transparent text-sm outline-none" />
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5" role="listbox">
          {shown.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No results for "{q}".</p>}
          {groups.map((g) => (
            <div key={g}>
              <div className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">{g}</div>
              {shown.filter((i) => i.group === g).map((i) => {
                const n = shown.indexOf(i);
                const Ic = i.icon;
                return (
                  <button key={i.label} type="button" role="option" aria-selected={n === at} data-slot="command-item" onMouseEnter={() => setAt(n)} onClick={() => runAt(n)} className={cn("flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left text-sm", n === at && "bg-accent text-accent-foreground")}>
                    {Ic && <Ic className="size-4 text-muted-foreground" />}{i.label}
                    {i.keys && <span className="ml-auto font-mono text-[11px] text-muted-foreground">{i.keys}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A desktop-style row of menus: File, Edit, View. */
export function Menubar({ menus }: { menus: { label: string; items: { label: string; keys?: string; run?: () => void }[] }[] }) {
  const [open, setOpen] = React.useState<string | null>(null);
  useEsc(open !== null, () => setOpen(null));
  return (
    <div data-slot="menubar" role="menubar" className="relative inline-flex h-9 items-center gap-0.5 rounded-md border border-border bg-background p-1">
      {menus.map((m) => (
        <div key={m.label} className="relative">
          <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={open === m.label} onClick={() => setOpen(open === m.label ? null : m.label)} onMouseEnter={() => open && setOpen(m.label)} className={cn("h-7 cursor-pointer rounded px-2.5 text-sm font-medium", open === m.label && "bg-accent")}>{m.label}</button>
          {open === m.label && (
            <div role="menu" data-slot="menu" className="absolute top-8 left-0 z-50 min-w-44 rounded-md border border-border bg-popover p-1 shadow-md">
              {m.items.map((it) => <button key={it.label} type="button" role="menuitem" data-slot="menu-item" onClick={() => { it.run?.(); setOpen(null); }} className="flex w-full cursor-pointer items-center justify-between gap-6 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent">{it.label}{it.keys && <span className="font-mono text-[11px] text-muted-foreground">{it.keys}</span>}</button>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** A preview that appears when the mouse rests on a name or link. Phones use a long press instead. */
export function HoverCard({ trigger, children }: { trigger: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const t = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(true), 300); };
  const hide = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(false), 150); };
  return (
    <span className="relative inline-block" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {trigger}
      {open && <span data-slot="hover-card" role="tooltip" className="absolute top-full left-0 z-50 mt-2 block w-72 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg">{children}</span>}
    </span>
  );
}

// ---------- phones ----------
/** The top of a phone screen: back, title and one or two actions. A large title shrinks as you scroll. */
export function AppBar({ title, onBack, actions, large }: { title: string; onBack?: () => void; actions?: React.ReactNode; large?: boolean }) {
  return (
    <header data-slot="app-bar" data-large={large ? "" : undefined} className="grid shrink-0 gap-1 border-b border-border bg-background px-2 pt-2 pb-2">
      <div className="flex h-10 items-center gap-1">
        {onBack ? <button type="button" aria-label="Back" onClick={onBack} className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-accent"><I.ChevronLeft className="size-5" /></button> : <span className="w-2" />}
        {!large && <h1 data-slot="app-bar-title" className="flex-1 truncate text-base font-semibold">{title}</h1>}
        <div className={cn("flex items-center", large && "ml-auto")}>{actions}</div>
      </div>
      {large && <h1 data-slot="app-bar-title" className="font-heading px-2 text-2xl font-bold tracking-tight">{title}</h1>}
    </header>
  );
}

/** The 3 to 5 main sections of a phone app, along the bottom. */
export function BottomTabs({ items, active, onSelect }: { items: NavItem[]; active: string; onSelect: (id: string) => void }) {
  return (
    <nav data-slot="bottom-tabs" aria-label="Main" className="mt-auto grid shrink-0 border-t border-border bg-background pb-1" style={{ gridTemplateColumns: `repeat(${items.length},1fr)` }}>
      {items.map((it) => {
        const Ic = it.icon ?? I.Circle;
        const on = it.id === active;
        return (
          <button key={it.id} type="button" data-slot="bottom-tab" aria-current={on ? "page" : undefined} onClick={() => onSelect(it.id)} className={cn("relative grid cursor-pointer justify-items-center gap-0.5 pt-2 pb-1 text-[11px] font-medium", on ? "text-primary" : "text-muted-foreground")}>
            <span data-slot="bottom-tab-icon" className={cn("relative grid h-7 w-12 place-items-center rounded-full", on && "bg-transparent")} data-on={on ? "" : undefined}>
              <Ic className="size-5" />
              {it.badge ? <span className="absolute -top-0.5 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">{it.badge}</span> : null}
            </span>
            <span data-slot="bottom-tab-label">{it.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Icons down the side for tablets and small laptops; labels under each. */
export function NavRail({ items, active, onSelect, action }: { items: NavItem[]; active: string; onSelect: (id: string) => void; action?: React.ReactNode }) {
  return (
    <nav data-slot="nav-rail" aria-label="Main" className="flex w-20 shrink-0 flex-col items-center gap-3 border-r border-border bg-background py-4">
      {action}
      {items.map((it) => {
        const Ic = it.icon ?? I.Circle;
        const on = it.id === active;
        return (
          <button key={it.id} type="button" data-slot="rail-item" aria-current={on ? "page" : undefined} onClick={() => onSelect(it.id)} className={cn("grid cursor-pointer justify-items-center gap-1 text-[11px] font-medium", on ? "text-foreground" : "text-muted-foreground")}>
            <span data-slot="rail-icon" className={cn("grid h-8 w-14 place-items-center rounded-full", on && "bg-accent text-accent-foreground")}><Ic className="size-5" /></span>
            <span data-slot="rail-label">{it.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** A menu that slides in from the side. */
export function NavDrawer({ open, onClose, title, items, active, onSelect }: { open: boolean; onClose: () => void; title: string; items: NavItem[]; active?: string; onSelect: (id: string) => void }) {
  useEsc(open, onClose);
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-40 bg-black/40" onClick={onClose}>
      <nav data-slot="nav-drawer" aria-label={title} className="flex h-full w-[78%] max-w-72 flex-col gap-1 bg-background p-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="font-heading px-2 pt-2 pb-3 text-lg font-semibold">{title}</div>
        {items.map((it) => {
          const Ic = it.icon ?? I.Circle;
          return <button key={it.id} type="button" data-slot="drawer-item" aria-current={it.id === active ? "page" : undefined} onClick={() => { onSelect(it.id); onClose(); }} className={cn("flex h-11 cursor-pointer items-center gap-3 rounded-full px-4 text-sm font-medium", it.id === active ? "bg-accent text-accent-foreground" : "hover:bg-muted")}><Ic className="size-4" />{it.label}</button>;
        })}
      </nav>
    </div>
  );
}

/** A panel that slides up from the bottom: options, details, filters. It can be dragged between heights. */
export function BottomSheet({ open, onClose, title, children, height = "half" }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; height?: "peek" | "half" | "full" }) {
  useEsc(open, onClose);
  if (!open) return null;
  const h = { peek: "35%", half: "60%", full: "92%" }[height];
  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <section data-slot="bottom-sheet" role="dialog" aria-label={title} className="flex flex-col overflow-hidden rounded-t-2xl bg-background shadow-2xl" style={{ height: h }} onClick={(e) => e.stopPropagation()}>
        <span data-slot="sheet-handle" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" aria-hidden />
        <div className="flex items-center justify-between px-4 pt-2 pb-2"><h2 className="font-semibold">{title}</h2><button type="button" aria-label="Close" onClick={onClose} className="grid size-8 cursor-pointer place-items-center rounded-full bg-muted"><I.X className="size-4" /></button></div>
        <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
      </section>
    </div>
  );
}

/** A short list of actions from the bottom, with Cancel. Destructive actions in red. */
export function ActionSheet({ open, onClose, title, actions }: { open: boolean; onClose: () => void; title?: string; actions: { label: string; destructive?: boolean; run?: () => void }[] }) {
  useEsc(open, onClose);
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-end gap-2 bg-black/40 p-2" onClick={onClose}>
      <div data-slot="action-sheet" role="menu" aria-label={title ?? "Actions"} className="overflow-hidden rounded-2xl bg-background" onClick={(e) => e.stopPropagation()}>
        {title && <p className="border-b border-border px-4 py-3 text-center text-xs text-muted-foreground">{title}</p>}
        {actions.map((a) => <button key={a.label} type="button" role="menuitem" data-slot="action-sheet-item" onClick={() => { a.run?.(); onClose(); }} className={cn("block h-12 w-full cursor-pointer border-b border-border text-center text-[15px] last:border-0 hover:bg-muted", a.destructive ? "text-destructive" : "text-primary")}>{a.label}</button>)}
      </div>
      <button type="button" data-slot="action-sheet-cancel" onClick={onClose} className="h-12 cursor-pointer rounded-2xl bg-background text-[15px] font-semibold">Cancel</button>
    </div>
  );
}

/** One round button for the main action on a phone screen. */
export function Fab({ label, icon: Ic = I.Plus, onClick, extended }: { label: string; icon?: Icon; onClick?: () => void; extended?: boolean }) {
  return (
    <button type="button" data-slot="fab" aria-label={label} onClick={onClick} className={cn("absolute right-4 bottom-20 z-30 inline-flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-primary text-primary-foreground shadow-lg", extended ? "px-5 text-sm font-semibold" : "w-14")}>
      <Ic className="size-5" />{extended && label}
    </button>
  );
}

/** A row you swipe left to reveal actions like Archive and Delete (or long-press on web). */
export function SwipeRow({ children, actions }: { children: React.ReactNode; actions: { label: string; tone?: "destructive" | "default"; run?: () => void }[] }) {
  const [dx, setDx] = React.useState(0);
  const start = React.useRef<number | null>(null);
  const width = actions.length * 80;
  return (
    <div data-slot="swipe-row" className="relative overflow-hidden bg-muted">
      <div className="absolute inset-y-0 right-0 flex">
        {actions.map((a) => <button key={a.label} type="button" data-slot="swipe-action" onClick={() => { a.run?.(); setDx(0); }} className={cn("w-20 cursor-pointer text-xs font-semibold text-white", a.tone === "destructive" ? "bg-destructive" : "bg-primary")}>{a.label}</button>)}
      </div>
      <div
        className="relative touch-pan-y bg-background transition-transform"
        style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={(e) => { start.current = e.clientX - dx; }}
        onPointerMove={(e) => { if (start.current !== null && e.buttons) setDx(Math.max(-width, Math.min(0, e.clientX - start.current))); }}
        onPointerUp={() => { start.current = null; setDx((d) => (d < -width / 2 ? -width : 0)); }}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") setDx(-width); if (e.key === "ArrowRight" || e.key === "Escape") setDx(0); }}
        tabIndex={0}
        aria-label="Swipe left or press the left arrow for actions"
      >
        {children}
      </div>
    </div>
  );
}

/** Pull the list down to load the latest. */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<void> | void; children: React.ReactNode }) {
  const [pull, setPull] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const start = React.useRef<number | null>(null);
  const go = async () => { setBusy(true); await onRefresh(); setBusy(false); setPull(0); };
  return (
    <div data-slot="pull-refresh" className="relative overflow-hidden"
      onPointerDown={(e) => { start.current = e.clientY; }}
      onPointerMove={(e) => { if (start.current !== null && e.buttons) setPull(Math.max(0, Math.min(80, e.clientY - start.current))); }}
      onPointerUp={() => { start.current = null; if (pull > 56) void go(); else setPull(0); }}>
      <div data-slot="pull-indicator" className="flex items-center justify-center gap-2 text-xs text-muted-foreground" style={{ height: busy ? 44 : pull }} aria-live="polite">
        {(busy || pull > 8) && <><I.RefreshCw className={cn("size-4", busy && "animate-spin")} style={{ transform: busy ? undefined : `rotate(${pull * 3}deg)` }} />{busy ? "Refreshing…" : pull > 56 ? "Let go to refresh" : "Pull to refresh"}</>}
      </div>
      {children}
      <button type="button" className="sr-only" onClick={() => void go()}>Refresh</button>
    </div>
  );
}

/** Share a link or item: copy, or send through other apps. */
export function ShareSheet({ open, onClose, title, url, targets = ["Messages", "Mail", "WhatsApp", "More"] }: { open: boolean; onClose: () => void; title: string; url: string; targets?: string[] }) {
  const [copied, setCopied] = React.useState(false);
  useEsc(open, onClose);
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <section data-slot="share-sheet" role="dialog" aria-label={`Share ${title}`} className="grid gap-4 rounded-t-2xl bg-background p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <span className="mx-auto h-1 w-10 rounded-full bg-border" aria-hidden />
        <h2 className="font-semibold">Share {title}</h2>
        <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"><span className="flex-1 truncate text-muted-foreground">{url}</span><button type="button" onClick={() => { void navigator.clipboard?.writeText(url); setCopied(true); }} className="cursor-pointer font-medium text-link">{copied ? "Copied" : "Copy"}</button></div>
        <div className="grid grid-cols-4 gap-2">
          {targets.map((t) => <button key={t} type="button" data-slot="share-target" onClick={onClose} className="grid cursor-pointer justify-items-center gap-1.5 text-xs"><span className="grid size-12 place-items-center rounded-full bg-muted">{t === "Mail" ? <I.Mail className="size-5" /> : t === "More" ? <I.MoreHorizontal className="size-5" /> : <I.MessageCircle className="size-5" />}</span>{t}</button>)}
        </div>
      </section>
    </div>
  );
}

// ---------- both ----------
/** Two to four views of the same thing: List / Map, Day / Week. */
export function Segmented({ options, value, onChange, label }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div data-slot="segmented" role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-muted p-1">
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} data-slot="segment" data-on={o.value === value ? "" : undefined} onClick={() => onChange(o.value)} className={cn("h-8 cursor-pointer rounded-md px-3 text-sm font-medium text-muted-foreground", o.value === value && "bg-background text-foreground shadow-sm")}>{o.label}</button>)}
    </div>
  );
}

/** A group of toggle buttons: one or several on (bold, italic; grid, list). */
export function ToggleGroup({ items, value, onChange, multiple, label }: { items: { value: string; label: string; icon?: Icon }[]; value: string[]; onChange: (v: string[]) => void; multiple?: boolean; label: string }) {
  return (
    <div data-slot="toggle-group" role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-border">
      {items.map((it) => {
        const on = value.includes(it.value);
        const Ic = it.icon;
        return <button key={it.value} type="button" aria-pressed={on} aria-label={Ic ? it.label : undefined} data-slot="toggle" data-on={on ? "" : undefined} onClick={() => onChange(multiple ? (on ? value.filter((v) => v !== it.value) : [...value, it.value]) : [it.value])} className={cn("inline-flex h-9 cursor-pointer items-center gap-1.5 border-r border-border px-3 text-sm last:border-0", on ? "bg-accent text-accent-foreground" : "bg-background hover:bg-muted")}>{Ic ? <Ic className="size-4" /> : it.label}</button>;
      })}
    </div>
  );
}

/** Tabs that stay on top while you scroll, jumping to sections: menu categories, product details. */
export function StickyTabs({ sections, active, onSelect }: { sections: string[]; active: string; onSelect: (s: string) => void }) {
  return (
    <div data-slot="sticky-tabs" role="tablist" className="sticky top-0 z-20 flex gap-1 overflow-x-auto [contain:inline-size] border-b border-border bg-background/95 px-2 backdrop-blur [scrollbar-width:none]">
      {sections.map((s) => <button key={s} type="button" role="tab" aria-selected={s === active} data-slot="sticky-tab" onClick={() => onSelect(s)} className={cn("h-10 shrink-0 cursor-pointer border-b-2 px-3 text-sm font-medium whitespace-nowrap", s === active ? "border-primary text-foreground" : "border-transparent text-muted-foreground")}>{s}</button>)}
    </div>
  );
}

/** "Load more" at the end of a list, or loading as you reach the end. */
export function LoadMore({ onLoad, loading, done, auto }: { onLoad: () => void; loading?: boolean; done?: boolean; auto?: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!auto || done || !ref.current) return;
    const ob = new IntersectionObserver(([e]) => e.isIntersecting && !loading && onLoad());
    ob.observe(ref.current);
    return () => ob.disconnect();
  }, [auto, done, loading, onLoad]);
  return (
    <div ref={ref} data-slot="load-more" className="flex justify-center py-3" aria-live="polite">
      {done ? <span className="text-xs text-muted-foreground">That's everything.</span> : loading ? <span className="inline-flex items-center gap-2 text-sm text-muted-foreground"><I.Loader2 className="size-4 animate-spin" />Loading…</span> : <button type="button" onClick={onLoad} className="h-9 cursor-pointer rounded-md border border-border px-4 text-sm font-medium hover:bg-muted">Load more</button>}
    </div>
  );
}

/** Right-click (or long-press) for actions on an item. */
export function ContextMenu({ children, items }: { children: React.ReactNode; items: { label: string; destructive?: boolean; run?: () => void }[] }) {
  const [at, setAt] = React.useState<{ x: number; y: number } | null>(null);
  const press = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  useEsc(at !== null, () => setAt(null));
  const openAt = (e: { clientX: number; clientY: number; currentTarget: EventTarget & HTMLDivElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt({ x: e.clientX - r.left, y: e.clientY - r.top });
  };
  return (
    <div className="relative" onContextMenu={(e) => { e.preventDefault(); openAt(e); }}
      onPointerDown={(e) => { if (e.pointerType === "touch") { const ev = { clientX: e.clientX, clientY: e.clientY, currentTarget: e.currentTarget }; press.current = setTimeout(() => openAt(ev), 500); } }}
      onPointerUp={() => clearTimeout(press.current)}>
      {children}
      {at && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAt(null)} onContextMenu={(e) => { e.preventDefault(); setAt(null); }} />
          <div role="menu" data-slot="menu" data-context="" className="absolute z-50 min-w-44 rounded-md border border-border bg-popover p-1 shadow-md" style={{ left: at.x, top: at.y }}>
            {items.map((it) => <button key={it.label} type="button" role="menuitem" data-slot="menu-item" onClick={() => { it.run?.(); setAt(null); }} className={cn("flex w-full cursor-pointer rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent", it.destructive && "text-destructive")}>{it.label}</button>)}
          </div>
        </>
      )}
    </div>
  );
}

type TreeNode = { id: string; label: string; children?: TreeNode[] };
/** Folders, categories or teams inside each other; open and close each level. */
export function TreeView({ nodes, selected, onSelect }: { nodes: TreeNode[]; selected?: string; onSelect?: (id: string) => void }) {
  const [open, setOpen] = React.useState<Set<string>>(() => new Set(nodes.map((n) => n.id)));
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const Node = ({ n, depth }: { n: TreeNode; depth: number }) => (
    <li role="treeitem" aria-expanded={n.children ? open.has(n.id) : undefined} aria-selected={n.id === selected}>
      <div data-slot="tree-row" className={cn("flex h-8 items-center gap-1 rounded-md pr-2 text-sm", n.id === selected ? "bg-accent text-accent-foreground" : "hover:bg-muted")} style={{ paddingLeft: depth * 16 + 4 }}>
        {n.children ? <button type="button" aria-label={open.has(n.id) ? "Close" : "Open"} onClick={() => toggle(n.id)} className="grid size-5 cursor-pointer place-items-center"><I.ChevronRight className={cn("size-3.5 transition-transform", open.has(n.id) && "rotate-90")} /></button> : <span className="w-5" />}
        <span data-slot="tree-icon">{n.children ? <I.Folder className="size-4 text-muted-foreground" /> : <I.FileText className="size-4 text-muted-foreground" />}</span>
        <button type="button" onClick={() => onSelect?.(n.id)} className="flex-1 cursor-pointer truncate text-left">{n.label}</button>
      </div>
      {n.children && open.has(n.id) && <ul role="group" data-slot="tree-group">{n.children.map((c) => <Node key={c.id} n={c} depth={depth + 1} />)}</ul>}
    </li>
  );
  return <ul data-slot="tree" role="tree" className="grid gap-0.5">{nodes.map((n) => <Node key={n.id} n={n} depth={0} />)}</ul>;
}
