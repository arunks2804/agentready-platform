// Search, input and booking: combobox, search with suggestions, filters, chips, sort, sliders, steppers, ratings,
// one-time codes, transfer lists, edit in place, swatches, schedules, day and range pickers, time and slot pickers,
// date blocks and Kanban boards. Every part has a data-slot marker for the design system's options.
import * as React from "react";
import { cn } from "./components";
import * as I from "./icons";

const fieldCls = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
type Opt = { value: string; label: string; hint?: string };

// ---------- search and input ----------
/** A select you can type in: for long lists like countries, products or people. */
export function Combobox({ options, value, onChange, placeholder = "Search…", label }: { options: Opt[]; value?: string; onChange: (v: string) => void; placeholder?: string; label: string }) {
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [at, setAt] = React.useState(0);
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  const chosen = options.find((o) => o.value === value);
  const choose = (o?: Opt) => { if (!o) return; onChange(o.value); setQ(""); setOpen(false); };
  return (
    <div data-slot="combobox" className="relative w-full max-w-xs">
      <input role="combobox" aria-label={label} aria-expanded={open} aria-autocomplete="list" className={fieldCls} data-slot="input" placeholder={chosen?.label ?? placeholder} value={q}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown") setAt((a) => Math.min(shown.length - 1, a + 1)); if (e.key === "ArrowUp") setAt((a) => Math.max(0, a - 1)); if (e.key === "Enter") choose(shown[at]); if (e.key === "Escape") setOpen(false); }} />
      <I.ChevronDown className="pointer-events-none absolute top-2.5 right-2.5 size-4 text-muted-foreground" />
      {open && (
        <ul role="listbox" data-slot="menu" className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md">
          {shown.length === 0 ? <li className="px-2 py-2 text-sm text-muted-foreground">No match.</li> : shown.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value} data-slot="menu-item" onMouseDown={() => choose(o)} onMouseEnter={() => setAt(i)} className={cn("flex cursor-pointer items-center justify-between rounded-sm px-2 py-1.5 text-sm", i === at && "bg-accent")}>
              <span>{o.label}{o.hint && <span className="ml-2 text-xs text-muted-foreground">{o.hint}</span>}</span>{o.value === value && <I.Check className="size-4" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A search box that suggests as you type, with recent searches. */
export function SearchSuggest({ placeholder = "Search", recent = [], suggestions, onSearch }: { placeholder?: string; recent?: string[]; suggestions: string[]; onSearch: (q: string) => void }) {
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const shown = q ? suggestions.filter((s) => s.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const go = (v: string) => { setQ(v); setOpen(false); onSearch(v); };
  const mark = (s: string) => { const i = s.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? s : <>{s.slice(0, i)}<b>{s.slice(i, i + q.length)}</b>{s.slice(i + q.length)}</>; };
  return (
    <div data-slot="search" className="relative w-full max-w-md">
      <I.Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
      <input type="search" aria-label={placeholder} data-slot="search-input" placeholder={placeholder} value={q} className={cn(fieldCls, "pl-9")} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={(e) => e.key === "Enter" && go(q)} />
      {open && (shown.length > 0 || (!q && recent.length > 0)) && (
        <div data-slot="search-panel" className="absolute z-50 mt-1 w-full rounded-md border border-border bg-popover p-1 shadow-md">
          {!q && <div className="px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground">Recent</div>}
          {(q ? shown : recent).map((s) => <button key={s} type="button" onMouseDown={() => go(s)} className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent">{q ? <I.Search className="size-3.5 text-muted-foreground" /> : <I.Clock className="size-3.5 text-muted-foreground" />}{q ? mark(s) : s}</button>)}
        </div>
      )}
    </div>
  );
}

/** Filters in groups with counts: a column on the web, a sheet on phones. Shows how many results and a Clear. */
export function FilterPanel({ groups, value, onChange, results }: { groups: { id: string; label: string; options: { value: string; label: string; count?: number }[] }[]; value: Record<string, string[]>; onChange: (v: Record<string, string[]>) => void; results?: number }) {
  const n = Object.values(value).flat().length;
  const toggle = (g: string, v: string) => { const cur = value[g] ?? []; onChange({ ...value, [g]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }); };
  return (
    <aside data-slot="filter-panel" aria-label="Filters" className="grid w-full max-w-64 content-start gap-5">
      <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-sm font-semibold"><I.SlidersHorizontal className="size-4" />Filters{n > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{n}</span>}</h3>{n > 0 && <button type="button" onClick={() => onChange({})} className="cursor-pointer text-xs font-medium text-link">Clear all</button>}</div>
      {groups.map((g) => (
        <fieldset key={g.id} data-slot="filter-group" className="grid gap-2">
          <legend className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</legend>
          {g.options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={(value[g.id] ?? []).includes(o.value)} onChange={() => toggle(g.id, o.value)} className="size-4 accent-[var(--ds-primary)]" />
              <span className="flex-1">{o.label}</span>{o.count !== undefined && <span data-slot="filter-count" className="text-xs text-muted-foreground">{o.count}</span>}
            </label>
          ))}
        </fieldset>
      ))}
      {results !== undefined && <p className="text-xs text-muted-foreground" aria-live="polite">{results} results</p>}
    </aside>
  );
}

/** Quick filters as chips: tap to turn on, with a count when it helps. */
export function Chips({ options, value, onChange, label, single }: { options: Opt[]; value: string[]; onChange: (v: string[]) => void; label: string; single?: boolean }) {
  return (
    <div data-slot="chips" role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.value);
        return <button key={o.value} type="button" aria-pressed={on} data-slot="chip" data-on={on ? "" : undefined} onClick={() => onChange(single ? (on ? [] : [o.value]) : on ? value.filter((v) => v !== o.value) : [...value, o.value])} className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm", on ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:bg-muted")}>{on && <I.Check className="size-3.5" />}{o.label}{o.hint && <span className="text-xs opacity-70">{o.hint}</span>}</button>;
      })}
    </div>
  );
}

/** Type a word and press Enter to add it; remove with ×. For tags, skills, emails. */
export function TagInput({ value, onChange, placeholder = "Add and press Enter", label }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; label: string }) {
  const [t, setT] = React.useState("");
  return (
    <div data-slot="tag-input" className="flex min-h-9 w-full max-w-md flex-wrap items-center gap-1.5 rounded-md border border-input px-2 py-1 focus-within:ring-[3px] focus-within:ring-ring/50">
      {value.map((v) => <span key={v} data-slot="tag" className="inline-flex h-6 items-center gap-1 rounded-md bg-muted px-2 text-xs font-medium">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="cursor-pointer text-muted-foreground"><I.X className="size-3" /></button></span>)}
      <input aria-label={label} value={t} placeholder={value.length ? "" : placeholder} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if ((e.key === "Enter" || e.key === ",") && t.trim()) { e.preventDefault(); if (!value.includes(t.trim())) onChange([...value, t.trim()]); setT(""); } if (e.key === "Backspace" && !t && value.length) onChange(value.slice(0, -1)); }} className="h-7 min-w-24 flex-1 bg-transparent text-sm outline-none" />
    </div>
  );
}

/** How results are ordered. */
export function SortControl({ options, value, onChange }: { options: Opt[]; value: string; onChange: (v: string) => void }) {
  return (
    <label data-slot="sort" className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm">
      <I.ArrowUpDown className="size-4 text-muted-foreground" /><span className="text-muted-foreground">Sort</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="cursor-pointer bg-transparent font-medium outline-none">{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    </label>
  );
}

/** Pick a number or a range by dragging: price, distance, time. Shows the value in words. */
export function RangeSlider({ label, min, max, step = 1, value, onChange, unit = "", format }: { label: string; min: number; max: number; step?: number; value: [number, number] | number; onChange: (v: [number, number] | number) => void; unit?: string; format?: (n: number) => string }) {
  const f = format ?? ((n: number) => `${n}${unit}`);
  const range = Array.isArray(value);
  const [a, b] = range ? value : [min, value];
  const pct = (n: number) => ((n - min) / (max - min)) * 100;
  return (
    <div data-slot="slider" className="grid w-full max-w-sm gap-2">
      <div className="flex justify-between text-sm"><span className="font-medium">{label}</span><span className="text-muted-foreground tabular-nums">{range ? `${f(a)} – ${f(b)}` : f(b)}</span></div>
      <div className="relative h-5">
        <span data-slot="slider-track" className="absolute inset-x-0 top-2 h-1.5 rounded-full bg-muted" />
        <span data-slot="slider-fill" className="absolute top-2 h-1.5 rounded-full bg-primary" style={{ left: `${range ? pct(a) : 0}%`, right: `${100 - pct(b)}%` }} />
        {range && <input aria-label={`${label}, lowest`} type="range" min={min} max={max} step={step} value={a} onChange={(e) => onChange([Math.min(+e.target.value, b), b])} className="slider-thumb pointer-events-none absolute inset-0 w-full appearance-none bg-transparent" />}
        <input aria-label={range ? `${label}, highest` : label} type="range" min={min} max={max} step={step} value={b} onChange={(e) => onChange(range ? [a, Math.max(+e.target.value, a)] : +e.target.value)} className="slider-thumb pointer-events-none absolute inset-0 w-full appearance-none bg-transparent" />
      </div>
    </div>
  );
}

/** − 1 + for quantities and guests. Stops at the limits and says why. */
export function QuantityStepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div data-slot="quantity" role="group" aria-label={label} className="inline-flex h-9 items-center rounded-md border border-border">
      <button type="button" data-slot="quantity-btn" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)} className="grid h-full w-9 cursor-pointer place-items-center disabled:cursor-not-allowed disabled:opacity-40"><I.Minus className="size-4" /></button>
      <output aria-live="polite" className="w-8 text-center text-sm font-semibold tabular-nums">{value}</output>
      <button type="button" data-slot="quantity-btn" aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} className="grid h-full w-9 cursor-pointer place-items-center disabled:cursor-not-allowed disabled:opacity-40"><I.Plus className="size-4" /></button>
    </div>
  );
}

/** Stars to give or show a rating. `value` with no `onChange` shows it read-only with the number. */
export function Rating({ value, onChange, count, label = "Rating" }: { value: number; onChange?: (n: number) => void; count?: number; label?: string }) {
  const [hover, setHover] = React.useState(0);
  const shown = hover || value;
  return (
    <div data-slot="rating" className="inline-flex items-center gap-1.5" role={onChange ? "radiogroup" : "img"} aria-label={onChange ? label : `${value} out of 5${count ? `, ${count} reviews` : ""}`}>
      <span className="inline-flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => {
          const fill = Math.max(0, Math.min(1, shown - n + 1));
          const star = <span className="relative inline-block size-5"><I.Star className="absolute inset-0 size-5 text-border" /><span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}><I.Star data-slot="rating-star" className="size-5 fill-current text-[var(--rating,#f5a524)]" /></span></span>;
          return onChange ? <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)} className="cursor-pointer">{star}</button> : <React.Fragment key={n}>{star}</React.Fragment>;
        })}
      </span>
      {!onChange && <span data-slot="rating-number" className="text-sm font-medium tabular-nums">{value.toFixed(1)}{count !== undefined && <span className="font-normal text-muted-foreground"> ({count})</span>}</span>}
    </div>
  );
}

/** A one-time code in separate boxes; pasting fills them all. */
export function OtpInput({ length = 6, value, onChange, label = "Code" }: { length?: number; value: string; onChange: (v: string) => void; label?: string }) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const set = (i: number, ch: string) => { const v = (value.padEnd(length, " ").slice(0, i) + ch + value.padEnd(length, " ").slice(i + 1)).trimEnd(); onChange(v); };
  return (
    <div data-slot="otp" role="group" aria-label={label} className="flex gap-2">
      {Array.from({ length }, (_, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} aria-label={`${label} digit ${i + 1}`} inputMode="numeric" maxLength={1} value={value[i]?.trim() ?? ""} data-slot="otp-box"
          onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(-1); set(i, d || " "); if (d) refs.current[i + 1]?.focus(); }}
          onKeyDown={(e) => { if (e.key === "Backspace" && !value[i]?.trim()) refs.current[i - 1]?.focus(); }}
          onPaste={(e) => { const d = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length); if (d) { e.preventDefault(); onChange(d); refs.current[Math.min(d.length, length - 1)]?.focus(); } }}
          className="h-12 w-10 rounded-md border border-input bg-transparent text-center text-lg font-semibold outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
      ))}
    </div>
  );
}

function TransferColumn({ title, list, sel, setSel }: { title: string; list: Opt[]; sel: string[]; setSel: React.Dispatch<React.SetStateAction<string[]>> }) {
  return (
    <div data-slot="transfer-list" className="grid min-h-48 w-56 content-start overflow-hidden rounded-md border border-border">
      <div className="border-b border-border bg-muted/50 px-3 py-2 text-xs font-semibold">{title} · {list.length}</div>
      {list.map((i) => <label key={i.value} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted"><input type="checkbox" checked={sel.includes(i.value)} onChange={() => setSel((s) => (s.includes(i.value) ? s.filter((x) => x !== i.value) : [...s, i.value]))} className="accent-[var(--ds-primary)]" />{i.label}</label>)}
    </div>
  );
}
/** Move items between two lists: available and chosen. */
export function TransferList({ items, chosen, onChange, labels = ["Available", "Chosen"] }: { items: Opt[]; chosen: string[]; onChange: (v: string[]) => void; labels?: [string, string] }) {
  const [sel, setSel] = React.useState<string[]>([]);
  const left = items.filter((i) => !chosen.includes(i.value));
  const right = items.filter((i) => chosen.includes(i.value));
  return (
    <div data-slot="transfer" className="flex flex-wrap items-center gap-3">
      <TransferColumn title={labels[0]} list={left} sel={sel} setSel={setSel} />
      <div className="grid gap-2">
        <button type="button" aria-label="Move to chosen" onClick={() => { onChange([...chosen, ...sel.filter((s) => !chosen.includes(s))]); setSel([]); }} className="grid size-8 cursor-pointer place-items-center rounded-md border border-border hover:bg-muted"><I.ChevronRight className="size-4" /></button>
        <button type="button" aria-label="Move back" onClick={() => { onChange(chosen.filter((c) => !sel.includes(c))); setSel([]); }} className="grid size-8 cursor-pointer place-items-center rounded-md border border-border hover:bg-muted"><I.ChevronLeft className="size-4" /></button>
      </div>
      <TransferColumn title={labels[1]} list={right} sel={sel} setSel={setSel} />
    </div>
  );
}

/** Change a value where it's shown: click, edit, Enter to save, Escape to cancel. */
export function InlineEdit({ value, onSave, label }: { value: string; onSave: (v: string) => void; label: string }) {
  const [editing, setEditing] = React.useState(false);
  const [v, setV] = React.useState(value);
  if (editing)
    return (
      <span data-slot="inline-edit" className="inline-flex items-center gap-1">
        <input autoFocus aria-label={label} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { onSave(v); setEditing(false); } if (e.key === "Escape") { setV(value); setEditing(false); } }} className={cn(fieldCls, "h-8 w-56")} />
        <button type="button" aria-label="Save" onClick={() => { onSave(v); setEditing(false); }} className="grid size-8 cursor-pointer place-items-center rounded-md bg-primary text-primary-foreground"><I.Check className="size-4" /></button>
        <button type="button" aria-label="Cancel" onClick={() => { setV(value); setEditing(false); }} className="grid size-8 cursor-pointer place-items-center rounded-md border border-border"><I.X className="size-4" /></button>
      </span>
    );
  return <button type="button" data-slot="inline-edit" aria-label={`${label}: ${value}. Edit`} onClick={() => setEditing(true)} className="group inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left hover:bg-muted">{value}<I.Pencil data-slot="inline-edit-icon" className="size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" /></button>;
}

/** Colour or size choices for a product, out-of-stock ones crossed out. */
export function Swatches({ options, value, onChange, label, kind = "colour" }: { options: { value: string; label: string; colour?: string; disabled?: boolean }[]; value: string; onChange: (v: string) => void; label: string; kind?: "colour" | "size" }) {
  return (
    <fieldset data-slot="swatches" className="grid gap-2">
      <legend className="text-sm"><span className="font-medium">{label}:</span> {options.find((o) => o.value === value)?.label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} aria-label={`${o.label}${o.disabled ? ", sold out" : ""}`} disabled={o.disabled} data-slot="swatch" onClick={() => onChange(o.value)}
            className={cn("relative grid cursor-pointer place-items-center border-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40", kind === "colour" ? "size-9 rounded-full" : "h-9 min-w-11 rounded-md px-3", o.value === value ? "border-foreground" : "border-border")}>
            {kind === "colour" ? <span className="size-6 rounded-full" style={{ background: o.colour }} /> : o.label}
            {o.disabled && <span className="absolute inset-0 m-auto h-px w-[120%] -rotate-45 bg-foreground" aria-hidden />}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// ---------- dates and booking ----------
const DAY = 864e5;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayName = (d: Date, w: "short" | "long" = "short") => d.toLocaleDateString("en-GB", { weekday: w });
const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Events on a week or a month: classes, appointments, shifts. */
export function Schedule({ events, view = "week", start = new Date() }: { events: { day: number; start: string; end: string; title: string; detail?: string }[]; view?: "week" | "day"; start?: Date }) {
  const base = startOfDay(start);
  const days = view === "day" ? [base] : Array.from({ length: 7 }, (_, i) => new Date(base.getTime() + i * DAY));
  const hours = Array.from({ length: 11 }, (_, i) => 8 + i);
  const y = (t: string) => { const [h, m] = t.split(":").map(Number); return ((h - 8) * 60 + m) * (40 / 60); };
  return (
    <div data-slot="schedule" className="w-full overflow-x-auto rounded-xl border border-border [contain:inline-size]">
      <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `3rem repeat(${days.length},1fr)` }}>
        <div />
        {days.map((d, i) => <div key={i} className="border-b border-l border-border px-2 py-2 text-xs"><b className="font-semibold">{dayName(d)}</b> <span className="text-muted-foreground">{d.getDate()}</span></div>)}
        <div className="relative" style={{ height: hours.length * 40 }}>{hours.map((h) => <div key={h} className="absolute right-1 text-[10px] text-muted-foreground" style={{ top: (h - 8) * 40 - 6 }}>{h}:00</div>)}</div>
        {days.map((_, di) => (
          <div key={di} className="relative border-l border-border" style={{ height: hours.length * 40, backgroundImage: "linear-gradient(var(--ds-border) 1px,transparent 1px)", backgroundSize: "100% 40px" }}>
            {events.filter((e) => e.day === di).map((e) => <button key={e.title + e.start} type="button" data-slot="schedule-event" className="absolute inset-x-1 cursor-pointer overflow-hidden rounded-md border-l-[3px] border-primary bg-accent px-1.5 py-1 text-left text-[11px] text-accent-foreground" style={{ top: y(e.start), height: Math.max(22, y(e.end) - y(e.start)) }}><b className="block truncate font-semibold">{e.title}</b><span className="opacity-80">{e.start}–{e.end}{e.detail && ` · ${e.detail}`}</span></button>)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A row of the next days to pick one: class timetables, delivery days. */
export function DayPicker({ value, onChange, days = 7, start = new Date() }: { value: Date; onChange: (d: Date) => void; days?: number; start?: Date }) {
  const base = startOfDay(start);
  return (
    <div data-slot="day-picker" role="radiogroup" aria-label="Day" className="flex gap-2 overflow-x-auto [contain:inline-size] [scrollbar-width:none]">
      {Array.from({ length: days }, (_, i) => {
        const d = new Date(base.getTime() + i * DAY);
        const on = startOfDay(value).getTime() === d.getTime();
        return <button key={i} type="button" role="radio" aria-checked={on} aria-label={d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} data-slot="day-option" data-on={on ? "" : undefined} onClick={() => onChange(d)} className={cn("grid h-16 w-12 shrink-0 cursor-pointer place-content-center gap-0.5 rounded-xl border text-center", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted")}><span className="text-[11px] opacity-80">{i === 0 ? "Today" : dayName(d)}</span><span className="text-lg leading-none font-semibold">{d.getDate()}</span></button>;
      })}
    </div>
  );
}

function RangeMonth({ offset, start, from, to, pick }: { offset: number; start: Date; from: Date | null; to: Date | null; pick: (d: Date) => void }) {
  const m = new Date(start.getFullYear(), start.getMonth() + offset, 1);
  const lead = (m.getDay() + 6) % 7;
  const n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  return (
    <div className="grid w-64 gap-2">
      <div className="text-center text-sm font-semibold">{m.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</div>
      <div className="grid grid-cols-[repeat(7,2.25rem)] gap-y-1 text-center text-xs">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="text-muted-foreground">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: n }, (_, i) => {
          const d = new Date(m.getFullYear(), m.getMonth(), i + 1);
          const t = d.getTime();
          const isEnd = (from && t === from.getTime()) || (to && t === to.getTime());
          const inside = from && to && t > from.getTime() && t < to.getTime();
          const past = t < startOfDay(start).getTime();
          return <button key={i} type="button" disabled={past} data-slot="range-day" data-end={isEnd ? "" : undefined} data-in={inside ? "" : undefined} onClick={() => pick(d)} aria-pressed={!!isEnd} className={cn("h-8 cursor-pointer text-sm disabled:cursor-not-allowed disabled:opacity-30", isEnd ? "rounded-full bg-primary text-primary-foreground" : inside ? "bg-accent text-accent-foreground" : "rounded-full hover:bg-muted")}>{i + 1}</button>;
        })}
      </div>
    </div>
  );
}

/** Two months to pick a start and end: stays, trips, leave. Says how many nights. */
export function DateRange({ value, onChange, start = new Date() }: { value: [Date | null, Date | null]; onChange: (v: [Date | null, Date | null]) => void; start?: Date }) {
  const [from, to] = value;
  const pick = (d: Date) => { if (!from || to) onChange([d, null]); else if (d < from) onChange([d, from]); else onChange([from, d]); };

  const nights = from && to ? Math.round((to.getTime() - from.getTime()) / DAY) : 0;
  return (
    <div data-slot="date-range" className="grid w-fit gap-3 rounded-xl border border-border p-4">
      <div className="grid gap-6 sm:grid-cols-2"><RangeMonth offset={0} start={start} from={from} to={to} pick={pick} /><RangeMonth offset={1} start={start} from={from} to={to} pick={pick} /></div>
      <p className="text-sm" aria-live="polite">{from ? <><b>{fmtDay(from)}</b> → {to ? <><b>{fmtDay(to)}</b> · {nights} night{nights === 1 ? "" : "s"}</> : "pick the last day"}</> : "Pick the first day"}</p>
    </div>
  );
}

/** Pick a time from a list, in steps. */
export function TimePicker({ value, onChange, from = 7, to = 21, step = 30, label = "Time" }: { value?: string; onChange: (t: string) => void; from?: number; to?: number; step?: number; label?: string }) {
  const times: string[] = [];
  for (let m = from * 60; m <= to * 60; m += step) times.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return (
    <label data-slot="time-picker" className="inline-flex h-9 items-center gap-2 rounded-md border border-input px-3 text-sm">
      <I.Clock className="size-4 text-muted-foreground" /><span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="cursor-pointer bg-transparent outline-none">{times.map((t) => <option key={t}>{t}</option>)}</select>
    </label>
  );
}

/** Times that can be booked, full ones crossed out, a note when few are left. */
export function SlotPicker({ slots, value, onChange }: { slots: { time: string; left?: number; full?: boolean }[]; value?: string; onChange: (t: string) => void }) {
  return (
    <div data-slot="slot-picker" role="radiogroup" aria-label="Time" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {slots.map((s) => {
        const on = s.time === value;
        return (
          <button key={s.time} type="button" role="radio" aria-checked={on} disabled={s.full} data-slot="slot" data-on={on ? "" : undefined} onClick={() => onChange(s.time)} aria-label={`${s.time}${s.full ? ", full" : s.left ? `, ${s.left} left` : ""}`}
            className={cn("grid h-12 cursor-pointer place-content-center rounded-lg border text-sm font-medium disabled:cursor-not-allowed disabled:line-through disabled:opacity-40", on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")}>
            {s.time}{!s.full && s.left !== undefined && s.left <= 3 && <span data-slot="slot-left" className="text-[10px] font-normal opacity-80">{s.left} left</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The date as a block on event and ticket cards. */
export function DateBlock({ date }: { date: Date }) {
  return (
    <div data-slot="date-block" className="grid w-14 shrink-0 overflow-hidden rounded-lg border border-border text-center">
      <span data-slot="date-block-top" className="bg-primary py-0.5 text-[10px] font-semibold tracking-wider text-primary-foreground uppercase">{date.toLocaleDateString("en-GB", { month: "short" })}</span>
      <span className="py-1 text-xl leading-none font-bold">{date.getDate()}<span className="block text-[10px] font-medium text-muted-foreground">{dayName(date)}</span></span>
    </div>
  );
}

/** Work in columns by stage; drag a card to move it (or use its menu). */
export function Kanban({ columns, onMove }: { columns: { id: string; title: string; cards: { id: string; title: string; meta?: string }[] }[]; onMove: (card: string, to: string) => void }) {
  const [drag, setDrag] = React.useState<string | null>(null);
  return (
    <div data-slot="kanban" className="flex w-full gap-3 overflow-x-auto pb-1 [contain:inline-size]">
      {columns.map((c) => (
        <section key={c.id} data-slot="kanban-column" aria-label={c.title} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag) onMove(drag, c.id); setDrag(null); }} className="grid w-60 shrink-0 content-start gap-2 rounded-xl bg-muted/60 p-2">
          <h3 className="flex items-center justify-between px-1 text-xs font-semibold">{c.title}<span className="text-muted-foreground">{c.cards.length}</span></h3>
          {c.cards.map((k) => (
            <article key={k.id} draggable onDragStart={() => setDrag(k.id)} data-slot="kanban-card" className="grid cursor-grab gap-1 rounded-lg border border-border bg-card p-2.5 text-sm shadow-xs">
              <span className="flex items-start gap-1"><I.GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />{k.title}</span>
              {k.meta && <span className="pl-4.5 text-xs text-muted-foreground">{k.meta}</span>}
              <select aria-label={`Move ${k.title}`} value={c.id} onChange={(e) => onMove(k.id, e.target.value)} className="sr-only focus:not-sr-only">{columns.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Thumbs for the range sliders (two inputs on one track), in the brand colour. */
export const INPUTS_CSS = `
.slider-thumb::-webkit-slider-thumb{pointer-events:auto;appearance:none;width:18px;height:18px;border-radius:9999px;background:var(--ds-background);border:2px solid var(--ds-primary);box-shadow:0 1px 3px rgb(0 0 0 / .2);cursor:pointer}
.slider-thumb::-moz-range-thumb{pointer-events:auto;width:16px;height:16px;border-radius:9999px;background:var(--ds-background);border:2px solid var(--ds-primary);cursor:pointer}
`;
