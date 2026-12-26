// Demo mode: the MRD as the template workflow writes it, every section filled in, for Nova's payment features.
import type { TemplatedMRD } from "../api/mrd";

const firm = (industries: string[], size: string, revenue: string) => ({
  industries, company_size: size, revenue, regions: ["Germany", "France", "Netherlands"], growth_stage: "Growing online sales",
});

export function templatedMrd(title: string, brief: string): TemplatedMRD {
  const topic = title.toLowerCase();
  return {
    summary: `${brief.split(".")[0]}. Online merchants with 50 to 5,000 card payments a month lose support time and customer trust re-sending payment documents by hand. About 410,000 such merchants in Nova's three markets spend around €290m a year on payment tools; we can realistically win €4.4m in three years by tying ${topic} to the ledger, which Stripe and Adyen don't.`,
    problem: {
      who: "Online merchants on Nova with 50 to 5,000 card payments a month, and their support and finance staff",
      pains: [
        { text: "Support teams spend hours a week re-sending payment documents by hand.", sources: ["S1"] },
        { text: "Customers who don't get a receipt contact the merchant, not the payment provider.", sources: ["S2", "S3"] },
        { text: "Finance can't match a customer's receipt to the ledger entry at month end.", sources: ["S3"] },
      ],
      frequency: "Every day for support; every month end for finance",
      cost_today: { text: "About 40 receipt tickets a week per mid-size merchant, roughly 6 hours of support time.", sources: ["S1"] },
    },
    why_now: {
      points: [
        { text: "Digital receipts are now the default in most EU card markets; paper is the exception.", sources: ["S4"] },
        { text: "EU e-invoicing rules from 2026 push merchants to keep machine-readable payment records.", sources: ["S7"] },
      ],
    },
    market_size: {
      region_currency: "Germany, France and the Netherlands · EUR per year",
      tam: { value: "€1.1bn", formula: "1.6m online merchants × €690 a year on payment tools", assumptions: ["Every online merchant pays for payment tooling"], basis: "sourced", sources: ["S3"] },
      sam: { value: "€290m", formula: "410k merchants with 50–5,000 payments a month × €700", assumptions: ["Only the size band Nova serves", "Card payments online"], basis: "estimate", sources: ["S3"] },
      som: { value: "€4.4m", formula: "1.5% of SAM in 3 years", assumptions: ["Comparable add-ons reached 1–2% in three years", "Sold to existing Nova merchants first"], basis: "estimate", sources: [] },
    },
    segments: {
      model: "B2B",
      why: "Merchants pay for it; their support and finance staff use it, and their customers receive the receipts.",
      segments: [
        {
          name: "Growing online shops", kind: "B2B", description: "Online retailers with 500 to 5,000 card payments a month and a small support team.",
          b2b: {
            firmographics: firm(["Fashion", "Home goods", "Electronics"], "10–50 staff", "€1m–€10m"),
            technographics: { current_tools: ["Shopify", "WooCommerce", "Zendesk", "DATEV or Xero"], deployment: "Cloud, all SaaS", tech_maturity: "Medium" },
            roles: { buyer: "Head of operations or the founder", users: ["Support agents", "Finance manager"], influencers: ["Their accountant", "The shop's developer"] },
            buying: { decision_maker: "Founder or head of operations", cycle: "2–6 weeks, with a trial", budget: "€30–€150 a month", contract: "Monthly, on the Nova invoice" },
          },
          needs: ["Receipts sent automatically with their brand", "Receipts that finance can reconcile"],
          pains: ["Ticket load at peak sales", "Month-end matching by hand"],
          alternatives: ["Shopify order emails", "Stripe receipts", "Manual PDFs"],
          size: { text: "About 120,000 shops in the three markets", sources: ["S3"] },
          willingness_to_pay: "€30–€150 a month", priority: 1, priority_why: "Sharpest pain and already on Nova: the fastest route to revenue.", sources: ["S1", "S3"],
        },
        {
          name: "Small service businesses", kind: "B2B", description: "Clinics, studios and agencies taking 50 to 500 card payments a month online.",
          b2b: {
            firmographics: firm(["Health and beauty", "Fitness", "Creative services"], "1–10 staff", "Under €1m"),
            technographics: { current_tools: ["Booking tools such as Treatwell", "Excel", "Lexoffice"], deployment: "Cloud, phone first", tech_maturity: "Low" },
            roles: { buyer: "Owner", users: ["Owner", "Front desk"], influencers: ["Accountant"] },
            buying: { decision_maker: "Owner", cycle: "Days; self-serve", budget: "€10–€30 a month", contract: "Monthly, cancel any time" },
          },
          needs: ["Receipts customers can claim on insurance or expenses", "No set-up work"],
          pains: ["Customers asking for receipts again", "Paper receipts getting lost"],
          alternatives: ["Paper receipts", "Booking-tool emails"],
          size: { text: "About 290,000 businesses in the three markets", sources: ["S3"] },
          willingness_to_pay: "€10–€30 a month", priority: 2, priority_why: "Larger group but lower price and slower to reach.", sources: ["S3"],
        },
      ],
    },
    personas: {
      personas: [
        { name: "Lena", role: "Head of operations at a 25-person fashion shop", age_range: "32–42", location: "Hamburg", segment: "Growing online shops", type: "buyer", goals: ["Cut support tickets before peak season", "Keep the brand consistent everywhere"], frustrations: ["Paying for tools that need a developer to set up"], day_in_life: "Starts with the overnight ticket queue, then supplier calls; reviews tool costs every Friday.", tools: ["Shopify", "Zendesk", "Nova dashboard"], decides_and_buys: "Runs a two-week trial, checks it with finance, then adds it to the monthly bill.", success: "Receipt tickets drop below 5 a week.", quote: "If I can turn it on in the dashboard and forget it, I'll pay for it.", sources: ["S1"], assumptions: ["Age range is an estimate"] },
        { name: "Tom", role: "Finance manager at the same shop", age_range: "40–55", location: "Hamburg", segment: "Growing online shops", type: "user", goals: ["Close the month in two days, not five"], frustrations: ["Matching customer receipts to payouts by hand"], day_in_life: "Exports payouts on the first working day and matches them in DATEV all week.", tools: ["DATEV", "Excel", "Nova reports"], decides_and_buys: "Influences the decision; vetoes anything his accountant can't read.", success: "Every receipt links to its ledger entry.", quote: "Show me which payout this receipt belongs to and I'm happy.", sources: ["S3"], assumptions: ["Uses DATEV, as most German shops this size do"] },
        { name: "Amira", role: "Owner of a physiotherapy studio", age_range: "30–45", location: "Rotterdam", segment: "Small service businesses", type: "both", goals: ["Give patients receipts they can claim on insurance"], frustrations: ["Writing receipts after hours"], day_in_life: "Treats patients back to back; does admin on her phone between sessions.", tools: ["Booking app", "Excel", "Bank app"], decides_and_buys: "Turns on whatever is one tap in tools she already pays for.", success: "No patient asks for a receipt twice.", quote: "I just want the receipt to go out the moment they pay.", sources: [], assumptions: ["Based on the segment; no source interviewed studio owners"] },
      ],
    },
    competitors: {
      competitors: [
        { name: "Stripe", kind: "direct", offering: "Automatic email receipts with the merchant's branding.", target_segment: "Growing online shops", pricing: "Included in card fees", strengths: ["Developer-friendly", "Brand trust"], gaps: ["No link to the merchant's ledger for reconciliation"], sources: ["S5"] },
        { name: "Adyen", kind: "direct", offering: "Receipts generated from the merchant's own systems.", target_segment: "Large merchants", pricing: "Custom contracts", strengths: ["Scale", "Many payment methods"], gaps: ["Needs integration work; too heavy for small shops"], sources: ["S6"] },
        { name: "Shopify order emails", kind: "indirect", offering: "Order confirmations that customers use as receipts.", target_segment: "Growing online shops", pricing: "Included in Shopify plans", strengths: ["Already set up"], gaps: ["Not a payment receipt; no tax details or ledger link"], sources: [] },
        { name: "Doing it by hand", kind: "status_quo", offering: "Support staff send PDFs when customers ask.", target_segment: "Small service businesses", pricing: "Staff time", strengths: ["No new tool"], gaps: ["Slow, error-prone and costly at volume"], sources: ["S1"] },
      ],
    },
    differentiation: {
      points: [
        { text: "Each receipt is tied to its ledger entry, so finance reconciles from the receipt itself.", segment: "Growing online shops", beats: ["Stripe", "Shopify order emails"], sources: [] },
        { text: "One switch in the Nova dashboard: no integration work.", segment: "Small service businesses", beats: ["Adyen", "Doing it by hand"], sources: [] },
      ],
    },
    business_model: {
      who_pays: "The merchant, on their Nova invoice",
      pricing_model: "Monthly add-on by payment volume, with a free first month",
      price_points: ["Up to 500 payments: €12 a month", "Up to 5,000 payments: €49 a month"],
      revenue_streams: ["Add-on subscriptions", "Higher retention of Nova payment fees"],
      rationale: { text: "Below what shops pay for a separate receipts tool and in line with their stated budgets.", sources: ["S3"] },
    },
    go_to_market: {
      channels: [
        { segment: "Growing online shops", channels: ["Nova dashboard prompts", "Shopify and WooCommerce app listings", "Account managers"], first_step: "Offer it to the 2,000 Nova shops with the most receipt-related support contacts." },
        { segment: "Small service businesses", channels: ["Booking-tool partnerships", "Accountant referrals"], first_step: "Partner with one booking tool in the Netherlands for a bundled launch." },
      ],
    },
    regulation: {
      relevant: true,
      items: [
        { rule: "GDPR", region: "EU", impact: "Customer emails are personal data: send only for the payment, keep 6 years at most, and show a privacy notice.", sources: ["S8"] },
        { rule: "Germany's GoBD record-keeping rules", region: "Germany", impact: "Receipts must be stored unchanged and retrievable for 10 years.", sources: ["S7"] },
        { rule: "PCI DSS", region: "Global", impact: "Never show card numbers beyond the last 4 digits.", sources: [] },
      ],
      not_relevant_why: "",
    },
    risks: {
      risks: [
        { risk: "Receipts land in spam, so customers still contact support.", likelihood: "medium", impact: "high", mitigation: "Send from a verified Nova domain with the merchant's name; watch delivery rates daily.", sources: ["S2"] },
        { risk: "Shopify improves its order emails into real receipts.", likelihood: "low", impact: "medium", mitigation: "Lead with the ledger link, which a shop platform can't offer.", sources: [] },
        { risk: "Small businesses don't find the setting.", likelihood: "medium", impact: "medium", mitigation: "Turn it on by default for new merchants, with a clear way to opt out.", sources: [] },
      ],
    },
    success_measures: {
      measures: [
        { metric: "Receipt-related support tickets per merchant", target: "Under 5 a week", timeframe: "60 days after launch", why: "The pain we set out to remove." },
        { metric: "Merchants with receipts turned on", target: "60%", timeframe: "90 days after launch", why: "Shows merchants see the value." },
        { metric: "Add-on revenue", target: "€1.2m a year", timeframe: "12 months after launch", why: "On the way to the 3-year SOM." },
      ],
    },
    open_questions: {
      questions: [
        { question: "Should receipts be sent automatically, or only on request?", how: "Test both with 50 merchants in the beta." },
        { question: "Which languages do customers need at launch?", how: "Check customer locales in last quarter's payments." },
      ],
    },
  };
}

export const TEMPLATED_SOURCES_EXTRA = [
  { id: "S7", title: "E-invoicing and record keeping for EU merchants", url: "https://example.org/eu-einvoicing", excerpt: "From 2026, more EU countries require machine-readable payment records…" },
  { id: "S8", title: "GDPR and transactional email", url: "https://example.org/gdpr-email", excerpt: "Receipts are transactional and can be sent without marketing consent, but…" },
];

/** The steps the MRD workflow runs, in order: research, then each section (the summary last). */
export const MRD_STEPS: { key: string; title: string }[] = [
  { key: "research", title: "Research" },
  { key: "problem", title: "Problem" },
  { key: "why_now", title: "Why now" },
  { key: "market_size", title: "Market size (TAM, SAM, SOM)" },
  { key: "segments", title: "Customer segments" },
  { key: "personas", title: "Personas" },
  { key: "competitors", title: "Competitors" },
  { key: "differentiation", title: "Differentiation" },
  { key: "business_model", title: "Business model and pricing" },
  { key: "go_to_market", title: "Go-to-market channels" },
  { key: "regulation", title: "Rules and regulation" },
  { key: "risks", title: "Risks" },
  { key: "success_measures", title: "Success measures" },
  { key: "open_questions", title: "Open questions" },
  { key: "summary", title: "Summary" },
];
