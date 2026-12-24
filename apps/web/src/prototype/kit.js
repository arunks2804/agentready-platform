// Prototype kit runtime. Runs inside a sandboxed iframe (opaque origin, CSP with no network).
// The host sends the SQLite WebAssembly binary and any saved database; every write is saved back to the host,
// so data survives reloads. Agents build screens with this API only; see skills/prototype-kit.md.
(function () {
  "use strict";
  const ICONS = {
    home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    receipt: "M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4",
    card: "M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20M6 15h4",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    mail: "M3 5h18v14H3zM3 6l9 7 9-7",
    check: "M20 6 9 17l-5-5",
    x: "M18 6 6 18M6 6l12 12",
    alert: "M12 3 2 20h20zM12 10v4M12 17h.01",
    clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v5l3 2",
    search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
    plus: "M12 5v14M5 12h14",
    send: "M22 2 11 13M22 2l-7 20-4-9-9-4z",
    refresh: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5",
    eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    chevron: "m9 18 6-6-6-6",
    back: "M19 12H5M12 19l-7-7 7-7",
    sparkle: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z",
    globe: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
    palette: "M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3-3.5 3H16a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 22zM7.5 11h.01M10.5 7h.01M15.5 8h.01",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
    chart: "M3 3v18h18M7 15l4-4 3 3 5-6",
    inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z",
    trash: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14",
    external: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
    info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
    zap: "M13 2 3 14h9l-1 8 10-12h-9z",
    file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
    lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
    list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
    user: "M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z",
    calendar: "M3 5h18v16H3zM16 3v4M8 3v4M3 10h18",
    download: "M12 3v12M7 10l5 5 5-5M5 21h14",
    upload: "M12 21V9M7 14l5-5 5 5M5 3h14",
    edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
    star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z",
    bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
    filter: "M3 5h18l-7 8v6l-4 2v-8z",
  };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const raw = (s) => new Raw(String(s));
  const join = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(join).join("") : v === false || v == null ? "" : esc(v));
  /** html`...`: escapes every value unless it's raw() or another html`` result. */
  const html = (strings, ...vals) => raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? join(vals[i]) : ""), ""));
  const icon = (name, label) => raw(`<svg class="i" viewBox="0 0 24 24" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><path d="${ICONS[name] || ICONS.info}"/></svg>`);

  let SQL = null, db = null, saveTimer = null;
  const post = (msg, transfer) => parent.postMessage(msg, "*", transfer);
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { const bytes = db.export(); post({ type: "proto:save", bytes }, [bytes.buffer]); }, 250);
  };
  const toRows = (res) => (res[0] ? res[0].values.map((v) => Object.fromEntries(res[0].columns.map((c, i) => [c, v[i]]))) : []);
  const dbApi = {
    /** All rows as objects. */
    all: (sql, params = []) => toRows(db.exec(sql, params)),
    /** The first row, or undefined. */
    get: (sql, params = []) => toRows(db.exec(sql, params))[0],
    /** A single value. */
    value: (sql, params = []) => { const r = db.exec(sql, params); return r[0] ? r[0].values[0][0] : undefined; },
    /** A write; saved to the host automatically. Returns the last inserted row id. */
    run: (sql, params = []) => { db.run(sql, params); save(); return dbApi.value("SELECT last_insert_rowid()"); },
  };

  const screens = {}, actions = {};
  let appDef = { title: "Prototype", brand: "N", nav: [], user: "You", home: null };
  let current = { id: null, params: {} };
  const root = () => document.getElementById("app");

  const fmt = {
    money: (cents, cur = "EUR") => new Intl.NumberFormat("en-GB", { style: "currency", currency: cur }).format((cents || 0) / 100),
    date: (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""),
    time: (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""),
    ago: (iso) => {
      if (!iso) return "";
      const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
      if (s < 45) return "just now";
      if (s < 3600) return `${Math.round(s / 60)} min ago`;
      if (s < 86400) return `${Math.round(s / 3600)} h ago`;
      return `${Math.round(s / 86400)} d ago`;
    },
    plural: (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`,
    pct: (x) => `${Math.round(x * 100)}%`,
  };

  const badge = (text, tone = "neutral", ic) => html`<span class="badge ${tone}">${ic ? icon(ic) : ""}${text}</span>`;
  const empty = ({ icon: ic = "inbox", title, body, action }) =>
    html`<div class="empty"><div class="empty-icon">${icon(ic)}</div><h3>${title}</h3><p>${body}</p>${action || ""}</div>`;
  const skeleton = (rows = 4) => html`<div class="stack" aria-busy="true" aria-label="Loading">${Array.from({ length: rows }, (_, i) => html`<div class="skel" style="width:${90 - i * 12}%"></div>`)}</div>`;

  function toast(message, { tone = "", ic = "check" } = {}) {
    let box = document.querySelector(".toasts");
    if (!box) { box = document.createElement("div"); box.className = "toasts"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
    const t = document.createElement("div");
    t.className = `toast ${tone}`;
    t.innerHTML = `${icon(tone === "bad" ? "alert" : ic)}<span>${esc(message)}</span>`;
    box.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function confirmDialog({ title, body, confirm = "Confirm", danger = false }) {
    return new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "scrim";
      wrap.innerHTML = String(html`<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">${title}</h2><p>${body}</p><div class="form-actions"><button class="btn" data-x="no">Cancel</button><button class="btn ${danger ? "danger" : "primary"}" data-x="yes">${confirm}</button></div></div>`);
      const done = (v) => { wrap.remove(); resolve(v); };
      wrap.addEventListener("click", (e) => { const x = e.target.closest("[data-x]"); if (x) done(x.dataset.x === "yes"); else if (e.target === wrap) done(false); });
      wrap.addEventListener("keydown", (e) => { if (e.key === "Escape") done(false); });
      document.body.appendChild(wrap);
      wrap.querySelector('[data-x="yes"]').focus();
    });
  }

  function shell(inner) {
    const items = appDef.nav.map((n) => {
      const count = typeof n.count === "function" ? n.count() : 0;
      return html`<a href="#${n.id}" data-go="${n.id}" aria-current="${current.id === n.id || screens[current.id]?.nav === n.id ? "page" : "false"}">${icon(n.icon)}<span>${n.label}</span>${count ? html`<span class="count" aria-label="${count} need attention">${count}</span>` : ""}</a>`;
    });
    return html`<div class="app"><nav class="nav" aria-label="Main"><div class="brand"><span class="brand-mark" aria-hidden="true">${appDef.brand}</span>${appDef.title}</div>${items}<div class="nav-foot"><span class="avatar" aria-hidden="true">${appDef.user.slice(0, 2).toUpperCase()}</span>${appDef.user}</div></nav><main class="main" id="main" tabindex="-1">${raw(inner)}</main></div>`;
  }

  function render() {
    const s = screens[current.id];
    if (!s) return;
    root().innerHTML = String(shell(String(s.render(current.params || {}))));
    s.after?.(root(), current.params || {});
    document.title = `${s.title} · ${appDef.title}`;
  }

  function go(id, params = {}) {
    if (!screens[id]) id = appDef.home;
    current = { id, params };
    render();
    window.scrollTo(0, 0);
    document.getElementById("main")?.focus({ preventScroll: true });
    post({ type: "proto:screen", id, title: screens[id].title });
  }

  // One delegated listener: data-go navigates, data-act runs an action, data-submit handles a form.
  document.addEventListener("click", async (e) => {
    const g = e.target.closest("[data-go]");
    if (g) { e.preventDefault(); const p = g.dataset.params ? JSON.parse(g.dataset.params) : {}; go(g.dataset.go, p); return; }
    const a = e.target.closest("[data-act]");
    if (a && actions[a.dataset.act] && !a.disabled) {
      e.preventDefault();
      const label = a.innerHTML;
      const slow = setTimeout(() => { a.disabled = true; a.innerHTML = '<span class="spin" aria-hidden="true"></span>' + label; }, 120);
      try { await actions[a.dataset.act](a, a.dataset.arg); }
      catch (err) { toast(err?.message || "Something went wrong. Try again.", { tone: "bad" }); }
      finally { clearTimeout(slow); if (a.isConnected) { a.disabled = false; a.innerHTML = label; } }
    }
  });
  // Rows and cards that navigate are focusable; Enter or Space opens them like a click.
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-go][tabindex], [data-act][tabindex]") && !/^(A|BUTTON)$/.test(e.target.tagName)) {
      e.preventDefault();
      e.target.click();
    }
  });
  document.addEventListener("submit", async (e) => {
    const f = e.target.closest("form[data-submit]");
    if (!f || !actions[f.dataset.submit]) return;
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f).entries());
    f.querySelectorAll('input[type="checkbox"][name]').forEach((c) => { const all = new FormData(f).getAll(c.name); data[c.name] = c.dataset.multi !== undefined ? all : c.checked; });
    try { await actions[f.dataset.submit](f, data); } catch (err) { toast(err?.message || "Something went wrong. Try again.", { tone: "bad" }); }
  });

  /** Mark a field invalid with a message under it; returns false so callers can `return kit.invalid(...)`. */
  function invalid(form, name, message) {
    const input = form.querySelector(`[name="${name}"]`);
    if (!input) return false;
    input.setAttribute("aria-invalid", "true");
    const id = `err-${name}`;
    input.setAttribute("aria-describedby", id);
    let el = form.querySelector(`#${id}`);
    if (!el) { el = document.createElement("div"); el.id = id; el.className = "error-text"; input.closest(".field")?.appendChild(el); }
    el.innerHTML = `${icon("alert")}${esc(message)}`;
    input.focus();
    input.addEventListener("input", () => { input.removeAttribute("aria-invalid"); el.remove(); }, { once: true });
    return false;
  }

  const kit = {
    html, raw, esc, icon, fmt, badge, empty, skeleton, toast, invalid,
    confirm: confirmDialog,
    get db() { return dbApi; },
    app(def) { appDef = { ...appDef, ...def }; if (def.accent) document.documentElement.style.setProperty("--accent", def.accent); },
    screen(id, def) { screens[id] = def; },
    actions(map) { Object.assign(actions, map); },
    go, refresh: render,
    now: () => new Date().toISOString(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    get current() { return current; },
  };
  window.kit = kit;

  window.addEventListener("message", async (e) => {
    if (e.source !== parent || !e.data || e.data.type !== "proto:init") return;
    const { wasm, bytes, schema, seed, screen } = e.data;
    try {
      SQL = await window.initSqlJs({ wasmBinary: wasm });
      db = bytes ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database();
      if (!bytes) { db.exec(schema || ""); db.exec(seed || ""); save(); }
      window.__APP__(kit);
      go(screen && screens[screen] ? screen : appDef.home || Object.keys(screens)[0]);
    } catch (err) {
      root().innerHTML = String(html`<div class="empty"><div class="empty-icon">${icon("alert")}</div><h3>The prototype couldn't start</h3><p>${err?.message || String(err)}</p></div>`);
      post({ type: "proto:error", message: String(err?.message || err) });
    }
  });
  window.addEventListener("message", (e) => { if (e.source === parent && e.data?.type === "proto:go") go(e.data.id); });
  post({ type: "proto:ready" });
})();
