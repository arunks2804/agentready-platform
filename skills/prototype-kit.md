---
name: prototype-kit
description: How to write a functional prototype with the AgentReady prototype kit (window.kit) and an in-browser SQLite database. Load with design-principles and output-design.
---

## The prototype kit

You write a **working** web app, not a picture of one. It runs in a sandboxed frame with no network. Your output has three code parts:

- `schema_sql`: SQLite `CREATE TABLE` statements. Runs once, on a fresh database.
- `seed_sql`: `INSERT`s with realistic data (real-sounding names, amounts, dates). Runs once, after the schema. Use `strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 days')` for timestamps.
- `app_js`: the body of a function that receives `kit`. No `import`, no `fetch`, no `<script>`, no hex colours. Everything is saved automatically: the database survives a page reload.

### Skeleton

```js
const { html, icon, fmt, badge, db } = kit;

kit.app({ title: "Nova", brand: "N", user: "Lumen Coffee", home: "overview",
  nav: [
    { id: "overview", label: "Overview", icon: "home" },
    { id: "items", label: "Items", icon: "list", count: () => db.value("SELECT COUNT(*) FROM items WHERE status='failed'") },
  ] });

kit.screen("overview", {
  title: "Overview",
  render(params) {
    const rows = db.all("SELECT * FROM items ORDER BY created_at DESC LIMIT 5");
    return html`<div class="page">
      <div class="page-head"><div><h1 class="page-title">Overview</h1><p class="page-sub">One sentence: what this screen is for.</p></div>
        <button class="btn primary" data-act="create">${icon("plus")}New item</button></div>
      <div class="card">${rows.length ? table(rows) : kit.empty({ icon: "inbox", title: "No items yet", body: "Create one to see it here.", action: "" })}</div>
    </div>`;
  },
  after(rootEl, params) { /* optional: live previews, listeners */ },
});

kit.actions({
  create: async (el, arg) => { const id = db.run("INSERT INTO items (name, created_at) VALUES (?, ?)", ["New", kit.now()]); kit.toast("Item created"); kit.go("item", { id }); },
  save: async (form, data) => { if (!data.name) return kit.invalid(form, "name", "Give it a name."); /* … */ },
});
```

### API

| Call | What it does |
|---|---|
| ``html`…` `` | Template that escapes every `${value}`. Arrays are joined. Use `kit.raw(str)` only for trusted markup. |
| `icon(name)` | Inline icon. Names: home, card, receipt, settings, list, inbox, send, mail, check, x, alert, info, clock, zap, plus, search, refresh, chevron, eye, file, user, users, chart, calendar, download, upload, trash, edit, lock, globe, star, bell, filter, back, sparkle, palette, external, copy, link. |
| `fmt.money(cents, "EUR")`, `fmt.date(iso)`, `fmt.time(iso)`, `fmt.ago(iso)`, `fmt.plural(n, "receipt")`, `fmt.pct(0.93)` | Formatting. Never format by hand. |
| `badge(text, tone, icon?)` | tone: ok, warn, bad, info, neutral. Always pair colour with a word. |
| `kit.empty({icon, title, body, action})` | Empty state: what it is, why it's empty, the one next step. |
| `kit.skeleton(n)` | Loading rows, for anything that "takes a moment" (`await kit.sleep(600)`). |
| `kit.toast(msg, {tone, ic})` | Confirmation after an action. Say what happened, in past tense. |
| `kit.invalid(form, field, msg)` | Inline error under a field; focuses it. Say how to fix it. |
| `await kit.confirm({title, body, confirm, danger})` | Only for destructive or irreversible actions. |
| `db.all(sql, params)`, `db.get`, `db.value`, `db.run` | SQLite. Always use `?` parameters. `db.run` saves and returns the new row id. |
| `kit.go(screen, params)`, `kit.refresh()`, `kit.current`, `kit.now()`, `kit.sleep(ms)` | Navigation and time. |

**Markup hooks:** `data-go="screen" data-params='{"id":3}'` navigates; `data-act="name" data-arg="3"` runs an action (shows a spinner if slow); `<form data-submit="name">` runs an action with the form's data (checkboxes give booleans; `data-multi` checkboxes give arrays). Rows that navigate get `class="link" tabindex="0"`; a row created just now gets `class="new"`, which glows once.

### Classes (use these, never inline colours)

- Layout: `page`, `page-head`, `page-title`, `page-sub`, `section`, `section-title`, `grid-2`, `grid-stats`, `stack`, `row`, `wrap`, `grow`, `divider`, `crumbs`, `hide-mobile`.
- Components: `card`, `card-pad`, `stat` (`stat-label`, `stat-value`, `stat-sub up|down`), `table` (`cell-main`, `cell-sub`, `num`, `right`), `btn` (`primary`, `text`, `danger`, `sm`, `lg`), `banner ok|warn|bad|info`, `seg` (buttons with `aria-pressed`), `search`, `field`, `label`, `input`, `hint`, `switch`, `chips` + `chip-check`, `swatches` + `swatch`, `timeline` (`dot ok|bad|info`, `t-title`, `t-time`), `preview` + `preview-label`, `email` (set `--brand`), `form-actions`, `muted`, `small`, `mono`.
- The frame switches the sidebar to a bottom tab bar under 720px. Mark columns that don't matter on a phone with `hide-mobile`.

### Rules

1. **Every button works.** If a feature is out of scope, leave the button out rather than faking it.
2. **Design all states for each screen:** empty, loading (if anything waits), error (with the fix), success (toast), and edge cases (missing email, long name, zero amount).
3. **Seed data tells a story:** include at least one item in each state, so a reviewer sees the failure path without hunting.
4. **One `btn primary` per screen**, for the screen's one job.
5. **Labels on every input** (`<label for>` or `aria-label`), and keyboard-reachable rows.
6. A `try_this` script of 3–5 steps walks the reviewer through the top tasks, including a reload to prove the data persists.
