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
