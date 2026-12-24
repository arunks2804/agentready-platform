/* eslint-disable react-hooks/rules-of-hooks -- each screen's render() runs inside a React component (ui.screen wraps it) */
// The component library, rendered by the real foundation in the company's brand. Every component in every state,
// with when to use it. Runs in the prototype sandbox like any prototype (ui = the shadcn foundation).
const { html, icons: I, Button, Badge, Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, Input, Textarea, Label, Field,
  Checkbox, Switch, RadioGroup, RadioGroupItem, Select, Tabs, TabsList, TabsTrigger, TabsContent, Dialog, DialogTrigger, DialogContent,
  DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, Tooltip, Alert, AlertTitle, AlertDescription, Progress, Skeleton, Separator, Avatar, Table,
  TableHeader, TableBody, TableRow, TableHead, TableCell, Empty, Link, StatCard, Popover, PopoverTrigger, PopoverContent, DatePicker,
  FileUpload, Pagination, Breadcrumbs, Stepper, SideNav, SheetContent, React, MapView, FloorPlan, MapMarkers, MapRoute, MapZone, MapHeat,
  MapPeople, MapFlows, MapPath, MapLegend, ReplayTimeline, LineChart, Sparkline, Gauge, LiveStatus, LiveFeed, DeviceCard, AlertStream, CameraTile,
  Snapshots, sitePoint } = ui;

// DS is set by the host: { title, brand, domains, editable, enabled, custom }. Each domain carries only the component groups
// the designer switched on; `enabled` lists the optional components (charts, maps, live, media) the design system has added,
// and `custom` the team's own components that only have a spec so far.
const CFG = typeof DS !== "undefined" ? DS : { title: "Component library", brand: "◆", domains: [] };
const DOMAINS = CFG.domains || [];
const ON = new Set(CFG.enabled || []);
const CUSTOM = CFG.custom || [];
const has = (...ids) => ids.some((id) => ON.has(id));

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
    { id: "navigation", label: "Navigation", icon: "Menu" },
    { id: "overlays", label: "Overlays", icon: "Layers" },
    ...(has("line_chart", "bar_chart", "sparkline", "gauge") ? [{ id: "charts", label: "Charts", icon: "BarChart3" }] : []),
    ...(has("map", "marker", "route", "geofence", "heatmap", "floorplan", "movement", "pathway", "replay", "maplegend") ? [{ id: "maps", label: "Maps and spatial", icon: "MapPin" }] : []),
    ...(has("live_status", "live_feed", "device_card", "alert_stream") ? [{ id: "live", label: "Live operations", icon: "Activity" }] : []),
    ...(has("camera", "snapshots") ? [{ id: "media", label: "Media", icon: "Image" }] : []),
    { id: "patterns", label: "Patterns", icon: "Sparkles" },
    ...(CUSTOM.length ? [{ id: "custom", label: "Your components", icon: "Blocks" }] : []),
    ...(DOMAINS.length ? [{ id: "domain", label: DOMAINS.length === 1 ? DOMAINS[0].name : "Domain", icon: "Blocks" }] : []),
  ],
});

const Page = (title, sub, children) => html`<div class="grid gap-10">
  <header class="grid gap-1.5"><h1 class="text-2xl font-semibold tracking-tight">${title}</h1><p class="max-w-2xl text-muted-foreground">${sub}</p></header>
  ${children}
</div>`;
// In the design system editor, clicking anywhere on a component's section selects it for editing (the host shows its
// options beside the preview). Clicks still reach the demo, so buttons and menus keep working.
const pick = (id) => (CFG.editable && id ? () => ui.select(id) : undefined);
const EditBtn = (id, name) =>
  CFG.editable && id
    ? html`<span class="ds-edit inline-flex h-6 items-center gap-1 rounded-md border border-border px-2 text-xs font-medium text-muted-foreground" aria-hidden="true"><${I.Pencil} class="size-3"/>Edit</span><span class="sr-only">Click to edit ${name}</span>`
    : "";
const Section = (id, name, when, children, dont) => html`<section data-component=${id || undefined} class=${"grid gap-3" + (CFG.editable && id ? " cursor-pointer" : "")} onClickCapture=${pick(id)}>
  <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
    <h2 class="ds-name flex items-center gap-2 text-base font-semibold">${name} ${EditBtn(id, name)}</h2>
    <p class="text-sm text-muted-foreground"><b class="font-medium text-foreground">Use</b> ${when}${dont ? html` · <b class="font-medium text-foreground">Don't</b> ${dont}` : ""}</p>
  </div>
  <div class="ds-demo rounded-xl border border-border bg-background p-6">${children}</div>
</section>`;
const Row = (...items) => html`<div class="flex flex-wrap items-center gap-3">${items}</div>`;
const Cap = (t) => html`<span class="w-24 shrink-0 text-xs text-muted-foreground">${t}</span>`;
const rows = [["Emma Dubois", "R-1044", "sent", 6531], ["Noah de Vries", "R-1043", "sent", 5160], ["Ivan García", "R-1041", "failed", 2418], ["Sara Silva", "R-1042", "sent", 3789]];

ui.screen("foundations", {
  title: "Foundations",
  render() {
    const sw = (name, cls, fg) => html`<div class="grid gap-1.5"><div class=${`h-14 rounded-lg border border-border ${cls}`}></div><div class="text-xs"><b class="font-medium">${name}</b><br/><span class="text-muted-foreground">${fg}</span></div></div>`;
    return Page("Foundations", "Colour, type, shape and spacing. Every component reads these, so changing the brand changes everything at once.", html`
      ${Section(null, "Colour", "one brand colour for the main action and focus; status colours only for status", html`
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          ${sw("Primary", "bg-primary", "Main actions")}${sw("Link", "bg-link", "Text in brand colour")}${sw("Accent", "bg-accent", "Hover, selected")}
          ${sw("Muted", "bg-muted", "Quiet surfaces")}${sw("Border", "bg-border", "Lines, inputs")}${sw("Foreground", "bg-foreground", "Body text")}
          ${sw("Success", "bg-success", "Done, healthy")}${sw("Warning", "bg-warning", "Needs a look")}${sw("Destructive", "bg-destructive", "Errors, delete")}
        </div>`, "brand colour for decoration or status")}
      ${Section(null, "Type", "the heading font for titles only; body font for everything else", html`
        <div class="grid gap-3">
          <div class="text-3xl font-semibold tracking-tight font-heading">Receipts your customers keep</div>
          <div class="text-xl font-semibold font-heading">Section title</div>
          <p class="max-w-xl">Body text is for reading. Keep lines under about 75 characters, and say one thing per sentence.</p>
          <p class="text-sm text-muted-foreground">Secondary text explains or adds detail.</p>
          <code class="w-fit rounded bg-muted px-1.5 py-0.5 font-mono text-sm">PAY-81F2</code>
        </div>`, "more than 3 sizes on one screen")}
      ${Section(null, "Shape and spacing", "the radius and spacing scale; density changes every gap at once", html`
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
      ${Section("button", "Button", "one primary for the screen's main job; outline or ghost for the rest", html`<div class="grid gap-4">
        ${Row(Cap("Variants"), html`<${Button}>Save settings<//>`, html`<${Button} variant="secondary">Preview<//>`, html`<${Button} variant="outline">Cancel<//>`, html`<${Button} variant="ghost">Skip<//>`, html`<${Button} variant="destructive"><${I.Trash2}/>Delete<//>`)}
        ${Row(Cap("Sizes"), html`<${Button} size="sm">Small<//>`, html`<${Button}>Default<//>`, html`<${Button} size="lg">Large<//>`, html`<${Button} size="icon" variant="outline" aria-label="Settings"><${I.Settings}/><//>`)}
        ${Row(Cap("States"), html`<${Button} loading=${busy} onClick=${async () => { setBusy(true); await ui.sleep(1500); setBusy(false); ui.toast("Saved"); }}>${busy ? "Saving…" : "Click to load"}<//>`, html`<${Button} disabled>Disabled<//>`, html`<${Button} variant="outline"><${I.Download}/>With icon<//>`)}
      </div>`, "two primaries side by side, or vague labels like OK and Submit")}
      ${Section("menu", "Menu", "for 3 or more secondary actions on one item", html`
        <${DropdownMenu}><${DropdownMenuTrigger} asChild><${Button} variant="outline"><${I.MoreHorizontal}/>More actions<//><//>
          <${DropdownMenuContent} align="start"><${DropdownMenuItem}><${I.Pencil}/>Edit<//><${DropdownMenuItem}><${I.Copy}/>Duplicate<//><${DropdownMenuItem}><${I.Download}/>Download<//><${DropdownMenuSeparator}/><${DropdownMenuItem} destructive><${I.Trash2}/>Delete<//><//>
        <//>`, "hide the primary action in a menu")}
      ${Section("link", "Link", "to go to another page or open help; the words say where", html`
        <p class="max-w-md text-sm">Receipts go out when a payment settles. <${Link}>Read how settlement works<//>, or <${Button} variant="link" class="h-auto p-0">change when receipts are sent<//>.</p>`, "\"click here\", or a link that does an action")}
    `);
  },
});

ui.screen("forms", {
  title: "Forms",
  render() {
    const [email, setEmail] = React.useState("ivan@mail");
    const bad = !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email);
    return Page("Forms", "Every input has a visible label. Errors say how to fix it, next to the field.", html`
      ${Section("input", "Text field", "a label above, a hint when the format isn't obvious", html`<div class="grid max-w-lg gap-5">
        <${Field} id="name" label="Business name" required hint="Shown at the top of every receipt."><${Input} defaultValue="Lumen Coffee"/><//>
        <${Field} id="email" label="Customer's email" required error=${bad ? "Enter an email like name@example.com." : undefined}><${Input} value=${email} onChange=${(e) => setEmail(e.target.value)}/><//>
        <${Field} id="note" label="Footer"><${Textarea} placeholder="Address, VAT number"/><//>
        <${Field} id="dis" label="Account ID" hint="Set for you; it can't be changed."><${Input} disabled defaultValue="acct_81F2"/><//>
      </div>`, "placeholder text instead of a label")}
      ${Section("select", "Select", "one choice from more than 5", html`<div class="grid max-w-lg gap-5">
        <${Field} id="lang" label="Default language"><${Select} defaultValue="en" options=${[{ value: "en", label: "English" }, { value: "de", label: "Deutsch" }, { value: "fr", label: "Français" }, { value: "nl", label: "Nederlands" }, { value: "es", label: "Español" }, { value: "it", label: "Italiano" }]}/><//>
      </div>`, "for 2–5 choices: use radios")}
      ${Section("checkbox", "Checkbox", "for choices saved with the form; each can be on or off", html`<div class="grid gap-3">
        <div class="flex items-center gap-3"><${Checkbox} id="cb1" defaultChecked/><${Label} htmlFor="cb1">English<//></div>
        <div class="flex items-center gap-3"><${Checkbox} id="cb2" defaultChecked/><${Label} htmlFor="cb2">Deutsch<//></div>
        <div class="flex items-center gap-3"><${Checkbox} id="cb3"/><${Label} htmlFor="cb3">Français<//></div>
      </div>`)}
      ${Section("radio", "Radio", "for one of 2–5 choices, all visible", html`
        <${RadioGroup} defaultValue="settled" aria-label="Send the receipt">
          <div class="flex items-center gap-3"><${RadioGroupItem} value="settled" id="r1"/><${Label} htmlFor="r1">When the payment settles<//></div>
          <div class="flex items-center gap-3"><${RadioGroupItem} value="auth" id="r2"/><${Label} htmlFor="r2">When it's authorised<//></div>
        <//>`)}
      ${Section("switch", "Switch", "for a setting that applies at once", html`<div class="grid gap-3">
        <div class="flex items-center gap-3"><${Switch} id="sw1" defaultChecked/><${Label} htmlFor="sw1">Email a receipt after every payment<//></div>
        <div class="flex items-center gap-3"><${Switch} id="sw2"/><${Label} htmlFor="sw2">Send a copy to me<//></div>
      </div>`, "a switch that only takes effect after Save")}
      ${Section("datepicker", "Date picker", "for a date people pick, not type; show the format in the field", html`<div class="grid max-w-lg gap-5">
        <${Field} id="from" label="Send receipts from"><${DatePicker} value=${new Date()}/><//>
      </div>`, "for a date of birth: three number fields are faster")}
      ${Section("upload", "File upload", "for a logo, a document or a CSV; say which files work", html`<div class="max-w-lg">
        <${FileUpload} id="logo" accept="image/png,image/svg+xml" hint="PNG or SVG, up to 2 MB"/>
      </div>`)}
    `);
  },
});

ui.screen("feedback", {
  title: "Feedback",
  render() {
    return Page("Feedback", "Tell people what happened, what it means, and what to do next.", html`
      ${Section("alert", "Alert", "for a state of the whole page or section; one at a time", html`<div class="grid gap-3">
        <${Alert} variant="success"><${I.CircleCheck}/><${AlertTitle}>Receipts are on<//><${AlertDescription}>Everything sent so far was delivered.<//><//>
        <${Alert} variant="warning"><${I.AlertTriangle}/><${AlertTitle}>Receipts are off<//><${AlertDescription}>6 customers paid without getting one.<//><//>
        <${Alert} variant="destructive"><${I.CircleAlert}/><${AlertTitle}>1 receipt couldn't be delivered<//><${AlertDescription}>Usually a mistyped email. Open it to fix and resend.<//><//>
        <${Alert}><${I.Info}/><${AlertTitle}>Changes apply to the next receipt<//><${AlertDescription}>Receipts already sent stay as they were.<//><//>
      </div>`, "colour without a title and icon")}
      ${Section("toast", "Toast", "to confirm an action finished; past tense, under 10 words", Row(
        html`<${Button} variant="outline" onClick=${() => ui.toast("Settings saved", { tone: "success" })}>Show success<//>`,
        html`<${Button} variant="outline" onClick=${() => ui.toast("Couldn't send the receipt", { tone: "destructive" })}>Show error<//>`,
      ), "for errors that need a fix: put those next to the problem")}
      ${Section("progress", "Progress bar", "when you know how far a task has got", html`<div class="grid max-w-md gap-2">
        <div class="flex justify-between text-sm"><span>Importing customers</span><span class="tabular-nums text-muted-foreground">64%</span></div>
        <${Progress} value=${64} aria-label="Import progress"/>
      </div>`, "a spinner for more than a second without saying what's happening")}
      ${Section("skeleton", "Skeleton", "for content that's on its way, in the shape it will have", html`
        <div class="flex max-w-md items-center gap-3"><${Skeleton} class="size-10 rounded-full"/><div class="grid flex-1 gap-2"><${Skeleton} class="h-4 w-3/4"/><${Skeleton} class="h-4 w-1/2"/></div></div>`)}
      ${Section("empty", "Empty state", "what this is, why it's empty, and the one next step", html`
        <${Empty} icon=${html`<${I.Receipt}/>`} title="No receipts yet" body="Turn receipts on, then every settled card payment sends one." action=${html`<${Button}>Turn on receipts<//>`}/>`, "a blank table, or 'No data'")}
    `);
  },
});

ui.screen("data", {
  title: "Data display",
  render() {
    const [page, setPage] = React.useState(2);
    return Page("Data display", "Lead with the answer (a number, a status), then the detail.", html`
      ${Section("stat", "Stat card", "for the 3–4 numbers that answer \"is it working?\"", html`<div class="grid gap-4 sm:grid-cols-3">
        <${StatCard} label="Sent, last 7 days" value="128" note="+12% vs last week" trend="up"/>
        <${StatCard} label="Delivered" value="99.2%" note="127 of 128"/>
        <${StatCard} label="Need attention" value="1" note="Fix the email and resend" trend="down"/>
      </div>`, "more than 4 in a row")}
      ${Section("table", "Table", "for lists people scan and compare; status as a badge, numbers right-aligned", html`
        <${Table}><${TableHeader}><${TableRow}><${TableHead}>Customer<//><${TableHead}>Receipt<//><${TableHead}>Status<//><${TableHead} class="text-right">Amount<//><//><//>
          <${TableBody}>${rows.map(([n, r, s, a]) => html`<${TableRow} key=${r}><${TableCell}><div class="flex items-center gap-2.5"><${Avatar} name=${n}/>${n}</div><//><${TableCell} class="font-mono text-xs">${r}<//><${TableCell}>${s === "sent" ? html`<${Badge} variant="success"><${I.Check}/>Sent<//>` : html`<${Badge} variant="destructive"><${I.CircleAlert}/>Failed<//>`}<//><${TableCell} class="text-right tabular-nums">${ui.fmt.money(a)}<//><//>`)}<//>
        <//>`, "tables for fewer than 3 items: use a list")}
      ${Section("badge", "Status badge", "for status; always a word, never colour alone", Row(
        html`<${Badge} variant="success"><${I.Check}/>Sent<//>`, html`<${Badge} variant="destructive"><${I.CircleAlert}/>Failed<//>`, html`<${Badge} variant="warning"><${I.Clock}/>Pending<//>`, html`<${Badge} variant="secondary">Draft<//>`, html`<${Badge} variant="outline">v2<//>`, html`<${Badge}>New<//>`,
      ))}
      ${Section("card", "Card", "to group what belongs together; one topic per card", html`
        <${Card} class="max-w-sm"><${CardHeader}><${CardTitle}>Receipt settings<//><${CardDescription}>Changes apply to the next receipt.<//><//>
          <${CardContent} class="text-sm">Receipts are sent in the customer's language, from receipts@lumen.coffee.<//>
          <${CardFooter}><${Button} variant="outline" size="sm">Change<//><//><//>`, "cards inside cards")}
      ${Section("avatar", "Avatar", "for people and businesses; initials when there's no photo", Row(
        ...rows.map(([n]) => html`<${Avatar} name=${n}/>`), html`<${Avatar} name="Lumen Coffee" class="size-10"/>`,
      ))}
      ${Section("pagination", "Pagination", "for lists longer than one screen; keep the page when people come back", html`
        <${Pagination} page=${page} pages=${5} onPage=${setPage}/>`, "for fewer than 50 items: show them all")}
    `);
  },
});

ui.screen("navigation", {
  title: "Navigation",
  render() {
    const [nav, setNav] = React.useState("receipts");
    return Page("Navigation", "People should always know where they are and how to get back.", html`
      ${Section("tabs", "Tabs", "to switch views of the same thing; never for steps", html`
        <${Tabs} defaultValue="all"><${TabsList}><${TabsTrigger} value="all">All<//><${TabsTrigger} value="sent">Sent<//><${TabsTrigger} value="failed">Failed<//><//>
          <${TabsContent} value="all" class="text-sm text-muted-foreground">Every receipt, newest first.<//><${TabsContent} value="sent" class="text-sm text-muted-foreground">Delivered receipts.<//><${TabsContent} value="failed" class="text-sm text-muted-foreground">Receipts that need a fix.<//>
        <//>`)}
      ${Section("sidenav", "Side navigation", "for the main sections of an app or of settings; 4–8 items", html`
        <${SideNav} active=${nav} onSelect=${setNav} items=${[{ id: "home", label: "Home", icon: html`<${I.Home}/>` }, { id: "receipts", label: "Receipts", icon: html`<${I.Receipt}/>` }, { id: "customers", label: "Customers", icon: html`<${I.Users}/>` }, { id: "settings", label: "Settings", icon: html`<${I.Settings}/>` }]}/>`, "more than 8 items: group them")}
      ${Section("breadcrumbs", "Breadcrumbs", "for pages 3 or more levels deep", html`
        <${Breadcrumbs} items=${["Settings", "Receipts", "Email template"]}/>`)}
      ${Section("stepper", "Steps", "for a task in 3–5 steps; say what each step is", html`
        <${Stepper} steps=${["Business details", "Bank account", "Receipts", "Review"]} current=${2}/>`, "for more than 5 steps: split the task")}
    `);
  },
});

ui.screen("overlays", {
  title: "Overlays",
  render() {
    return Page("Overlays", "Overlays interrupt. Use them only for a decision or a short task, and always let people get out (Esc, Cancel, ×).", html`
      ${Section("dialog", "Dialog", "to confirm something destructive or irreversible; say what will happen", html`
        <${Dialog}><${DialogTrigger} asChild><${Button} variant="destructive"><${I.Trash2}/>Delete campaign<//><//>
          <${DialogContent}><${DialogHeader}><${DialogTitle}>Delete the Spring campaign?<//><${DialogDescription}>3 customers have saved it. They lose access, and its report is deleted. This can't be undone.<//><//>
            <${DialogFooter}><${DialogClose} asChild><${Button} variant="outline">Cancel<//><//><${DialogClose} asChild><${Button} variant="destructive" onClick=${() => ui.toast("Deleted (not really: this is the library)")}>Delete<//><//><//>
          <//>
        <//>`, "for information people could read on the page")}
      ${Section("sheet", "Side panel", "for details or a short task without losing your place", html`
        <${Dialog}><${DialogTrigger} asChild><${Button} variant="outline"><${I.PanelRight}/>Open receipt R-1044<//><//>
          <${SheetContent}><${DialogTitle} class="font-heading text-lg font-semibold">Receipt R-1044<//><${DialogDescription} class="text-sm text-muted-foreground">Sent to Emma Dubois, 12 Jan<//>
            <dl class="grid gap-2 text-sm"><div class="flex justify-between"><dt class="text-muted-foreground">Amount</dt><dd class="tabular-nums">€65.31</dd></div><div class="flex justify-between"><dt class="text-muted-foreground">Status</dt><dd><${Badge} variant="success">Sent<//></dd></div></dl>
            <div class="mt-auto flex justify-end gap-2"><${DialogClose} asChild><${Button} variant="outline">Close<//><//><${Button}>Resend<//></div>
          <//>
        <//>`, "for a long form: give it its own page")}
      ${Section("popover", "Popover", "for a few extra settings next to what they change", html`
        <${Popover}><${PopoverTrigger} asChild><${Button} variant="outline"><${I.SlidersHorizontal}/>Filter<//><//>
          <${PopoverContent} class="grid gap-3"><div class="text-sm font-medium">Show receipts</div>
            <div class="flex items-center gap-3"><${Checkbox} id="pf1" defaultChecked/><${Label} htmlFor="pf1">Sent<//></div>
            <div class="flex items-center gap-3"><${Checkbox} id="pf2" defaultChecked/><${Label} htmlFor="pf2">Failed<//></div>
          <//>
        <//>`, "for anything people must read")}
      ${Section("tooltip", "Tooltip", "to name an icon-only button; a few words", Row(
        html`<${Tooltip} content="Copy the link"><${Button} variant="outline" size="icon" aria-label="Copy the link"><${I.Copy}/><//><//>`,
        html`<${Tooltip} content="Download as PDF"><${Button} variant="outline" size="icon" aria-label="Download as PDF"><${I.Download}/><//><//>`,
      ), "to hide information people need to decide")}
    `);
  },
});

ui.screen("patterns", {
  title: "Patterns",
  render() {
    return Page("Patterns", "Components combined into the screens products need again and again. Agents start from these. They follow the component settings, so there's nothing to set here.", html`
      ${Section(null, "Settings form", "group related settings, save once, and say when changes apply", html`
        <${Card} class="max-w-lg"><${CardHeader}><${CardTitle}>Receipt settings<//><${CardDescription}>Changes apply to the next receipt.<//><//>
          <${CardContent} class="grid gap-5"><div class="flex items-center gap-3"><${Switch} id="p1" defaultChecked/><${Label} htmlFor="p1">Email a receipt after every payment<//></div>
            <${Field} id="p2" label="Reply-to email"><${Input} placeholder="hello@yourshop.com"/><//><//>
          <${CardFooter} class="justify-end gap-2"><span class="mr-auto text-sm text-muted-foreground">Unsaved changes</span><${Button} variant="outline">Discard<//><${Button}>Save settings<//><//>
        <//>`)}
      ${Section(null, "Page header", "a title that says what the page is, one sentence of purpose, and the primary action", html`
        <div class="grid gap-3"><${Breadcrumbs} items=${["Home", "Receipts"]}/><div class="flex flex-wrap items-start justify-between gap-4"><div class="grid gap-1"><h1 class="text-2xl font-semibold tracking-tight">Receipts</h1><p class="text-muted-foreground">Every receipt sent to a customer, newest first.</p></div><${Button}><${I.Zap}/>Settle a test payment<//></div></div>`)}
    `);
  },
});

// ---------- Domain: business-specific parts, built from the basic components above ----------
const DomainTag = (d) => html`<${Badge} variant="outline" class="font-normal">${d.name}<//>`;
const DSection = (d, id, name, when, children) => html`<section data-component=${id || undefined} class=${"grid gap-3" + (CFG.editable && id ? " cursor-pointer" : "")} onClickCapture=${pick(id)}>
  <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
    <h2 class="ds-name flex items-center gap-2 text-base font-semibold">${name} ${DomainTag(d)} ${EditBtn(id, name)}</h2>
    <p class="text-sm text-muted-foreground">${when}</p>
  </div>
  <div class="ds-demo rounded-xl border border-border bg-background p-6">${children}</div>
</section>`;

const MiniBars = (c) => {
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
    return html`<${Field} id=${id} label=${f.label} hint=${f.hint}><div class="relative"><span class="absolute top-2 left-3 text-sm text-muted-foreground">${f.prefix ?? "€"}</span><${Input} id=${id} class="pl-7 text-right tabular-nums" inputmode="decimal" placeholder=${f.placeholder}/></div><//>`;
  return html`<${Field} id=${id} label=${f.label} hint=${f.hint}><${Input} id=${id} inputmode=${f.kind === "number" ? "numeric" : undefined} placeholder=${f.placeholder}/><//>`;
};

ui.screen("domain", {
  title: "Domain",
  render() {
    // Edits to domain items arrive live from the host, so the designer sees them without a reload.
    const DOMS = ui.useHost("domains", DOMAINS);
    return Page(
      DOMS.length === 1 ? DOMS[0].name : "Domain",
      "Parts made for this business, built from the basic components so they match the brand. Only the groups the designer switched on are shown.",
      html`${DOMS.map((d) => html`
        ${d.tables ? DSection(d, "table", "Table columns", "numbers and money right-aligned; IDs in monospace", html`
          <${Table}>
            <${TableHeader}><${TableRow}>${d.tables.map((t) => html`<${TableHead} class=${t.align === "right" ? "text-right" : ""}>${t.name}<//>`)}${d.statuses ? html`<${TableHead}>Status<//>` : ""}<//><//>
            <${TableBody}>${[0, 1, 2].map((i) => html`<${TableRow}>
              ${d.tables.map((t) => html`<${TableCell} class=${(t.align === "right" ? "text-right tabular-nums " : "") + (t.mono ? "font-mono text-xs" : "")}>${t.samples[i] || ""}<//>`)}
              ${d.statuses ? html`<${TableCell}><${Badge} variant=${d.statuses[i % d.statuses.length].tone}>${d.statuses[i % d.statuses.length].label}<//><//>` : ""}<//>`)}<//>
          <//>
          <p class="mt-4 grid gap-1 text-xs text-muted-foreground">${d.tables.map((t) => html`<span><b class="font-medium text-foreground">${t.name}:</b> ${t.format}</span>`)}</p>`) : ""}
        ${d.forms ? DSection(d, "input", "Form fields", "labels above, a hint that says what's expected", html`<div class="grid max-w-md gap-5">${d.forms.map((f) => DomainField(d, f))}</div>`) : ""}
        ${d.statuses ? DSection(d, "badge", "Status badges", "a word and a colour, never colour alone", html`<div class="grid gap-3">${d.statuses.map((st) => html`<div class="flex items-center gap-3"><span class="w-40 shrink-0"><${Badge} variant=${st.tone}>${st.label}<//></span><span class="text-sm text-muted-foreground">${st.meaning}</span></div>`)}</div>`) : ""}
        ${d.charts ? DSection(d, null, "Charts", "one measure per chart, with units", html`<div class="grid gap-8 md:grid-cols-2">${d.charts.map(MiniBars)}</div>
          <p class="mt-4 text-xs text-muted-foreground">A simple stand-in drawn in your brand; the chosen charts library is used at the Build stage.</p>`) : ""}
        ${d.components ? DSection(d, "card", "Domain components", "made from the basic components, so a brand change updates them too", html`<div class="grid gap-8">${d.components.map((c) => html`<div class="grid gap-2"><div class="flex flex-wrap items-baseline gap-x-3"><h3 class="text-sm font-semibold">${c.name}</h3><span class="text-sm text-muted-foreground">${c.purpose}</span></div><div class="max-w-xl">${DomainComponent(c)}</div></div>`)}</div>`) : ""}
        ${d.rules ? DSection(d, null, "Rules and words", "agents follow these when they design for this domain", html`<ul class="grid list-disc gap-1.5 pl-5 text-sm">${d.rules.map((r) => html`<li>${r}</li>`)}</ul>
          <div class="mt-4 flex flex-wrap gap-2">${(d.words || []).map((w) => html`<span class="rounded-md bg-muted px-2 py-1 text-xs">Say <b class="font-medium">${w.say}</b>, not ${w.avoid}</span>`)}</div>`) : ""}
      `)}`,
    );
  },
});

// ---------- Optional families: only the components the design system added ----------
const When = (id, name, when, children, dont) => (ON.has(id) ? Section(id, name, when, children, dont) : "");
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

ui.screen("charts", {
  title: "Charts",
  render() {
    return Page("Charts", "One measure per chart, with units. Light to dark means less to more; status colours only for status.", html`
      ${When("line_chart", "Line chart", "a measure over time; up to four series, each named", html`
        <${LineChart} label="Methane readings this week" unit="ppm" labels=${days} series=${[{ name: "North yard", values: [2.1, 2.4, 2.2, 3.1, 2.8, 2.3, 2.0] }, { name: "Depot", values: [1.6, 1.8, 1.7, 1.9, 2.4, 2.1, 1.8] }]}/>`, "two different units on one chart")}
      ${When("bar_chart", "Bar chart", "one measure across a few categories or days", html`<${ui.BarChart} label="Trips per day" labels=${days} values=${[120, 140, 132, 151, 190, 240, 210]}/>`, "more than about 12 bars")}
      ${When("sparkline", "Sparkline", "a trend next to a number, when the exact values don't matter", html`
        <div class="flex flex-wrap gap-8">${[["Fleet uptime", "98.4%", [96, 97, 97, 98, 97, 99, 98]], ["Active vehicles", "42", [30, 34, 38, 41, 39, 44, 42]], ["Open alerts", "3", [9, 7, 6, 6, 4, 5, 3]]].map(([l, v, vals]) => html`
          <div class="grid gap-1"><span class="text-sm text-muted-foreground">${l}</span><div class="flex items-end gap-3"><b class="text-2xl font-semibold tabular-nums">${v}</b><${Sparkline} values=${vals}/></div></div>`)}</div>`)}
      ${When("gauge", "Sensor reading", "one live reading against its safe range; always with a word for the state", html`
        <div class="flex flex-wrap gap-10"><${Gauge} label="Methane" value=${2.1} max=${10} unit="ppm" warn=${5} danger=${8}/><${Gauge} label="Battery temp" value=${41} max=${60} unit="°C" warn=${40} danger=${50}/><${Gauge} label="Tyre pressure" value=${3.4} max=${4} unit="bar" warn=${3.2} danger=${3.6}/></div>`, "colour alone for the state")}
    `);
  },
});

// Sample data on the sample site (metres from its centre), so maps have something real to show offline.
const P = (pts) => pts.map(([x, y]) => sitePoint(x, y));
const UTV_ROUTE = P([[-390, 45], [-210, 10], [-210, -140], [-60, -140], [150, -10], [150, 150], [300, 150], [380, 60]]);
const UTV2 = P([[350, -180], [170, -180], [170, 120], [-190, 120], [-190, 230]]);
const FLEET = [
  { id: 1, at: sitePoint(-190, 0), label: "UTV 07", tone: "success" },
  { id: 2, at: sitePoint(150, 150), label: "UTV 12", tone: "warning" },
  { id: 3, at: sitePoint(300, -185), label: "UTV 03", tone: "success" },
  { id: 4, at: sitePoint(-100, -185), label: "UTV 21", tone: "destructive" },
  { id: 5, at: sitePoint(-95, -175), label: "UTV 22", tone: "success" },
  { id: 6, at: sitePoint(250, 200), label: "Sensor S-4", tone: "default" },
];
const HEAT = Array.from({ length: 140 }, (_, i) => {
  const a = (i * 137.5 * Math.PI) / 180, r = 18 + ((i * 7919) % 120);
  const [cx, cy] = i % 3 ? [-100, -180] : [230, 180];
  return [...sitePoint(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7), 1 + (i % 4)];
});
const ZONES = [
  { polygon: P([[-160, -230], [-30, -230], [-30, -140], [-160, -140]]), label: "Charging", tone: "success" },
  { polygon: P([[190, 160], [300, 160], [300, 240], [190, 240]]), label: "No entry", tone: "destructive" },
];
const MAPS = () => ui.useHost("maps", []);
const ownMap = () => MAPS().find((m) => m.use === "map" && m.kind === "upload");

ui.screen("maps", {
  title: "Maps and spatial",
  render() {
    const [t, setT] = React.useState(0.45);
    const [layers, setLayers] = React.useState({ heat: true, zones: true, fleet: true });
    const toggle = (id) => setLayers((l) => ({ ...l, [id]: !l[id] }));
    const own = ownMap(); // a hook: called once, at the top
    const fit = own ? undefined : [...UTV_ROUTE, ...UTV2];
    const people = [
      { at: [14, 18], trail: [[4, 19], [9, 19], [12, 18]] }, { at: [30, 22], trail: [[18, 22], [24, 22]] }, { at: [34, 8], trail: [[28, 14], [31, 10]] },
      { at: [50, 5] }, { at: [52, 14], trail: [[44, 22], [48, 18]] }, { at: [28, 30], trail: [[20, 22], [24, 26]] }, { at: [33, 28] }, { at: [42, 30] }, { at: [55, 28], tone: "warning", label: "Visitor" },
    ];
    return Page("Maps and spatial", "Where things are, where they went, and where it's busiest. Every layer works on a map and on a floor plan. Drag to move; Ctrl and scroll, or the buttons, to zoom.", html`
      ${When("map", "Map", "the base for everything spatial; keep it quiet so the data stands out", html`
        <${MapView} label="North Yard" height=${340} fit=${fit}>
          ${has("geofence") && layers.zones ? ZONES.map((z) => html`<${MapZone} ...${z}/>`) : ""}
          ${has("heatmap") && layers.heat ? html`<${MapHeat} points=${HEAT} radius=${45} label="Emissions"/>` : ""}
          ${has("route") ? html`<${MapRoute} path=${UTV_ROUTE} label="UTV 07 today"/>` : ""}
          ${has("marker") && layers.fleet ? html`<${MapMarkers} points=${FLEET}/>` : ""}
          ${has("maplegend") ? html`<${MapLegend} title="North Yard" items=${[{ label: "Route", kind: "line" }, { label: "Charging zone", kind: "area", tone: "success" }, { label: "Needs a look", kind: "dot", tone: "warning" }]} scale=${has("heatmap") ? { low: "Low", high: "High", label: "Methane" } : undefined} layers=${[{ id: "fleet", label: "Vehicles", on: layers.fleet }, { id: "zones", label: "Zones", on: layers.zones }, { id: "heat", label: "Heatmap", on: layers.heat }]} onToggle=${toggle}/>` : ""}
        <//>
        <p class="mt-3 text-xs text-muted-foreground">${own ? "Your map: " + own.name + ". The sample layers are placed on the sample site." : "The sample site, drawn offline. Add your own site map, floor plan or a map provider in the Maps tab."}</p>`, "a busy, colourful base map under data")}
      ${When("marker", "Markers", "things at a place; close ones group with a count; state is a word in the label too", html`
        <${MapView} label="Vehicles" height=${260} fit=${fit}><${MapMarkers} points=${FLEET}/><//>`)}
      ${When("route", "Routes and trajectories", "where something went, with direction; in a replay the part ahead is lighter", html`
        <div class="grid gap-3"><${MapView} label="UTV 07 replay" height=${280} fit=${fit}>
          <${MapRoute} path=${UTV2} tone="muted" label="UTV 12"/><${MapRoute} path=${UTV_ROUTE} progress=${t} label="UTV 07"/>
        <//>${has("replay") ? "" : html`<input type="range" min="0" max="100" value=${t * 100} onInput=${(e) => setT(e.target.value / 100)} aria-label="Position along the route"/>`}</div>`)}
      ${When("geofence", "Geofences and zones", "areas with a meaning; the name says what it means, not just the colour", html`
        <${MapView} label="Zones" height=${260} fit=${fit}>${ZONES.map((z) => html`<${MapZone} ...${z}/>`)}<//>`, "more than a few overlapping zones")}
      ${When("heatmap", "Heatmap", "where it's busiest or highest; always with a legend that says what and how much", html`
        <${MapView} label="Emissions heatmap" height=${280} fit=${fit}><${MapHeat} points=${HEAT} radius=${45}/>${has("maplegend") ? html`<${MapLegend} scale=${{ low: "0 ppm", high: "8 ppm", label: "Methane" }}/>` : ""}<//>`, "a rainbow scale")}
      ${When("floorplan", "Floor plan", "indoor spaces in metres; your own plan in the Maps tab", html`
        <${FloorPlan} label="Level 2" height=${300}>
          ${has("heatmap") ? html`<${MapHeat} points=${[[30, 10, 3], [34, 8, 4], [36, 12, 2], [28, 30, 3], [32, 28, 2], [52, 6, 2]]} radius=${4}/>` : ""}
          ${has("pathway") ? html`<${MapPath} path=${[[4, 19], [15, 22], [43, 22], [43, 15], [52, 15]]} steps=${["Entrance", "Lobby", "Corridor", "Lifts", "Meeting B"]} label="To Meeting B"/>` : ""}
          ${has("movement") ? html`<${MapPeople} people=${people}/>` : ""}
        <//>`)}
      ${When("movement", "People movement", "where people are and how they move; flows show how many went where", html`
        <${FloorPlan} label="Level 2 flows" height=${280}>
          <${MapFlows} flows=${[{ from: [4, 19], to: [15, 19], value: 120, label: "Entrance to Lobby: 120" }, { from: [15, 19], to: [34, 10], value: 80, label: "Lobby to Open office: 80" }, { from: [15, 19], to: [31, 30], value: 45, label: "Lobby to Café: 45" }, { from: [34, 10], to: [53, 5], value: 20, label: "Office to Meeting A: 20" }]}/>
          <${MapPeople} people=${people}/>
        <//>`, "show people as identifiable individuals without a reason")}
      ${When("pathway", "Pathways and wayfinding", "the way to go, with numbered steps that match the written directions", html`
        <div class="grid gap-4 md:grid-cols-[1fr_14rem]"><${FloorPlan} label="Way to Meeting B" height=${260}><${MapPath} path=${[[4, 19], [15, 22], [43, 22], [43, 15], [52, 15]]} steps=${["Entrance", "Lobby", "Corridor", "Lifts", "Meeting B"]}/><//>
          <ol class="grid list-decimal gap-1.5 pl-5 text-sm"><li>Go in at the Entrance</li><li>Cross the Lobby</li><li>Follow the corridor</li><li>Pass the lifts</li><li>Meeting B is on your right</li></ol></div>`)}
      ${When("replay", "Replay timeline", "play back a period; events on the track say what happened when", html`
        <div class="grid gap-3">
          ${has("map") ? html`<${MapView} label="Replay" height=${240} fit=${fit}><${MapRoute} path=${UTV_ROUTE} progress=${t} label="UTV 07"/><//>` : ""}
          <${ReplayTimeline} start="2026-01-12T08:00:00" end="2026-01-12T12:00:00" value=${t} onChange=${setT} events=${[{ at: 0.22, label: "Stopped 6 min" }, { at: 0.6, label: "Entered No entry zone", tone: "destructive" }, { at: 0.83, label: "Charging" }]}/>
        </div>`)}
      ${When("maplegend", "Map legend and layers", "say what every colour and line means; let people switch layers off", html`
        <${MapView} label="Legend" height=${240} fit=${fit}>${has("geofence") ? ZONES.map((z) => html`<${MapZone} ...${z}/>`) : ""}<${MapLegend} title="Layers" items=${[{ label: "Route", kind: "line" }, { label: "Zone", kind: "area", tone: "success" }, { label: "Walking path", kind: "path" }]} layers=${[{ id: "fleet", label: "Vehicles", on: layers.fleet }, { id: "zones", label: "Zones", on: layers.zones }]} onToggle=${toggle}/><//>`)}
    `);
  },
});

ui.screen("live", {
  title: "Live operations",
  render() {
    const [alerts, setAlerts] = React.useState([
      { id: 1, severity: "critical", title: "UTV 21 stopped in a No entry zone", where: "North Yard", time: "09:42" },
      { id: 2, severity: "warning", title: "Battery below 20% on UTV 12", where: "Depot", time: "09:31" },
      { id: 3, severity: "info", title: "Sensor S-4 back online", where: "Wash bay", time: "09:12" },
    ]);
    return Page("Live operations", "Data that changes while people watch. Say how fresh it is, put the most urgent first, and give every alert an action.", html`
      ${When("live_status", "Live status", "on every live screen, so people know the data is current", html`<div class="flex flex-wrap gap-3"><${LiveStatus} text="42 vehicles" updated="3 s ago"/><${LiveStatus} live=${false} text="Connection lost" updated="2 min ago"/></div>`)}
      ${When("live_feed", "Live event feed", "newest first; the time on the left; new items stand out briefly", html`
        <${LiveFeed} items=${[{ time: "09:42", title: "UTV 21 entered No entry", detail: "North Yard · driver notified", tone: "destructive", fresh: true }, { time: "09:38", title: "UTV 07 finished route 4", detail: "12.4 km · 41 min", tone: "success" }, { time: "09:31", title: "Battery low on UTV 12", detail: "18% · 2 km to charging", tone: "warning" }, { time: "09:12", title: "Sensor S-4 online", tone: "muted" }]}/>`)}
      ${When("device_card", "Device and vehicle status", "one card per vehicle or sensor; state first, then the facts", html`
        <div class="grid gap-4 md:grid-cols-3">
          <${DeviceCard} name="UTV 07" kind="Utility vehicle" status=${{ label: "Driving", tone: "success" }} battery=${76} signal=${4} updated="3 s ago" facts=${[{ label: "Speed", value: "18 km/h" }, { label: "Driver", value: "A. Jansen" }, { label: "Zone", value: "North Yard" }, { label: "Today", value: "12.4 km" }]}/>
          <${DeviceCard} name="UTV 12" kind="Utility vehicle" status=${{ label: "Low battery", tone: "warning" }} battery=${18} signal=${3} updated="9 s ago" facts=${[{ label: "Speed", value: "0 km/h" }, { label: "Zone", value: "Depot" }]}/>
          <${DeviceCard} name="Sensor S-4" kind="Methane sensor" status=${{ label: "Online", tone: "success" }} signal=${2} updated="1 min ago" facts=${[{ label: "Reading", value: "2.1 ppm" }, { label: "Range", value: "0 to 8 ppm" }]}/>
        </div>`)}
      ${When("alert_stream", "Alert stream", "most severe first; a word for the severity; every alert can be acknowledged", html`
        <${AlertStream} alerts=${alerts} onAck=${(id) => { setAlerts((a) => a.map((x) => (x.id === id ? { ...x, acked: true } : x))); ui.toast("Alert acknowledged", { tone: "success" }); }}/>`, "colour alone for severity")}
    `);
  },
});

ui.screen("media", {
  title: "Media",
  render() {
    return Page("Media", "Camera feeds and pictures. Prototypes have no network, so feeds are stand-in frames; real video comes at the Build stage.", html`
      ${When("camera", "Camera tile", "name, live state and time on every feed", html`<div class="grid gap-4 md:grid-cols-3"><${CameraTile} name="Gate 1" time="09:42:18"/><${CameraTile} name="Charging bay" time="09:42:18"/><${CameraTile} name="Wash bay" status="Offline" tone="muted"/></div>`)}
      ${When("snapshots", "Snapshots", "pictures from one event, with when each was taken", html`<${Snapshots} items=${[{ caption: "Front", time: "09:42" }, { caption: "Left side", time: "09:42" }, { caption: "Tyre", time: "09:43" }, { caption: "Load", time: "09:44" }]} onOpen=${(i) => ui.toast("Snapshot " + (i + 1) + " opened")}/>`)}
    `);
  },
});

// ---------- The team's own components: specs until they're built ----------
const STAGE = { later: "Needed later", planned: "Planned", proposed: "Spec drafted", approved: "Approved", built: "Built" };
ui.screen("custom", {
  title: "Your components",
  render() {
    return Page("Your components", "Components your team described. Each has a spec the agents build from at the Build stage; until then, this is what they'll be.", html`
      ${CUSTOM.map((c) => html`<section class="grid gap-3">
        <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 class="flex items-center gap-2 text-base font-semibold">${c.name} <${Badge} variant=${c.stage === "built" ? "success" : c.stage === "approved" ? "default" : "secondary"}>${STAGE[c.stage] || c.stage}<//></h2>
          <p class="text-sm text-muted-foreground">${c.about}</p>
        </div>
        <div class="rounded-xl border border-dashed border-border bg-background p-6">
          ${c.spec ? html`<div class="grid gap-5 md:grid-cols-2">
            ${[["Parts", c.spec.parts], ["States", c.spec.states], ["Data it shows", c.spec.data], ["Interactions", c.spec.interactions], ["Accessibility", c.spec.accessibility], ["On phones", c.spec.mobile]].filter(([, v]) => v && v.length).map(([t, v]) => html`
              <div class="grid gap-1.5"><h3 class="text-sm font-semibold">${t}</h3><ul class="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">${v.map((x) => html`<li>${x}</li>`)}</ul></div>`)}
          </div>` : html`<p class="text-sm text-muted-foreground">No spec yet. Ask the agent to draft one in the Component list tab.</p>`}
        </div>
      </section>`)}
    `);
  },
});
