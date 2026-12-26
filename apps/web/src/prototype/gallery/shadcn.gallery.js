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
const ASSETS = CFG.assets || {};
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
    ...(has("line_chart", "bar_chart", "sparkline", "gauge", "donut", "progress_ring", "range_bar") ? [{ id: "charts", label: "Charts", icon: "BarChart3" }] : []),
    ...(has("map", "marker", "route", "geofence", "heatmap", "floorplan", "movement", "pathway", "replay", "maplegend") ? [{ id: "maps", label: "Maps and spatial", icon: "MapPin" }] : []),
    ...(has("live_status", "live_feed", "device_card", "alert_stream") ? [{ id: "live", label: "Live operations", icon: "Activity" }] : []),
    ...(has("camera", "snapshots", "image", "media_card", "hero", "carousel", "gallery", "video_player", "audio_player") ? [{ id: "media", label: "Media and imagery", icon: "Image" }] : []),
    ...(has("list_row", "grouped_list", "accordion", "timeline", "banner", "key_value", "result", "qr_code", "avatar_group", "code_block") ? [{ id: "content", label: "Content", icon: "List" }] : []),
    ...(has("top_nav", "footer", "app_bar", "bottom_tabs", "nav_rail", "nav_drawer", "split_view", "segmented", "toggle_group", "sticky_tabs", "load_more", "command_palette", "menubar", "hover_card", "context_menu", "tree_view", "bottom_sheet", "action_sheet", "fab", "swipe_row", "pull_refresh", "share_sheet") ? [{ id: "more-nav", label: "More navigation", icon: "Smartphone" }] : []),
    ...(has("combobox", "search_suggest", "filter_panel", "chips", "tag_input", "sort", "slider", "quantity", "rating", "otp", "transfer", "inline_edit", "swatches") ? [{ id: "input", label: "Search and input", icon: "Search" }] : []),
    ...(has("schedule", "day_picker", "date_range", "time_picker", "slot_picker", "date_block", "kanban") ? [{ id: "booking", label: "Dates and booking", icon: "CalendarDays" }] : []),
    ...(has("sign_in", "onboarding", "permission_prompt", "settings_list", "notification_list", "checklist", "tour", "usage_meter") ? [{ id: "account", label: "Account and onboarding", icon: "User" }] : []),
    ...(has("product_tile", "pricing_table", "checkout_summary", "live_tracker", "review", "leaderboard", "streak") ? [{ id: "commerce", label: "Shopping and plans", icon: "ShoppingBag" }] : []),
    ...(has("feed_post", "stories", "reactions", "comment_thread", "composer", "messages", "chat_row", "profile_header", "follow_button") ? [{ id: "social", label: "Social and messaging", icon: "MessageCircle" }] : []),
    ...(has("prompt_input", "ai_answer", "suggested_prompts", "ai_steps") ? [{ id: "ai", label: "AI assistant", icon: "Sparkles" }] : []),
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
      ${Section(null, "Logo", "the logo and app icon; letters stand in until a file is uploaded", html`
        <div class="flex flex-wrap items-center gap-6">
          <div class="grid justify-items-center gap-2"><div data-slot="brand-mark" class="flex size-14 items-center justify-center rounded-md bg-primary font-heading text-xl font-semibold text-primary-foreground">${ASSETS.letters || CFG.brand}</div><span class="text-xs text-muted-foreground">On light</span></div>
          <div class="grid justify-items-center gap-2"><div class="rounded-lg p-3" style=${{ background: "#18181b" }}>${ASSETS.logo_dark ? html`<img src=${ASSETS.logo_dark} alt="Logo on dark" class="size-14 object-contain"/>` : html`<div class="flex size-14 items-center justify-center rounded-md bg-primary font-heading text-xl font-semibold text-primary-foreground">${ASSETS.letters || CFG.brand}</div>`}</div><span class="text-xs text-muted-foreground">On dark</span></div>
          <div class="grid justify-items-center gap-2">${ASSETS.app_icon ? html`<img src=${ASSETS.app_icon} alt="App icon" class="size-14 rounded-2xl object-cover shadow-sm"/>` : html`<div class="flex size-14 items-center justify-center rounded-2xl bg-primary font-heading text-xl font-semibold text-primary-foreground shadow-sm">${ASSETS.letters || CFG.brand}</div>`}<span class="text-xs text-muted-foreground">App icon</span></div>
        </div>`, "stretch, recolour or crop the logo")}
      ${Section(null, "Icons", "one icon style and line weight everywhere", html`
        <div class="flex flex-wrap gap-4 text-foreground">${[I.Home, I.Calendar, I.Bell, I.Heart, I.Search, I.Settings, I.User, I.Star].map((Ic) => html`<span class="flex size-10 items-center justify-center rounded-md border border-border"><${Ic} class="size-5"/></span>`)}</div>`, "mix outline and filled icons on one screen")}
      ${Section(null, "Depth and motion", "how raised things look and how they move; motion stops when the device asks to reduce it", html`
        <div class="flex flex-wrap items-end gap-4">
          ${[["shadow-sm", "Card"], ["shadow-md", "Menu"], ["shadow-lg", "Dialog"]].map(([c, l]) => html`<div class=${`grid size-20 place-items-center rounded-lg border border-border bg-card text-xs text-muted-foreground ${c}`}>${l}</div>`)}
          <button type="button" class="rounded-lg border border-border bg-card px-4 py-3 text-sm transition-all hover:-translate-y-1 hover:shadow-md active:scale-95">Hover or press me</button>
        </div>`)}
      ${Section(null, "Imagery", ASSETS.imagery?.note || "the kind of pictures agents should use", html`
        <div class="flex flex-wrap gap-4">${[0, 1, 2].map((i) => ASSETS.imagery?.kind === "none"
          ? html`<div class="grid h-24 w-36 place-items-center rounded-lg border border-dashed border-border text-center text-xs text-muted-foreground"><span>No images:<br/>icons and colour</span></div>`
          : ASSETS.imagery?.kind === "illustrations"
            ? html`<div class="relative h-24 w-36 overflow-hidden rounded-lg bg-accent"><div class="absolute -left-4 top-6 size-16 rounded-full bg-primary/40"></div><div class="absolute right-3 top-3 size-8 rotate-12 rounded-md bg-primary/70"></div><div class="absolute bottom-2 left-12 h-6 w-16 rounded-full bg-primary/25"></div></div>`
            : html`<div class="grid h-24 w-36 place-items-center rounded-lg text-primary-foreground" style=${{ background: `linear-gradient(${120 + i * 40}deg, var(--ds-primary), var(--ds-muted-foreground))` }}><${I.Camera} class="size-6 opacity-80"/></div>`)}</div>`, ASSETS.imagery?.kind === "photos" ? "stock photos that look staged" : null)}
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
      ${When("donut", "Donut chart", "parts of one whole, up to five; each named with its share", html`<${ui.DonutChart} label="Spending this month" unit="" total="€1,240" parts=${[{ name: "Groceries", value: 420 }, { name: "Eating out", value: 260 }, { name: "Transport", value: 180 }, { name: "Fitness", value: 120 }, { name: "Other", value: 260 }]}/>`, "more than five parts, or parts of different wholes")}
      ${When("progress_ring", "Progress ring", "one goal or limit with its number in the middle", html`<div class="flex flex-wrap gap-8"><${ui.ProgressRing} label="Steps" value=${7400} max=${10000} caption="7,400 of 10,000"/><${ui.ProgressRing} label="Budget used" value=${62} caption="€620 of €1,000"/><${ui.ProgressRing} label="Course done" value=${9} max=${12} caption="9 of 12 lessons"/></div>`, "several rings for unrelated things side by side without labels")}
      ${When("range_bar", "Range bar", "a value against its normal range, with the state in words", html`<div class="grid max-w-md gap-5"><${ui.RangeBar} label="Cholesterol" value=${5.8} min=${2} max=${9} low=${3} high=${5.2} unit="mmol/L"/><${ui.RangeBar} label="Resting heart rate" value=${64} min=${40} max=${110} low=${50} high=${90} unit="bpm"/></div>`, "colour alone for in or out of range")}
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
  title: "Media and imagery",
  render() {
    const Btn = (t, v) => html`<${Button} size="sm" variant=${v || "default"} onClick=${() => ui.toast(t)}>${t}<//>`;
    return Page("Media and imagery", "Photos, video and audio. Prototypes have no network, so pictures are brand-tinted stand-ins and players play pretend media; the design system's own photos and real media come later.", html`
      ${When("image", "Image", "a fixed shape for every photo of the same kind; alt text says what it shows", html`<div class="grid gap-4 sm:grid-cols-4">${[["person", "Trainer"], ["food", "Dish"], ["place", "Place"], ["product", "Product"]].map(([k, l]) => html`<div class="grid gap-1.5"><${ui.Photo} kind=${k} label=${l}/><span class="text-xs text-muted-foreground">${l}</span></div>`)}</div>`, "text on a photo without the dark fade")}
      ${When("media_card", "Media card", "photo first, then the name, one line of detail and two or three facts", html`<div class="grid gap-4 sm:grid-cols-3">
        <${ui.MediaCard} kind="workout" title="Strength 45" subtitle="With Maya · Studio 2" meta=${["Today 18:30", "3 spots left"]} badge="Popular" action=${Btn("Book")}/>
        <${ui.MediaCard} kind="food" title="Green Bowl Kitchen" subtitle="Salads · Bowls" meta=${["★ 4.6", "20–30 min", "€€"]}/>
        <${ui.MediaCard} kind="room" title="Loft near the canal" subtitle="Amsterdam · 2 guests" meta=${["€128 a night", "★ 4.9"]} badge="New"/>
      </div>`, "more than one main action on a card")}
      ${When("hero", "Hero banner", "one headline, one sentence and one main action", html`<${ui.Hero} kind="workout" eyebrow="New this month" title="Find a class that fits your day" body="Book in seconds, check in with your phone." action=${Btn("Browse classes")}/>`, "a carousel of heroes that moves by itself")}
      ${When("carousel", "Carousel", "a row of similar items people browse; a title says what the row is", html`<${ui.Carousel} label="Classes today">${["Yoga flow", "HIIT 30", "Spin", "Pilates", "Boxing"].map((t, i) => html`<${ui.MediaCard} kind=${i % 2 ? "workout" : "person"} title=${t} meta=${[`${17 + i}:00`]}/>`)}<//>`, "important content only reachable by scrolling sideways")}
      ${When("gallery", "Image gallery", "photos of one thing; opens large with arrows and Escape", html`<${ui.Gallery} items=${[{ kind: "room", caption: "Living room" }, { kind: "room", caption: "Bedroom" }, { kind: "place", caption: "View" }, { kind: "scene", caption: "Street" }, { kind: "room", caption: "Kitchen" }, { kind: "place", caption: "Area" }]}/>`)}
      ${When("video_player", "Video player", "captions available; the time shown; keyboard and screen-reader controls", html`<div class="max-w-xl"><${ui.VideoPlayer} title="Full-body warm-up" duration=${540}/></div>`, "autoplay with sound")}
      ${When("audio_player", "Audio player", "artwork, title and who made it; the mini player stays at the bottom while browsing", html`<div class="grid max-w-md gap-3"><${ui.AudioPlayer} title="Evening wind-down" artist="Guided session · 12 min" duration=${720}/><${ui.AudioPlayer} mini title="Evening wind-down" artist="Guided session"/></div>`)}
      ${When("camera", "Camera tile", "name, live state and time on every feed", html`<div class="grid gap-4 md:grid-cols-3"><${CameraTile} name="Gate 1" time="09:42:18"/><${CameraTile} name="Charging bay" time="09:42:18"/><${CameraTile} name="Wash bay" status="Offline" tone="muted"/></div>`)}
      ${When("snapshots", "Snapshots", "pictures from one event, with when each was taken", html`<${Snapshots} items=${[{ caption: "Front", time: "09:42" }, { caption: "Left side", time: "09:42" }, { caption: "Tyre", time: "09:43" }, { caption: "Load", time: "09:44" }]} onOpen=${(i) => ui.toast("Snapshot " + (i + 1) + " opened")}/>`)}
    `);
  },
});

ui.screen("content", {
  title: "Content",
  render() {
    const [banner, setBanner] = React.useState(true);
    return Page("Content", "Rows, lists, details and messages that most apps share, on phones and on the web.", html`
      ${When("list_row", "List row", "one tappable row per thing; the title says what it is, the detail line why it matters", html`<div class="max-w-md divide-y divide-border rounded-xl border border-border bg-card">
        <${ui.ListRow} icon=${html`<${I.CreditCard} class="size-4"/>`} title="Payment methods" subtitle="Visa ending 4242" onClick=${() => ui.toast("Opened")}/>
        <${ui.ListRow} kind="person" title="Maya Jensen" subtitle="Strength coach" meta="4.9 ★" onClick=${() => ui.toast("Opened")}/>
        <${ui.ListRow} icon=${html`<${I.Bell} class="size-4"/>`} title="Notifications" trailing=${html`<${Switch} aria-label="Notifications" defaultChecked/>`}/>
      </div>`, "two actions in one row without a clear target")}
      ${When("grouped_list", "Grouped list", "time or category headers over related rows", html`<div class="max-w-md"><${ui.GroupedList} groups=${[{ title: "Today", rows: [{ title: "Coffee Corner", subtitle: "Food and drink", meta: "−€4.20" }, { title: "Metro", subtitle: "Transport", meta: "−€2.90" }] }, { title: "Yesterday", rows: [{ title: "Salary", subtitle: "Income", meta: "+€2,450.00" }] }]}/></div>`)}
      ${When("accordion", "Accordion", "answers people look up one at a time", html`<div class="max-w-xl"><${ui.Accordion} items=${[{ title: "Can I cancel a booking?", body: "Yes, up to 2 hours before the class starts, from Bookings." }, { title: "What should I bring?", body: "Water, a towel and comfortable shoes." }, { title: "Is there parking?", body: "Free parking for members behind the building." }]}/></div>`, "hiding things everyone needs")}
      ${When("timeline", "Timeline", "steps in time order, the latest clearly marked", html`<div class="max-w-md"><${ui.Timeline} items=${[{ time: "18:02", title: "Order placed" }, { time: "18:05", title: "Restaurant is preparing it" }, { time: "18:21", title: "On the way", detail: "Sam is 6 minutes away", tone: "success" }, { time: "≈ 18:27", title: "Delivered", done: false, tone: "muted" }]}/></div>`)}
      ${When("banner", "Banner", "one message about the whole app; say what to do", html`${banner ? html`<${ui.Banner} title="You're offline. Changes save when you're back online." onDismiss=${() => setBanner(false)}/>` : html`<${Button} size="sm" variant="outline" onClick=${() => setBanner(true)}>Show the banner again<//>`}`, "more than one banner at a time")}
      ${When("key_value", "Detail list", "facts about one thing, labelled the same way everywhere", html`<div class="max-w-md"><${ui.KeyValue} items=${[{ label: "Class", value: "Strength 45" }, { label: "When", value: "Tue 14 Jan, 18:30" }, { label: "Where", value: "Studio 2, Canal Street" }, { label: "Trainer", value: "Maya Jensen" }]}/></div>`)}
      ${When("result", "Result page", "say what happened and the next step", html`<${ui.ResultPage} title="You're booked" body="Strength 45 on Tuesday at 18:30. We'll remind you an hour before." actions=${html`<${Button} onClick=${() => ui.toast("Added to calendar")}>Add to calendar<//><${Button} variant="outline">See my bookings<//>`}/>`, "a dead end without a way forward")}
      ${When("qr_code", "QR code", "with what it's for underneath; brightness up when shown", html`<${ui.QrCode} value="booking-2291" label="Check-in · Strength 45"/>`)}
      ${When("avatar_group", "Avatar group", "a few faces and a count; the full list on tap", html`<${ui.AvatarGroup} names=${["Maya Jensen", "Ola Berg", "Sam Lee", "Ana Ruiz", "Ivo Smit", "Lea Kim"]}/>`)}
      ${When("code_block", "Code and keys", "code people copy; shortcut keys next to the action", html`<div class="grid max-w-xl gap-3"><${ui.CodeBlock} language="bash" code=${"curl https://api.example.com/v1/orders \\\n  -H 'Authorization: Bearer $TOKEN'"}/><p class="text-sm">Search anywhere with <${ui.Kbd}>⌘<//> <${ui.Kbd}>K<//></p></div>`)}
    `);
  },
});

ui.screen("more-nav", {
  title: "More navigation",
  render() {
    const [tab, setTab] = React.useState("home");
    const [rail, setRail] = React.useState("home");
    const [open, setOpen] = React.useState(null);
    const [seg, setSeg] = React.useState("list");
    const [tg, setTg] = React.useState(["bold"]);
    const [sec, setSec] = React.useState("Popular");
    const [items, setItems] = React.useState(6);
    const [loading, setLoading] = React.useState(false);
    const [mail, setMail] = React.useState(["Your receipt from Green Bowl", "Class reminder: Strength 45", "New message from Maya"]);
    const tabs = [{ id: "home", label: "Home", icon: I.Home }, { id: "search", label: "Search", icon: I.Search }, { id: "bookings", label: "Bookings", icon: I.Calendar, badge: 2 }, { id: "me", label: "Profile", icon: I.User }];
    const Phone = (body, h) => html`<${ui.PhoneFrame} height=${h || 460}>${body}<//>`;
    const Platform = (p) => html`<span class="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">${p}</span>`;
    const Lines = (n = 4) => html`<div class="divide-y divide-border">${["Strength 45", "Yoga flow", "Spin", "Boxing", "Pilates", "HIIT 30"].slice(0, n).map((t, i) => html`<div class="px-4 py-3 text-sm"><b class="font-medium">${t}</b><div class="text-xs text-muted-foreground">${17 + i}:00 · Studio ${1 + (i % 3)}</div></div>`)}</div>`;
    return Page("More navigation", "Website bars, phone patterns and overlays. Phone patterns are shown in a phone frame; each says where it's used.", html`
      ${When("top_nav", "Top navigation", html`${Platform("Web")} the site's main sections, the current one marked`, html`<${ui.TopNav} brand=${CFG.title || "Brand"} active="classes" items=${[{ id: "classes", label: "Classes" }, { id: "trainers", label: "Trainers" }, { id: "centres", label: "Centres" }, { id: "plans", label: "Plans" }]} right=${html`<${Button} size="sm" variant="ghost">Sign in<//><${Button} size="sm">Join<//>`}/>`, "more than about 7 links")}
      ${When("footer", "Footer", html`${Platform("Web")} links people look for at the end: help, legal, company`, html`<${ui.Footer} brand=${CFG.title || "Brand"} legal="© 2026 Example Ltd · Privacy · Terms" columns=${[{ title: "Product", links: ["Classes", "Plans", "Gift cards"] }, { title: "Help", links: ["Contact", "FAQ", "Cancel a booking"] }, { title: "Company", links: ["About", "Careers", "Press"] }]}/>`)}
      ${When("app_bar", "App bar", html`${Platform("Phone")} back on inner screens; a big title on main screens`, html`<div class="flex flex-wrap gap-6">${Phone(html`<${ui.AppBar} large title="Bookings" actions=${html`<${Button} size="icon" variant="ghost" aria-label="Search"><${I.Search} class="size-4"/><//>`}/>${Lines()}`, 320)}${Phone(html`<${ui.AppBar} title="Strength 45" onBack=${() => ui.toast("Back")} actions=${html`<${Button} size="icon" variant="ghost" aria-label="Share"><${I.Share2} class="size-4"/><//>`}/><div class="p-4 text-sm text-muted-foreground">Tuesday 18:30 · Studio 2 · with Maya</div>`, 320)}</div>`)}
      ${When("bottom_tabs", "Bottom tab bar", html`${Platform("Phone")} 3 to 5 main sections, always visible`, Phone(html`<div class="p-4 text-sm"><b>${tabs.find((t) => t.id === tab).label}</b></div><${ui.BottomTabs} items=${tabs} active=${tab} onSelect=${setTab}/>`, 300), "more than 5 tabs, or actions as tabs")}
      ${When("nav_rail", "Navigation rail", html`${Platform("Tablet and small laptop")} main sections as icons with labels`, html`<div class="flex h-80 overflow-hidden rounded-xl border border-border"><${ui.NavRail} items=${tabs} active=${rail} onSelect=${setRail} action=${html`<${Button} size="icon" aria-label="New booking"><${I.Plus} class="size-4"/><//>`}/><div class="p-5 text-sm">${tabs.find((t) => t.id === rail).label}</div></div>`)}
      ${When("nav_drawer", "Navigation drawer", "many sections, or ones people use rarely", Phone(html`<${ui.AppBar} title="Home" actions=${html`<${Button} size="icon" variant="ghost" aria-label="Menu" onClick=${() => setOpen("drawer")}><${I.Menu} class="size-4"/><//>`}/>${Lines(3)}<${ui.NavDrawer} open=${open === "drawer"} onClose=${() => setOpen(null)} title=${CFG.title || "Menu"} items=${tabs} active=${tab} onSelect=${setTab}/>`, 360), "hiding the 2 or 3 most-used sections in it")}
      ${When("split_view", "Split view", "picking from a list and reading the item beside it", html`<${ui.SplitView} list=${html`<div class="divide-y divide-border">${mail.map((m, i) => html`<div class=${"px-4 py-3 text-sm " + (i === 0 ? "bg-accent" : "")}>${m}</div>`)}</div>`} detail=${html`<h3 class="font-semibold">${mail[0]}</h3><p class="mt-2 text-sm text-muted-foreground">Thanks for your order. Your receipt is attached.</p>`}/>`)}
      ${When("segmented", "Segmented control", "two to four views of the same content", html`<${ui.Segmented} label="View" value=${seg} onChange=${setSeg} options=${[{ value: "list", label: "List" }, { value: "map", label: "Map" }, { value: "calendar", label: "Calendar" }]}/>`, "for navigation between different sections")}
      ${When("toggle_group", "Toggle group", "formatting or view toggles that stay pressed", html`<${ui.ToggleGroup} label="Text style" multiple value=${tg} onChange=${setTg} items=${[{ value: "bold", label: "Bold" }, { value: "italic", label: "Italic" }, { value: "underline", label: "Underline" }]}/>`)}
      ${When("sticky_tabs", "Sticky section tabs", "long pages people jump around in, like a menu", html`<div class="h-56 overflow-y-auto rounded-xl border border-border"><${ui.StickyTabs} sections=${["Popular", "Bowls", "Salads", "Drinks", "Desserts"]} active=${sec} onSelect=${setSec}/>${Lines(6)}</div>`)}
      ${When("load_more", "Load more", "long lists; say when there's nothing more", html`<div class="max-w-md rounded-xl border border-border">${Lines(Math.min(items, 6))}<${ui.LoadMore} loading=${loading} done=${items >= 12} onLoad=${() => { setLoading(true); setTimeout(() => { setItems((n) => n + 3); setLoading(false); }, 700); }}/></div>`)}
      ${When("command_palette", "Command palette", html`${Platform("Web")} jump anywhere with the keyboard; ⌘K or Ctrl K`, html`<div class="relative h-80 overflow-hidden rounded-xl border border-border bg-muted/30 p-4"><${Button} variant="outline" onClick=${() => setOpen("cmd")}><${I.Search} class="size-4"/>Search… <span class="ml-6 font-mono text-xs text-muted-foreground">⌘K</span><//><${ui.CommandPalette} open=${open === "cmd"} onOpenChange=${(o) => setOpen(o ? "cmd" : null)} items=${[{ group: "Go to", label: "Bookings", icon: I.Calendar }, { group: "Go to", label: "Trainers", icon: I.Users }, { group: "Actions", label: "Book a class", icon: I.Plus, keys: "B", run: () => ui.toast("Booking…") }, { group: "Actions", label: "Invite a friend", icon: I.Mail }]}/></div>`, "the only way to reach something")}
      ${When("menubar", "Menubar", html`${Platform("Web")} editors and tools with many commands`, html`<div class="relative h-48"><${ui.Menubar} menus=${[{ label: "File", items: [{ label: "New", keys: "⌘N" }, { label: "Open…", keys: "⌘O" }, { label: "Export" }] }, { label: "Edit", items: [{ label: "Undo", keys: "⌘Z" }, { label: "Redo", keys: "⇧⌘Z" }] }, { label: "View", items: [{ label: "Zoom in" }, { label: "Zoom out" }] }]}/></div>`)}
      ${When("hover_card", "Hover card", html`${Platform("Web")} a preview of a person or link; the same info one click away`, html`<p class="h-40 text-sm">Your class is with <${ui.HoverCard} trigger=${html`<a href="#" class="font-medium text-link underline" onClick=${(e) => e.preventDefault()}>Maya Jensen</a>`}><span class="flex items-center gap-3"><${Avatar} name="Maya Jensen"/><span><b class="block text-sm">Maya Jensen</b><span class="text-xs text-muted-foreground">Strength coach · 6 years</span></span></span><//>. Rest the mouse on the name.</p>`)}
      ${When("context_menu", "Context menu", "extra actions on an item; the main ones are also visible", html`<${ui.ContextMenu} items=${[{ label: "Open" }, { label: "Rename" }, { label: "Move to…" }, { label: "Delete", destructive: true }]}><div class="grid h-36 place-items-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">Right-click or long-press here</div><//>`)}
      ${When("tree_view", "Tree view", "things inside other things: folders, categories, teams", html`<div class="max-w-xs"><${ui.TreeView} selected="q4" nodes=${[{ id: "reports", label: "Reports", children: [{ id: "2026", label: "2026", children: [{ id: "q3", label: "Q3 summary" }, { id: "q4", label: "Q4 summary" }] }, { id: "2025", label: "2025", children: [{ id: "y", label: "Year end" }] }] }, { id: "notes", label: "Notes" }]}/></div>`)}
      ${When("bottom_sheet", "Bottom sheet", html`${Platform("Phone")} options or details without leaving the screen`, Phone(html`<${ui.AppBar} title="Green Bowl Kitchen"/>${Lines(3)}<div class="p-4"><${Button} class="w-full" onClick=${() => setOpen("sheet")}>Choose options<//></div><${ui.BottomSheet} open=${open === "sheet"} onClose=${() => setOpen(null)} title="Chicken bowl"><div class="grid gap-3 text-sm"><${RadioGroup} defaultValue="regular"><label class="flex items-center gap-2"><${RadioGroupItem} value="regular"/>Regular · €11.50</label><label class="flex items-center gap-2"><${RadioGroupItem} value="large"/>Large · €13.90</label><//><${Button} onClick=${() => { setOpen(null); ui.toast("Added to your order", { tone: "success" }); }}>Add to order<//></div><//>`, 460), "stacking a sheet on a sheet")}
      ${When("action_sheet", "Action sheet", html`${Platform("Phone")} a few actions on one thing, with Cancel`, Phone(html`<${ui.AppBar} title="Bookings"/><div class="p-4"><${Button} variant="outline" onClick=${() => setOpen("actions")}>Booking actions<//></div><${ui.ActionSheet} open=${open === "actions"} onClose=${() => setOpen(null)} title="Strength 45 · Tue 18:30" actions=${[{ label: "Add to calendar" }, { label: "Share" }, { label: "Cancel booking", destructive: true, run: () => ui.toast("Booking cancelled") }]}/>`, 380))}
      ${When("fab", "Floating action button", html`${Platform("Phone")} the one main action of a screen`, Phone(html`<${ui.AppBar} large title="Notes"/>${Lines(4)}<${ui.Fab} label="New note" onClick=${() => ui.toast("New note")}/><${ui.BottomTabs} items=${tabs} active="home" onSelect=${() => {}}/>`, 460), "more than one on a screen")}
      ${When("swipe_row", "Swipe actions", html`${Platform("Phone")} quick actions on list rows; also in the row's menu`, html`<div class="max-w-sm divide-y divide-border overflow-hidden rounded-xl border border-border">${mail.map((m) => html`<${ui.SwipeRow} actions=${[{ label: "Archive", run: () => setMail((x) => x.filter((y) => y !== m)) }, { label: "Delete", tone: "destructive", run: () => setMail((x) => x.filter((y) => y !== m)) }]}><div class="px-4 py-3 text-sm">${m}</div><//>`)}</div><p class="mt-2 text-xs text-muted-foreground">Drag a row left, or focus it and press ←.</p>`, "the only way to delete")}
      ${When("pull_refresh", "Pull to refresh", html`${Platform("Phone")} lists that change often`, Phone(html`<${ui.AppBar} title="Feed"/><${ui.PullToRefresh} onRefresh=${() => ui.sleep(900).then(() => ui.toast("Up to date"))}>${Lines(5)}<//>`, 380))}
      ${When("share_sheet", "Share sheet", "sharing a link to a thing", Phone(html`<${ui.AppBar} title="Loft near the canal"/><div class="p-4"><${Button} variant="outline" onClick=${() => setOpen("share")}><${I.Share2} class="size-4"/>Share<//></div><${ui.ShareSheet} open=${open === "share"} onClose=${() => setOpen(null)} title="this stay" url="example.com/stays/loft-canal"/>`, 380))}
    `);
  },
});

ui.screen("input", {
  title: "Search and input",
  render() {
    const [country, setCountry] = React.useState("nl");
    const [filters, setFilters] = React.useState({ type: ["yoga"] });
    const [chips, setChips] = React.useState(["open"]);
    const [tags, setTags] = React.useState(["Strength", "Mobility"]);
    const [sort, setSort] = React.useState("popular");
    const [price, setPrice] = React.useState([20, 80]);
    const [dist, setDist] = React.useState(5);
    const [qty, setQty] = React.useState(2);
    const [stars, setStars] = React.useState(4);
    const [code, setCode] = React.useState("");
    const [chosen, setChosen] = React.useState(["view"]);
    const [name, setName] = React.useState("Morning strength");
    const [col, setCol] = React.useState("sage");
    const [size, setSize] = React.useState("m");
    return Page("Search and input", "Finding things and entering values beyond plain text fields. Every control works with the keyboard and says its value in words.", html`
      ${When("combobox", "Combobox", "long lists people know the name of; type to narrow", html`<${ui.Combobox} label="Country" value=${country} onChange=${setCountry} options=${[["nl", "Netherlands"], ["be", "Belgium"], ["de", "Germany"], ["fr", "France"], ["es", "Spain"], ["it", "Italy"], ["pt", "Portugal"], ["in", "India"], ["us", "United States"]].map(([value, label]) => ({ value, label }))}/>`, "lists under about 7 options: use radio buttons or a select")}
      ${When("search_suggest", "Search with suggestions", "the main way to find things; recent searches when empty", html`<${ui.SearchSuggest} placeholder="Search classes, trainers, centres" recent=${["Yoga", "Maya Jensen"]} suggestions=${["Yoga flow", "Yin yoga", "Yoga for runners", "Strength 45", "Spin", "Studio North"]} onSearch=${(q) => ui.toast("Searching for " + q)}/>`)}
      ${When("filter_panel", "Filter panel", "narrowing many results; show counts and how many match", html`<${ui.FilterPanel} value=${filters} onChange=${setFilters} results=${24 - Object.values(filters).flat().length * 5} groups=${[{ id: "type", label: "Type", options: [{ value: "yoga", label: "Yoga", count: 12 }, { value: "strength", label: "Strength", count: 8 }, { value: "cardio", label: "Cardio", count: 9 }] }, { id: "time", label: "Time of day", options: [{ value: "am", label: "Morning", count: 10 }, { value: "pm", label: "Evening", count: 14 }] }]}/>`, "filters that empty the list without saying so")}
      ${When("chips", "Filter chips", "3 to 8 quick filters above results", html`<${ui.Chips} label="Quick filters" value=${chips} onChange=${setChips} options=${[{ value: "open", label: "Open now" }, { value: "near", label: "Within 2 km" }, { value: "beginner", label: "Beginner friendly" }, { value: "free", label: "Free trial" }]}/>`)}
      ${When("tag_input", "Tag input", "several short values in one field", html`<${ui.TagInput} label="Interests" value=${tags} onChange=${setTags}/>`)}
      ${When("sort", "Sort", "changing the order of results; the current order always shown", html`<${ui.SortControl} value=${sort} onChange=${setSort} options=${[{ value: "popular", label: "Most popular" }, { value: "near", label: "Nearest" }, { value: "price", label: "Lowest price" }]}/>`)}
      ${When("slider", "Slider", "a value where roughly is fine; the exact number shown", html`<div class="grid gap-6"><${ui.RangeSlider} label="Price per month" min=${0} max=${150} value=${price} onChange=${setPrice} format=${(n) => "€" + n}/><${ui.RangeSlider} label="Distance" min=${1} max=${25} value=${dist} onChange=${setDist} unit=" km"/></div>`, "exact values like a phone number")}
      ${When("quantity", "Quantity stepper", "small whole numbers: items, guests, tickets", html`<div class="flex items-center gap-3 text-sm">Guests <${ui.QuantityStepper} label="guests" value=${qty} onChange=${setQty} min=${1} max=${6}/></div>`)}
      ${When("rating", "Rating", "show the average with how many reviews; give a rating with one tap", html`<div class="grid gap-3"><${ui.Rating} value=${4.6} count=${1284}/><div class="flex items-center gap-3 text-sm">Your rating <${ui.Rating} value=${stars} onChange=${setStars} label="Rate this class"/></div></div>`, "a rating without the number of reviews")}
      ${When("otp", "One-time code", "codes sent by text or email; paste works", html`<div class="grid gap-2"><${ui.OtpInput} value=${code} onChange=${setCode}/><p class="text-xs text-muted-foreground">We sent a 6-digit code to •••• 4821.</p></div>`)}
      ${When("transfer", "Transfer list", "choosing many from a long list", html`<${ui.TransferList} chosen=${chosen} onChange=${setChosen} labels=${["Permissions", "Granted"]} items=${[{ value: "view", label: "View bookings" }, { value: "edit", label: "Edit classes" }, { value: "refund", label: "Issue refunds" }, { value: "staff", label: "Manage staff" }]}/>`)}
      ${When("inline_edit", "Edit in place", "quick changes to a name or value without a form", html`<p class="text-sm">Plan name: <${ui.InlineEdit} label="Plan name" value=${name} onSave=${(v) => { setName(v); ui.toast("Saved", { tone: "success" }); }}/></p>`)}
      ${When("swatches", "Colour and size picker", "product options; sold out shown, not hidden", html`<div class="grid gap-4"><${ui.Swatches} label="Colour" value=${col} onChange=${setCol} options=${[{ value: "sage", label: "Sage", colour: "#7c9a83" }, { value: "black", label: "Black", colour: "#111" }, { value: "sand", label: "Sand", colour: "#d8c6a5", disabled: true }]}/><${ui.Swatches} kind="size" label="Size" value=${size} onChange=${setSize} options=${[{ value: "s", label: "S" }, { value: "m", label: "M" }, { value: "l", label: "L" }, { value: "xl", label: "XL", disabled: true }]}/></div>`)}
    `);
  },
});

ui.screen("booking", {
  title: "Dates and booking",
  render() {
    const [day, setDay] = React.useState(new Date());
    const [range, setRange] = React.useState([null, null]);
    const [time, setTime] = React.useState("18:30");
    const [slot, setSlot] = React.useState("");
    const [cols, setCols] = React.useState([{ id: "todo", title: "To do", cards: [{ id: "a", title: "Call new members", meta: "Today" }, { id: "b", title: "Order towels" }] }, { id: "doing", title: "Doing", cards: [{ id: "c", title: "Spring timetable", meta: "Maya" }] }, { id: "done", title: "Done", cards: [{ id: "d", title: "Fix shower 3" }] }]);
    const move = (card, to) => setCols((cs) => { const k = cs.flatMap((c) => c.cards).find((x) => x.id === card); return cs.map((c) => ({ ...c, cards: c.id === to ? [...c.cards.filter((x) => x.id !== card), k] : c.cards.filter((x) => x.id !== card) })); });
    const inDays = (n) => new Date(Date.now() + n * 864e5);
    return Page("Dates and booking", "Picking days, ranges and times, and seeing what's booked. Full and past times are shown but can't be picked.", html`
      ${When("schedule", "Schedule", "what's on across a week or day; tap an event for details", html`<${ui.Schedule} events=${[{ day: 0, start: "09:00", end: "10:00", title: "Yoga flow", detail: "Studio 1" }, { day: 0, start: "18:30", end: "19:15", title: "Strength 45" }, { day: 1, start: "12:00", end: "12:45", title: "Spin" }, { day: 3, start: "17:00", end: "18:00", title: "Boxing" }, { day: 5, start: "10:00", end: "11:30", title: "Pilates" }]}/>`)}
      ${When("day_picker", "Day picker", "choosing one of the next few days", html`<${ui.DayPicker} value=${day} onChange=${setDay}/>`)}
      ${When("date_range", "Date range picker", "a start and end date; say how many nights or days", html`<${ui.DateRange} value=${range} onChange=${setRange}/>`)}
      ${When("time_picker", "Time picker", "a time in fixed steps", html`<${ui.TimePicker} value=${time} onChange=${setTime}/>`)}
      ${When("slot_picker", "Slot picker", "bookable times; full ones crossed out, few left marked", html`<div class="max-w-md"><${ui.SlotPicker} value=${slot} onChange=${setSlot} slots=${[{ time: "07:00", full: true }, { time: "08:30", left: 2 }, { time: "12:00", left: 9 }, { time: "17:00", left: 1 }, { time: "18:30", full: true }, { time: "19:45", left: 6 }]}/></div>`, "hiding full times, so people can't see when to come back")}
      ${When("date_block", "Date block", "the date at a glance on events and tickets", html`<div class="flex gap-3">${[3, 9, 24].map((n) => html`<${ui.DateBlock} date=${inDays(n)}/>`)}</div>`)}
      ${When("kanban", "Kanban board", "work moving through stages; each card can also be moved from its menu", html`<${ui.Kanban} columns=${cols} onMove=${move}/>`)}
    `);
  },
});

ui.screen("account", {
  title: "Account and onboarding",
  render() {
    const [notif, setNotif] = React.useState(true);
    const [dark, setDark] = React.useState(false);
    const [list, setList] = React.useState([{ label: "Add a profile photo", done: true }, { label: "Book your first class", action: "Book" }, { label: "Invite a friend", action: "Invite" }, { label: "Turn on reminders", action: "Turn on" }]);
    const [tour, setTour] = React.useState(true);
    const [items, setItems] = React.useState([{ id: "1", title: "Your class starts in 1 hour", body: "Strength 45 · Studio 2", time: "5 min ago", unread: true, icon: I.Calendar }, { id: "2", title: "Maya replied to your comment", time: "2 h ago", unread: true, icon: I.MessageCircle }, { id: "3", title: "Your receipt for January", time: "Yesterday", icon: I.Receipt }]);
    return Page("Account and onboarding", "Getting people in and set up, and the account screens every app has. Which sign-in options and settings appear comes from the PRD.", html`
      ${When("sign_in", "Sign-in", "only the options the product offers; say what happens next", html`<${ui.SignIn} methods=${["google", "apple", "magic"]} onSubmit=${() => ui.toast("Check your email for the link", { tone: "success" })} footer=${html`New here? <a href="#" class="font-medium text-link" onClick=${(e) => e.preventDefault()}>Create an account</a>`}/>`, "asking for more than you need to start")}
      ${When("onboarding", "Onboarding screens", html`<span class="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Phone</span> 2 to 4 screens on what people get; Skip always there`, html`<${ui.PhoneFrame} height=${520}><${ui.Onboarding} onDone=${() => ui.toast("Welcome!")} steps=${[{ title: "Book in seconds", body: "Find a class near you and book with one tap.", kind: "workout" }, { title: "Check in with your phone", body: "Show the code at the desk. No card needed.", kind: "person" }, { title: "Track your progress", body: "See your streaks and goals every week.", kind: "scene" }]}/><//>`, "more than 4 screens before people can start")}
      ${When("permission_prompt", "Permission prompt", "ask when it's needed, say why first", html`<div class="max-w-xs"><${ui.PermissionPrompt} title="Get class reminders" body="We'll remind you an hour before each class you book. Nothing else." allow="Turn on reminders" onAllow=${() => ui.toast("Reminders on", { tone: "success" })} onLater=${() => ui.toast("Maybe later")}/></div>`, "asking on first launch with no reason")}
      ${When("settings_list", "Settings list", "settings grouped by what they're about; changes save straight away", html`<div class="max-w-md"><${ui.SettingsList} groups=${[{ title: "Notifications", items: [{ label: "Class reminders", hint: "An hour before", on: notif, onToggle: setNotif }, { label: "Dark mode", on: dark, onToggle: setDark }] }, { title: "Account", items: [{ label: "Email", value: "ada@example.com", onClick: () => ui.toast("Edit email") }, { label: "Plan", value: "Monthly", onClick: () => ui.toast("Open plan") }, { label: "Delete account", danger: true, onClick: () => ui.toast("Are you sure?") }] }]}/></div>`)}
      ${When("notification_list", "Notification list", "newest first; each opens what it's about", html`<div class="max-w-md"><${ui.NotificationList} items=${items} onOpen=${(id) => setItems((x) => x.map((n) => (n.id === id ? { ...n, unread: false } : n)))} onReadAll=${() => setItems((x) => x.map((n) => ({ ...n, unread: false })))}/></div>`)}
      ${When("checklist", "Onboarding checklist", "the 3 to 6 steps to first value", html`<div class="max-w-md"><${ui.Checklist} title="Get started" items=${list} onToggle=${(i) => setList((l) => l.map((x, n) => (n === i ? { ...x, done: !x.done } : x)))}/></div>`)}
      ${When("tour", "Guided tour", "a few tips for something new; can be closed any time", html`<div class="relative h-56 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Your screen${tour ? "" : html` · <button class="font-medium text-link" onClick=${() => setTour(true)}>Show the tour again</button>`}<${ui.Tour} open=${tour} onClose=${() => setTour(false)} steps=${[{ title: "Filters moved here", body: "Find classes by time, type and trainer." }, { title: "Save favourites", body: "Tap the heart on a class to find it fast." }]}/></div>`, "tours that block the app")}
      ${When("usage_meter", "Usage meter", "plan limits; warn before the limit, say when it resets", html`<div class="grid max-w-md gap-3"><${ui.UsageMeter} label="Classes this month" used=${7} limit=${8} resets="Resets on 1 February." action=${html`<a href="#" class="font-medium text-link" onClick=${(e) => e.preventDefault()}>Upgrade</a>`}/><${ui.UsageMeter} label="Free trial" used=${11} limit=${14} unit=" days" resets="Ends on Friday."/></div>`)}
    `);
  },
});

ui.screen("commerce", {
  title: "Shopping and plans",
  render() {
    const add = (n) => ui.toast(n + " added to your basket", { tone: "success" });
    return Page("Shopping and plans", "Products, plans, paying and what happens after. Prices always say what's included.", html`
      ${When("product_tile", "Product tile", "a grid of products with price and a quick add", html`<div class="grid grid-cols-2 gap-4 sm:grid-cols-4">${[["Protein bar", "€2.49", "€2.99", "−15%"], ["Water bottle", "€14.00"], ["Yoga mat", "€39.00"], ["Gym towel", "€12.50"]].map(([n, p, w, b]) => html`<${ui.ProductTile} name=${n} price=${p} was=${w} badge=${b} rating=${4.5} onAdd=${() => add(n)}/>`)}</div>`)}
      ${When("pricing_table", "Pricing table", "2 to 4 plans; one recommended; what's included in words", html`<${ui.PricingTable} onChoose=${(id) => ui.toast("Chose " + id)} plans=${[{ id: "basic", name: "Basic", price: "€19", features: ["4 classes a month", "Book 7 days ahead"] }, { id: "plus", name: "Plus", price: "€39", recommended: true, note: "First month €19", features: ["Unlimited classes", "Book 14 days ahead", "Bring a friend once a month"] }, { id: "home", name: "Home", price: "€9", features: ["All on-demand workouts", "No studio classes"] }]}/>`, "hiding the price behind a click")}
      ${When("checkout_summary", "Checkout summary", "every line, fee and the total before paying", html`<div class="max-w-sm"><${ui.CheckoutSummary} lines=${[{ label: "Chicken bowl", qty: 2, amount: "€23.00" }, { label: "Lemonade", amount: "€3.50" }]} fees=${[{ label: "Delivery", amount: "€2.49" }, { label: "Service fee", amount: "€0.99" }]} total="€29.98" onCoupon=${(c) => ui.toast(c ? "Code " + c + " applied" : "Enter a code")}/></div>`, "fees that appear only at the end")}
      ${When("live_tracker", "Live tracker", "what's happening now and how long; who to contact", html`<div class="max-w-md"><${ui.LiveTracker} steps=${["Placed", "Preparing", "On the way", "Delivered"]} current=${2} eta="6 min" who=${{ name: "Sam Lee", role: "Your courier · bike" }}/></div>`)}
      ${When("review", "Review", "real names, dates and the rating; helpful first", html`<div class="max-w-xl"><${ui.Review} name="Ana Ruiz" rating=${5} date="2 weeks ago" title="Best class I've tried" body="Maya explains every move and adjusts for your level. I've booked it every week since." helpful=${12} photos=${2}/><${ui.Review} name="Ivo Smit" rating=${4} date="1 month ago" body="Great workout, the studio gets warm though." helpful=${3}/></div>`)}
      ${When("leaderboard", "Leaderboard", "friendly competition; you always visible", html`<div class="max-w-md"><${ui.Leaderboard} you="Ada Lovelace" rows=${[{ name: "Lea Kim", score: 4210 }, { name: "Sam Lee", score: 3980 }, { name: "Ada Lovelace", score: 3720 }, { name: "Ola Berg", score: 2960 }]}/></div>`)}
      ${When("streak", "Streak and badges", "encouragement for habits; a missed day isn't a failure", html`<div class="max-w-sm"><${ui.Streak} days=${12} best=${21} week=${[true, true, true, false, true, true, false]} badges=${[{ name: "First class", earned: true }, { name: "10 in a month", earned: true }, { name: "Early bird", earned: false }]}/></div>`)}
    `);
  },
});

ui.screen("social", {
  title: "Social and messaging",
  render() {
    const [msgs, setMsgs] = React.useState([{ from: "them", name: "Maya", text: "See you at 18:30?", time: "17:02" }, { from: "me", text: "Yes! Bringing a friend.", time: "17:04", read: true }]);
    const [reacts, setReacts] = React.useState([{ emoji: "👏", label: "Clap", count: 12, mine: true }, { emoji: "🔥", label: "Fire", count: 5 }, { emoji: "💪", label: "Strong", count: 3 }]);
    return Page("Social and messaging", "Feeds, people and conversations. Report and block are always one tap away from anything people post.", html`
      ${When("stories", "Stories row", "short-lived updates at the top of a feed", html`<${ui.Stories} onOpen=${(n) => ui.toast("Opening " + n)} people=${[{ name: "Ada Lovelace", you: true, seen: true }, { name: "Maya Jensen" }, { name: "Sam Lee" }, { name: "Lea Kim", seen: true }, { name: "Ola Berg" }]}/>`)}
      ${When("feed_post", "Feed post", "who and when first; actions under the content", html`<div class="max-w-lg"><${ui.FeedPost} name="Maya Jensen" time="2 h ago" text="New Saturday class: Strength for runners. 10:00 at Studio 2, all levels welcome." kind="workout" likes=${48} comments=${6} onComment=${() => ui.toast("Comments")}/></div>`)}
      ${When("reactions", "Reactions", "quick responses with counts", html`<${ui.Reactions} items=${reacts} onReact=${(l) => setReacts((r) => r.map((x) => (x.label === l ? { ...x, mine: !x.mine, count: x.count + (x.mine ? -1 : 1) } : x)))}/>`)}
      ${When("comment_thread", "Comments", "replies under the comment they answer; at most 2 levels deep", html`<div class="max-w-lg"><${ui.CommentThread} comments=${[{ name: "Sam Lee", time: "1 h", text: "Is it OK for beginners?", replies: [{ name: "Maya Jensen", time: "45 min", text: "Yes! I'll show easier versions of every move." }] }, { name: "Lea Kim", time: "30 min", text: "Booked 🙌" }]}/></div>`)}
      ${When("composer", "Composer", "writing a message, post or comment", html`<div class="max-w-lg"><${ui.Composer} onSend=${(t) => ui.toast("Sent: " + t)}/></div>`)}
      ${When("messages", "Chat messages", "conversations; yours on the right with read ticks", html`<div class="grid max-w-md gap-3 rounded-xl border border-border p-4"><${ui.Messages} items=${msgs} typing="Maya"/><${ui.Composer} attach=${false} onSend=${(t) => setMsgs((m) => [...m, { from: "me", text: t, time: "now" }])}/></div>`)}
      ${When("chat_row", "Chat list row", "the list of conversations, unread first", html`<div class="max-w-md divide-y divide-border overflow-hidden rounded-xl border border-border"><${ui.ChatRow} name="Maya Jensen" last="See you at 18:30?" time="17:02" unread=${2} online onClick=${() => ui.toast("Open chat")}/><${ui.ChatRow} name="Saturday runners" last="Lea: route for tomorrow attached" time="Mon" onClick=${() => ui.toast("Open chat")}/></div>`)}
      ${When("profile_header", "Profile header", "who someone is and the one main action", html`<div class="max-w-lg"><${ui.ProfileHeader} name="Maya Jensen" about="Strength coach · Amsterdam" stats=${[{ label: "Classes", value: "312" }, { label: "Followers", value: "1.2k" }, { label: "Rating", value: "4.9" }]} action=${html`<${ui.FollowButton} name="Maya Jensen"/>`}/></div>`)}
      ${When("follow_button", "Follow button", "following people or topics; the state always shown", html`<div class="flex gap-3"><${ui.FollowButton} name="Maya Jensen"/><${ui.FollowButton} name="Sam Lee" following/></div>`)}
    `);
  },
});

ui.screen("ai", {
  title: "AI assistant",
  render() {
    const [busy, setBusy] = React.useState(false);
    const [asked, setAsked] = React.useState("");
    const ask = (q) => { setAsked(q); setBusy(true); setTimeout(() => setBusy(false), 1600); };
    return Page("AI assistant", "Asking, answering and showing the work. Answers say where they came from, and people can stop, retry and rate them.", html`
      ${When("suggested_prompts", "Suggested prompts", "an empty assistant: 2 to 4 ideas that fit the product", html`<div class="max-w-xl"><${ui.SuggestedPrompts} onPick=${ask} prompts=${[{ title: "Plan my week", detail: "3 classes around my work hours" }, { title: "What should I try next?", detail: "Based on classes I liked" }, { title: "Explain my progress", detail: "Last 30 days" }, { title: "Find a class for beginners" }]}/></div>`)}
      ${When("prompt_input", "Prompt box", "the place to ask; Stop while answering; a note that answers can be wrong", html`<div class="max-w-xl"><${ui.PromptInput} busy=${busy} onStop=${() => setBusy(false)} onSend=${ask}/></div>`)}
      ${When("ai_answer", "AI answer", "the answer with numbered sources; the steps folded away", html`<div class="max-w-xl">${asked && html`<p class="mb-3 ml-auto w-fit rounded-2xl bg-muted px-3 py-2 text-sm">${asked}</p>`}<${ui.AiAnswer} busy=${busy} steps=${["Read your bookings for the last 30 days", "Checked this week's timetable", "Matched classes to your free evenings"]} text=${"You're free Tuesday and Thursday evenings. Strength 45 on Tuesday at 18:30 fits best [1], and Yoga flow on Thursday at 19:00 helps recovery [2]."} sources=${[{ title: "Your bookings", site: "This app" }, { title: "Weekly timetable", site: "This app" }]}/></div>`, "answers with no way to check where they came from")}
      ${When("ai_steps", "AI progress", "longer jobs: what's done, what's running, what's next", html`<div class="max-w-md"><${ui.AiSteps} steps=${[{ label: "Read your goals", state: "done" }, { label: "Looked at 42 classes", state: "done" }, { label: "Building your plan", state: "running" }, { label: "Add to your calendar", state: "waiting" }]}/></div>`)}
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
