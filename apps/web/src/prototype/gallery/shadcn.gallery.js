/* eslint-disable react-hooks/rules-of-hooks -- each screen's render() runs inside a React component (ui.screen wraps it) */
// The component library, rendered by the real foundation in the company's brand. Every component in every state,
// with when to use it. Runs in the prototype sandbox like any prototype (ui = the shadcn foundation).
const { html, icons: I, Button, Badge, Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, Input, Textarea, Label, Field,
  Checkbox, Switch, RadioGroup, RadioGroupItem, Select, Tabs, TabsList, TabsTrigger, TabsContent, Dialog, DialogTrigger, DialogContent,
  DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, Tooltip, Alert, AlertTitle, AlertDescription, Progress, Skeleton, Separator, Avatar, Table,
  TableHeader, TableBody, TableRow, TableHead, TableCell, Empty, React } = ui;

// DS is set by the host: { title, brand, domains }. Each domain carries only the component groups the designer switched on.
const CFG = typeof DS !== "undefined" ? DS : { title: "Component library", brand: "◆", domains: [] };
const DOMAINS = CFG.domains || [];

ui.app({
  title: CFG.title || "Component library",
  brand: CFG.brand || "◆",
  home: "foundations",
  nav: [
    { id: "foundations", label: "Foundations", icon: "Palette" },
    { id: "actions", label: "Actions", icon: "Zap" },
    { id: "forms", label: "Forms", icon: "Pencil" },
    { id: "feedback", label: "Feedback", icon: "Bell" },
    { id: "data", label: "Data display", icon: "LayoutDashboard" },
    { id: "overlays", label: "Overlays", icon: "Layers" },
    { id: "patterns", label: "Patterns", icon: "Sparkles" },
    ...(DOMAINS.length ? [{ id: "domain", label: DOMAINS.length === 1 ? DOMAINS[0].name : "Domain", icon: "Blocks" }] : []),
  ],
});

const Page = (title, sub, children) => html`<div class="grid gap-8">
  <header class="grid gap-1.5"><h1 class="text-2xl font-semibold tracking-tight">${title}</h1><p class="max-w-2xl text-muted-foreground">${sub}</p></header>
  ${children}
</div>`;
// Components a designer can restyle; their sections get an Edit button that opens the host's panel.
const EDITABLE = { Button: "button", "Text input": "input", Table: "table", Badge: "badge", "Stat card": "card", "Table columns": "table", "Form fields": "input", "Status badges": "badge", "Domain components": "card" };
const EditBtn = (name) =>
  CFG.editable && EDITABLE[name]
    ? html`<${Button} variant="outline" size="sm" class="h-7 gap-1 rounded-md px-2 text-xs font-medium" onClick=${() => ui.select(EDITABLE[name])} aria-label=${"Edit " + name}><${I.Pencil}/>Edit<//>`
    : "";
const Section = (name, when, children, dont) => html`<section class="grid gap-3">
  <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
    <h2 class="flex items-center gap-2 text-base font-semibold">${name} ${EditBtn(name)}</h2>
    <p class="text-sm text-muted-foreground"><b class="font-medium text-foreground">Use</b> ${when}${dont ? html` · <b class="font-medium text-foreground">Don't</b> ${dont}` : ""}</p>
  </div>
  <div class="rounded-xl border border-border bg-background p-6">${children}</div>
</section>`;
const Row = (...items) => html`<div class="flex flex-wrap items-center gap-3">${items}</div>`;
const Cap = (t) => html`<span class="w-24 shrink-0 text-xs text-muted-foreground">${t}</span>`;

ui.screen("foundations", {
  title: "Foundations",
  render() {
    const sw = (name, cls, fg) => html`<div class="grid gap-1.5"><div class=${`h-14 rounded-lg border border-border ${cls}`}></div><div class="text-xs"><b class="font-medium">${name}</b><br/><span class="text-muted-foreground">${fg}</span></div></div>`;
    return Page("Foundations", "Colour, type, shape and spacing. Every component reads these, so changing the brand changes everything at once.", html`
      ${Section("Colour", "one brand colour for the main action and focus; status colours only for status", html`
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          ${sw("Primary", "bg-primary", "Main actions")}${sw("Link", "bg-link", "Text in brand colour")}${sw("Accent", "bg-accent", "Hover, selected")}
          ${sw("Muted", "bg-muted", "Quiet surfaces")}${sw("Border", "bg-border", "Lines, inputs")}${sw("Foreground", "bg-foreground", "Body text")}
          ${sw("Success", "bg-success", "Done, healthy")}${sw("Warning", "bg-warning", "Needs a look")}${sw("Destructive", "bg-destructive", "Errors, delete")}
        </div>`, "brand colour for decoration or status")}
      ${Section("Type", "the heading font for titles only; body font for everything else", html`
        <div class="grid gap-3">
          <div class="text-3xl font-semibold tracking-tight font-heading">Receipts your customers keep</div>
          <div class="text-xl font-semibold font-heading">Section title</div>
          <p class="max-w-xl">Body text is for reading. Keep lines under about 75 characters, and say one thing per sentence.</p>
          <p class="text-sm text-muted-foreground">Secondary text explains or adds detail.</p>
          <code class="w-fit rounded bg-muted px-1.5 py-0.5 font-mono text-sm">PAY-81F2</code>
        </div>`, "more than 3 sizes on one screen")}
      ${Section("Shape and spacing", "the radius and spacing scale; density changes every gap at once", html`
        <div class="flex flex-wrap items-end gap-6">
          ${["rounded-sm", "rounded-md", "rounded-lg", "rounded-xl"].map((r) => html`<div class="grid justify-items-center gap-2"><div class=${`size-16 border-2 border-primary bg-accent ${r}`}></div><span class="text-xs text-muted-foreground">${r.replace("rounded-", "")}</span></div>`)}
          <div class="flex items-end gap-1.5">${[1, 2, 3, 4, 6, 8, 12].map((s) => html`<div class="grid justify-items-center gap-1"><div class="w-3 bg-primary/70" style=${{ height: `calc(var(--spacing) * ${s})` }}></div><span class="text-[10px] text-muted-foreground">${s}</span></div>`)}</div>
        </div>`)}
    `);
  },
});

ui.screen("actions", {
  title: "Actions",
  render() {
    const [busy, setBusy] = React.useState(false);
    return Page("Actions", "Buttons say what happens, start with a verb, and there's one primary per screen.", html`
      ${Section("Button", "one primary for the screen's main job; outline or ghost for the rest", html`<div class="grid gap-4">
        ${Row(Cap("Variants"), html`<${Button}>Save settings<//>`, html`<${Button} variant="secondary">Preview<//>`, html`<${Button} variant="outline">Cancel<//>`, html`<${Button} variant="ghost">Skip<//>`, html`<${Button} variant="link">Learn more<//>`, html`<${Button} variant="destructive"><${I.Trash2}/>Delete<//>`)}
        ${Row(Cap("Sizes"), html`<${Button} size="sm">Small<//>`, html`<${Button}>Default<//>`, html`<${Button} size="lg">Large<//>`, html`<${Button} size="icon" variant="outline" aria-label="Settings"><${I.Settings}/><//>`)}
        ${Row(Cap("States"), html`<${Button} loading=${busy} onClick=${async () => { setBusy(true); await ui.sleep(1500); setBusy(false); ui.toast("Saved"); }}>${busy ? "Saving…" : "Click to load"}<//>`, html`<${Button} disabled>Disabled<//>`, html`<${Button} variant="outline"><${I.Download}/>With icon<//>`)}
      </div>`, "two primaries side by side, or vague labels like OK and Submit")}
      ${Section("Dropdown menu", "for 3 or more secondary actions on one item", html`
        <${DropdownMenu}><${DropdownMenuTrigger} asChild><${Button} variant="outline" size="icon" aria-label="More actions"><${I.MoreHorizontal}/><//><//>
          <${DropdownMenuContent} align="start"><${DropdownMenuItem}><${I.Pencil}/>Edit<//><${DropdownMenuItem}><${I.Copy}/>Duplicate<//><${DropdownMenuSeparator}/><${DropdownMenuItem} destructive><${I.Trash2}/>Delete<//><//>
        <//>`, "hide the primary action in a menu")}
    `);
  },
});

ui.screen("forms", {
  title: "Forms",
  render() {
    const [email, setEmail] = React.useState("ivan@mail");
    const bad = !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email);
    return Page("Forms", "Every input has a visible label. Errors say how to fix it, next to the field.", html`
      ${Section("Text input", "a label above, a hint when the format isn't obvious", html`<div class="grid max-w-md gap-5">
        <${Field} id="name" label="Business name" hint="Shown at the top of every receipt."><${Input} defaultValue="Lumen Coffee"/><//>
        <${Field} id="email" label="Customer's email" error=${bad ? "Enter an email like name@example.com." : undefined}><${Input} value=${email} onChange=${(e) => setEmail(e.target.value)}/><//>
        <${Field} id="note" label="Footer (optional)"><${Textarea} placeholder="Address, VAT number"/><//>
        <${Field} id="dis" label="Account ID" hint="Set for you; it can't be changed."><${Input} disabled defaultValue="acct_81F2"/><//>
      </div>`, "placeholder text instead of a label")}
      ${Section("Choices", "switch for on/off that applies at once; checkbox for choices saved with a form; radio for one of 2–5; select for more", html`<div class="grid gap-6 sm:grid-cols-2">
        <div class="grid gap-4">
          <div class="flex items-center gap-3"><${Switch} id="sw" defaultChecked/><${Label} htmlFor="sw">Email a receipt after every payment<//></div>
          <div class="flex items-center gap-3"><${Checkbox} id="cb1" defaultChecked/><${Label} htmlFor="cb1">English<//></div>
          <div class="flex items-center gap-3"><${Checkbox} id="cb2"/><${Label} htmlFor="cb2">Deutsch<//></div>
        </div>
        <div class="grid gap-4">
          <${RadioGroup} defaultValue="settled" aria-label="Send the receipt">
            <div class="flex items-center gap-3"><${RadioGroupItem} value="settled" id="r1"/><${Label} htmlFor="r1">When the payment settles<//></div>
            <div class="flex items-center gap-3"><${RadioGroupItem} value="auth" id="r2"/><${Label} htmlFor="r2">When it's authorised<//></div>
          <//>
          <div class="grid gap-2"><${Label} htmlFor="lang">Default language<//><${Select} id="lang" defaultValue="en" options=${[{ value: "en", label: "English" }, { value: "de", label: "Deutsch" }, { value: "fr", label: "Français" }]}/></div>
        </div>
      </div>`, "a switch that only takes effect after Save")}
    `);
  },
});

ui.screen("feedback", {
  title: "Feedback",
  render() {
    return Page("Feedback", "Tell people what happened, what it means, and what to do next.", html`
      ${Section("Alert", "for a state of the whole page or section; one at a time", html`<div class="grid gap-3">
        <${Alert} variant="success"><${I.CircleCheck}/><${AlertTitle}>Receipts are on<//><${AlertDescription}>Everything sent so far was delivered.<//><//>
        <${Alert} variant="warning"><${I.AlertTriangle}/><${AlertTitle}>Receipts are off<//><${AlertDescription}>6 customers paid without getting one.<//><//>
        <${Alert} variant="destructive"><${I.CircleAlert}/><${AlertTitle}>1 receipt couldn't be delivered<//><${AlertDescription}>Usually a mistyped email. Open it to fix and resend.<//><//>
        <${Alert}><${I.Info}/><${AlertTitle}>Changes apply to the next receipt<//><${AlertDescription}>Receipts already sent stay as they were.<//><//>
      </div>`, "colour without a title and icon")}
      ${Section("Toast", "to confirm an action finished; past tense, under 10 words", Row(
        html`<${Button} variant="outline" onClick=${() => ui.toast("Settings saved", { tone: "success" })}>Show success<//>`,
        html`<${Button} variant="outline" onClick=${() => ui.toast("Couldn't send the receipt", { tone: "destructive" })}>Show error<//>`,
      ), "for errors that need a fix: put those next to the problem")}
      ${Section("Progress and loading", "progress when you know how far; skeletons for content that's coming", html`<div class="grid max-w-md gap-4">
        <${Progress} value=${64} aria-label="Import progress"/>
        <div class="flex items-center gap-3"><${Skeleton} class="size-10 rounded-full"/><div class="grid flex-1 gap-2"><${Skeleton} class="h-4 w-3/4"/><${Skeleton} class="h-4 w-1/2"/></div></div>
      </div>`, "a spinner for more than a second without saying what's happening")}
      ${Section("Badge", "for status; always a word, never colour alone", Row(
        html`<${Badge} variant="success"><${I.Check}/>Sent<//>`, html`<${Badge} variant="destructive"><${I.CircleAlert}/>Failed<//>`, html`<${Badge} variant="warning"><${I.Clock}/>Pending<//>`, html`<${Badge} variant="secondary">Draft<//>`, html`<${Badge} variant="outline">v2<//>`, html`<${Badge}>New<//>`,
      ))}
    `);
  },
});

ui.screen("data", {
  title: "Data display",
  render() {
    const rows = [
      ["Emma Dubois", "R-1044", "sent", 6531], ["Noah de Vries", "R-1043", "sent", 5160], ["Ivan García", "R-1041", "failed", 2418], ["Sara Silva", "R-1042", "sent", 3789],
    ];
    return Page("Data display", "Lead with the answer (a number, a status), then the detail.", html`
      ${Section("Stat card", "for the 3–4 numbers that answer \"is it working?\"", html`<div class="grid gap-4 sm:grid-cols-3">
        ${[["Sent, last 7 days", "128", "+12% vs last week", "up"], ["Delivered", "99.2%", "127 of 128", ""], ["Need attention", "1", "Fix the email and resend", "down"]].map(([l, v, s, t]) => html`
          <${Card} class="gap-2 py-5"><${CardHeader} class="px-5"><${CardDescription}>${l}<//><${CardTitle} class="text-3xl font-semibold tabular-nums">${v}<//><//>
          <${CardContent} class="px-5"><span class=${`text-sm ${t === "up" ? "text-success" : t === "down" ? "text-destructive" : "text-muted-foreground"}`}>${s}</span><//><//>`)}
      </div>`, "more than 4 in a row")}
      ${Section("Table", "for lists people scan and compare; status as a badge, numbers right-aligned", html`
        <${Table}><${TableHeader}><${TableRow}><${TableHead}>Customer<//><${TableHead}>Receipt<//><${TableHead}>Status<//><${TableHead} class="text-right">Amount<//><//><//>
          <${TableBody}>${rows.map(([n, r, s, a]) => html`<${TableRow} key=${r}><${TableCell}><div class="flex items-center gap-2.5"><${Avatar} name=${n}/>${n}</div><//><${TableCell} class="font-mono text-xs">${r}<//><${TableCell}>${s === "sent" ? html`<${Badge} variant="success"><${I.Check}/>Sent<//>` : html`<${Badge} variant="destructive"><${I.CircleAlert}/>Failed<//>`}<//><${TableCell} class="text-right tabular-nums">${ui.fmt.money(a)}<//><//>`)}<//>
        <//>`, "tables for fewer than 3 items: use a list")}
      ${Section("Tabs", "to switch views of the same thing; never for steps", html`
        <${Tabs} defaultValue="all"><${TabsList}><${TabsTrigger} value="all">All<//><${TabsTrigger} value="sent">Sent<//><${TabsTrigger} value="failed">Failed<//><//>
          <${TabsContent} value="all" class="text-sm text-muted-foreground">Every receipt, newest first.<//><${TabsContent} value="sent" class="text-sm text-muted-foreground">Delivered receipts.<//><${TabsContent} value="failed" class="text-sm text-muted-foreground">Receipts that need a fix.<//>
        <//>`)}
    `);
  },
});

ui.screen("overlays", {
  title: "Overlays",
  render() {
    return Page("Overlays", "Overlays interrupt. Use them only for a decision or a short task, and always let people get out (Esc, Cancel, ×).", html`
      ${Section("Dialog", "to confirm something destructive or irreversible; say what will happen", html`
        <${Dialog}><${DialogTrigger} asChild><${Button} variant="destructive"><${I.Trash2}/>Delete design system<//><//>
          <${DialogContent}><${DialogHeader}><${DialogTitle}>Delete the Spring campaign?<//><${DialogDescription}>3 customers have saved it. They lose access, and its report is deleted. This can't be undone.<//><//>
            <${DialogFooter}><${DialogClose} asChild><${Button} variant="outline">Cancel<//><//><${DialogClose} asChild><${Button} variant="destructive" onClick=${() => ui.toast("Deleted (not really: this is the library)")}>Delete<//><//><//>
          <//>
        <//>`, "for information people could read on the page")}
      ${Section("Tooltip", "to name an icon-only button; a few words", Row(
        html`<${Tooltip} content="Copy the link"><${Button} variant="outline" size="icon" aria-label="Copy the link"><${I.Copy}/><//><//>`,
        html`<${Tooltip} content="Download as PDF"><${Button} variant="outline" size="icon" aria-label="Download as PDF"><${I.Download}/><//><//>`,
      ), "to hide information people need to decide")}
    `);
  },
});

ui.screen("patterns", {
  title: "Patterns",
  render() {
    return Page("Patterns", "Components combined into the screens products need again and again. Agents start from these.", html`
      ${Section("Empty state", "what this is, why it's empty, and the one next step", html`
        <${Empty} icon=${html`<${I.Receipt}/>`} title="No receipts yet" body="Turn receipts on, then every settled card payment sends one." action=${html`<${Button}>Turn on receipts<//>`}/>`, "a blank table, or 'No data'")}
      ${Section("Settings form", "group related settings, save once, and say when changes apply", html`
        <${Card} class="max-w-lg"><${CardHeader}><${CardTitle}>Receipt settings<//><${CardDescription}>Changes apply to the next receipt.<//><//>
          <${CardContent} class="grid gap-5"><div class="flex items-center gap-3"><${Switch} id="p1" defaultChecked/><${Label} htmlFor="p1">Email a receipt after every payment<//></div>
            <${Field} id="p2" label="Reply-to email (optional)"><${Input} placeholder="hello@yourshop.com"/><//><//>
          <${CardFooter} class="justify-end gap-2"><span class="mr-auto text-sm text-muted-foreground">Unsaved changes</span><${Button} variant="outline">Discard<//><${Button}>Save settings<//><//>
        <//>`)}
      ${Section("Page header", "a title that says what the page is, one sentence of purpose, and the primary action", html`
        <div class="flex flex-wrap items-start justify-between gap-4"><div class="grid gap-1"><h1 class="text-2xl font-semibold tracking-tight">Receipts</h1><p class="text-muted-foreground">Every receipt sent to a customer, newest first.</p></div><${Button}><${I.Zap}/>Settle a test payment<//></div>`)}
    `);
  },
});

// ---------- Domain: business-specific parts, built from the basic components above ----------
const DomainTag = (d) => html`<${Badge} variant="outline" class="font-normal">${d.name}<//>`;
const DSection = (d, name, when, children) => html`<section class="grid gap-3">
  <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
    <h2 class="flex items-center gap-2 text-base font-semibold">${name} ${DomainTag(d)} ${EditBtn(name)}</h2>
    <p class="text-sm text-muted-foreground">${when}</p>
  </div>
  <div class="rounded-xl border border-border bg-background p-6">${children}</div>
</section>`;

const BarChart = (c) => {
  const max = Math.max(...c.values) || 1;
  const fmtv = (v) => (c.unit === "€" ? "€" + v.toLocaleString("en-GB") : v.toLocaleString("en-GB") + (c.unit ? (c.unit === "%" ? "%" : " " + c.unit) : ""));
  return html`<figure class="grid gap-3">
    <figcaption class="text-sm font-medium">${c.name}</figcaption>
    <div class="flex h-32 items-end gap-2" role="img" aria-label=${c.name + ": " + c.labels.map((l, i) => l + " " + fmtv(c.values[i])).join(", ")}>
      ${c.values.map((v, i) => html`<div class="group relative flex h-full flex-1 flex-col justify-end">
        <div class="rounded-t bg-primary/85 transition-colors group-hover:bg-primary" style=${{ height: Math.max(4, (v / max) * 100) + "%" }}></div>
        <span class="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 rounded bg-foreground px-1.5 py-0.5 text-xs whitespace-nowrap text-background group-hover:block">${fmtv(v)}</span>
      </div>`)}
    </div>
    <div class="flex gap-2 text-xs text-muted-foreground">${c.labels.map((l) => html`<span class="flex-1 text-center">${l}</span>`)}</div>
  </figure>`;
};

const DomainComponent = (c) => {
  const d = c.data || {};
  const badge = d.badge ? html`<${Badge} variant=${d.tone || "secondary"}>${d.badge}<//>` : "";
  if (c.layout === "row")
    return html`<div class="flex items-center gap-4 rounded-lg border border-border p-4">
      <div class="grid min-w-0 flex-1 gap-0.5"><span class="truncate font-medium">${d.title}</span><span class="truncate text-sm text-muted-foreground">${d.subtitle}</span></div>
      <span class="font-medium tabular-nums">${d.value}</span>${badge}</div>`;
  if (c.layout === "timeline")
    return html`<ol class="grid gap-4">${(d.steps || []).map((s) => html`<li class="flex items-start gap-3">
      ${s.done ? html`<${I.CircleCheck} class="mt-0.5 size-5 text-primary" aria-hidden="true"/>` : html`<${I.Circle} class="mt-0.5 size-5 text-muted-foreground" aria-hidden="true"/>`}
      <div class="grid gap-0.5"><span class=${s.done ? "font-medium" : "font-medium text-muted-foreground"}>${s.label}</span><span class="text-sm text-muted-foreground">${s.time}</span></div>
      <span class="sr-only">${s.done ? "done" : "not yet"}</span></li>`)}</ol>`;
  if (c.layout === "summary")
    return html`<dl class="grid gap-2 text-sm">${(d.lines || []).map((l) => html`<div class="flex justify-between gap-6"><dt class="text-muted-foreground">${l.label}</dt><dd class="tabular-nums">${l.value}</dd></div>`)}
      ${d.total ? html`<${Separator} class="my-1"/><div class="flex justify-between gap-6 text-base font-semibold"><dt>${d.total.label}</dt><dd class="tabular-nums">${d.total.value}</dd></div>` : ""}</dl>`;
  if (c.layout === "header")
    return html`<div class="flex flex-wrap items-center gap-4"><${Avatar} name=${d.name}/><div class="grid gap-0.5"><span class="text-lg font-semibold">${d.name}</span>
      <div class="flex flex-wrap gap-x-5 gap-y-1 text-sm">${(d.facts || []).map((f) => html`<span><span class="text-muted-foreground">${f.label}</span> ${f.value}</span>`)}</div></div></div>`;
  if (c.layout === "meter") {
    const pct = Math.round((d.value / d.max) * 100);
    return html`<div class="grid gap-2"><div class="flex justify-between text-sm"><span class="font-medium">${d.label}</span><span class="tabular-nums text-muted-foreground">${d.value.toLocaleString("en-GB")} of ${d.max.toLocaleString("en-GB")} ${d.unit}</span></div>
      <${Progress} value=${pct} aria-label=${d.label}/><span class="text-xs text-muted-foreground">${pct}% used</span></div>`;
  }
  return html`<${Card} class="max-w-xs gap-3 py-5"><${CardHeader} class="px-5"><div class="flex items-start justify-between gap-3"><${CardTitle}>${d.title}<//>${badge}</div><${CardDescription}>${d.subtitle}<//><//>
    <${CardContent} class="px-5 text-lg font-semibold tabular-nums">${d.value}<//><//>`;
};

const DomainField = (dom, f) => {
  const id = dom.id + "-" + f.id;
  if (f.kind === "select") return html`<${Field} id=${id} label=${f.label} hint=${f.hint}><${Select} id=${id} options=${f.options.map((o) => ({ value: o, label: o }))} placeholder="Choose…"/><//>`;
  if (f.kind === "secure")
    return html`<${Field} id=${id} label=${f.label} hint=${f.hint}><div class="relative"><${I.Lock} class="absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden="true"/><${Input} id=${id} class="pl-9" disabled placeholder=${f.placeholder}/></div><//>`;
  if (f.kind === "money")
    return html`<${Field} id=${id} label=${f.label} hint=${f.hint}><div class="relative"><span class="absolute top-2 left-3 text-sm text-muted-foreground">€</span><${Input} id=${id} class="pl-7 text-right tabular-nums" inputmode="decimal" placeholder=${f.placeholder}/></div><//>`;
  return html`<${Field} id=${id} label=${f.label} hint=${f.hint}><${Input} id=${id} inputmode=${f.kind === "number" ? "numeric" : undefined} placeholder=${f.placeholder}/><//>`;
};

ui.screen("domain", {
  title: "Domain",
  render() {
    return Page(
      DOMAINS.length === 1 ? DOMAINS[0].name : "Domain",
      "Parts made for this business, built from the basic components so they match the brand. Only the groups the designer switched on are shown.",
      html`${DOMAINS.map((d) => html`
        ${d.tables ? DSection(d, "Table columns", "numbers and money right-aligned; IDs in monospace", html`
          <${Table}>
            <${TableHeader}><${TableRow}>${d.tables.map((t) => html`<${TableHead} class=${t.align === "right" ? "text-right" : ""}>${t.name}<//>`)}${d.statuses ? html`<${TableHead}>Status<//>` : ""}<//><//>
            <${TableBody}>${[0, 1, 2].map((i) => html`<${TableRow}>
              ${d.tables.map((t) => html`<${TableCell} class=${(t.align === "right" ? "text-right tabular-nums " : "") + (t.mono ? "font-mono text-xs" : "")}>${t.samples[i] || ""}<//>`)}
              ${d.statuses ? html`<${TableCell}><${Badge} variant=${d.statuses[i % d.statuses.length].tone}>${d.statuses[i % d.statuses.length].label}<//><//>` : ""}<//>`)}<//>
          <//>
          <p class="mt-4 grid gap-1 text-xs text-muted-foreground">${d.tables.map((t) => html`<span><b class="font-medium text-foreground">${t.name}:</b> ${t.format}</span>`)}</p>`) : ""}
        ${d.forms ? DSection(d, "Form fields", "labels above, a hint that says what's expected", html`<div class="grid max-w-md gap-5">${d.forms.map((f) => DomainField(d, f))}</div>`) : ""}
        ${d.statuses ? DSection(d, "Status badges", "a word and a colour, never colour alone", html`<div class="grid gap-3">${d.statuses.map((st) => html`<div class="flex items-center gap-3"><span class="w-40 shrink-0"><${Badge} variant=${st.tone}>${st.label}<//></span><span class="text-sm text-muted-foreground">${st.meaning}</span></div>`)}</div>`) : ""}
        ${d.charts ? DSection(d, "Charts", "one measure per chart, with units", html`<div class="grid gap-8 md:grid-cols-2">${d.charts.map(BarChart)}</div>
          <p class="mt-4 text-xs text-muted-foreground">A simple stand-in drawn in your brand; the chosen charts library is used at the Build stage.</p>`) : ""}
        ${d.components ? DSection(d, "Domain components", "made from the basic components, so a brand change updates them too", html`<div class="grid gap-8">${d.components.map((c) => html`<div class="grid gap-2"><div class="flex flex-wrap items-baseline gap-x-3"><h3 class="text-sm font-semibold">${c.name}</h3><span class="text-sm text-muted-foreground">${c.purpose}</span></div><div class="max-w-xl">${DomainComponent(c)}</div></div>`)}</div>`) : ""}
        ${d.rules ? DSection(d, "Rules and words", "agents follow these when they design for this domain", html`<ul class="grid list-disc gap-1.5 pl-5 text-sm">${d.rules.map((r) => html`<li>${r}</li>`)}</ul>
          <div class="mt-4 flex flex-wrap gap-2">${(d.words || []).map((w) => html`<span class="rounded-md bg-muted px-2 py-1 text-xs">Say <b class="font-medium">${w.say}</b>, not ${w.avoid}</span>`)}</div>`) : ""}
      `)}`,
    );
  },
});
