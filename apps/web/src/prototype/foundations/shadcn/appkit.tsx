// Account and onboarding, shopping and plans, social and messaging, and AI assistant pieces. What goes in them (which
// sign-in options, which plans, which fields) comes from the product's PRD; these are the shapes. Every part has a
// data-slot marker for the design system's options.
import * as React from "react";
import { Avatar, Button, cn } from "./components";
import { Photo, type PhotoKind } from "./content";
import * as I from "./icons";

type Icon = React.ComponentType<{ className?: string }>;

// ---------- account and onboarding ----------
/** Sign in or create an account. `methods` lists what the product offers; nothing is required by the component. */
export function SignIn({ title = "Sign in", methods = ["email", "google", "apple"], onSubmit, footer }: { title?: string; methods?: ("email" | "password" | "magic" | "google" | "apple" | "phone")[]; onSubmit?: (v: { email: string }) => void; footer?: React.ReactNode }) {
  const [email, setEmail] = React.useState("");
  const social = methods.filter((m) => m === "google" || m === "apple");
  return (
    <form data-slot="sign-in" className="grid w-full max-w-sm gap-4 rounded-xl border border-border bg-card p-6" onSubmit={(e) => { e.preventDefault(); onSubmit?.({ email }); }}>
      <h2 className="font-heading text-xl font-semibold">{title}</h2>
      {social.length > 0 && (
        <div data-slot="sign-in-social" className="grid gap-2">
          {social.map((m) => <button key={m} type="button" className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-border text-sm font-medium hover:bg-muted">{m === "google" ? <span className="font-bold" aria-hidden>G</span> : <span className="font-bold" aria-hidden>A</span>}Continue with {m === "google" ? "Google" : "Apple"}</button>)}
          {(methods.includes("email") || methods.includes("magic") || methods.includes("phone")) && <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>}
        </div>
      )}
      {(methods.includes("email") || methods.includes("magic")) && (
        <label className="grid gap-1.5 text-sm font-medium">Email<input type="email" required data-slot="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="h-10 rounded-md border border-input bg-transparent px-3 text-sm font-normal outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" /></label>
      )}
      {methods.includes("password") && <label className="grid gap-1.5 text-sm font-medium">Password<input type="password" data-slot="input" className="h-10 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" /></label>}
      {methods.includes("phone") && <label className="grid gap-1.5 text-sm font-medium">Phone<input type="tel" data-slot="input" placeholder="+31 6 1234 5678" className="h-10 rounded-md border border-input bg-transparent px-3 text-sm font-normal outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" /></label>}
      <Button type="submit" size="lg">{methods.includes("magic") && !methods.includes("password") ? "Email me a sign-in link" : "Continue"}</Button>
      {footer && <div className="text-center text-sm text-muted-foreground">{footer}</div>}
    </form>
  );
}

/** Intro screens the first time someone opens the app: swipe or tap Next; Skip always there. */
export function Onboarding({ steps, onDone }: { steps: { title: string; body: string; kind?: PhotoKind }[]; onDone: () => void }) {
  const [i, setI] = React.useState(0);
  const last = i === steps.length - 1;
  return (
    <section data-slot="onboarding" aria-roledescription="carousel" className="flex h-full flex-col gap-4 p-5">
      <div className="flex justify-end"><button type="button" onClick={onDone} className="cursor-pointer text-sm font-medium text-muted-foreground">Skip</button></div>
      <Photo kind={steps[i].kind ?? "scene"} label="" className="aspect-square rounded-2xl" />
      <div className="grid gap-1.5 text-center" aria-live="polite"><h2 className="font-heading text-xl font-semibold">{steps[i].title}</h2><p className="text-sm text-muted-foreground">{steps[i].body}</p></div>
      <div data-slot="onboarding-dots" className="flex justify-center gap-1.5" aria-label={`Step ${i + 1} of ${steps.length}`}>{steps.map((_, n) => <span key={n} className={cn("h-1.5 rounded-full transition-all", n === i ? "w-5 bg-primary" : "w-1.5 bg-border")} />)}</div>
      <Button className="mt-auto" size="lg" onClick={() => (last ? onDone() : setI(i + 1))}>{last ? "Get started" : "Next"}</Button>
    </section>
  );
}

/** Asks for notifications, location or camera, saying why first; "Not now" always allowed. */
export function PermissionPrompt({ icon: Ic = I.Bell, title, body, allow = "Allow", onAllow, onLater }: { icon?: Icon; title: string; body: string; allow?: string; onAllow?: () => void; onLater?: () => void }) {
  return (
    <div data-slot="permission" role="dialog" aria-label={title} className="grid justify-items-center gap-3 rounded-2xl border border-border bg-card p-6 text-center">
      <span data-slot="permission-icon" className="grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground"><Ic className="size-7" /></span>
      <h3 className="font-heading text-lg font-semibold">{title}</h3>
      <p className="max-w-xs text-sm text-muted-foreground">{body}</p>
      <div className="grid w-full gap-2 pt-2"><Button onClick={onAllow}>{allow}</Button><Button variant="ghost" onClick={onLater}>Not now</Button></div>
    </div>
  );
}

/** Settings as grouped rows with switches and values. */
export function SettingsList({ groups }: { groups: { title: string; items: { label: string; hint?: string; value?: string; on?: boolean; onToggle?: (v: boolean) => void; onClick?: () => void; danger?: boolean }[] }[] }) {
  return (
    <div data-slot="settings" className="grid gap-6">
      {groups.map((g) => (
        <section key={g.title} className="grid gap-2">
          <h3 data-slot="settings-title" className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.title}</h3>
          <div data-slot="settings-group" className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {g.items.map((it) => (
              <div key={it.label} className="flex min-h-12 items-center gap-3 px-4 py-2.5">
                <div className="grid flex-1 gap-0.5"><span className={cn("text-sm", it.danger && "font-medium text-destructive")}>{it.onClick ? <button type="button" onClick={it.onClick} className="cursor-pointer text-left">{it.label}</button> : it.label}</span>{it.hint && <span className="text-xs text-muted-foreground">{it.hint}</span>}</div>
                {it.value && <span className="text-sm text-muted-foreground">{it.value}</span>}
                {it.onToggle && <button type="button" role="switch" aria-checked={!!it.on} aria-label={it.label} data-slot="switch" data-state={it.on ? "checked" : "unchecked"} onClick={() => it.onToggle?.(!it.on)} className={cn("relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors", it.on ? "bg-primary" : "bg-input")}><span className={cn("absolute top-0.5 size-4 rounded-full bg-background shadow transition-all", it.on ? "left-[1.125rem]" : "left-0.5")} /></button>}
                {it.onClick && !it.onToggle && <I.ChevronRight className="size-4 text-muted-foreground" />}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Notifications, newest first, unread marked; each opens what it's about. */
export function NotificationList({ items, onOpen, onReadAll }: { items: { id: string; title: string; body?: string; time: string; unread?: boolean; icon?: Icon }[]; onOpen?: (id: string) => void; onReadAll?: () => void }) {
  return (
    <section data-slot="notifications" className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5"><h3 className="text-sm font-semibold">Notifications</h3>{onReadAll && <button type="button" onClick={onReadAll} className="cursor-pointer text-xs font-medium text-link">Mark all read</button>}</div>
      <ul className="divide-y divide-border">
        {items.map((n) => {
          const Ic = n.icon ?? I.Bell;
          return (
            <li key={n.id}>
              <button type="button" data-slot="notification" data-unread={n.unread ? "" : undefined} onClick={() => onOpen?.(n.id)} className={cn("flex w-full cursor-pointer gap-3 px-4 py-3 text-left hover:bg-muted/60", n.unread && "bg-accent/40")}>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted"><Ic className="size-4" /></span>
                <span className="grid flex-1 gap-0.5"><span className={cn("text-sm", n.unread && "font-semibold")}>{n.title}</span>{n.body && <span className="text-xs text-muted-foreground">{n.body}</span>}<span className="text-[11px] text-muted-foreground">{n.time}</span></span>
                {n.unread && <span data-slot="unread-dot" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "3 of 5 done" for new people: the first steps to get value, each with its action. */
export function Checklist({ title, items, onToggle }: { title: string; items: { label: string; done?: boolean; action?: string }[]; onToggle?: (i: number) => void }) {
  const done = items.filter((i) => i.done).length;
  return (
    <section data-slot="checklist" className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-baseline justify-between gap-3"><h3 className="text-sm font-semibold">{title}</h3><span className="text-xs text-muted-foreground">{done} of {items.length} done</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted"><span data-slot="checklist-bar" className="block h-full rounded-full bg-primary transition-all" style={{ width: `${(done / items.length) * 100}%` }} /></div>
      <ul className="grid gap-1">
        {items.map((it, i) => (
          <li key={it.label} className="flex items-center gap-3 rounded-md px-1 py-1.5">
            <button type="button" aria-label={it.done ? `Mark "${it.label}" not done` : `Mark "${it.label}" done`} onClick={() => onToggle?.(i)} className={cn("grid size-5 shrink-0 cursor-pointer place-items-center rounded-full border-2", it.done ? "border-success bg-success text-white" : "border-border")}>{it.done && <I.Check className="size-3" />}</button>
            <span className={cn("flex-1 text-sm", it.done && "text-muted-foreground line-through")}>{it.label}</span>
            {!it.done && it.action && <button type="button" className="cursor-pointer text-xs font-medium text-link">{it.action}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A short guided tour pointing at parts of the screen, one tip at a time. */
export function Tour({ steps, open, onClose }: { steps: { title: string; body: string; target?: string }[]; open: boolean; onClose: () => void }) {
  const [i, setI] = React.useState(0);
  if (!open) return null;
  const s = steps[i];
  return (
    <div data-slot="tour" role="dialog" aria-label={s.title} className="absolute right-4 bottom-4 z-40 grid w-72 gap-2 rounded-xl bg-foreground p-4 text-background shadow-xl">
      <span data-slot="tour-arrow" className="absolute -top-1.5 left-6 size-3 rotate-45 bg-foreground" aria-hidden />
      <div className="flex items-center justify-between text-[11px] opacity-70"><span>Tip {i + 1} of {steps.length}</span><button type="button" aria-label="Close tour" onClick={onClose} className="cursor-pointer"><I.X className="size-3.5" /></button></div>
      <h3 className="text-sm font-semibold">{s.title}</h3>
      <p className="text-sm opacity-85">{s.body}</p>
      <div className="flex justify-end gap-2 pt-1">
        {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="h-8 cursor-pointer rounded-md px-3 text-sm opacity-80">Back</button>}
        <button type="button" onClick={() => (i === steps.length - 1 ? (setI(0), onClose()) : setI(i + 1))} className="h-8 cursor-pointer rounded-md bg-background px-3 text-sm font-medium text-foreground">{i === steps.length - 1 ? "Done" : "Next"}</button>
      </div>
    </div>
  );
}

/** How much of a plan's allowance is used, with a warning near the limit and when it resets or the trial ends. */
export function UsageMeter({ label, used, limit, unit = "", resets, action }: { label: string; used: number; limit: number; unit?: string; resets?: string; action?: React.ReactNode }) {
  const pct = Math.min(1, used / limit);
  const tone = pct >= 1 ? "var(--ds-destructive)" : pct >= 0.8 ? "var(--ds-warning)" : "var(--ds-primary)";
  return (
    <div data-slot="usage" className="grid gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{label}</span><span className="tabular-nums"><b>{used}{unit}</b> <span className="text-muted-foreground">of {limit}{unit}</span></span></div>
      <div className="h-2 overflow-hidden rounded-full bg-muted"><span data-slot="usage-bar" className="block h-full rounded-full" style={{ width: `${pct * 100}%`, background: tone }} /></div>
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground"><span>{pct >= 1 ? "Limit reached." : pct >= 0.8 ? "Nearly at your limit." : `${Math.round(pct * 100)}% used.`}{resets && ` ${resets}`}</span>{action}</div>
    </div>
  );
}

// ---------- shopping and plans ----------
/** A product in a grid: photo, name, price and a quick add. */
export function ProductTile({ kind = "product", name, price, was, badge, rating, onAdd }: { kind?: PhotoKind; name: string; price: string; was?: string; badge?: string; rating?: number; onAdd?: () => void }) {
  return (
    <article data-slot="product-tile" className="relative grid gap-2">
      <div className="relative">
        <Photo kind={kind} label={name} className="aspect-square" />
        {badge && <span data-slot="product-badge" className="absolute top-2 left-2 rounded-md bg-destructive px-1.5 py-0.5 text-[11px] font-semibold text-white">{badge}</span>}
        <button type="button" aria-label={`Save ${name}`} className="absolute top-2 right-2 grid size-8 cursor-pointer place-items-center rounded-full bg-background/90"><I.Heart className="size-4" /></button>
        {onAdd && <button type="button" data-slot="product-add" aria-label={`Add ${name}`} onClick={onAdd} className="absolute right-2 bottom-2 grid size-9 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground shadow"><I.Plus className="size-4" /></button>}
      </div>
      <div className="grid gap-0.5">
        <h3 className="text-sm leading-snug font-medium">{name}</h3>
        <p className="text-sm"><b className="font-semibold">{price}</b>{was && <s className="ml-1.5 text-xs text-muted-foreground">{was}</s>}</p>
        {rating !== undefined && <p className="flex items-center gap-1 text-xs text-muted-foreground"><I.Star className="size-3 fill-current text-[#f5a524]" />{rating.toFixed(1)}</p>}
      </div>
    </article>
  );
}

/** Plans side by side: price, what's included, one recommended. */
export function PricingTable({ plans, period = "month", onChoose }: { plans: { id: string; name: string; price: string; note?: string; features: string[]; recommended?: boolean; cta?: string }[]; period?: string; onChoose?: (id: string) => void }) {
  return (
    <div data-slot="pricing" className="grid gap-4 md:grid-cols-3">
      {plans.map((p) => (
        <section key={p.id} data-slot="plan" data-recommended={p.recommended ? "" : undefined} className={cn("relative grid content-start gap-4 rounded-xl border bg-card p-5", p.recommended ? "border-primary ring-1 ring-primary" : "border-border")}>
          {p.recommended && <span data-slot="plan-flag" className="absolute -top-2.5 left-5 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">Most popular</span>}
          <div className="grid gap-1"><h3 className="font-semibold">{p.name}</h3><p><span className="font-heading text-3xl font-bold">{p.price}</span><span className="text-sm text-muted-foreground"> / {period}</span></p>{p.note && <p className="text-xs text-muted-foreground">{p.note}</p>}</div>
          <Button variant={p.recommended ? "default" : "outline"} onClick={() => onChoose?.(p.id)}>{p.cta ?? `Choose ${p.name}`}</Button>
          <ul className="grid gap-2 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><I.Check className="mt-0.5 size-4 shrink-0 text-success" />{f}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}

/** The order summary before paying: lines, discount code, fees, total. */
export function CheckoutSummary({ lines, fees = [], total, onCoupon, cta = "Pay" }: { lines: { label: string; qty?: number; amount: string }[]; fees?: { label: string; amount: string }[]; total: string; onCoupon?: (code: string) => void; cta?: string }) {
  const [code, setCode] = React.useState("");
  return (
    <section data-slot="checkout" className="grid gap-3 rounded-xl border border-border bg-card p-5">
      <h3 className="font-semibold">Order summary</h3>
      <ul className="grid gap-2 text-sm">{lines.map((l) => <li key={l.label} className="flex justify-between gap-3"><span>{l.qty ? `${l.qty} × ` : ""}{l.label}</span><span className="tabular-nums">{l.amount}</span></li>)}</ul>
      {onCoupon && <form data-slot="coupon" className="flex gap-2" onSubmit={(e) => { e.preventDefault(); onCoupon(code); }}><input aria-label="Discount code" placeholder="Discount code" value={code} onChange={(e) => setCode(e.target.value)} data-slot="input" className="h-9 flex-1 rounded-md border border-input bg-transparent px-3 text-sm outline-none" /><Button type="submit" variant="outline" size="sm" className="h-9">Apply</Button></form>}
      <ul data-slot="checkout-fees" className="grid gap-1.5 border-t border-border pt-3 text-sm text-muted-foreground">{fees.map((f) => <li key={f.label} className="flex justify-between"><span>{f.label}</span><span className="tabular-nums">{f.amount}</span></li>)}</ul>
      <div className="flex justify-between border-t border-border pt-3 font-semibold"><span>Total</span><span className="tabular-nums">{total}</span></div>
      <Button size="lg">{cta} {total}</Button>
    </section>
  );
}

/** Where an order, ride or visit is now: steps, time left and who's handling it. */
export function LiveTracker({ steps, current, eta, who }: { steps: string[]; current: number; eta?: string; who?: { name: string; role: string } }) {
  return (
    <section data-slot="tracker" className="grid gap-4 rounded-xl border border-border bg-card p-5" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3"><h3 className="font-heading text-lg font-semibold">{steps[current]}</h3>{eta && <span data-slot="tracker-eta" className="text-sm"><b className="text-2xl font-bold tabular-nums">{eta}</b></span>}</div>
      <ol data-slot="tracker-steps" className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length},1fr)` }}>
        {steps.map((s, i) => <li key={s} className="grid gap-1.5"><span data-slot="tracker-bar" className={cn("h-1.5 rounded-full", i < current ? "bg-primary" : i === current ? "animate-pulse bg-primary" : "bg-muted")} /><span className={cn("text-[11px]", i <= current ? "font-medium" : "text-muted-foreground")}>{s}</span></li>)}
      </ol>
      {who && <div className="flex items-center gap-3 border-t border-border pt-3"><Avatar name={who.name} /><div className="grid flex-1 text-sm"><b className="font-medium">{who.name}</b><span className="text-xs text-muted-foreground">{who.role}</span></div><button type="button" aria-label={`Call ${who.name}`} className="grid size-9 cursor-pointer place-items-center rounded-full bg-muted"><I.Phone className="size-4" /></button><button type="button" aria-label={`Message ${who.name}`} className="grid size-9 cursor-pointer place-items-center rounded-full bg-muted"><I.MessageCircle className="size-4" /></button></div>}
    </section>
  );
}

/** One review: who, stars, when, what they said, and whether others found it helpful. */
export function Review({ name, rating, date, title, body, helpful = 0, photos = 0 }: { name: string; rating: number; date: string; title?: string; body: string; helpful?: number; photos?: number }) {
  const [h, setH] = React.useState(helpful);
  return (
    <article data-slot="review" className="grid gap-2 border-b border-border pb-4">
      <div className="flex items-center gap-2"><Avatar name={name} /><div className="grid text-sm"><b className="font-medium">{name}</b><span className="text-xs text-muted-foreground">{date}</span></div><span className="ml-auto inline-flex" aria-label={`${rating} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <I.Star key={n} className={cn("size-4", n <= rating ? "fill-current text-[#f5a524]" : "text-border")} />)}</span></div>
      {title && <h4 className="text-sm font-semibold">{title}</h4>}
      <p className="text-sm text-muted-foreground">{body}</p>
      {photos > 0 && <div data-slot="review-photos" className="flex gap-2">{Array.from({ length: photos }, (_, i) => <Photo key={i} kind="room" seed={name + i} label={`Photo ${i + 1} from ${name}`} className="size-16 aspect-square" />)}</div>}
      <button type="button" onClick={() => setH(h + 1)} className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><I.ThumbsUp className="size-3.5" />Helpful ({h})</button>
    </article>
  );
}

/** Who's ahead this week: rank, name, score, with you highlighted. */
export function Leaderboard({ rows, you }: { rows: { name: string; score: number }[]; you?: string }) {
  return (
    <ol data-slot="leaderboard" className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {rows.map((r, i) => (
        <li key={r.name} data-slot="leader-row" data-you={r.name === you ? "" : undefined} className={cn("flex items-center gap-3 px-4 py-2.5 text-sm", r.name === you && "bg-accent text-accent-foreground")}>
          <span data-slot="leader-rank" className={cn("grid size-7 place-items-center rounded-full text-xs font-bold", i === 0 ? "bg-[#f5c542] text-black" : i === 1 ? "bg-[#d1d5db] text-black" : i === 2 ? "bg-[#d6a06b] text-black" : "text-muted-foreground")}>{i + 1}</span>
          <Avatar name={r.name} /><span className="flex-1 font-medium">{r.name}{r.name === you && " (you)"}</span><span className="font-semibold tabular-nums">{r.score.toLocaleString()}</span>
        </li>
      ))}
    </ol>
  );
}

/** Days in a row and badges earned: learning, fitness, habits. */
export function Streak({ days, week, best, badges = [] }: { days: number; week: boolean[]; best?: number; badges?: { name: string; earned: boolean }[] }) {
  const labels = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <section data-slot="streak" className="grid gap-4 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-3"><span data-slot="streak-flame" className="grid size-12 place-items-center rounded-full bg-[color-mix(in_oklab,var(--ds-warning)_18%,transparent)] text-[var(--ds-warning)]"><I.Flame className="size-6" /></span><div><p className="font-heading text-2xl leading-none font-bold">{days} days</p><p className="text-xs text-muted-foreground">in a row{best ? ` · best ${best}` : ""}</p></div></div>
      <div className="flex justify-between">{week.map((d, i) => <span key={i} className="grid justify-items-center gap-1 text-[11px] text-muted-foreground"><span data-slot="streak-day" className={cn("grid size-8 place-items-center rounded-full", d ? "bg-primary text-primary-foreground" : "bg-muted")}>{d && <I.Check className="size-4" />}</span>{labels[i]}</span>)}</div>
      {badges.length > 0 && <div data-slot="streak-badges" className="flex flex-wrap gap-2">{badges.map((b) => <span key={b.name} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs", b.earned ? "border-border" : "border-dashed border-border text-muted-foreground opacity-60")}><I.Award className="size-3.5" />{b.name}</span>)}</div>}
    </section>
  );
}

// ---------- social and messaging ----------
/** A post in a feed: who, when, text and photos, reactions and comments. */
export function FeedPost({ name, time, text, kind, likes = 0, comments = 0, onComment }: { name: string; time: string; text: string; kind?: PhotoKind; likes?: number; comments?: number; onComment?: () => void }) {
  const [liked, setLiked] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  return (
    <article data-slot="feed-post" className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <header className="flex items-center gap-3"><Avatar name={name} /><div className="grid flex-1 text-sm"><b className="font-medium">{name}</b><span className="text-xs text-muted-foreground">{time}</span></div><button type="button" aria-label="More" className="cursor-pointer text-muted-foreground"><I.MoreHorizontal className="size-4" /></button></header>
      <p className="text-sm whitespace-pre-line">{text}</p>
      {kind && <Photo kind={kind} label={`Photo from ${name}`} className="rounded-lg" />}
      <footer data-slot="post-actions" className="flex items-center gap-5 text-sm text-muted-foreground">
        <button type="button" aria-pressed={liked} onClick={() => setLiked(!liked)} className={cn("inline-flex cursor-pointer items-center gap-1.5", liked && "text-destructive")}><I.Heart className={cn("size-4", liked && "fill-current")} />{likes + (liked ? 1 : 0)}</button>
        <button type="button" onClick={onComment} className="inline-flex cursor-pointer items-center gap-1.5"><I.MessageCircle className="size-4" />{comments}</button>
        <button type="button" className="inline-flex cursor-pointer items-center gap-1.5"><I.Share2 className="size-4" />Share</button>
        <button type="button" aria-label={saved ? "Saved" : "Save"} aria-pressed={saved} onClick={() => setSaved(!saved)} className="ml-auto cursor-pointer"><I.Bookmark className={cn("size-4", saved && "fill-current text-foreground")} /></button>
      </footer>
    </article>
  );
}

/** A row of round story pictures; a ring marks new ones. */
export function Stories({ people, onOpen }: { people: { name: string; seen?: boolean; you?: boolean }[]; onOpen?: (name: string) => void }) {
  return (
    <div data-slot="stories" className="flex gap-3 overflow-x-auto [contain:inline-size] pb-1 [scrollbar-width:none]">
      {people.map((p) => (
        <button key={p.name} type="button" onClick={() => onOpen?.(p.name)} className="grid w-16 shrink-0 cursor-pointer justify-items-center gap-1 text-[11px]">
          <span data-slot="story-ring" data-seen={p.seen ? "" : undefined} className={cn("relative grid size-16 place-items-center rounded-full p-[3px]", p.seen ? "bg-border" : "bg-gradient-to-tr from-[var(--ds-warning)] via-[var(--ds-destructive)] to-[var(--ds-primary)]")}>
            <span className="grid size-full place-items-center rounded-full bg-background p-0.5"><Avatar name={p.name} className="size-full" /></span>
            {p.you && <span className="absolute right-0 bottom-0 grid size-5 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground"><I.Plus className="size-3" /></span>}
          </span>
          <span className="w-full truncate">{p.you ? "Your story" : p.name.split(" ")[0]}</span>
        </button>
      ))}
    </div>
  );
}

/** Reactions with counts; tap to add yours. */
export function Reactions({ items, onReact }: { items: { emoji: string; label: string; count: number; mine?: boolean }[]; onReact?: (label: string) => void }) {
  return (
    <div data-slot="reactions" className="flex flex-wrap gap-1.5">
      {items.map((r) => <button key={r.label} type="button" aria-pressed={!!r.mine} aria-label={`${r.label}, ${r.count}`} data-slot="reaction" data-on={r.mine ? "" : undefined} onClick={() => onReact?.(r.label)} className={cn("inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2 text-xs", r.mine ? "border-primary bg-accent" : "border-border hover:bg-muted")}><span aria-hidden>{r.emoji}</span><b className="font-medium tabular-nums">{r.count}</b></button>)}
      <button type="button" aria-label="Add a reaction" className="grid size-7 cursor-pointer place-items-center rounded-full border border-dashed border-border text-muted-foreground"><I.Smile className="size-3.5" /></button>
    </div>
  );
}

type Comment = { name: string; time: string; text: string; replies?: Comment[] };
/** Comments with replies indented under them. */
export function CommentThread({ comments }: { comments: Comment[] }) {
  const One = ({ c, depth }: { c: Comment; depth: number }) => (
    <li className="grid gap-2">
      <div className="flex gap-2.5"><Avatar name={c.name} className="size-7" /><div data-slot="comment" className="grid flex-1 gap-0.5 rounded-xl bg-muted px-3 py-2"><span className="text-xs"><b className="font-semibold">{c.name}</b> <span className="text-muted-foreground">· {c.time}</span></span><p className="text-sm">{c.text}</p></div></div>
      <div className="flex gap-4 pl-10 text-xs font-medium text-muted-foreground"><button type="button" className="cursor-pointer">Like</button><button type="button" className="cursor-pointer">Reply</button></div>
      {c.replies && c.replies.length > 0 && <ul data-slot="replies" className="grid gap-3 border-l-2 border-border pl-4" style={{ marginLeft: depth < 2 ? 14 : 0 }}>{c.replies.map((r, i) => <One key={i} c={r} depth={depth + 1} />)}</ul>}
    </li>
  );
  return <ul data-slot="comments" className="grid gap-4">{comments.map((c, i) => <One key={i} c={c} depth={0} />)}</ul>;
}

/** Write a post, message or comment: attach, add an emoji, send. */
export function Composer({ placeholder = "Write a message…", onSend, attach = true }: { placeholder?: string; onSend: (t: string) => void; attach?: boolean }) {
  const [t, setT] = React.useState("");
  const send = () => { if (t.trim()) { onSend(t.trim()); setT(""); } };
  return (
    <div data-slot="composer" className="flex items-end gap-2 rounded-2xl border border-border bg-background p-2">
      {attach && <button type="button" aria-label="Attach" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted"><I.Paperclip className="size-4" /></button>}
      <textarea aria-label={placeholder} rows={1} value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} className="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-2 text-sm outline-none" />
      <button type="button" aria-label="Emoji" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted"><I.Smile className="size-4" /></button>
      <button type="button" data-slot="composer-send" aria-label="Send" disabled={!t.trim()} onClick={send} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"><I.Send className="size-4" /></button>
    </div>
  );
}

/** Chat messages: theirs on the left, yours on the right, with time and read state. */
export function Messages({ items, typing }: { items: { from: "me" | "them"; text: string; time: string; read?: boolean; name?: string }[]; typing?: string }) {
  return (
    <div data-slot="messages" className="grid gap-1.5" aria-live="polite">
      {items.map((m, i) => (
        <div key={i} className={cn("flex", m.from === "me" ? "justify-end" : "justify-start")}>
          <div data-slot="bubble" data-me={m.from === "me" ? "" : undefined} className={cn("max-w-[78%] rounded-2xl px-3.5 py-2 text-sm", m.from === "me" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted")}>
            {m.name && m.from === "them" && <b className="block text-xs font-semibold opacity-80">{m.name}</b>}
            {m.text}
            <span data-slot="bubble-meta" className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-70">{m.time}{m.from === "me" && (m.read ? <span aria-label="Read">✓✓</span> : <span aria-label="Sent">✓</span>)}</span>
          </div>
        </div>
      ))}
      {typing && <div className="flex"><span className="inline-flex items-center gap-1 rounded-2xl bg-muted px-3 py-2.5" aria-label={`${typing} is typing`}>{[0, 1, 2].map((d) => <span key={d} className="size-1.5 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: `${d * 0.15}s` }} />)}</span></div>}
    </div>
  );
}

/** A conversation in the chat list: picture, name, last message, time and unread count. */
export function ChatRow({ name, last, time, unread = 0, online, onClick }: { name: string; last: string; time: string; unread?: number; online?: boolean; onClick?: () => void }) {
  return (
    <button type="button" data-slot="chat-row" onClick={onClick} className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60">
      <span className="relative"><Avatar name={name} className="size-11" />{online && <span data-slot="online-dot" className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-background bg-success" aria-label="Online" />}</span>
      <span className="grid min-w-0 flex-1 gap-0.5"><span className="flex justify-between gap-2"><b className="truncate text-sm font-semibold">{name}</b><span className={cn("shrink-0 text-[11px]", unread ? "font-semibold text-primary" : "text-muted-foreground")}>{time}</span></span><span className="flex justify-between gap-2"><span className={cn("truncate text-xs", unread ? "text-foreground" : "text-muted-foreground")}>{last}</span>{unread > 0 && <span data-slot="unread-count" className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{unread}</span>}</span></span>
    </button>
  );
}

/** The top of a profile: picture, name, a line about them, counts and the main action. */
export function ProfileHeader({ name, about, stats, action, cover = true }: { name: string; about?: string; stats: { label: string; value: string }[]; action?: React.ReactNode; cover?: boolean }) {
  return (
    <header data-slot="profile" className="overflow-hidden rounded-xl border border-border bg-card">
      {cover && <div data-slot="profile-cover" className="relative h-24"><Photo kind="scene" seed={name} label="" className="absolute inset-0 aspect-auto h-full rounded-none" /></div>}
      <div className={cn("grid gap-3 px-5 pb-5", cover ? "-mt-8" : "pt-5")}>
        <div className="flex items-end justify-between gap-3"><Avatar name={name} className="size-16 ring-4 ring-card" />{action}</div>
        <div><h2 className="font-heading text-lg font-semibold">{name}</h2>{about && <p className="text-sm text-muted-foreground">{about}</p>}</div>
        <dl data-slot="profile-stats" className="flex gap-6">{stats.map((s) => <div key={s.label} className="grid"><dt className="order-2 text-xs text-muted-foreground">{s.label}</dt><dd className="text-sm font-bold">{s.value}</dd></div>)}</dl>
      </div>
    </header>
  );
}

/** Follow, then Following (tap again to unfollow). */
export function FollowButton({ name, following: f0 = false }: { name: string; following?: boolean }) {
  const [f, setF] = React.useState(f0);
  return <button type="button" data-slot="follow" data-on={f ? "" : undefined} aria-pressed={f} aria-label={f ? `Following ${name}. Unfollow` : `Follow ${name}`} onClick={() => setF(!f)} className={cn("inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold", f ? "border border-border bg-background" : "bg-primary text-primary-foreground")}>{f ? <><I.Check className="size-3.5" />Following</> : <><I.UserPlus className="size-3.5" />Follow</>}</button>;
}

// ---------- AI assistant ----------
/** Where people ask the assistant: type, attach, pick suggestions, send; Stop while it answers. */
export function PromptInput({ onSend, busy, onStop, placeholder = "Ask anything…" }: { onSend: (t: string) => void; busy?: boolean; onStop?: () => void; placeholder?: string }) {
  const [t, setT] = React.useState("");
  const send = () => { if (t.trim() && !busy) { onSend(t.trim()); setT(""); } };
  return (
    <div data-slot="prompt" className="grid gap-2 rounded-2xl border border-border bg-background p-3 shadow-sm focus-within:ring-[3px] focus-within:ring-ring/40">
      <textarea aria-label={placeholder} rows={2} value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} className="resize-none bg-transparent text-sm outline-none" />
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Attach a file" className="grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted"><I.Paperclip className="size-4" /></button>
        <button type="button" aria-label="Speak" className="grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted"><I.Mic className="size-4" /></button>
        <span className="ml-auto text-[11px] text-muted-foreground">Answers can be wrong. Check important details.</span>
        {busy ? <button type="button" data-slot="prompt-send" aria-label="Stop" onClick={onStop} className="grid size-8 cursor-pointer place-items-center rounded-full bg-foreground text-background"><I.Square className="size-3 fill-current" /></button> : <button type="button" data-slot="prompt-send" aria-label="Send" disabled={!t.trim()} onClick={send} className="grid size-8 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"><I.ArrowUp className="size-4" /></button>}
      </div>
    </div>
  );
}

/** An assistant's answer: the steps it took (folded), the answer, numbered sources, and copy, retry and feedback. */
export function AiAnswer({ text, steps = [], sources = [], busy }: { text: string; steps?: string[]; sources?: { title: string; site: string }[]; busy?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [vote, setVote] = React.useState<"up" | "down" | null>(null);
  return (
    <article data-slot="ai-answer" className="grid gap-3">
      <div className="flex items-center gap-2 text-sm font-medium"><span data-slot="ai-avatar" className="grid size-7 place-items-center rounded-full bg-accent text-accent-foreground"><I.Sparkles className="size-4" /></span>Assistant</div>
      {steps.length > 0 && (
        <div data-slot="ai-steps" className="rounded-lg border border-border">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs text-muted-foreground">{busy ? <I.Loader2 className="size-3.5 animate-spin" /> : <I.CircleCheck className="size-3.5 text-success" />}{busy ? steps[steps.length - 1] : `${steps.length} steps`}<I.ChevronDown className={cn("ml-auto size-3.5 transition-transform", open && "rotate-180")} /></button>
          {open && <ol className="grid gap-1 border-t border-border px-3 py-2 text-xs text-muted-foreground">{steps.map((s, i) => <li key={i} className="flex gap-2"><span className="tabular-nums">{i + 1}.</span>{s}</li>)}</ol>}
        </div>
      )}
      <div className="text-sm leading-relaxed whitespace-pre-line">{text.split(/(\[\d+\])/).map((part, i) => /^\[\d+\]$/.test(part) ? <sup key={i} data-slot="ai-cite" className="mx-0.5 rounded bg-muted px-1 text-[10px] font-semibold">{part.slice(1, -1)}</sup> : part)}{busy && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-foreground align-middle" />}</div>
      {sources.length > 0 && <ol data-slot="ai-sources" className="flex flex-wrap gap-2">{sources.map((s, i) => <li key={s.title}><a href="#" onClick={(e) => e.preventDefault()} className="inline-flex max-w-56 items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-xs hover:bg-muted"><b className="text-muted-foreground">{i + 1}</b><span className="truncate">{s.title}</span><span className="text-muted-foreground">· {s.site}</span></a></li>)}</ol>}
      {!busy && <div data-slot="ai-actions" className="flex gap-1 text-muted-foreground">{[[I.Copy, "Copy"], [I.RefreshCw, "Try again"]].map(([Ic, l]) => { const C = Ic as Icon; return <button key={l as string} type="button" aria-label={l as string} className="grid size-7 cursor-pointer place-items-center rounded-md hover:bg-muted"><C className="size-3.5" /></button>; })}<button type="button" aria-label="Good answer" aria-pressed={vote === "up"} onClick={() => setVote("up")} className={cn("grid size-7 cursor-pointer place-items-center rounded-md hover:bg-muted", vote === "up" && "text-foreground")}><I.ThumbsUp className="size-3.5" /></button><button type="button" aria-label="Bad answer" aria-pressed={vote === "down"} onClick={() => setVote("down")} className={cn("grid size-7 cursor-pointer place-items-center rounded-md hover:bg-muted", vote === "down" && "text-foreground")}><I.ThumbsUp className="size-3.5 rotate-180" /></button></div>}
    </article>
  );
}

/** Ideas for what to ask, so an empty assistant isn't a blank page. */
export function SuggestedPrompts({ prompts, onPick }: { prompts: { title: string; detail?: string }[]; onPick: (p: string) => void }) {
  return (
    <div data-slot="suggestions" className="grid gap-2 sm:grid-cols-2">
      {prompts.map((p) => <button key={p.title} type="button" data-slot="suggestion" onClick={() => onPick(p.title)} className="grid cursor-pointer gap-0.5 rounded-xl border border-border bg-background p-3 text-left hover:bg-muted"><span className="flex items-center gap-1.5 text-sm font-medium"><I.Lightbulb className="size-3.5 text-muted-foreground" />{p.title}</span>{p.detail && <span className="text-xs text-muted-foreground">{p.detail}</span>}</button>)}
    </div>
  );
}

/** What the assistant is doing right now, step by step, for longer jobs. */
export function AiSteps({ steps }: { steps: { label: string; state: "done" | "running" | "waiting" }[] }) {
  return (
    <ol data-slot="ai-progress" className="grid gap-2 rounded-xl border border-border bg-card p-4" aria-live="polite">
      {steps.map((s) => <li key={s.label} className={cn("flex items-center gap-2.5 text-sm", s.state === "waiting" && "text-muted-foreground")}>{s.state === "done" ? <I.CircleCheck className="size-4 text-success" /> : s.state === "running" ? <I.Loader2 className="size-4 animate-spin text-primary" /> : <I.Circle className="size-4" />}{s.label}{s.state === "running" && <span className="text-xs text-muted-foreground">working…</span>}</li>)}
    </ol>
  );
}
