---
name: prototype-shadcn
description: "Writing a functional prototype on the shadcn/ui foundation: real React components, a SQLite database, the brand theme."
---

## The shadcn/ui foundation

Set `"foundation": "shadcn"` and the prototype renders with real shadcn/ui components (React + Radix, styled with Tailwind) in the design system's brand. It runs in a sandbox **with no network**: no imports, no fetch, no external fonts or images.

`app_js` is plain JavaScript (no JSX, no imports). Everything comes from `ui`:

```js
const { html, db, useDb, fmt, toast, go, icons: I, Button, Badge, Card, CardHeader, CardTitle, CardDescription, CardContent,
  CardFooter, Field, Input, Switch, Select, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Empty, Alert,
  AlertTitle, AlertDescription, Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter, DialogClose, React } = ui;

ui.app({ title: "Receipts", brand: "N", home: "overview",
  nav: [{ id: "overview", label: "Overview", icon: "LayoutDashboard" }, { id: "receipts", label: "Receipts", icon: "Receipt",
          count: () => db.value("SELECT count(*) FROM receipts WHERE status = 'failed'") }] });

ui.screen("receipts", {
  title: "Receipts",
  render() {
    const rows = useDb(() => db.all("SELECT * FROM receipts ORDER BY sent_at DESC"));
    if (!rows.length) return html`<${Empty} icon=${html`<${I.Receipt} />`} title="No receipts yet" body="They appear here when a payment settles." />`;
    return html`<${Table}>…<//>`;
  },
});
```

- **`html`** is a tagged template that works like JSX: components as `<${Button} variant="outline">Save<//>`, attributes as `class`, `for` and `onClick=${fn}`.
- **Data:** `db.all(sql, params)`, `db.get`, `db.value` and `db.run`. Writes save automatically. Read inside `useDb(() => …)` so the screen updates when data changes. Always use `?` parameters.
- **Navigation:** `go("detail", { id })` opens a screen; a screen's `render({ params })` receives them.
- **Feedback:** `toast("Saved", { tone: "success" })`. Tones: `success`, `warning`, `destructive`.
- **Format:** `fmt.money(cents)`, `fmt.date`, `fmt.time`, `fmt.ago`, `fmt.plural(n, "receipt")`, `fmt.pct`.
- **Hooks** work inside `render` (`React.useState`, `React.useEffect`).
- **Components:** Button (`variant`: default, outline, secondary, ghost, link, destructive; `size`: sm, default, lg, icon; `loading`), Badge (default, secondary, outline, success, warning, destructive), Card*, Field (label, hint and error wired for screen readers), Input, Textarea, Checkbox, Switch, RadioGroup, Select (`options=[{value,label}]`), Tabs*, Dialog*, DropdownMenu*, Tooltip (`content`), Alert, Progress, Skeleton, Separator, Avatar, Table*, Empty.
- **Icons:** `I.Name` from the curated lucide set (Check, X, Plus, Search, Settings, Receipt, Mail, CreditCard, …). An unknown name renders nothing, so stick to common ones.
- **Styling:** Tailwind utility classes with the theme colours only: `bg-background`, `bg-card`, `bg-muted`, `text-muted-foreground`, `bg-primary text-primary-foreground`, `text-link`, `border-border`, `text-destructive`, `bg-success-soft`, `bg-warning-soft`. **Never** use hex colours or Tailwind palette colours like `bg-blue-500`: they break the brand and fail the design check.
- **Layout:** the shell provides the sidebar and the mobile tab bar. Each screen returns its content only: start with a header (`h1` plus one sentence), then the content. Use `grid gap-6` for page rhythm and `md:grid-cols-…` for wider screens.

### Maps, floor plans, charts, live and media

Use these only when the design system has them (its component list says which, at any stage but **needed later**). They're drawn in SVG with no network and take the design system's map look, heat scale and series colours.

- **Maps:** `<${MapView} label="Site map" height=${360} fit=${points}>…layers…<//>`. With no `source` it draws the design system's default map (`ui.useHost("maps")` lists them: built-in offline maps, the team's uploads, or provider tiles the platform fetches). Positions are `[lon, lat]`; `ui.sitePoint(dx, dy)` gives a point `dx`/`dy` metres from the sample site's centre.
- **Floor plans:** `<${FloorPlan} label="Level 3" width=${60} depth=${36}>…layers…<//>`. Positions are `[x, y]` in metres from the top left. With no `rooms` it draws the design system's default floor plan.
- **Layers** (children of either): `MapMarkers points=[{at, label, tone, id}]` (groups close ones into counted clusters), `MapRoute path=[…] label progress=${0..1}` (a trajectory: done part solid, ahead lighter), `MapZone polygon label tone` (a geofence), `MapHeat points=[[lon, lat, weight]]`, `MapPeople people=[{at, trail}]`, `MapFlows flows=[{from, to, value}]`, `MapPath path steps` (a walking route), `MapLegend title items scale layers onToggle`.
- **Replay:** `<${ReplayTimeline} start="08:00" end="18:00" value=${t} onChange=${setT} events=${[…]} />` under a map; pass `progress` to routes.
- **Charts:** `LineChart labels series=[{name, values}] unit`, `BarChart labels values unit`, `Sparkline values`, `Gauge label value min max unit warn danger`. One measure per chart, always with units.
- **Live:** `LiveStatus text live updated`, `LiveFeed items=[{time, title, detail, tone, fresh}]`, `DeviceCard name kind status={label, tone} battery signal facts updated`, `AlertStream alerts=[{id, severity, title, where, time}] onAck`.
- **Media:** `CameraTile name status time`, `Snapshots items=[{caption, time}]`. There are no real feeds in a prototype: these show placeholders.
- **Accessibility:** give every map and chart a `label`, and put the same data in a table or list on the screen (a map is never the only way to find something). State is a word, never colour alone.

### Media, content, navigation, input, booking, account, shopping, social and AI

Same rule: use these only when the design system has them. Photos are offline stand-ins: `kind` is `person`, `workout`, `place`, `food`, `product`, `room` or `scene`.

- **Media:** `Photo kind label`, `MediaCard kind title subtitle meta=[…] badge action`, `Hero kind eyebrow title body action`, `Carousel label` (children are the items), `Gallery items=[{kind, caption}]`, `VideoPlayer title duration`, `AudioPlayer title artist duration mini`.
- **Content:** `ListRow icon|kind title subtitle meta trailing onClick`, `GroupedList groups=[{title, rows}]`, `Accordion items=[{title, body}]`, `Timeline items=[{time, title, detail, tone, done}]`, `Banner tone title action onDismiss`, `KeyValue items=[{label, value}]`, `ResultPage tone title body actions`, `QrCode value label`, `AvatarGroup names max`, `CodeBlock code language`, `Kbd`. Charts: `DonutChart label parts=[{name, value}] total`, `ProgressRing value max label caption`, `RangeBar label value min max low high unit`.
- **Navigation:** `TopNav brand items active onSelect right`, `Footer brand columns legal`, `AppBar title onBack actions large`, `BottomTabs items=[{id, label, icon, badge}] active onSelect`, `NavRail`, `NavDrawer open onClose title items`, `SplitView list detail`, `Segmented options value onChange label`, `ToggleGroup items value onChange multiple label`, `StickyTabs sections active onSelect`, `LoadMore onLoad loading done`, `CommandPalette open onOpenChange items=[{label, group, icon, keys, run}]`, `Menubar menus`, `HoverCard trigger`, `ContextMenu items`, `TreeView nodes selected onSelect`, `BottomSheet open onClose title height`, `ActionSheet open onClose title actions`, `Fab label onClick`, `SwipeRow actions`, `PullToRefresh onRefresh`, `ShareSheet open onClose title url`. Overlays open inside the nearest `relative` box.
- **Input:** `Combobox options value onChange label`, `SearchSuggest placeholder recent suggestions onSearch`, `FilterPanel groups value onChange results`, `Chips options value onChange label single`, `TagInput`, `SortControl`, `RangeSlider label min max value onChange unit format` (a number or a `[low, high]` pair), `QuantityStepper value onChange min max label`, `Rating value onChange count`, `OtpInput length value onChange`, `TransferList items chosen onChange`, `InlineEdit value onSave label`, `Swatches options value onChange label kind`.
- **Booking:** `Schedule events=[{day, start, end, title, detail}] view`, `DayPicker value onChange days`, `DateRange value onChange`, `TimePicker value onChange step`, `SlotPicker slots=[{time, left, full}] value onChange`, `DateBlock date`, `Kanban columns onMove`.
- **Account:** `SignIn methods=[…] onSubmit footer` (only the methods the PRD names), `Onboarding steps onDone`, `PermissionPrompt icon title body allow onAllow onLater`, `SettingsList groups`, `NotificationList items onOpen onReadAll`, `Checklist title items onToggle`, `Tour steps open onClose`, `UsageMeter label used limit unit resets action`.
- **Shopping:** `ProductTile kind name price was badge rating onAdd`, `PricingTable plans period onChoose`, `CheckoutSummary lines fees total onCoupon cta`, `LiveTracker steps current eta who`, `Review name rating date title body helpful photos`, `Leaderboard rows you`, `Streak days week best badges`.
- **Social:** `FeedPost name time text kind likes comments`, `Stories people onOpen`, `Reactions items onReact`, `CommentThread comments`, `Composer onSend placeholder`, `Messages items=[{from, text, time, read}] typing`, `ChatRow name last time unread online onClick`, `ProfileHeader name about stats action cover`, `FollowButton name following`.
- **AI:** `PromptInput onSend busy onStop`, `AiAnswer text steps sources busy` (cite sources as `[1]` in the text), `SuggestedPrompts prompts onPick`, `AiSteps steps=[{label, state}]`.
- **Phones:** for a phone app, put screens in `AppBar` + content + `BottomTabs`; use sheets instead of dialogs.
