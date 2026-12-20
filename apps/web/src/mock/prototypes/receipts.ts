import type { Prototype } from "../../api/outputs";
import app from "./receipts.app.js?raw";
import schema from "./receipts.schema.sql?raw";
import seed from "./receipts.seed.sql?raw";

/** The reference prototype: what a UX Designer agent's output for a receipts feature should look like. */
export const receiptsPrototype = (): Prototype => ({
  title: "Nova",
  brand: "N",
  accent: "indigo",
  schema_sql: schema,
  seed_sql: seed,
  app_js: app,
  screens: [
    { id: "overview", title: "Overview", job: "See at a glance whether receipts are on and working." },
    { id: "settings", title: "Receipt settings", job: "Turn receipts on and make them look like your brand." },
    { id: "payments", title: "Payments", job: "See which payments got a receipt, and trigger one." },
    { id: "receipts", title: "Receipts", job: "Find any receipt and spot the failed ones." },
    { id: "receipt", title: "Receipt", job: "See what the customer received, and fix a failed delivery." },
  ],
  try_this: [
    "On Overview, notice receipts are off and customers are missing out. Choose Turn on receipts.",
    "Switch receipts on, pick a brand colour and add Deutsch; watch the live preview change. Save.",
    "Choose Settle a test payment a few times. Each receipt arrives in the list a moment later.",
    "The fourth customer mistyped their email: open the failed receipt, correct it and resend.",
    "Reload the page. Your settings and receipts are still there; Reset data starts over.",
  ],
  principles: [
    { rule: "Pareto", how: "Three tasks get the space: turn on, watch it work, fix a failure. Everything else is one click deeper." },
    { rule: "One primary action", how: "Each screen has one filled button: Turn on receipts, Settle a test payment, Save settings, Resend receipt." },
    { rule: "Every state designed", how: "Off, empty, sending, sent, failed and no-match states each have their own words and next step." },
    { rule: "Show, don't tell", how: "Settings shows the real email as you type; a receipt page shows exactly what the customer saw." },
    { rule: "Calm, then delight", how: "Neutral screens with one accent colour; the new receipt row glows once when it arrives." },
  ],
  critique: {
    score: 92,
    passed: ["One primary action per screen", "Top 3 tasks within 2 clicks", "Empty, error and success states", "Kit tokens only", "Labels on every input", "Keyboard reachable rows"],
    issues: [
      { rule: "Words are design", detail: "\u201cSupport tickets saved\u201d is an estimate; label it as one or remove it before launch.", severity: "low" },
      { rule: "Hick's law", detail: "Six brand colours is fine; don't add a custom colour picker without a reason.", severity: "low" },
    ],
  },
});
