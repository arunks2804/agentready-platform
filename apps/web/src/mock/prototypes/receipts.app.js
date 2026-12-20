// Receipts for payments: Nova merchant dashboard prototype.
// Top 3 tasks (Pareto): 1) turn receipts on and brand them, 2) see receipts go out after a payment, 3) fix a failed one.
const { html, icon, fmt, badge, db } = kit;

const ACCENTS = Object.fromEntries(["indigo", "teal", "rose", "amber", "blue", "ink"].map((k) => [k, `var(--sw-${k})`]));
const LANGS = { en: "English", de: "Deutsch", fr: "Français", es: "Español" };
const T = {
  en: { thanks: "Thanks for your payment", paid: "You paid", date: "Date", method: "Paid with", ref: "Reference", help: "Questions? Reply to this email." },
  de: { thanks: "Danke für Ihre Zahlung", paid: "Sie haben bezahlt", date: "Datum", method: "Bezahlt mit", ref: "Referenz", help: "Fragen? Antworten Sie auf diese E-Mail." },
  fr: { thanks: "Merci pour votre paiement", paid: "Vous avez payé", date: "Date", method: "Payé avec", ref: "Référence", help: "Des questions ? Répondez à cet e-mail." },
  es: { thanks: "Gracias por tu pago", paid: "Has pagado", date: "Fecha", method: "Pagado con", ref: "Referencia", help: "¿Preguntas? Responde a este correo." },
};
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
let justAdded = null; // the receipt to highlight after it arrives

const settings = () => db.get("SELECT * FROM settings WHERE id = 1");
const failedCount = () => db.value("SELECT COUNT(*) FROM receipts WHERE status = 'failed'") || 0;
const receiptRows = (where = "1=1", params = [], limit = 200) =>
  db.all(
    `SELECT r.*, p.customer_name, p.customer_email, p.amount_cents, p.currency, p.reference, p.method
     FROM receipts r JOIN payments p ON p.id = r.payment_id WHERE ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT ${limit}`,
    params,
  );
const statusBadge = (s) => (s === "sent" ? badge("Sent", "ok", "check") : badge("Failed", "bad", "alert"));

kit.app({
  title: "Nova",
  brand: "N",
  user: "Lumen Coffee",
  home: "overview",
  nav: [
    { id: "overview", label: "Overview", icon: "home" },
    { id: "payments", label: "Payments", icon: "card" },
    { id: "receipts", label: "Receipts", icon: "receipt", count: failedCount },
    { id: "settings", label: "Receipt settings", icon: "settings" },
  ],
});

// ---------- the email, used by the receipt page and the live settings preview ----------
function email(s, p, lang) {
  const t = T[lang] || T.en;
  const brand = ACCENTS[s.accent] || ACCENTS.indigo;
  return html`<div class="email" style="--brand:${brand}" aria-label="Email preview">
    <div class="email-top"></div>
    <div class="email-body">
      <div class="email-logo" aria-hidden="true">${(s.brand_name || "?").trim().charAt(0).toUpperCase()}</div>
      <div class="muted small">${s.brand_name || "Your business"}</div>
      <h4>${t.thanks}, ${p.customer_name.split(" ")[0]}</h4>
      <div class="amount">${fmt.money(p.amount_cents, p.currency)}</div>
      <div class="lines">
        <div class="line"><span>${t.date}</span><span>${fmt.date(p.settled_at || p.created_at)}</span></div>
        <div class="line"><span>${t.method}</span><span>${p.method}</span></div>
        <div class="line"><span>${t.ref}</span><span class="mono">${p.reference}</span></div>
      </div>
    </div>
    <div class="email-foot">${t.help}${s.footer ? html`<br>${s.footer}` : ""}</div>
  </div>`;
}

// ---------- settling a payment: what really triggers a receipt ----------
const FIRST = ["Noah", "Emma", "Liam", "Mila", "Finn", "Zoë", "Omar", "Lea", "Ivan", "Sara"];
const LAST = ["de Vries", "Müller", "Rossi", "Dubois", "García", "Jansen", "Novak", "Silva", "Berg", "Kaya"];
async function settleTestPayment() {
  const n = (db.value("SELECT COUNT(*) FROM payments") || 0) + 1;
  const name = `${FIRST[n % FIRST.length]} ${LAST[(n * 3) % LAST.length]}`;
  // Every fourth customer mistyped their email, so the failure path is easy to see.
  const address = n % 4 === 0 ? `${name.split(" ")[0].toLowerCase()}@mail` : `${name.split(" ")[0].toLowerCase()}.${n}@mail.test`;
  const langs = Object.keys(LANGS);
  const now = kit.now();
  const pid = db.run(
    "INSERT INTO payments (reference, customer_name, customer_email, amount_cents, currency, method, language, status, created_at, settled_at) VALUES (?, ?, ?, ?, 'EUR', ?, ?, 'settled', ?, ?)",
    [`PAY-${(0x8240 + n).toString(16).toUpperCase()}`, name, address, 450 + ((n * 1371) % 9000), n % 2 ? "Visa •••• 4242" : "Mastercard •••• 5100", langs[n % langs.length], now, now],
  );
  const s = settings();
  if (!s.enabled) {
    kit.toast("Payment settled. No receipt was sent because receipts are off.", { ic: "info" });
    kit.refresh();
    return;
  }
  await kit.sleep(650); // the email provider takes a moment
  sendReceipt(pid);
}

function sendReceipt(paymentId, existingId) {
  const s = settings();
  const p = db.get("SELECT * FROM payments WHERE id = ?", [paymentId]);
  const enabled = s.languages.split(",");
  const lang = enabled.includes(p.language) ? p.language : enabled[0];
  const ok = !!p.customer_email && EMAIL_OK.test(p.customer_email);
  const error = !p.customer_email ? "No email address on this payment." : ok ? null : `The mailbox ${p.customer_email} doesn't exist.`;
  const now = kit.now();
  let id = existingId;
  if (existingId) {
    db.run("UPDATE receipts SET status = ?, error = ?, sent_to = ?, language = ?, attempts = attempts + 1, sent_at = ? WHERE id = ?", [ok ? "sent" : "failed", error, p.customer_email, lang, ok ? now : null, existingId]);
  } else {
    const next = (db.value("SELECT MAX(id) FROM receipts") || 0) + 1;
    id = db.run("INSERT INTO receipts (payment_id, number, status, language, sent_to, error, created_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [paymentId, `R-${1040 + next}`, ok ? "sent" : "failed", lang, p.customer_email, error, now, ok ? now : null]);
  }
  justAdded = id;
  if (ok) kit.toast(`Receipt sent to ${p.customer_email}`, { ic: "send" });
  else kit.toast("A receipt couldn't be delivered. Fix the email to resend it.", { tone: "bad" });
  kit.refresh();
  return ok;
}

kit.actions({
  settle: settleTestPayment,
  resend: async (_el, id) => {
    const r = db.get("SELECT * FROM receipts WHERE id = ?", [Number(id)]);
    await kit.sleep(500);
    sendReceipt(r.payment_id, r.id);
  },
  fixAndResend: async (form, data) => {
    const address = String(data.email || "").trim();
    if (!EMAIL_OK.test(address)) return kit.invalid(form, "email", "Enter an email like name@example.com.");
    const r = db.get("SELECT * FROM receipts WHERE id = ?", [Number(data.id)]);
    db.run("UPDATE payments SET customer_email = ? WHERE id = ?", [address, r.payment_id]);
    await kit.sleep(500);
    sendReceipt(r.payment_id, r.id);
  },
  saveSettings: async (form, data) => {
    const reply = String(data.reply_to || "").trim();
    const langs = Array.isArray(data.languages) ? data.languages : [];
    if (!String(data.brand_name || "").trim()) return kit.invalid(form, "brand_name", "Add the name customers know you by.");
    if (reply && !EMAIL_OK.test(reply)) return kit.invalid(form, "reply_to", "Enter an email like hello@yourshop.com, or leave it empty.");
    if (!langs.length) return kit.toast("Choose at least one language.", { tone: "bad" });
    const wasOn = !!settings().enabled;
    db.run("UPDATE settings SET enabled = ?, brand_name = ?, accent = ?, languages = ?, reply_to = ?, footer = ?, updated_at = ? WHERE id = 1", [
      data.enabled ? 1 : 0, String(data.brand_name).trim(), data.accent || "indigo", langs.join(","), reply, String(data.footer || "").trim(), kit.now(),
    ]);
    kit.toast(data.enabled && !wasOn ? "Receipts are on. Your next customer gets one automatically." : !data.enabled && wasOn ? "Receipts are off." : "Settings saved");
    kit.go(data.enabled && !wasOn ? "overview" : "settings");
  },
});

// ---------- Overview: is it on, is it working? ----------
kit.screen("overview", {
  title: "Overview",
  render() {
    const s = settings();
    const sent = db.value("SELECT COUNT(*) FROM receipts WHERE status = 'sent' AND created_at >= ?", [new Date(Date.now() - 7 * 864e5).toISOString()]) || 0;
    const total = db.value("SELECT COUNT(*) FROM receipts") || 0;
    const failed = failedCount();
    const missed = db.value("SELECT COUNT(*) FROM payments p WHERE status = 'settled' AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.payment_id = p.id)") || 0;
    const recent = receiptRows("1=1", [], 5);
    return html`<div class="page">
      <div class="page-head">
        <div><h1 class="page-title">Receipts</h1><p class="page-sub">Customers get a branded receipt by email a minute after their card payment settles.</p></div>
        ${s.enabled ? html`<button class="btn primary" data-act="settle">${icon("zap")}Settle a test payment</button>` : ""}
      </div>
      ${s.enabled
        ? failed
          ? html`<div class="banner bad">${icon("alert")}<span><b>${fmt.plural(failed, "receipt")} couldn't be delivered.</b> Usually a mistyped email address.</span><button class="btn sm" data-go="receipts" data-params='{"filter":"failed"}'>Review</button></div>`
          : html`<div class="banner ok">${icon("check")}<span><b>Receipts are on.</b> Everything sent so far was delivered.</span></div>`
        : html`<div class="banner warn">${icon("info")}<span><b>Receipts are off.</b> ${fmt.plural(missed, "customer")} paid without getting one.</span><button class="btn primary sm" data-go="settings">Turn on receipts</button></div>`}
      <div class="section grid-stats">
        <div class="card stat"><div class="stat-label">${icon("send")}Sent, last 7 days</div><div class="stat-value">${sent}</div><div class="stat-sub">${s.enabled ? "Sent automatically" : "Turn receipts on to start"}</div></div>
        <div class="card stat"><div class="stat-label">${icon("check")}Delivered</div><div class="stat-value">${total ? fmt.pct((total - failed) / total) : "–"}</div><div class="stat-sub">${total ? `${total - failed} of ${total}` : "No receipts yet"}</div></div>
        <div class="card stat"><div class="stat-label">${icon("alert")}Need attention</div><div class="stat-value">${failed}</div><div class="stat-sub ${failed ? "down" : ""}">${failed ? "Fix the email and resend" : "Nothing to fix"}</div></div>
        <div class="card stat"><div class="stat-label">${icon("inbox")}Support tickets saved</div><div class="stat-value">${Math.round(sent * 0.6)}</div><div class="stat-sub up">About 6 in 10 receipts prevent a ticket</div></div>
      </div>
      <div class="section">
        <h2 class="section-title">Latest receipts ${recent.length ? html`<button class="btn text sm aside" data-go="receipts">See all ${icon("chevron")}</button>` : ""}</h2>
        <div class="card">${recent.length ? receiptTable(recent, true) : kit.empty({ icon: "receipt", title: "No receipts yet", body: s.enabled ? "Settle a test payment and watch the first receipt arrive here." : "Turn receipts on, then every settled card payment sends one.", action: "" })}</div>
      </div>
    </div>`;
  },
});

function receiptTable(rows, compact = false) {
  return html`<table class="table">
    <thead><tr><th>Customer</th><th class="hide-mobile">Receipt</th><th>Status</th><th class="right">Amount</th>${compact ? "" : html`<th class="hide-mobile">Sent</th>`}</tr></thead>
    <tbody>${rows.map(
      (r) => html`<tr class="link ${r.id === justAdded ? "new" : ""}" data-go="receipt" data-params='{"id":${r.id}}' tabindex="0">
        <td><div class="cell-main">${r.customer_name}</div><div class="cell-sub">${r.sent_to || "No email"}</div></td>
        <td class="hide-mobile mono small">${r.number}</td>
        <td>${statusBadge(r.status)}</td>
        <td class="right num">${fmt.money(r.amount_cents, r.currency)}</td>
        ${compact ? "" : html`<td class="hide-mobile small muted">${fmt.ago(r.created_at)}</td>`}
      </tr>`,
    )}</tbody></table>`;
}

// ---------- Payments: where receipts come from ----------
kit.screen("payments", {
  title: "Payments",
  render() {
    const rows = db.all(
      `SELECT p.*, r.id AS receipt_id, r.status AS receipt_status FROM payments p LEFT JOIN receipts r ON r.payment_id = p.id ORDER BY p.created_at DESC, p.id DESC`,
    );
    return html`<div class="page">
      <div class="page-head">
        <div><h1 class="page-title">Payments</h1><p class="page-sub">A receipt goes out when a payment settles, not when it's authorised, so customers never get one for a payment that fails.</p></div>
        <button class="btn primary" data-act="settle">${icon("zap")}Settle a test payment</button>
      </div>
      <div class="card"><table class="table">
        <thead><tr><th>Customer</th><th class="hide-mobile">Method</th><th>Payment</th><th>Receipt</th><th class="right">Amount</th></tr></thead>
        <tbody>${rows.map(
          (p) => html`<tr class="${p.receipt_id ? "link" : ""} ${p.receipt_id && p.receipt_id === justAdded ? "new" : ""}" ${p.receipt_id ? kit.raw(`data-go="receipt" data-params='{"id":${p.receipt_id}}' tabindex="0"`) : ""}>
            <td><div class="cell-main">${p.customer_name}</div><div class="cell-sub">${fmt.ago(p.created_at)} · <span class="mono">${p.reference}</span></div></td>
            <td class="hide-mobile small">${p.method}</td>
            <td>${p.status === "settled" ? badge("Settled", "neutral") : badge("Authorised", "info", "clock")}</td>
            <td>${p.receipt_status ? statusBadge(p.receipt_status) : html`<span class="small muted">${p.status === "settled" ? "None" : "After settling"}</span>`}</td>
            <td class="right num">${fmt.money(p.amount_cents, p.currency)}</td>
          </tr>`,
        )}</tbody></table></div>
    </div>`;
  },
});

// ---------- Receipts: find one, fix the failed ----------
kit.screen("receipts", {
  title: "Receipts",
  render(params) {
    const filter = params.filter || "all";
    const q = (params.q || "").trim();
    const where = [filter !== "all" ? "r.status = ?" : "1=1", q ? "(p.customer_name LIKE ? OR p.customer_email LIKE ? OR r.number LIKE ?)" : "1=1"].join(" AND ");
    const args = [...(filter !== "all" ? [filter] : []), ...(q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [])];
    const rows = receiptRows(where, args);
    const n = { all: db.value("SELECT COUNT(*) FROM receipts") || 0, sent: db.value("SELECT COUNT(*) FROM receipts WHERE status='sent'") || 0, failed: failedCount() };
    const seg = (k, label) => html`<button aria-pressed="${filter === k}" data-go="receipts" data-params='${JSON.stringify({ filter: k, q })}'>${label} <span class="n">${n[k]}</span></button>`;
    return html`<div class="page">
      <div class="page-head"><div><h1 class="page-title">Receipts</h1><p class="page-sub">Every receipt sent to a customer, newest first.</p></div></div>
      <div class="row wrap" style="margin-bottom: var(--s4)">
        <div class="seg" role="group" aria-label="Filter by status">${seg("all", "All")}${seg("sent", "Sent")}${seg("failed", "Failed")}</div>
        <form class="search grow" data-submit="search" role="search">${icon("search")}<label class="sr-only" for="q">Search receipts</label><input class="input" id="q" name="q" value="${q}" placeholder="Search by customer, email or receipt number"></form>
      </div>
      <div class="card">${
        rows.length
          ? receiptTable(rows)
          : n.all
            ? kit.empty({ icon: "search", title: "Nothing matches", body: "Try another name, email or receipt number.", action: html`<button class="btn" data-go="receipts">Clear filters</button>` })
            : kit.empty({ icon: "receipt", title: "No receipts yet", body: "Receipts appear here once they're on and a card payment settles.", action: html`<button class="btn primary" data-go="${settings().enabled ? "payments" : "settings"}">${settings().enabled ? "Go to payments" : "Turn on receipts"}</button>` })
      }</div>
    </div>`;
  },
});
kit.actions({ search: (_f, data) => kit.go("receipts", { filter: kit.current.params.filter || "all", q: data.q }) });

// ---------- One receipt: what the customer saw, and what happened ----------
kit.screen("receipt", {
  title: "Receipt",
  nav: "receipts",
  render(params) {
    const r = receiptRows("r.id = ?", [Number(params.id)], 1)[0];
    if (!r) return kit.empty({ icon: "receipt", title: "Receipt not found", body: "It may have been removed.", action: html`<button class="btn" data-go="receipts">Back to receipts</button>` });
    const s = settings();
    const p = db.get("SELECT * FROM payments WHERE id = ?", [r.payment_id]);
    return html`<div class="page">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#receipts" data-go="receipts">Receipts</a><span>/</span><span>${r.number}</span></nav>
      <div class="page-head">
        <div><h1 class="page-title">${r.customer_name} <span style="vertical-align: middle">${statusBadge(r.status)}</span></h1><p class="page-sub">${fmt.money(r.amount_cents, r.currency)} · ${r.number} · ${LANGS[r.language] || r.language}</p></div>
        ${r.status === "sent" ? html`<button class="btn" data-act="resend" data-arg="${r.id}">${icon("refresh")}Resend</button>` : ""}
      </div>
      ${r.status === "failed"
        ? html`<form class="card card-pad stack" data-submit="fixAndResend" style="margin-bottom: var(--s5); border-color: var(--bad-bg)">
            <div class="banner bad">${icon("alert")}<span><b>Not delivered.</b> ${r.error}</span></div>
            <input type="hidden" name="id" value="${r.id}">
            <div class="row wrap" style="align-items: flex-end">
              <div class="field grow"><label class="label" for="email">Customer's email</label><input class="input" id="email" name="email" type="email" value="${r.customer_email || ""}" placeholder="name@example.com" autocomplete="off"><span class="hint">We'll update the payment and send the receipt again.</span></div>
              <button class="btn primary" type="submit">${icon("send")}Resend receipt</button>
            </div>
          </form>`
        : ""}
      <div class="grid-2">
        <div class="preview"><div class="preview-label">${icon("mail")}What ${r.customer_name.split(" ")[0]} received</div>${email(s, p, r.language)}</div>
        <div class="stack">
          <div class="card card-pad">
            <h3 class="section-title" style="margin-top: 0">Delivery</h3>
            <ol class="timeline">
              <li><span class="dot ok">${icon("card")}</span><div><div class="t-title">Payment settled</div><div class="t-time">${fmt.time(p.settled_at)}</div></div></li>
              <li><span class="dot info">${icon("file")}</span><div><div class="t-title">Receipt created in ${LANGS[r.language]}</div><div class="t-time">${fmt.time(r.created_at)}</div></div></li>
              ${r.status === "sent"
                ? html`<li><span class="dot ok">${icon("send")}</span><div><div class="t-title">Delivered to ${r.sent_to}</div><div class="t-time">${fmt.time(r.sent_at)}${r.attempts > 1 ? ` · attempt ${r.attempts}` : ""}</div></div></li>`
                : html`<li><span class="dot bad">${icon("x")}</span><div><div class="t-title">Delivery failed</div><div class="t-time">${r.error} · attempt ${r.attempts}</div></div></li>`}
            </ol>
          </div>
          <div class="card card-pad">
            <h3 class="section-title" style="margin-top: 0">Payment</h3>
            <div class="stack small">
              <div class="row"><span class="muted grow">Reference</span><span class="mono">${p.reference}</span></div>
              <div class="row"><span class="muted grow">Paid with</span><span>${p.method}</span></div>
              <div class="row"><span class="muted grow">Customer</span><span>${p.customer_email || "No email"}</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  },
});

// ---------- Settings: turn it on and make it yours, with a live preview ----------
kit.screen("settings", {
  title: "Receipt settings",
  render() {
    const s = settings();
    const on = s.languages.split(",");
    const sample = { customer_name: "Sofia Romano", amount_cents: 1850, currency: "EUR", settled_at: kit.now(), method: "Visa •••• 4242", reference: "PAY-81F2" };
    return html`<div class="page">
      <div class="page-head"><div><h1 class="page-title">Receipt settings</h1><p class="page-sub">Changes apply to the next receipt. Receipts already sent stay as they were.</p></div></div>
      <div class="grid-2">
        <form class="card card-pad stack" data-submit="saveSettings" id="settings-form" novalidate>
          <label class="switch"><input type="checkbox" role="switch" name="enabled" ${s.enabled ? "checked" : ""}><span></span>Email a receipt after every card payment</label>
          <div class="divider"></div>
          <div class="field"><label class="label" for="brand_name">Business name</label><input class="input" id="brand_name" name="brand_name" value="${s.brand_name}" maxlength="60"><span class="hint">Shown at the top of the email and as the sender name.</span></div>
          <div class="field"><span class="label" id="accent-l">Brand colour</span><div class="swatches" role="radiogroup" aria-labelledby="accent-l">${Object.keys(ACCENTS).map(
            (k) => html`<label class="swatch" title="${k}"><input type="radio" name="accent" value="${k}" ${s.accent === k ? "checked" : ""} aria-label="${k}"><span style="--c:${ACCENTS[k]}"></span></label>`,
          )}</div></div>
          <div class="field"><span class="label" id="langs-l">Languages</span><div class="chips" role="group" aria-labelledby="langs-l">${Object.entries(LANGS).map(
            ([k, label]) => html`<label class="chip-check"><input type="checkbox" name="languages" value="${k}" data-multi ${on.includes(k) ? "checked" : ""}>${label}</label>`,
          )}</div><span class="hint">Each customer gets their language if it's on; otherwise the first one.</span></div>
          <div class="field"><label class="label" for="reply_to">Reply-to email <span class="muted">(optional)</span></label><input class="input" id="reply_to" name="reply_to" type="email" value="${s.reply_to}" placeholder="hello@yourshop.com"></div>
          <div class="field"><label class="label" for="footer">Footer <span class="muted">(optional)</span></label><input class="input" id="footer" name="footer" value="${s.footer}" placeholder="Address, VAT number"></div>
          <div class="form-actions"><span class="grow" id="dirty" aria-live="polite">${s.updated_at ? `Saved ${fmt.ago(s.updated_at)}` : ""}</span><button class="btn primary" type="submit">Save settings</button></div>
        </form>
        <div class="preview" style="position: sticky; top: var(--s5)"><div class="preview-label">${icon("eye")}Live preview</div><div id="live">${email(s, sample, on[0])}</div></div>
      </div>
    </div>`;
  },
  after(rootEl) {
    const form = rootEl.querySelector("#settings-form");
    const live = rootEl.querySelector("#live");
    const sample = { customer_name: "Sofia Romano", amount_cents: 1850, currency: "EUR", settled_at: kit.now(), method: "Visa •••• 4242", reference: "PAY-81F2" };
    const update = () => {
      const f = new FormData(form);
      const langs = f.getAll("languages");
      live.innerHTML = String(email({ brand_name: f.get("brand_name"), accent: f.get("accent"), footer: f.get("footer") }, sample, langs[0] || "en"));
      rootEl.querySelector("#dirty").textContent = "Unsaved changes";
    };
    form.addEventListener("input", update);
    form.addEventListener("change", update);
  },
});
