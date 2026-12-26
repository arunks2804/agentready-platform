// Demo mode: the PRD as the template workflow writes it from the demo MRD (Nova's receipts), every section filled in.
import type { PRDOutput } from "../api/client";
import type { PRDReadiness, PRDSections, TemplatedPRD } from "../api/prd";

function sections(title: string, v: number): PRDSections {
  const topic = title.toLowerCase();
  return {
    problem: {
      statement: `Online merchants on Nova re-send payment documents by hand when customers ask, which costs support time and customer trust. ${title} removes that work.`,
      who: "Online merchants with 50 to 5,000 card payments a month, and their support and finance staff",
      evidence: [
        { text: "A mid-size merchant handles about 40 receipt tickets a week, roughly 6 hours of support time.", sources: ["S1"] },
        { text: "Customers who don't get a receipt contact the merchant, not the payment provider.", sources: ["S2", "S3"] },
        { text: "Finance can't match a customer's receipt to the ledger entry at month end.", sources: ["S3"] },
      ],
      cost_today: "About 6 hours of support time a week per mid-size merchant, plus 3 extra days at month end for finance.",
      assumptions: [],
    },
    solution: {
      idea: `Nova sends a branded ${topic} for every card payment automatically, tied to its ledger entry, so customers stop asking and finance reconciles from the receipt.`,
      value_proposition: ["Support stops re-sending receipts", "Finance reconciles from the receipt itself (Stripe and Adyen don't link the ledger)", "One switch in the dashboard; no integration work"],
      capabilities: [
        { id: "C1", name: "Send receipts", description: "Email a branded receipt to the customer after every card payment." },
        { id: "C2", name: "Find and resend", description: "Let support staff find any receipt and send it again." },
        { id: "C3", name: "Reconcile", description: "Link every receipt to its ledger entry and payout for finance." },
        { id: "C4", name: "Set up", description: "Turn receipts on and add the brand from the Nova dashboard." },
      ],
      alternatives: [
        { option: "Improve the existing order emails", why_not: "They aren't payment receipts: no tax details and no ledger link." },
        { option: "A PDF download in the dashboard only", why_not: "Still leaves support sending them by hand." },
      ],
      assumptions: [],
    },
    goals: {
      initiative: "Grow add-on revenue from existing Nova merchants",
      goals: [
        { goal: "Fewer receipt tickets", metric: "Receipt-related support tickets per merchant a week", baseline: "40", target: "Under 5", by: "60 days after launch" },
        { goal: "Adoption", metric: "Share of eligible merchants with receipts turned on", baseline: "0%", target: v > 1 ? "40%" : "60%", by: "90 days after launch" },
        { goal: "Faster month end", metric: "Days finance spends matching receipts", baseline: "5 days", target: "2 days", by: "The first month end after launch" },
      ],
      assumptions: v > 1 ? [] : ["60% adoption in 90 days is reachable for an opt-in feature"],
    },
    users: {
      personas: [
        { name: "Lena", role: "Head of operations at a 25-person fashion shop", primary: true, needs: "Turn it on and forget it; tickets drop before peak season" },
        { name: "Tom", role: "Finance manager at the same shop", primary: false, needs: "See which payout each receipt belongs to" },
        { name: "Amira", role: "Owner of a physiotherapy studio", primary: true, needs: "Receipts go out the moment patients pay, for insurance claims" },
      ],
      roles: [
        { role: "Merchant admin", can: ["Turn receipts on or off", "Set the logo and sender name", "Choose languages"], cannot: [] },
        { role: "Support agent", can: ["Find a receipt", "Resend a receipt"], cannot: ["Change receipt settings"] },
        { role: "Finance", can: ["See the ledger entry and payout for a receipt", "Export receipts"], cannot: ["Change receipt settings"] },
      ],
      assumptions: [],
    },
    non_goals: {
      items: [
        { text: "Invoices for business customers (B2B invoicing)", why: "Different rules and a different buyer; a later product." },
        { text: "Paper or till receipts", why: "Nova's merchants here sell online." },
        { text: "Marketing emails to customers", why: "Receipts are transactional; marketing needs consent (GDPR)." },
      ],
      assumptions: [],
    },
    journey: {
      entry_point: "A customer pays by card on the merchant's online shop",
      steps: [
        { actor: "Customer", action: "Pays by card at checkout", response: "Nova approves the payment" },
        { actor: "Nova", action: "Builds the receipt with the merchant's brand and the customer's language", response: "The receipt is emailed to the customer" },
        { actor: "Customer", action: "Opens the receipt", response: "Sees the amount, VAT, items and how to contact the merchant" },
        { actor: "Support agent", action: "Searches for a receipt when a customer asks", response: "Finds it by email, amount or date and resends it" },
        { actor: "Finance", action: "Opens a receipt at month end", response: "Sees its ledger entry and payout" },
      ],
      outcome: "The customer has a receipt without asking, and finance can match it to the books",
      edge_cases: [
        { case: "The customer gave no email", behaviour: "No email is sent; the receipt is available to the merchant and on the payment page" },
        { case: "The email bounces", behaviour: "The receipt is marked 'not delivered' in the dashboard so support can follow up" },
        { case: "The payment is refunded", behaviour: "A refund receipt is sent that refers to the original" },
        { case: "Receipts are turned off", behaviour: "Nothing is sent; past receipts stay searchable" },
      ],
      assumptions: [],
    },
    requirements: {
      items: [
        { id: "FR-01", text: "The system shall email a receipt to the customer after every approved card payment.", priority: "P1", capability: "C1", acceptance: ["The receipt arrives within 60 seconds of approval for 99% of payments", "It shows the amount, VAT, date and the last 4 card digits only"] },
        { id: "FR-02", text: "The system shall show the merchant's logo and sender name on every receipt.", priority: "P1", capability: "C1", acceptance: ["The logo set in settings appears on the next receipt"] },
        { id: "FR-03", text: `The system shall send receipts in the customer's language${v > 1 ? " (German, French, Dutch or English)" : ""}.`, priority: v > 1 ? "P1" : "P2", capability: "C1", acceptance: v > 1 ? ["A customer with a German browser gets a German receipt", "Any other language gets English"] : ["A customer's language setting decides the receipt language"] },
        { id: "FR-04", text: "The system shall send a refund receipt that refers to the original payment.", priority: "P2", capability: "C1", acceptance: ["The refund receipt names the original receipt number"] },
        { id: "FR-05", text: "The system shall let support staff find a receipt by customer email, amount or date and resend it.", priority: "P1", capability: "C2", acceptance: ["A receipt from the last 13 months is found in 2 steps", "A resent receipt arrives within 60 seconds"] },
        { id: "FR-06", text: "The system shall mark a receipt 'not delivered' when its email bounces.", priority: "P2", capability: "C2", acceptance: ["A bounced receipt shows 'not delivered' within 10 minutes"] },
        { id: "FR-07", text: v > 1 ? "The system shall let finance staff open the ledger entry and payout from a receipt in the dashboard; customers never see ledger details." : "The system shall link each receipt to its ledger entry and payout.", priority: "P1", capability: "C3", acceptance: ["Every receipt shows its ledger entry id and payout date to finance"] },
        { id: "FR-08", text: "The system shall export the month's receipts with their ledger entries as CSV.", priority: "P3", capability: "C3", acceptance: ["The export for a month with 5,000 receipts is ready within 2 minutes"] },
        { id: "FR-09", text: "The system shall let a merchant admin turn receipts on or off and set the brand in the dashboard.", priority: "P1", capability: "C4", acceptance: ["Turning receipts on applies to the next payment"] },
      ],
      assumptions: [],
    },
    information: {
      items: [
        { name: "Customer email", description: "Where the receipt is sent", source: "Checkout", sensitive: true, retention: "6 years, then deleted" },
        { name: "Receipt", description: "Amount, VAT, items, date, last 4 card digits and receipt number", source: "The payment", sensitive: false, retention: "10 years (GoBD)" },
        { name: "Delivery status", description: "Sent, delivered or bounced, with the time", source: "Email provider", sensitive: false, retention: "13 months" },
        { name: "Ledger link", description: "The ledger entry and payout the receipt belongs to", source: "Ledger", sensitive: false, retention: "10 years" },
      ],
      assumptions: [],
    },
    nfr: {
      items: [
        { category: "performance", requirement: "Receipts go out soon after payment", target: "Within 60 seconds for 99% of payments", not_applicable_why: "" },
        { category: "availability", requirement: "Receipts keep being sent", target: "99.9% of receipts sent within 1 hour, every month", not_applicable_why: "" },
        { category: "security", requirement: "Only the merchant's staff see its receipts; card numbers never appear", target: "Role checks on every request; last 4 digits only", not_applicable_why: "" },
        { category: "privacy", requirement: "Customer emails are used only for receipts", target: "No other use; deleted after 6 years", not_applicable_why: "" },
        { category: "accessibility", requirement: "Receipts and dashboard pages work with keyboards and screen readers", target: "WCAG 2.2 AA (the Nova design system's level)", not_applicable_why: "" },
        { category: "scale", requirement: "Peak sales days", target: "500 receipts a minute across all merchants", not_applicable_why: "" },
        { category: "localisation", requirement: "Languages and formats", target: v > 1 ? "German, French, Dutch and English; local date and money formats" : "The customer's language; local date and money formats", not_applicable_why: "" },
        { category: "compatibility", requirement: "Receipts display correctly in common email apps", target: "Gmail, Outlook and Apple Mail, current versions", not_applicable_why: "" },
      ],
      assumptions: [],
    },
    integrations: {
      items: [
        { name: "Payments service", kind: "internal", provides: "Approved payment and refund events", status: "exists" },
        { name: "Ledger service", kind: "internal", provides: "The ledger entry and payout for a payment", status: "needs_change" },
        { name: "Email provider", kind: "external", provides: "Sending and bounce reports", status: "new" },
        { name: "Merchant dashboard", kind: "internal", provides: "Settings, search and resend", status: "needs_change" },
      ],
      services_touched: ["payments-service", "ledger-service", "merchant-dashboard"],
      assumptions: ["The email provider is chosen during design"],
    },
    analytics: {
      events: [
        { name: "receipt_sent", when: "A receipt email is accepted by the provider", properties: ["seconds_after_payment", "language"], measures_goal: "Fewer receipt tickets" },
        { name: "receipt_resent", when: "Support resends a receipt", properties: ["days_since_payment"], measures_goal: "Fewer receipt tickets" },
        { name: "receipts_enabled", when: "A merchant turns receipts on", properties: ["merchant_size"], measures_goal: "Adoption" },
        { name: "ledger_link_opened", when: "Finance opens a ledger entry from a receipt", properties: [], measures_goal: "Faster month end" },
      ],
      assumptions: [],
    },
    compliance: {
      relevant: true,
      items: [
        { rule: "GDPR", requirement: "Use customer emails only to send receipts, keep them at most 6 years, and link the privacy notice in every receipt", requirement_ids: ["FR-01"] },
        { rule: "Germany's GoBD record-keeping rules", requirement: "Store receipts unchanged and retrievable for 10 years", requirement_ids: ["FR-01", "FR-07"] },
        { rule: "PCI DSS", requirement: "Never show card numbers beyond the last 4 digits", requirement_ids: ["FR-01"] },
      ],
      not_relevant_why: "",
      assumptions: [],
    },
    risks_questions: {
      risks: [
        { risk: "Receipts land in spam, so customers still contact support", likelihood: "medium", impact: "high", mitigation: "Send from a verified Nova domain with the merchant's name; watch delivery rates daily" },
        { risk: "Merchants don't find the setting", likelihood: "medium", impact: "medium", mitigation: "Turn it on by default for new merchants, with a clear opt-out" },
        { risk: "The ledger change takes longer than the rest", likelihood: "low", impact: "medium", mitigation: "Launch sending first and add the ledger link straight after" },
      ],
      questions: [
        { question: "Should receipts be sent automatically, or only on request?", owner: "PM", needed_by: "Before design" },
        { question: "Which email provider do we use?", owner: "Tech lead", needed_by: "During design" },
      ],
      assumptions: [],
    },
    summary: {
      text: `Online merchants on Nova lose about 6 hours of support time a week re-sending receipts, and finance can't match receipts to the books. ${title} emails a branded receipt for every card payment, lets support find and resend any receipt, and links each one to its ledger entry. Success is under 5 receipt tickets a week per merchant and month end in 2 days instead of 5.`,
    },
  };
}

function readinessFor(v: number): PRDReadiness {
  const blocking = v === 1;
  return {
    verdict: blocking ? "gaps_first" : "ready",
    score: blocking ? 91 : 100,
    assumptions: blocking ? 2 : 1,
    checks: [
      { id: "sections", title: "Every section is written", ok: true, note: "All 14.", blocking: true },
      { id: "evidence", title: "The problem has evidence", ok: true, note: "3 pieces.", blocking: true },
      { id: "goals", title: "Goals are measurable", ok: true, note: "3 goals with numeric targets.", blocking: true },
      { id: "personas", title: "Every MRD persona is covered", ok: true, note: "3 personas.", blocking: true },
      { id: "trace", title: "Every capability has a requirement", ok: true, note: "4 capabilities, 9 requirements.", blocking: true },
      { id: "acceptance", title: "Every requirement has a priority and testable acceptance", ok: true, note: "All of them.", blocking: true },
      { id: "journey", title: "The journey covers edge cases", ok: true, note: "4 edge cases.", blocking: true },
      { id: "analytics", title: "Every goal has an analytics event", ok: true, note: "All goals.", blocking: false },
      { id: "compliance", title: "Every MRD rule is covered", ok: true, note: "3 rules.", blocking: true },
      { id: "owners", title: "Open questions have an owner", ok: true, note: "All have one.", blocking: false },
      { id: "review", title: "No blocking review questions", ok: !blocking, note: blocking ? "2 blocking questions." : "None.", blocking: true },
    ],
  };
}

export function templatedPrd(title: string, v: number, answered: PRDOutput["answered"], review: PRDOutput["review"]): TemplatedPRD {
  const s = sections(title, v);
  return {
    template: { id: "prd", version: 1 },
    title,
    sections: s,
    prd: `# PRD: ${title}\n\n${s.summary.text}\n`,
    review,
    readiness: readinessFor(v),
    answered,
    assumptions: Object.values(s).flatMap((x) => ("assumptions" in x ? x.assumptions : [])),
    words: v > 1 ? 1460 : 1420,
    from: "mrd",
  };
}

/** The PRD workflow's steps, in order: read the MRD, each section (the summary last), then review and readiness. */
export const PRD_STEPS: { key: string; title: string }[] = [
  { key: "research", title: "Reading the MRD" },
  { key: "problem", title: "Problem" },
  { key: "solution", title: "Proposed solution" },
  { key: "goals", title: "Initiative and goals" },
  { key: "users", title: "Users and roles" },
  { key: "non_goals", title: "Non-goals" },
  { key: "journey", title: "User journey" },
  { key: "requirements", title: "Requirements" },
  { key: "information", title: "Information involved" },
  { key: "nfr", title: "Non-functional requirements" },
  { key: "integrations", title: "Integrations and dependencies" },
  { key: "analytics", title: "Analytics" },
  { key: "compliance", title: "Compliance" },
  { key: "risks_questions", title: "Risks and open questions" },
  { key: "summary", title: "Summary" },
  { key: "finish", title: "Review and product readiness" },
];
