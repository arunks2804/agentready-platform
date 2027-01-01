import { PLATFORM_RULES } from "../standards/platform";
import { fromCatalog } from "../standards/components";
// Demo data for company goals, the component-library catalog, design systems, tech profiles and products.
import { agentBrand } from "./brief";
import type { ProductBrief, DomainArea, CompanyContext, DecisionRecord, DesignSystem, DesignSystemVersion, LibraryEntry, Product, TechProfile } from "../api/standards";

const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();

export const company = (): CompanyContext => ({
  name: "Nova",
  north_star: "Small merchants get paid simply, fairly and on time, so they can focus on their business.",
  goals: [
    { id: "growth", category: "business", title: "Grow small-business revenue", why: "Merchants under €1M a year are 80% of sign-ups but 30% of volume.", measure: "Monthly payment volume from small merchants", target: "+25% in 12 months" },
    { id: "weekly", category: "customers", title: "Merchants come back every week", why: "A merchant who checks in weekly stays three times longer.", measure: "Weekly active merchants", target: "60% of merchants" },
    { id: "tickets", category: "customers", title: "Fewer support tickets per merchant", why: "Support is our third-biggest cost and most tickets are 'where is my money'.", measure: "Tickets per 100 merchants a month", target: "Under 8" },
    { id: "payouts", category: "operations", title: "Payouts settle without manual work", why: "Ops fixes failed payouts by hand every morning.", measure: "Payouts that need a person", target: "Under 1%" },
    { id: "trust", category: "trust", title: "Merchants trust us with their money", why: "We hold their revenue. A careless-looking screen costs sign-ups.", measure: "Disputes per 1,000 payments", target: "Under 2" },
    { id: "portable", category: "engineering", title: "Stay cloud-agnostic", why: "EU bank partners ask for an exit plan, and it keeps hosting prices negotiable.", measure: "Services that run on another cloud without changes", target: "All" },
    { id: "cost", category: "engineering", title: "Cut run cost", why: "Margins on small merchants are thin; infrastructure is our second-biggest cost.", measure: "Infrastructure cost per 1,000 payments", target: "Under €0.40" },
    { id: "speed", category: "engineering", title: "Ship fast with a small team", why: "12 engineers, no platform team. Every hour on plumbing is an hour not on product.", measure: "Hours a week on plumbing", target: "Under 10% of engineering time" },
  ],
  constraints: ["EU data residency (Frankfurt, Amsterdam)", "PCI DSS for card data", "GDPR", "WCAG 2.2 AA (European Accessibility Act)"],
  team: ["12 engineers: Python (FastAPI) and React with TypeScript", "No platform team; one SRE", "No in-house designer; a part-time design lead"],
  scale: "40,000 merchants, about 2 million payments a day, growing 8% a month",
  updated_by: "ada",
  updated_at: ago(21),
});

const L = (e: Omit<LibraryEntry, "support"> & { support?: LibraryEntry["support"] }): LibraryEntry => ({ support: "guidance", ...e });
export const catalog = (): LibraryEntry[] => [
  // Primary foundations
  L({ id: "shadcn", name: "shadcn/ui", kind: "primary", url: "https://ui.shadcn.com", summary: "Customisable components you copy into your own code, built on Radix.", frameworks: ["React"], styling: "Tailwind", license: "MIT", notes: ["You own the component code, so it's fully rebrandable.", "Needs React and Tailwind."], support: "live" }),
  L({ id: "mui", name: "Material UI (MUI)", kind: "primary", url: "https://mui.com/material-ui/", summary: "A large, mature React library based on Material Design.", frameworks: ["React"], styling: "CSS-in-JS", license: "MIT", notes: ["MUI X advanced data grid and date pickers have paid Pro and Premium tiers.", "Strong Material look; rebranding takes theme work."] }),
  L({ id: "antd", name: "Ant Design", kind: "primary", url: "https://ant.design", summary: "An enterprise React library with many data-heavy components.", frameworks: ["React"], styling: "CSS-in-JS", license: "MIT", notes: ["Excellent for admin and data-heavy screens.", "Distinctive default look; harder to make feel consumer-friendly."] }),
  L({ id: "mantine", name: "Mantine", kind: "primary", url: "https://mantine.dev", summary: "A broad set of React components and hooks, ready to use.", frameworks: ["React"], styling: "CSS modules", license: "MIT", notes: ["Many components out of the box, including dates and notifications."] }),
  L({ id: "chakra", name: "Chakra UI", kind: "primary", url: "https://chakra-ui.com", summary: "Themeable React components with a style-props API.", frameworks: ["React"], styling: "CSS-in-JS", license: "MIT", notes: ["Version 3 changed many APIs; check examples match the version."] }),
  L({ id: "primereact", name: "PrimeReact", kind: "primary", url: "https://primereact.org", summary: "A very broad React component collection with themes.", frameworks: ["React"], styling: "CSS themes", license: "MIT", notes: ["Siblings PrimeVue and PrimeNG cover Vue and Angular.", "Some premium themes and templates are paid."] }),
  L({ id: "daisyui", name: "daisyUI", kind: "primary", url: "https://daisyui.com", summary: "Tailwind component classes and themes, for any framework.", frameworks: ["Any"], styling: "Tailwind", license: "MIT", notes: ["CSS only: menus, dialogs and similar need your own JavaScript.", "Works with React, Vue, Svelte or plain HTML."] }),
  L({ id: "flowbite", name: "Flowbite", kind: "primary", url: "https://flowbite.com", summary: "Tailwind components and interactive elements for apps and dashboards.", frameworks: ["Any"], styling: "Tailwind", license: "MIT", notes: ["Has React, Vue and Svelte versions.", "Flowbite Pro blocks are paid."] }),
  // Specialist
  L({ id: "aggrid", name: "AG Grid", kind: "tables", url: "https://www.ag-grid.com", summary: "A full-featured data grid: sorting, filtering, editing, huge datasets.", frameworks: ["React", "Vue", "Angular", "Any"], styling: "CSS themes", license: "MIT (Community)", notes: ["Row grouping, pivoting and Excel export need the paid Enterprise licence.", "Its own look; theme it to match the brand."] }),
  L({ id: "tanstack-table", name: "TanStack Table", kind: "tables", url: "https://tanstack.com/table", summary: "Table logic (sorting, filtering, paging) without any styling.", frameworks: ["React", "Vue", "Svelte", "Solid", "Angular"], styling: "Headless", license: "MIT", notes: ["Headless: you supply the table markup and styles, so it matches the primary library exactly."] }),
  L({ id: "recharts", name: "Recharts", kind: "charts", url: "https://recharts.github.io", summary: "React chart components built on SVG.", frameworks: ["React"], styling: "Props", license: "MIT", notes: ["Easy to style; slows down past tens of thousands of points."] }),
  L({ id: "echarts", name: "Apache ECharts", kind: "charts", url: "https://echarts.apache.org", summary: "Powerful canvas charts that handle large datasets.", frameworks: ["Any"], styling: "Options", license: "Apache-2.0", notes: ["Larger download; theming is separate from the CSS theme."] }),
  L({ id: "chartjs", name: "Chart.js", kind: "charts", url: "https://www.chartjs.org", summary: "Simple, popular canvas charts.", frameworks: ["Any"], styling: "Options", license: "MIT", notes: ["Fewer chart types than ECharts."] }),
  L({ id: "tiptap", name: "Tiptap", kind: "editor", url: "https://tiptap.dev", summary: "A rich-text editor framework built on ProseMirror.", frameworks: ["React", "Vue", "Any"], styling: "Headless", license: "MIT (core)", notes: ["Collaboration and some advanced extensions are paid (Tiptap Pro / Cloud)."] }),
  L({ id: "lexical", name: "Lexical", kind: "editor", url: "https://lexical.dev", summary: "An extensible text-editor framework from Meta.", frameworks: ["React", "Any"], styling: "Headless", license: "MIT", notes: ["Fast and flexible; fewer ready-made extensions than Tiptap."] }),
  L({ id: "reactflow", name: "React Flow", kind: "diagrams", url: "https://reactflow.dev", summary: "Interactive node-based diagrams and workflow editors.", frameworks: ["React"], styling: "CSS", license: "MIT", notes: ["A paid Pro subscription adds advanced examples and support."] }),
  // Maps
  L({ id: "maplibre", name: "MapLibre GL JS", kind: "maps", url: "https://maplibre.org", summary: "Open-source vector maps in the browser, with styles you own.", frameworks: ["Any"], styling: "Style JSON", license: "BSD-3-Clause", notes: ["Works with any tile source: your own PMTiles files, MapTiler, Stadia or self-hosted OpenStreetMap.", "Needs WebGL."] }),
  L({ id: "react-map-gl", name: "react-map-gl", kind: "maps", url: "https://visgl.github.io/react-map-gl/", summary: "React components for MapLibre or Mapbox maps.", frameworks: ["React"], styling: "Style JSON", license: "MIT", notes: ["A wrapper: pick MapLibre (open) or Mapbox (paid) underneath."] }),
  L({ id: "leaflet", name: "Leaflet", kind: "maps", url: "https://leafletjs.com", summary: "Small, simple raster maps with markers and shapes.", frameworks: ["Any"], styling: "CSS", license: "BSD-2-Clause", notes: ["Easy to start; slows down with many thousands of points or live data."] }),
  L({ id: "openlayers", name: "OpenLayers", kind: "maps", url: "https://openlayers.org", summary: "A full mapping toolkit: projections, GIS formats, large data.", frameworks: ["Any"], styling: "Code", license: "BSD-2-Clause", notes: ["The most GIS features; more code for simple maps."] }),
  L({ id: "mapbox-gl", name: "Mapbox GL JS", kind: "maps", url: "https://www.mapbox.com/mapbox-gljs", summary: "Polished vector maps and satellite imagery from Mapbox.", frameworks: ["Any"], styling: "Style JSON", license: "Mapbox terms (proprietary since v2)", notes: ["Paid by map loads, with a free tier; needs a Mapbox account and key.", "Check Mapbox's terms before caching or passing its tiles through your own servers."] }),
  // Spatial data and charts
  L({ id: "deckgl", name: "deck.gl", kind: "spatial", url: "https://deck.gl", summary: "Fast WebGL layers for large data: heatmaps, trajectories, hexagons, arcs.", frameworks: ["React", "Any"], styling: "Props", license: "MIT", notes: ["Has a TripsLayer for vehicle trajectories and a HeatmapLayer.", "Draws on top of MapLibre, Mapbox or Google maps."] }),
  L({ id: "kepler", name: "kepler.gl", kind: "spatial", url: "https://kepler.gl", summary: "A ready-made app for exploring location data, built on deck.gl.", frameworks: ["React"], styling: "Theme", license: "MIT", notes: ["Best for analysts exploring data; heavy to embed in a product screen."] }),
  L({ id: "h3", name: "H3", kind: "spatial", url: "https://h3geo.org", summary: "Hexagon grid for grouping points into areas (density, coverage).", frameworks: ["Any"], styling: "None", license: "Apache-2.0", notes: ["A data tool, not a drawing library: pair it with deck.gl or MapLibre."] }),
  L({ id: "turf", name: "Turf.js", kind: "spatial", url: "https://turfjs.org", summary: "Geospatial maths: distances, areas, inside a geofence or not.", frameworks: ["Any"], styling: "None", license: "MIT", notes: ["A data tool, not a drawing library."] }),
  // Headless foundations
  L({ id: "radix", name: "Radix UI", kind: "headless", url: "https://www.radix-ui.com", summary: "Unstyled, accessible React primitives for building your own components.", frameworks: ["React"], styling: "Headless", license: "MIT", notes: ["shadcn/ui is built on it."] }),
  L({ id: "headlessui", name: "Headless UI", kind: "headless", url: "https://headlessui.com", summary: "Unstyled, accessible components for React and Vue.", frameworks: ["React", "Vue"], styling: "Headless", license: "MIT", notes: ["From the Tailwind team; a smaller set of components."] }),
  L({ id: "react-aria", name: "React Aria", kind: "headless", url: "https://react-spectrum.adobe.com/react-aria/", summary: "Hooks and components for accessible, international interactions.", frameworks: ["React"], styling: "Headless", license: "Apache-2.0", notes: ["From Adobe; the strongest accessibility and localisation support."] }),
  L({ id: "baseui", name: "Base UI", kind: "headless", url: "https://base-ui.com", summary: "Unstyled React components for custom interfaces.", frameworks: ["React"], styling: "Headless", license: "MIT", notes: ["From members of the MUI and Radix teams."] }),
];

const rules = (company: string[]) => [
  ...PLATFORM_RULES.map((text, i) => ({ id: `p${i}`, text, source: "platform" as const, status: "guidance" as const })),
  ...company.map((text, i) => ({ id: `c${i}`, text, source: "company" as const, status: "guidance" as const })),
];

const merchantV1: BaseVersion = {
  version: 1,
  state: "published",
  published_at: ago(240),
  published_by: "dana",
  changelog: ["First version, proposed by the Design System agent and refined by Dana."],
  brand: { primary: "#4f46e5", neutral: "slate", font_heading: "system", font_body: "system", radius: "soft", density: "comfortable", logo_text: "N" },
  voice: {
    tone: ["Clear", "Warm", "Confident"],
    use: [
      { say: "customer", avoid: "user, buyer, shopper", why: "Merchants talk about their customers." },
      { say: "payment", avoid: "transaction" },
      { say: "Turn on", avoid: "Enable, Activate" },
      { say: "Couldn't send the receipt", avoid: "Error 500, Failed to process", why: "Say what happened in plain words." },
    ],
  },
  libraries: [
    { kind: "primary", library: "shadcn", status: "implemented", reason: "We own the code, so the brand goes all the way down; matches our React and TypeScript stack." },
    { kind: "tables", library: "tanstack-table", status: "implemented", reason: "Headless, so tables look exactly like the rest of shadcn/ui." },
    { kind: "charts", library: "recharts", status: "guidance", reason: "Simple React charts; our dashboards show days and weeks, not millions of points." },
    { kind: "editor", library: "none", status: "guidance", reason: "No merchant-facing rich text yet." },
    { kind: "diagrams", library: "none", status: "guidance", reason: "Not needed." },
  ],
  components: [
    { id: "button", name: "Button", from: "shadcn", status: "implemented" },
    { id: "input", name: "Input and Field", from: "shadcn", status: "implemented" },
    { id: "select", name: "Select", from: "shadcn", status: "implemented" },
    { id: "dialog", name: "Dialog", from: "shadcn", status: "implemented" },
    { id: "table", name: "Data table", from: "tanstack-table", status: "implemented", note: "TanStack logic with shadcn/ui table styles." },
    { id: "badge", name: "Status badge", from: "shadcn", status: "implemented" },
    { id: "empty", name: "Empty state", from: "custom", status: "implemented" },
    { id: "stat", name: "Stat card", from: "custom", status: "guidance", note: "Specified; not yet in the shared package." },
    { id: "money", name: "Money amount", from: "custom", status: "proposed", note: "Amount with currency, tabular figures, refunds in red with a minus sign." },
    { id: "cardbrand", name: "Card brand icon", from: "custom", status: "proposed", note: "Visa, Mastercard, Amex marks with the last 4 digits." },
  ],
  rules: rules(["Money always shows the currency and two decimals.", "Never show a full card number: last 4 digits only.", "Dates in the merchant's locale; times in their time zone."]),
};
const merchantV2: BaseVersion = {
  ...structuredClone(merchantV1),
  version: 2,
  published_at: ago(14),
  changelog: ["Brand refresh: Nova green replaces indigo.", "Rounder corners and humanist headings.", "Stat card moved from proposed to guidance."],
  brand: { primary: "#1f7a5c", neutral: "stone", font_heading: "humanist", font_body: "system", radius: "round", density: "comfortable", logo_text: "N" },
};

const libraryDecision: DecisionRecord = {
  id: "d-lib",
  question: "Which primary component library should Nova Merchant use?",
  status: "decided",
  chosen: "shadcn",
  decided_by: "dana",
  model: "gpt-oss-120b",
  recommended: "shadcn",
  why: "It's the only shortlisted option where Nova owns the component code, so the brand applies everywhere, and it fits the team's React and Tailwind skills with no licence cost.",
  assumptions: ["Merchant screens stay web-first; a native app would need a separate decision."],
  options: [
    {
      id: "shadcn",
      title: "shadcn/ui + Tailwind",
      summary: "Copy accessible components into our repo and own them.",
      fits: [
        { goal: "trust", label: "Merchants trust us", fit: "good", reason: "Fully rebrandable, so screens look like Nova, not like a template." },
        { goal: "speed", label: "Ship fast, small team", fit: "good", reason: "The team already writes React and Tailwind; no new styling system to learn." },
        { goal: "cost", label: "Cut run cost", fit: "good", reason: "MIT, no paid tiers." },
        { goal: "R4", label: "R4: WCAG 2.2 AA", fit: "good", reason: "Built on Radix primitives, which handle keyboard and screen readers." },
      ],
      problems: ["We maintain the copied components ourselves.", "Fewer ready-made complex widgets (date ranges, data grids) than MUI."],
      lock_in: "Low: the code is ours.",
      effort: "Low",
      cost: "€0 licence (estimate: about 2 days to set up the shared package)",
      team_fit: "Strong: React and Tailwind today.",
    },
    {
      id: "mui",
      title: "Material UI (MUI)",
      summary: "A large, mature library with many ready-made widgets.",
      fits: [
        { goal: "trust", label: "Merchants trust us", fit: "medium", reason: "Looks like Material Design unless we invest in theming." },
        { goal: "speed", label: "Ship fast, small team", fit: "good", reason: "Most widgets exist already, including date pickers." },
        { goal: "cost", label: "Cut run cost", fit: "medium", reason: "Core is free; the advanced data grid and date range pickers are paid." },
        { goal: "R4", label: "R4: WCAG 2.2 AA", fit: "good", reason: "Mature accessibility support." },
      ],
      problems: ["Brand customisation fights the Material look.", "Larger download."],
      lock_in: "Medium: MUI-specific APIs across every screen.",
      effort: "Low",
      cost: "€0 core; MUI X Pro per developer if we need the advanced grid (estimate)",
      team_fit: "Good: React.",
      changes_if: "We needed many complex widgets quickly and cared less about a distinct brand.",
    },
    {
      id: "mantine",
      title: "Mantine",
      summary: "A broad, ready-to-use React library with good defaults.",
      fits: [
        { goal: "trust", label: "Merchants trust us", fit: "medium", reason: "Clean defaults; rebrandable through its theme." },
        { goal: "speed", label: "Ship fast, small team", fit: "good", reason: "Many components and hooks out of the box." },
        { goal: "cost", label: "Cut run cost", fit: "good", reason: "MIT, no paid tiers." },
        { goal: "R4", label: "R4: WCAG 2.2 AA", fit: "medium", reason: "Good, but needs checking component by component." },
      ],
      problems: ["Smaller ecosystem than MUI.", "Its own styling approach, separate from the Tailwind the team uses."],
      lock_in: "Medium.",
      effort: "Low",
      cost: "€0 (estimate)",
      team_fit: "Good: React; new styling approach.",
      changes_if: "The team moved away from Tailwind.",
    },
  ],
  others: [
    { id: "antd", title: "Ant Design", reason: "Excellent for admin screens, but its look is hard to make feel like a friendly merchant product." },
    { id: "chakra", title: "Chakra UI", reason: "Similar to Mantine with a recent major-version change; no advantage for our goals." },
    { id: "primereact", title: "PrimeReact", reason: "Broad, but its strength is Vue and Angular coverage we don't need." },
    { id: "daisyui", title: "daisyUI", reason: "CSS only; we'd build dialogs, menus and accessibility behaviour ourselves." },
    { id: "flowbite", title: "Flowbite", reason: "Like daisyUI with more interactivity, but the best blocks are paid." },
    { id: "company", title: "Our own library", reason: "Nova has no existing component library to reuse." },
  ],
};
const chartsDecision: DecisionRecord = {
  id: "d-charts",
  question: "Which charts library should Nova Merchant use for the new payouts reports?",
  status: "proposed",
  model: "nemotron-super-120b",
  recommended: "recharts",
  why: "Payout reports show up to a year of daily points per merchant; Recharts handles that comfortably and is easiest to style in the brand.",
  assumptions: ["Reports stay under about 5,000 points per chart. If merchants need raw payment-level charts, ECharts becomes the better choice."],
  options: [
    { id: "recharts", title: "Recharts", summary: "React components on SVG.", fits: [{ goal: "trust", label: "Merchants trust us", fit: "good", reason: "Easy to style with brand colours and type." }, { goal: "speed", label: "Ship fast", fit: "good", reason: "Plain React components; already used on the dashboard." }, { goal: "R2", label: "R2: 12 months of daily data", fit: "good", reason: "365 points per series is well within SVG limits." }], problems: ["Slows past tens of thousands of points."], lock_in: "Low", effort: "Low", cost: "€0 (estimate)", team_fit: "Strong" },
    { id: "echarts", title: "Apache ECharts", summary: "Canvas charts for large datasets.", fits: [{ goal: "trust", label: "Merchants trust us", fit: "medium", reason: "Theming is separate from the CSS theme, so the brand needs duplicating." }, { goal: "speed", label: "Ship fast", fit: "medium", reason: "New API for the team." }, { goal: "R2", label: "R2: 12 months of daily data", fit: "good", reason: "Handles far more than needed." }], problems: ["Larger download."], lock_in: "Low", effort: "Medium", cost: "€0 (estimate)", team_fit: "New", changes_if: "Reports showed individual payments (millions of points)." },
    { id: "chartjs", title: "Chart.js", summary: "Simple canvas charts.", fits: [{ goal: "trust", label: "Merchants trust us", fit: "medium", reason: "Styling through options, not the theme." }, { goal: "speed", label: "Ship fast", fit: "good", reason: "Small and simple." }, { goal: "R2", label: "R2: 12 months of daily data", fit: "good", reason: "Fine at this size." }], problems: ["Fewer chart types."], lock_in: "Low", effort: "Low", cost: "€0 (estimate)", team_fit: "Good" },
  ],
  others: [{ id: "none", title: "No charts", reason: "R2 asks for a trend over time, which a table can't show at a glance." }],
};

type BaseVersion = Omit<DesignSystemVersion, "domains" | "styles">;
// Bloomwell: a sample wellness phone app, made with the Design System agent from a design system brief (not Nova's goals).
// Each with the reason the agent gave for adding it.
const BLOOM_COMPONENTS: [string, string][] = [
  ["app_bar", "Phone app, so a top bar with the screen title and back"],
  ["bottom_tabs", "Phone app, so bottom tabs for Today, Routine, Insights and Bloom"],
  ["bottom_sheet", "Quick logging (water, mood) without leaving the screen"],
  ["action_sheet", "Phone-style choices, like what to log"],
  ["segmented", "Switch Day, Week and Month in Insights"],
  ["onboarding", "First run: a few screens on what Bloomwell does, always skippable"],
  ["sign_in", "Private accounts, with a phone or email sign-in"],
  ["permission_prompt", "Reminders need notifications; say why before asking"],
  ["settings_list", "Privacy, reminders and units"],
  ["notification_list", "Gentle reminders and weekly notes"],
  ["checklist", "The daily routine: tick off water, a walk, a stretch, sleep"],
  ["streak", "Days in a row, kept kind: a missed day isn't shown in red"],
  ["progress_ring", "Today's routine done, at a glance"],
  ["donut", "How the week split across habits"],
  ["line_chart", "Mood and sleep over weeks"],
  ["day_picker", "Pick a day to look back on"],
  ["time_picker", "Set reminder times"],
  ["timeline", "What happened today, in order"],
  ["list_row", "Lists of habits, meals and entries"],
  ["accordion", "Tips and help that fold away"],
  ["banner", "A calm note at the top, like \u201cYou're offline; saved on this phone\u201d"],
  ["chips", "Mood tags and meal types"],
  ["slider", "How did you sleep or feel, from 1 to 5"],
  ["media_card", "Short guided routines with a cover image"],
  ["audio_player", "Guided breathing and meditation"],
  ["video_player", "Stretch and movement videos"],
  ["prompt_input", "Ask Bloom, the assistant"],
  ["ai_answer", "Bloom's answers, with where they came from"],
  ["suggested_prompts", "Starter questions for Bloom"],
  ["ai_steps", "Show what Bloom is doing on longer tasks"],
];
const BLOOM_PB: ProductBrief = { who: "Women 18 to 60, busy with work and family, mostly on phones", feel: "Gentle, warm, encouraging", apps: "Phone app (Android and iPhone)", must: "Health details kept private, never on the lock screen; large tap targets", avoid: "Red or blame for a missed day; diet-culture words", scope: "system" };

const bloomwellV1: BaseVersion = {
  version: 1,
  state: "published",
  published_at: ago(2),
  published_by: "dana",
  changelog: ["Created by the Design System agent from the brief Dana agreed with it.", "Wellness components chosen for the phone app: navigation, onboarding, routine and progress, media and the assistant."],
  // What the Design System agent proposed: every setting, each with a reason.
  brand: agentBrand(undefined, BLOOM_PB, { primary: "#8a4f7d", neutral: "stone", font_heading: "humanist", font_body: "humanist", radius: "round", density: "comfortable", logo_text: "B" }, { primary: "#8a4f7d", tap: "large" }),
  voice: {
    tone: ["Friendly", "Warm", "Encouraging"],
    use: [
      { say: "Missed a day? Pick up today", avoid: "You broke your streak", why: "Encourage, never blame." },
      { say: "your routine", avoid: "your schedule compliance" },
      { say: "Turn on", avoid: "Enable, Activate" },
      { say: "Couldn't save your entry", avoid: "Error 500, Failed to process", why: "Say what happened in plain words." },
    ],
  },
  libraries: [
    { kind: "primary", library: "shadcn", status: "guidance", reason: "React with Tailwind and no licence cost, as the team asked; prototypes render it." },
    { kind: "tables", library: "none", status: "guidance", reason: "Simple phone screens; no tables." },
    { kind: "charts", library: "recharts", status: "guidance", reason: "A few small charts: weekly progress and mood." },
    { kind: "editor", library: "none", status: "guidance", reason: "Not needed." },
    { kind: "diagrams", library: "none", status: "guidance", reason: "Not needed." },
  ],
  components: [
    { id: "button", name: "Button", from: "shadcn", status: "guidance" },
    { id: "input", name: "Input and Field", from: "shadcn", status: "guidance" },
    { id: "dialog", name: "Dialog", from: "shadcn", status: "guidance" },
    { id: "empty", name: "Empty state", from: "custom", status: "guidance" },
    ...BLOOM_COMPONENTS.map(([id, why]) => ({ ...fromCatalog(id, "approved"), why, added_by: "agent" })),
  ],
  rules: rules(["Health details stay private: never in notifications or previews on the lock screen.", "Encourage, never blame: no red for a missed day.", "Calories can be hidden, and are never shown to teens."]),
};
const bloomwellBrief: DesignSystem["brief"] = {
  understanding: "You want Bloomwell for a private wellness companion for women: daily routine, meals, movement, cycle, mood and reminders, with a gentle assistant, for women 18 to 60, busy with work and family, mostly on phones, feeling gentle, warm, encouraging, on phone app (Android and iPhone). It must have: health details kept private, never on the lock screen; large tap targets. It should avoid: red or blame for a missed day; diet-culture words.",
  fit: { status: "fits", note: "I'll work to this brief, keeping the must-haves, not Nova's goals." },
  answers: [
    { question: "Who mostly uses it?", answer: "Customers or the public" },
    { question: "Where do they use it?", answer: "Mostly on a phone" },
    { question: "How should it feel?", answer: "Friendly and warm" },
    { question: "Do you already have brand colours or a logo?", answer: "No, suggest some" },
    { question: "Anything special about who can use it?", answer: "Used in a hurry or under stress" },
    { question: "What's on most screens?", answer: "Simple screens: a few actions" },
    { question: "What are the forms like?", answer: "Short and simple; Sensitive personal data" },
    { question: "Anything the team must use or avoid?", answer: "React with Tailwind; No paid libraries" },
  ],
  choices: {
    direction: { label: "Friendly and warm", title: "Friendly and warm", why: "You said friendly and warm, and what matters most is days a week people complete their routine; the look should make that easy, not loud.", bullets: ["Phone first: one column, big tap targets", "One main action per screen, nothing to hunt for"] },
    libraries: { label: "shadcn/ui", title: "shadcn/ui", why: "It fits React with Tailwind and has no licence cost, as you asked.", bullets: ["Open source, no licence cost", "Prototypes render it, so you see real screens"] },
    brand: { label: "Soft plum", title: "Soft plum, rounded", why: "Soft plum feels gentle. Status colours (red, amber) stay for status only, so the brand colour never looks like an alarm.", bullets: ["Soft plum #8a4f7d: gentle and personal", "AA contrast for text", "Humanist font, round corners"] },
    forms: { label: "One page", title: "Short, one page", why: "You said forms are short, so one page is fastest.", bullets: ["Labels above fields", "Errors under the field, in plain words", "Explain why each personal detail is needed, and keep it private"] },
    tables: { label: "Roomy", title: "Roomy, few columns", why: "Simple screens don't need dense tables.", bullets: ["Comfortable rows, 3–5 columns", "On a phone, rows become cards"] },
    domain: { label: "None", title: "None", why: "Healthcare was the closest pack, but its words (patient, appointment) don't fit a wellness app, so Dana chose none.", bullets: ["No domain pack", "Add one later on the Domain tab"] },
    words: { label: "Plain and warm", title: "Plain and warm", why: "Plain words work for every reader and translate well.", bullets: ["Short sentences, no jargon", "Encourage, never blame: \"Missed a day? Pick up today\""] },
  },
  chat: [],
  model: "demo",
};

const baseDesignSystems = (): (Omit<DesignSystem, "versions"> & { versions: BaseVersion[] })[] => [
  {
    id: "nova-merchant",
    name: "Nova Merchant",
    description: "For everything merchants see: dashboard, checkout settings, payouts.",
    owner: "dana",
    source: "agent",
    current: 2,
    versions: [merchantV1, merchantV2],
    decisions: [chartsDecision, libraryDecision],
    used_by: [
      { product: "merchant-dashboard", name: "Merchant Dashboard", version: 1 },
      { product: "checkout", name: "Nova Checkout", version: 2 },
    ],
  },
  {
    id: "nova-internal",
    name: "Nova Internal Tools",
    description: "Dense, efficient screens for Nova's support and operations teams.",
    owner: "dana",
    source: "imported",
    current: 1,
    versions: [
      {
        version: 1,
        state: "published",
        published_at: ago(120),
        published_by: "dana",
        changelog: ["Imported from the ops team's existing MUI theme."],
        brand: { primary: "#334155", neutral: "zinc", font_heading: "system", font_body: "system", radius: "square", density: "compact", logo_text: "Ops" },
        voice: { tone: ["Precise", "Brief"], use: [{ say: "merchant", avoid: "client, account" }] },
        libraries: [
          { kind: "primary", library: "mui", status: "implemented", reason: "The ops console was already built with MUI." },
          { kind: "tables", library: "aggrid", status: "implemented", reason: "Support needs filtering and column pinning over 100k rows (Community edition)." },
          { kind: "charts", library: "none", status: "guidance", reason: "Not needed." },
          { kind: "editor", library: "none", status: "guidance", reason: "Not needed." },
          { kind: "diagrams", library: "none", status: "guidance", reason: "Not needed." },
        ],
        components: [
          { id: "grid", name: "Data grid", from: "aggrid", status: "implemented" },
          { id: "button", name: "Button", from: "mui", status: "implemented" },
        ],
        rules: rules(["Show IDs in full and make them copyable.", "Dense tables by default; 36px rows."]),
      },
    ],
    decisions: [],
    used_by: [{ product: "ops-console", name: "Ops Console", version: 1 }],
  },
  {
    id: "bloomwell",
    name: "Bloomwell",
    description: "A private wellness companion for women: daily routine, meals, movement, cycle, mood and reminders, with a gentle assistant.",
    owner: "dana",
    source: "agent",
    current: 1,
    versions: [bloomwellV1],
    decisions: [],
    used_by: [{ product: "bloomwell-app", name: "Bloomwell app", version: 1 }],
    brief: bloomwellBrief,
    product_brief: BLOOM_PB,
  },
];

const cloudDecision: DecisionRecord = {
  id: "d-cloud",
  question: "Where should Nova's services run?",
  status: "decided",
  chosen: "eks",
  decided_by: "tom",
  model: "nemotron-super-120b",
  recommended: "eks",
  why: "Your top goal is staying cloud-agnostic, then cost. Managed Kubernetes keeps everything portable (standard Kubernetes and Helm) without needing a platform team you don't have.",
  assumptions: ["Steady traffic growth (8% a month), not spiky.", "Postgres stays plain Postgres, not Aurora-only features, to keep the exit cheap."],
  options: [
    {
      id: "eks",
      title: "AWS EKS (managed Kubernetes)",
      summary: "Kubernetes managed by AWS in Frankfurt; services deployed with Helm.",
      fits: [
        { goal: "portable", label: "Stay cloud-agnostic", fit: "good", reason: "Standard Kubernetes and Helm move to Azure AKS or Google GKE with small changes. Load balancers and IAM are the AWS-specific parts." },
        { goal: "cost", label: "Cut run cost", fit: "medium", reason: "A cluster fee plus nodes; cheaper than an ops team, dearer than serverless at low traffic." },
        { goal: "speed", label: "Ship fast, small team", fit: "good", reason: "AWS runs the control plane; one SRE can manage it." },
        { goal: "R-EU", label: "EU data residency", fit: "good", reason: "eu-central-1 (Frankfurt)." },
      ],
      problems: ["Still some AWS ties (IAM, load balancers).", "Kubernetes has a learning curve for product engineers."],
      lock_in: "Low to medium: the manifests are portable; IAM and networking need rework.",
      effort: "Medium",
      cost: "About €2,000–3,500 a month at current scale (estimate)",
      team_fit: "Good: the team already uses Helm locally.",
    },
    {
      id: "serverless",
      title: "AWS serverless (Lambda, DynamoDB, API Gateway)",
      summary: "No servers to manage; pay per request.",
      fits: [
        { goal: "portable", label: "Stay cloud-agnostic", fit: "poor", reason: "Moving away means rewriting most of the backend: Lambda handlers and DynamoDB designs are AWS-specific." },
        { goal: "cost", label: "Cut run cost", fit: "good", reason: "Cheapest at low or spiky traffic; gets expensive at a steady 2 million payments a day." },
        { goal: "speed", label: "Ship fast, small team", fit: "good", reason: "Nothing to operate." },
        { goal: "R-EU", label: "EU data residency", fit: "good", reason: "Available in Frankfurt." },
      ],
      problems: ["Cold starts on payment paths.", "Vendor-specific patterns throughout the code."],
      lock_in: "High",
      effort: "Medium (rewrite of existing services)",
      cost: "Low now, rising steeply with steady volume (estimate)",
      team_fit: "Medium: new patterns for the team.",
      changes_if: "Cost became the top goal and portability stopped mattering.",
    },
    {
      id: "vms",
      title: "Kubernetes or OpenShift on your own VMs",
      summary: "Run the whole platform yourselves, on any cloud or on-premises.",
      fits: [
        { goal: "portable", label: "Stay cloud-agnostic", fit: "good", reason: "Runs anywhere, including on-premises." },
        { goal: "cost", label: "Cut run cost", fit: "poor", reason: "Looks cheap but needs a platform team for upgrades, patching and on-call; OpenShift adds licence costs." },
        { goal: "speed", label: "Ship fast, small team", fit: "poor", reason: "One SRE can't run it safely next to product work." },
        { goal: "R-EU", label: "EU data residency", fit: "good", reason: "Wherever you put the VMs." },
      ],
      problems: ["You own uptime: 99.9% needs serious operations work.", "Security patching is on you."],
      lock_in: "Lowest",
      effort: "High",
      cost: "VMs plus 2–3 platform engineers (estimate)",
      team_fit: "Poor today: no platform team.",
      changes_if: "You had a platform team already, or a customer required on-premises.",
    },
  ],
  others: [
    { id: "gke", title: "Google GKE", reason: "Equally portable, but Nova has no Google Cloud footprint or credits." },
    { id: "aks", title: "Azure AKS", reason: "Equally portable; no existing Azure contracts." },
    { id: "paas", title: "PaaS (Render, Fly.io)", reason: "Fast to start, but PCI DSS and EU-only hosting options are limited." },
  ],
};
export const techProfiles = (): TechProfile[] => [
  {
    id: "nova-cloud",
    name: "Nova Cloud Standard",
    description: "How Nova's services are built and run.",
    owner: "tom",
    current: 1,
    versions: [
      {
        version: 1,
        state: "published",
        published_at: ago(60),
        changelog: ["First version, from the stack of Nova's 7 existing services and the cloud decision."],
        choices: [
          { area: "Cloud", choice: "AWS EKS in eu-central-1 (Frankfurt)", status: "implemented", reason: "Portable Kubernetes without a platform team; EU residency." },
          { area: "Backend", choice: "Python 3.12 with FastAPI", status: "implemented", reason: "What the team knows; all 7 services use it." },
          { area: "Frontend", choice: "React with TypeScript and Vite", status: "implemented", reason: "Matches the team and the Nova Merchant design system." },
          { area: "Data", choice: "PostgreSQL 16 (RDS, no Aurora-only features)", status: "implemented", reason: "Plain Postgres keeps the exit cheap." },
          { area: "CI/CD", choice: "GitHub Actions and Helm", status: "implemented", reason: "Already in every repo; portable." },
          { area: "Observability", choice: "OpenTelemetry with Grafana", status: "guidance", reason: "Vendor-neutral; 3 of 7 services instrumented so far." },
          { area: "Security", choice: "Semgrep, gitleaks and Trivy in CI", status: "guidance", reason: "Free scanners that cover code, secrets and images." },
        ],
      },
    ],
    decisions: [cloudDecision],
    used_by: [
      { product: "merchant-dashboard", name: "Merchant Dashboard", version: 1 },
      { product: "checkout", name: "Nova Checkout", version: 1 },
    ],
  },
];

const loyaltyDecision: DecisionRecord = {
  id: "d-loyalty-ds",
  question: "Which design system should Nova Loyalty use?",
  status: "proposed",
  model: "gpt-oss-120b",
  recommended: "merchant",
  why: "Loyalty's settings live inside the merchant dashboard, so the same look keeps it familiar. Shopper-facing screens can add a few components later.",
  assumptions: ["The shopper-facing stamp card is a small part of the product (2 of 9 screens in the brief)."],
  options: [
    { id: "merchant", title: "Use Nova Merchant v2", summary: "The same design system as the dashboard.", fits: [{ goal: "trust", label: "Merchants trust us", fit: "good", reason: "Feels like part of Nova, which merchants already use daily." }, { goal: "speed", label: "Ship fast", fit: "good", reason: "Everything exists; no new library to learn." }, { goal: "R5", label: "R5: shopper-facing stamp card", fit: "medium", reason: "Merchant-style components are a bit businesslike for shoppers." }], problems: ["Shopper screens may need 2–3 extra components."], lock_in: "None", effort: "Low", cost: "€0 (estimate)", team_fit: "Strong" },
    { id: "new", title: "A new consumer design system", summary: "A separate, more playful system for shoppers.", fits: [{ goal: "trust", label: "Merchants trust us", fit: "medium", reason: "Merchant settings would look different from the rest of Nova." }, { goal: "speed", label: "Ship fast", fit: "poor", reason: "A whole new system to design and maintain." }, { goal: "R5", label: "R5: shopper-facing stamp card", fit: "good", reason: "Designed for shoppers." }], problems: ["Two systems to keep in step."], lock_in: "None", effort: "High", cost: "Several weeks of design-lead time (estimate)", team_fit: "Poor: part-time design lead", changes_if: "Shopper screens became most of the product." },
    { id: "none", title: "No shared design system", summary: "Agents choose per feature.", fits: [{ goal: "trust", label: "Merchants trust us", fit: "poor", reason: "Inconsistent screens across features." }, { goal: "speed", label: "Ship fast", fit: "medium", reason: "Fast at first, slower as screens diverge." }, { goal: "R5", label: "R5: shopper-facing stamp card", fit: "medium", reason: "Whatever each feature picks." }], problems: ["Every feature reinvents components."], lock_in: "None", effort: "Low now, high later", cost: "€0 (estimate)", team_fit: "—" },
  ],
  others: [{ id: "internal", title: "Nova Internal Tools", reason: "Dense and plain by design; wrong for merchants and shoppers." }],
};
export const products = (): Product[] => [
  { id: "merchant-dashboard", name: "Merchant Dashboard", description: "Where merchants see payments, payouts and settings.", kind: "existing", repos: ["nova-merchant-web", "nova-payments-service"], design_system: { id: "nova-merchant", version: 1 }, tech_profile: { id: "nova-cloud", version: 1 }, stack: { source: "profile", items: ["React + TypeScript", "Python + FastAPI", "PostgreSQL", "AWS EKS"], note: "From Nova Cloud Standard v1." }, decisions: [], runs: 6, addons: [], adjustments: [], requests: [], markets: ["UK", "Netherlands", "Germany"], personas: [{ name: "Sam", segment: "Independent shops", summary: "Owns a small shop; does admin at night and wants payments to just work." }, { name: "Ali", segment: "Cafes", summary: "Runs a busy cafe; checks payouts on the phone between orders." }], nfrs: { response_ms_p95: 800, concurrent_users: 2000, peak_requests_per_second: 150, users_at_launch: 40000, users_in_a_year: 60000, data_sensitivity: "financial", uptime_percent: 99.9, hosting_regions: ["EU (Frankfurt)"], monthly_cost_limit_usd: 1500 } },
  { id: "checkout", name: "Nova Checkout", description: "The hosted payment page shoppers pay on.", kind: "existing", repos: ["nova-checkout-web", "nova-payments-service"], design_system: { id: "nova-merchant", version: 2 }, tech_profile: { id: "nova-cloud", version: 1 }, stack: { source: "profile", items: ["React + TypeScript", "Python + FastAPI", "PostgreSQL", "AWS EKS"], note: "From Nova Cloud Standard v1." }, decisions: [], runs: 3, addons: [], adjustments: [], requests: [], nfrs: { response_ms_p95: 400, concurrent_users: 8000, peak_requests_per_second: 900, data_sensitivity: "financial", uptime_percent: 99.95, hosting_regions: ["EU (Frankfurt)", "UK (London)"] } },
  { id: "ops-console", name: "Ops Console", description: "Internal tool for support and operations.", kind: "existing", repos: ["nova-ops-console"], design_system: { id: "nova-internal", version: 1 }, tech_profile: null, stack: { source: "repos", items: ["React + TypeScript", "MUI", "Python + FastAPI"], note: "Read from nova-ops-console: package.json and pyproject.toml." }, decisions: [], runs: 1, addons: [], adjustments: [], requests: [], nfrs: { response_ms_p95: 1000, concurrent_users: 60, data_sensitivity: "personal", uptime_percent: 99.5, hosting_regions: ["EU (Frankfurt)"], monthly_cost_limit_usd: 300 } },
  { id: "bloomwell-app", name: "Bloomwell app", description: "A private wellness companion for women on their phone: a daily routine, meals, movement, cycle, mood and reminders, with Bloom, a gentle assistant.", kind: "new", repos: [], design_system: { id: "bloomwell", version: 1 }, tech_profile: null, stack: { source: "none", items: [], note: "No code yet. The Architect proposes a stack at the Design stage." }, decisions: [], runs: 1, addons: [], adjustments: [], requests: [], nfrs: { response_ms_p95: 600, data_sensitivity: "health", hosting_regions: ["India (Mumbai)"] } },
  { id: "loyalty", name: "Nova Loyalty", description: "Stamp cards and rewards merchants offer their regular customers.", kind: "new", repos: [], design_system: null, tech_profile: null, stack: { source: "company", items: ["React + TypeScript", "Python + FastAPI", "PostgreSQL", "AWS EKS"], note: "No code yet. Inferred from how Nova's 7 other services are built; the Architect will propose options at the Design stage." }, decisions: [loyaltyDecision], runs: 0, addons: [], adjustments: [], requests: [] },
];

const on = (except: DomainArea[] = []) =>
  Object.fromEntries((["tables", "forms", "statuses", "charts", "components", "rules"] as DomainArea[]).map((a) => [a, !except.includes(a)])) as Record<DomainArea, boolean>;

/** Demo design systems with their domains: Nova Merchant added Payments in v2; Internal Tools uses parts of B2B SaaS. */
export const designSystems = (): DesignSystem[] =>
  baseDesignSystems().map((d) => ({
    ...d,
    versions: d.versions.map((v) => ({
      ...v,
      // Internal Tools is dense: compact tables with every border, square buttons, flat cards.
      styles:
        d.id === "bloomwell"
          ? { button: { shape: "pill" }, badge: { shape: "pill" }, card: { edge: "shadow" } }
          : d.id === "nova-internal"
          ? { button: { shape: "square", size: "compact" }, table: { density: "compact", stripes: "on", borders: "all", header: "shaded" }, card: { edge: "border", padding: "compact" }, input: { size: "compact", label: "beside" } }
          : v.version >= 2
            ? { badge: { shape: "pill" }, button: { shape: "pill" }, tabs: { style: "underline" } }
            : {},
      domains:
        d.id === "bloomwell"
          ? []
          : d.id === "nova-merchant"
          ? v.version >= 2
            ? [{ pack: "payments", areas: on(["charts"]), status: "guidance" as const, reason: "Nova is a payments company. Charts are off until the charts library is chosen." }]
            : []
          : [{ pack: "saas", areas: on(["forms", "charts"]), status: "guidance" as const, reason: "Internal tools manage merchant accounts and plans; the team uses its own forms." }],
    })),
  }));
