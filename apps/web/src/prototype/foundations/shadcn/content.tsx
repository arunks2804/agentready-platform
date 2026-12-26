// Media, imagery and content blocks for prototypes. The sandbox has no network, so photos are drawn stand-ins: a soft
// brand-tinted picture of the kind of subject (person, place, food, product, scene). Every part carries a data-slot
// marker, so the design system's component options can restyle it.
import * as React from "react";
import { Avatar, cn } from "./components";
import * as I from "./icons";

type Tone = "default" | "success" | "warning" | "destructive" | "muted";
const toneVar = (t: Tone = "default") =>
  ({ default: "var(--ds-primary)", success: "var(--ds-success)", warning: "var(--ds-warning)", destructive: "var(--ds-destructive)", muted: "var(--ds-muted-foreground)" })[t];

// ---------- photos ----------
export type PhotoKind = "person" | "place" | "food" | "product" | "scene" | "workout" | "room";
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A stand-in photo: brand-tinted, with a simple shape for the subject. Real photos come from the design system's images. */
function PhotoArt({ kind = "scene", seed = "" }: { kind?: PhotoKind; seed?: string }) {
  const h = hash(kind + seed);
  const angle = 120 + (h % 90);
  const mix = 18 + (h % 30);
  const fg = "color-mix(in oklab,var(--ds-primary) 55%,var(--ds-foreground))";
  const mid = "color-mix(in oklab,var(--ds-primary) 30%,var(--ds-background))";
  const shape: Record<PhotoKind, React.ReactNode> = {
    person: <><circle cx="80" cy="40" r="15" fill={fg} opacity=".75" /><path d="M48 92c2-22 15-34 32-34s30 12 32 34z" fill={fg} opacity=".75" /></>,
    workout: <><circle cx="70" cy="30" r="9" fill={fg} opacity=".8" /><path d="M66 40l-10 24 16 4 10 24M60 52l-18-8M70 46l22 6 10-14" stroke={fg} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity=".8" /></>,
    place: <><path d="M0 90l40-38 26 22 30-34 64 50z" fill={fg} opacity=".6" /><circle cx="126" cy="22" r="9" fill="var(--ds-background)" opacity=".8" /></>,
    food: <><ellipse cx="80" cy="56" rx="44" ry="22" fill="var(--ds-background)" opacity=".85" /><ellipse cx="80" cy="52" rx="28" ry="12" fill={fg} opacity=".55" /><circle cx="70" cy="48" r="5" fill={mid} /><circle cx="90" cy="50" r="4" fill={mid} /></>,
    product: <><rect x="60" y="22" width="40" height="52" rx="6" fill={fg} opacity=".7" /><rect x="70" y="14" width="20" height="10" rx="3" fill={fg} opacity=".5" /><ellipse cx="80" cy="80" rx="34" ry="5" fill={fg} opacity=".18" /></>,
    room: <><path d="M20 90V40l60-24 60 24v50z" fill="var(--ds-background)" opacity=".6" /><rect x="44" y="56" width="34" height="18" rx="3" fill={fg} opacity=".55" /><rect x="96" y="48" width="22" height="16" rx="2" fill={mid} /></>,
    scene: <><path d="M0 70c30-14 50-14 80 0s50 14 80 0v20H0z" fill={fg} opacity=".5" /><path d="M0 80c30-10 50-10 80 0s50 10 80 0v10H0z" fill={fg} opacity=".7" /></>,
  };
  return (
    <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMax meet" className="absolute inset-0 size-full" aria-hidden
      style={{ background: `linear-gradient(${angle}deg, color-mix(in oklab,var(--ds-primary) ${mix}%,var(--ds-muted)), color-mix(in oklab,var(--ds-accent) 80%,var(--ds-background)))` }}>
      {shape[kind]}
    </svg>
  );
}

/** An image with a fixed ratio. `kind` picks the stand-in picture; `label` is its alt text. */
export function Photo({ kind = "scene", label, seed, className, children }: { kind?: PhotoKind; label: string; seed?: string; className?: string; children?: React.ReactNode }) {
  return (
    <div data-slot="image" role="img" aria-label={label} className={cn("relative aspect-video w-full overflow-hidden rounded-lg bg-muted", className)}>
      <PhotoArt kind={kind} seed={seed ?? label} />
      <span data-slot="image-overlay" className="absolute inset-0 hidden bg-gradient-to-t from-black/55 via-black/10 to-transparent" aria-hidden />
      {children}
    </div>
  );
}

/** A photo on top (or beside), then a title, a line of detail, small facts and an optional action. */
export function MediaCard({ kind = "scene", title, subtitle, meta = [], badge, action, onClick }: { kind?: PhotoKind; title: string; subtitle?: string; meta?: string[]; badge?: string; action?: React.ReactNode; onClick?: () => void }) {
  return (
    <article data-slot="media-card" className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
      <div data-slot="media-card-image" className="relative aspect-video w-full shrink-0">
        <Photo kind={kind} label={title} className="absolute inset-0 aspect-auto h-full rounded-none" />
        {badge && <span className="absolute top-2 left-2 rounded-md bg-background/90 px-2 py-0.5 text-xs font-semibold">{badge}</span>}
      </div>
      <div className="grid gap-1 p-4">
        <h3 className="font-heading leading-snug font-semibold">{onClick ? <button type="button" onClick={onClick} className="cursor-pointer text-left after:absolute after:inset-0">{title}</button> : title}</h3>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        {meta.length > 0 && <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">{meta.map((m) => <span key={m}>{m}</span>)}</p>}
        {action && <div className="relative z-10 pt-2">{action}</div>}
      </div>
    </article>
  );
}

/** A big picture with a headline, one sentence and the main action. */
export function Hero({ kind = "scene", title, body, action, eyebrow }: { kind?: PhotoKind; title: string; body?: string; action?: React.ReactNode; eyebrow?: string }) {
  return (
    <section data-slot="hero" className="relative isolate grid min-h-64 items-end overflow-hidden rounded-xl">
      <Photo kind={kind} label="" className="absolute inset-0 -z-10 aspect-auto h-full rounded-none" />
      <span data-slot="hero-overlay" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-black/30 to-transparent" aria-hidden />
      <div data-slot="hero-text" className="grid max-w-xl gap-2 p-6 text-white md:p-8">
        {eyebrow && <span className="text-xs font-semibold tracking-wider uppercase opacity-85">{eyebrow}</span>}
        <h2 className="font-heading text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
        {body && <p className="text-sm opacity-90 md:text-base">{body}</p>}
        {action && <div className="pt-2">{action}</div>}
      </div>
    </section>
  );
}

/** A row you scroll sideways. Children are the items (often media cards). */
export function Carousel({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [at, setAt] = React.useState(0);
  const items = React.Children.toArray(children);
  const step = (d: number) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: d * el.clientWidth * 0.8, behavior: "smooth" });
  };
  return (
    <section data-slot="carousel" aria-roledescription="carousel" aria-label={label} className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{label}</h3>
        <div data-slot="carousel-arrows" className="flex gap-1">
          <button type="button" aria-label="Previous" onClick={() => step(-1)} className="grid size-8 cursor-pointer place-items-center rounded-full border border-border bg-background hover:bg-accent"><I.ChevronLeft className="size-4" /></button>
          <button type="button" aria-label="Next" onClick={() => step(1)} className="grid size-8 cursor-pointer place-items-center rounded-full border border-border bg-background hover:bg-accent"><I.ChevronRight className="size-4" /></button>
        </div>
      </div>
      <div ref={ref} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.scrollWidth - e.currentTarget.clientWidth) * (items.length - 1)))} className="-mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto [contain:inline-size] px-1 pb-1 [scrollbar-width:none]">
        {items.map((c, i) => <div key={i} data-slot="carousel-item" className="w-64 shrink-0 snap-start">{c}</div>)}
      </div>
      <div data-slot="carousel-dots" className="hidden justify-center gap-1.5" aria-hidden>
        {items.map((_, i) => <span key={i} className={cn("size-1.5 rounded-full", i === at ? "bg-primary" : "bg-border")} />)}
      </div>
    </section>
  );
}

/** A grid of photos; clicking one opens it large, with arrows and Escape to close. */
export function Gallery({ items }: { items: { kind?: PhotoKind; caption: string }[] }) {
  const [open, setOpen] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (open === null) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((o) => ((o ?? 0) + 1) % items.length);
      if (e.key === "ArrowLeft") setOpen((o) => ((o ?? 0) - 1 + items.length) % items.length);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, items.length]);
  return (
    <div data-slot="gallery" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map((it, i) => (
        <button key={i} type="button" data-slot="gallery-item" onClick={() => setOpen(i)} className="relative cursor-pointer overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:ring-ring">
          <Photo kind={it.kind} label={it.caption} className="aspect-[4/3] rounded-none" />
        </button>
      ))}
      {open !== null && (
        <div role="dialog" aria-modal="true" aria-label={items[open].caption} className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-6" onClick={() => setOpen(null)}>
          <figure className="grid w-full max-w-3xl gap-2" onClick={(e) => e.stopPropagation()}>
            <Photo kind={items[open].kind} label={items[open].caption} className="rounded-lg" />
            <figcaption className="flex items-center justify-between text-sm text-white">
              <span>{items[open].caption} · {open + 1} of {items.length}</span>
              <span className="flex gap-2">
                <button type="button" aria-label="Previous photo" className="cursor-pointer rounded-md bg-white/15 p-1.5" onClick={() => setOpen((open - 1 + items.length) % items.length)}><I.ChevronLeft className="size-4" /></button>
                <button type="button" aria-label="Next photo" className="cursor-pointer rounded-md bg-white/15 p-1.5" onClick={() => setOpen((open + 1) % items.length)}><I.ChevronRight className="size-4" /></button>
                <button type="button" aria-label="Close" className="cursor-pointer rounded-md bg-white/15 p-1.5" onClick={() => setOpen(null)}><I.X className="size-4" /></button>
              </span>
            </figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** A video with play, a seek bar, time, captions and full screen. The sandbox plays a stand-in, not real video. */
export function VideoPlayer({ title, kind = "workout", duration = 600 }: { title: string; kind?: PhotoKind; duration?: number }) {
  const [playing, setPlaying] = React.useState(false);
  const [t, setT] = React.useState(0);
  const [cc, setCc] = React.useState(false);
  React.useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setT((x) => (x + 1 >= duration ? (setPlaying(false), duration) : x + 1)), 1000);
    return () => clearInterval(id);
  }, [playing, duration]);
  return (
    <figure data-slot="video" className="relative overflow-hidden rounded-xl bg-black text-white">
      <Photo kind={kind} label={title} className="rounded-none opacity-80" />
      {!playing && <button type="button" aria-label={`Play ${title}`} onClick={() => setPlaying(true)} className="absolute inset-0 m-auto grid size-14 cursor-pointer place-items-center rounded-full bg-white/90 text-black shadow-lg"><I.Play className="ml-0.5 size-6" /></button>}
      {cc && <p className="absolute inset-x-0 bottom-16 mx-auto w-fit rounded bg-black/70 px-2 py-1 text-sm">Keep your back straight and breathe out as you lift.</p>}
      <div data-slot="video-controls" className="absolute inset-x-0 bottom-0 grid gap-1.5 bg-gradient-to-t from-black/80 to-transparent px-3 pt-8 pb-2.5">
        <input aria-label="Seek" type="range" min={0} max={duration} value={t} onChange={(e) => setT(+e.target.value)} className="h-1 w-full cursor-pointer accent-[var(--ds-primary)]" />
        <div className="flex items-center gap-3 text-xs">
          <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)} className="cursor-pointer">{playing ? <I.Pause className="size-4" /> : <I.Play className="size-4" />}</button>
          <span className="tabular-nums">{clock(t)} / {clock(duration)}</span>
          <span className="truncate font-medium">{title}</span>
          <span className="ml-auto flex gap-3">
            <button type="button" aria-label="Captions" aria-pressed={cc} onClick={() => setCc(!cc)} className={cn("cursor-pointer", cc ? "opacity-100" : "opacity-70")}><I.Captions className="size-4" /></button>
            <button type="button" aria-label="Full screen" className="cursor-pointer opacity-70"><I.Maximize2 className="size-4" /></button>
          </span>
        </div>
      </div>
    </figure>
  );
}

/** Music, podcasts or guided audio: artwork, title, play and progress. Set `mini` for the bar that stays at the bottom. */
export function AudioPlayer({ title, artist, duration = 240, kind = "scene", mini }: { title: string; artist?: string; duration?: number; kind?: PhotoKind; mini?: boolean }) {
  const [playing, setPlaying] = React.useState(false);
  const [t, setT] = React.useState(Math.round(duration * 0.3));
  React.useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setT((x) => Math.min(duration, x + 1)), 1000);
    return () => clearInterval(id);
  }, [playing, duration]);
  return (
    <div data-slot="audio" data-mini={mini ? "" : undefined} className={cn("flex items-center gap-3 rounded-xl border border-border bg-card p-3", mini && "rounded-full py-2 pl-2")}>
      <div data-slot="audio-art" className={cn("relative shrink-0 overflow-hidden rounded-lg", mini ? "size-9 rounded-full" : "size-14")}><Photo kind={kind} label="" className="absolute inset-0 aspect-auto h-full rounded-none" /></div>
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="truncate text-sm font-semibold">{title}</div>
        {artist && <div className="truncate text-xs text-muted-foreground">{artist}</div>}
        {!mini && (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
            {clock(t)}
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted"><span data-slot="audio-bar" className="block h-full bg-primary" style={{ width: `${(t / duration) * 100}%` }} /></span>
            {clock(duration)}
          </div>
        )}
      </div>
      {!mini && <button type="button" aria-label="Back 15 seconds" onClick={() => setT(Math.max(0, t - 15))} className="cursor-pointer text-muted-foreground"><I.SkipBack className="size-4" /></button>}
      <button type="button" data-slot="audio-play" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground">{playing ? <I.Pause className="size-4" /> : <I.Play className="ml-0.5 size-4" />}</button>
      {!mini && <button type="button" aria-label="Forward 15 seconds" onClick={() => setT(Math.min(duration, t + 15))} className="cursor-pointer text-muted-foreground"><I.SkipForward className="size-4" /></button>}
    </div>
  );
}

// ---------- content ----------
/** The basic row of lists on phones and web: icon or picture, title, detail, and something on the right. */
export function ListRow({ icon, kind, title, subtitle, meta, trailing, onClick }: { icon?: React.ReactNode; kind?: PhotoKind; title: string; subtitle?: string; meta?: string; trailing?: React.ReactNode; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} data-slot="list-row" onClick={onClick} className={cn("flex w-full items-center gap-3 px-3 py-3 text-left", onClick && "cursor-pointer hover:bg-muted/60")}>
      {kind ? <div className="relative size-11 shrink-0 overflow-hidden rounded-lg"><Photo kind={kind} label="" className="absolute inset-0 aspect-auto h-full rounded-none" /></div> : icon ? <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">{icon}</span> : null}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-medium">{title}</span>
        {subtitle && <span className="truncate text-xs text-muted-foreground">{subtitle}</span>}
      </span>
      {meta && <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>}
      {trailing}
      {onClick && <I.ChevronRight data-slot="list-chevron" className="size-4 shrink-0 text-muted-foreground" />}
    </Tag>
  );
}

/** Rows under section headers ("Today", "Yesterday"); headers stay on top while scrolling. */
export function GroupedList({ groups }: { groups: { title: string; rows: React.ComponentProps<typeof ListRow>[] }[] }) {
  return (
    <div data-slot="grouped-list" className="overflow-hidden rounded-xl border border-border bg-card">
      {groups.map((g) => (
        <section key={g.title}>
          <h3 data-slot="group-header" className="sticky top-0 z-10 bg-muted/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur">{g.title}</h3>
          <div data-slot="group-rows" className="divide-y divide-border">{g.rows.map((r, i) => <ListRow key={i} {...r} />)}</div>
        </section>
      ))}
    </div>
  );
}

/** Questions and details that open one at a time. */
export function Accordion({ items }: { items: { title: string; body: string }[] }) {
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <div data-slot="accordion" className="divide-y divide-border border-y border-border">
      {items.map((it, i) => (
        <div key={i} data-slot="accordion-item">
          <h3>
            <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left text-sm font-medium">
              {it.title}
              <I.ChevronDown data-slot="accordion-chevron" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open === i && "rotate-180")} />
              <span data-slot="accordion-plus" className="hidden text-lg leading-none text-muted-foreground">{open === i ? "−" : "+"}</span>
            </button>
          </h3>
          {open === i && <p className="pb-4 text-sm text-muted-foreground">{it.body}</p>}
        </div>
      ))}
    </div>
  );
}

/** What happened and when: orders, trips, visits, activity. The latest step can be "now". */
export function Timeline({ items }: { items: { time: string; title: string; detail?: string; tone?: Tone; done?: boolean }[] }) {
  return (
    <ol data-slot="timeline" className="grid">
      {items.map((it, i) => (
        <li key={i} className="relative grid grid-cols-[1.25rem_1fr] gap-x-3 pb-5 last:pb-0">
          {i < items.length - 1 && <span data-slot="timeline-line" className="absolute top-5 bottom-0 left-[.55rem] w-px border-l-2 border-border" aria-hidden />}
          <span data-slot="timeline-dot" className="mt-1 size-3 rounded-full border-2" style={{ borderColor: toneVar(it.tone), background: it.done === false ? "var(--ds-background)" : toneVar(it.tone) }} aria-hidden />
          <div className="grid gap-0.5">
            <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-sm font-medium">{it.title}</span><span data-slot="timeline-time" className="text-xs text-muted-foreground">{it.time}</span></div>
            {it.detail && <p className="text-sm text-muted-foreground">{it.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A message for the whole app or page: offline, an update, a trial ending. */
export function Banner({ tone = "default", title, action, onDismiss }: { tone?: Tone; title: string; action?: React.ReactNode; onDismiss?: () => void }) {
  return (
    <div data-slot="banner" role="status" className="flex items-center gap-3 rounded-lg px-4 py-2.5 text-sm" style={{ background: `color-mix(in oklab,${toneVar(tone)} 12%,var(--ds-background))`, color: "var(--ds-foreground)", borderLeft: `3px solid ${toneVar(tone)}` }}>
      <I.Info className="size-4 shrink-0" style={{ color: toneVar(tone) }} />
      <span className="flex-1">{title}</span>
      {action}
      {onDismiss && <button type="button" data-slot="banner-close" aria-label="Dismiss" onClick={onDismiss} className="cursor-pointer text-muted-foreground"><I.X className="size-4" /></button>}
    </div>
  );
}

/** Label and value pairs: order details, profile facts, settings summaries. */
export function KeyValue({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl data-slot="key-value" className="grid">
      {items.map((it) => (
        <div key={it.label} data-slot="kv-row" className="grid gap-0.5 border-b border-border py-2.5 last:border-0">
          <dt className="text-xs text-muted-foreground">{it.label}</dt>
          <dd className="text-sm font-medium">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The screen after something finishes or fails: what happened and what to do next. */
export function ResultPage({ tone = "success", title, body, actions }: { tone?: "success" | "destructive" | "warning"; title: string; body?: string; actions?: React.ReactNode }) {
  const Icon = tone === "success" ? I.CircleCheck : tone === "warning" ? I.AlertTriangle : I.CircleAlert;
  return (
    <div data-slot="result" className="grid justify-items-center gap-3 px-6 py-10 text-center">
      <span data-slot="result-icon" className="grid size-14 place-items-center rounded-full" style={{ background: `color-mix(in oklab,${toneVar(tone)} 14%,transparent)`, color: toneVar(tone) }}><Icon className="size-7" /></span>
      <h2 className="font-heading text-xl font-semibold">{title}</h2>
      {body && <p className="max-w-md text-sm text-muted-foreground">{body}</p>}
      {actions && <div className="flex flex-wrap justify-center gap-2 pt-2">{actions}</div>}
    </div>
  );
}

const Finder = ({ x, y }: { x: number; y: number }) => <><rect x={x} y={y} width="7" height="7" fill="currentColor" /><rect x={x + 1} y={y + 1} width="5" height="5" fill="var(--ds-background)" /><rect x={x + 2} y={y + 2} width="3" height="3" fill="currentColor" /></>;
/** A QR code for tickets, check-in or sharing. Drawn from the value; a stand-in, not scannable. */
export function QrCode({ value, label }: { value: string; label?: string }) {
  const n = 21;
  let h = hash(value);
  const cells: [number, number][] = [];
  const finder = (x: number, y: number) => x < 8 && y < 8;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (finder(x, y) || finder(n - 1 - x, y) || finder(x, n - 1 - y)) continue;
      h = (h * 1103515245 + 12345) >>> 0;
      if ((h >> 16) & 1) cells.push([x, y]);
    }
  return (
    <figure data-slot="qr" className="grid w-fit justify-items-center gap-2 rounded-xl border border-border bg-background p-3">
      <svg data-slot="qr-code" viewBox={`-1 -1 ${n + 2} ${n + 2}`} className="size-36 text-foreground" role="img" aria-label={label ? `QR code: ${label}` : "QR code"}>
        <Finder x={0} y={0} /><Finder x={n - 7} y={0} /><Finder x={0} y={n - 7} />
        {cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />)}
      </svg>
      {label && <figcaption className="text-xs font-medium text-muted-foreground">{label}</figcaption>}
    </figure>
  );
}

/** Several people at once: a team, who's going, who's in the chat. */
export function AvatarGroup({ names, max = 4 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max);
  return (
    <div data-slot="avatar-group" className="flex items-center -space-x-2" aria-label={names.join(", ")}>
      {shown.map((n) => <Avatar key={n} name={n} className="ring-2 ring-background" />)}
      {names.length > max && <span className="relative grid size-8 place-items-center rounded-full bg-muted text-xs font-medium ring-2 ring-background">+{names.length - max}</span>}
    </div>
  );
}

/** Code to read or copy, with a copy button. */
export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div data-slot="code-block" className="overflow-hidden rounded-lg border border-border bg-[#0f172a] text-[#e2e8f0]">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-xs opacity-80">
        <span>{language}</span>
        <button type="button" className="inline-flex cursor-pointer items-center gap-1" onClick={() => { void navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <I.Check className="size-3.5" /> : <I.Copy className="size-3.5" />}{copied ? "Copied" : "Copy"}</button>
      </div>
      <pre className="overflow-x-auto [contain:inline-size] p-3 text-[13px] leading-relaxed"><code>{code.split("\n").map((l, i) => <span key={i} className="block"><span data-slot="code-line-no" className="mr-4 hidden inline-block w-5 text-right opacity-40 select-none">{i + 1}</span>{l}</span>)}</code></pre>
    </div>
  );
}

/** A keyboard key, for shortcuts. */
export const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd data-slot="kbd" className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1 font-mono text-[11px] font-medium text-muted-foreground">{children}</kbd>
);

// ---------- charts ----------
const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--ds-muted-foreground)"];
/** Parts of a whole: spending by category, time by activity. Up to 5 parts, each named in the legend with its share. */
export function DonutChart({ label, parts, unit = "", total }: { label: string; parts: { name: string; value: number }[]; unit?: string; total?: string }) {
  const sum = parts.reduce((a, p) => a + p.value, 0) || 1;
  const lens = parts.map((p) => (p.value / sum) * 100);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <figure data-slot="donut" className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 42 42" className="size-36 -rotate-90" role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.value}${unit}`).join(", ")}`}>
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--ds-muted)" strokeWidth="5" data-slot="donut-ring" />
        {parts.map((p, i) => <circle key={p.name} cx="21" cy="21" r="15.9" fill="none" stroke={SERIES[i % SERIES.length]} strokeWidth="5" data-slot="donut-ring" strokeDasharray={`${Math.max(0, lens[i] - 1)} ${100 - lens[i] + 1}`} strokeDashoffset={-starts[i]} />)}
        <text data-slot="donut-total" x="21" y="21" transform="rotate(90 21 21)" textAnchor="middle" dominantBaseline="central" fontSize="6" fontWeight="600" fill="var(--ds-foreground)">{total ?? `${sum}${unit}`}</text>
      </svg>
      <ul data-slot="donut-legend" className="grid gap-1.5 text-sm">
        {parts.map((p, i) => <li key={p.name} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} aria-hidden />{p.name}<span className="ml-auto pl-4 text-muted-foreground tabular-nums">{Math.round((p.value / sum) * 100)}%</span></li>)}
      </ul>
    </figure>
  );
}

/** One goal or limit as a ring: steps today, budget used, storage. */
export function ProgressRing({ value, max = 100, label, caption }: { value: number; max?: number; label: string; caption?: string }) {
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <figure data-slot="ring" className="grid w-fit justify-items-center gap-1.5">
      <svg viewBox="0 0 42 42" className="size-24 -rotate-90" role="img" aria-label={`${label}: ${Math.round(pct * 100)}%`}>
        <circle cx="21" cy="21" r="16" fill="none" stroke="var(--ds-muted)" strokeWidth="4" data-slot="ring-track" />
        <circle cx="21" cy="21" r="16" fill="none" stroke="var(--ds-primary)" strokeWidth="4" strokeLinecap="round" data-slot="ring-bar" strokeDasharray={`${pct * 100.5} 200`} />
        <text x="21" y="21" transform="rotate(90 21 21)" textAnchor="middle" dominantBaseline="central" fontSize="8" fontWeight="650" fill="var(--ds-foreground)">{Math.round(pct * 100)}%</text>
      </svg>
      <figcaption className="text-center text-xs"><b className="font-medium">{label}</b>{caption && <><br /><span className="text-muted-foreground">{caption}</span></>}</figcaption>
    </figure>
  );
}

/** A value against its normal range: test results, readings, prices. Says in words whether it's in range. */
export function RangeBar({ label, value, min, max, low, high, unit = "" }: { label: string; value: number; min: number; max: number; low: number; high: number; unit?: string }) {
  const at = (v: number) => `${((Math.max(min, Math.min(max, v)) - min) / (max - min)) * 100}%`;
  const state = value < low ? "Low" : value > high ? "High" : "In range";
  const tone: Tone = state === "In range" ? "success" : "warning";
  return (
    <div data-slot="range-bar" className="grid gap-1.5">
      <div className="flex items-baseline justify-between text-sm"><span className="font-medium">{label}</span><span><b className="tabular-nums">{value}{unit && ` ${unit}`}</b> <span className="text-xs font-medium" style={{ color: toneVar(tone) }}>{state}</span></span></div>
      <div className="relative h-2 rounded-full bg-muted">
        <span data-slot="range-normal" className="absolute inset-y-0 rounded-full" style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})`, background: "color-mix(in oklab,var(--ds-success) 35%,transparent)" }} />
        <span data-slot="range-marker" className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background shadow" style={{ left: at(value), background: toneVar(tone) }} />
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums"><span>{min}</span><span>Normal {low}–{high}</span><span>{max}</span></div>
    </div>
  );
}
