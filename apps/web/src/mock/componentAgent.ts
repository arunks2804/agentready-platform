// Demo stand-ins for the Design System agent's component work: drafting a spec for a new component, and checking a
// design system against its products for missing components. Rule-based, so they work offline; the real agent reasons.
import type { ComponentGap, ComponentSpec, DSComponent, GapCheck, MapProvider, Product, SpecRequest } from "../api/standards";
import { BY_ID, COMPONENTS, isOptional } from "../prototype/componentCatalog";

const FAMILY_PARTS: Record<string, { parts: string[]; data: string[]; interactions: string[]; similar?: string }> = {
  maps: { parts: ["Base map from the design system's map source", "The layer this component draws", "Legend that says what the colours mean", "Zoom and reset buttons"], data: ["Positions as longitude and latitude (or metres on a floor plan)", "A time for each point when it moves"], interactions: ["Drag to move, buttons or Ctrl and scroll to zoom", "Click an item for its details", "Switch the layer off in the legend"], similar: "map" },
  charts: { parts: ["Title with the unit", "Axis with a few round numbers", "The marks (lines, bars or cells)", "Legend when there is more than one series"], data: ["Values with their unit", "Labels for the time or category axis"], interactions: ["Hover or tap for exact values", "A table view with the same numbers"], similar: "line_chart" },
  live: { parts: ["Live status: how fresh the data is", "The newest items first", "State as a word and a colour"], data: ["Items with a time and a state", "When the data last updated"], interactions: ["New items appear without moving what the person is reading", "Pause the live updates"], similar: "live_feed" },
  media: { parts: ["The picture or video, in a fixed shape", "Title and details", "Play or open controls"], data: ["A source per picture or video", "Alt text that says what it shows"], interactions: ["Open full size", "Step through pictures with the keyboard"], similar: "media_card" },
  core: { parts: ["Label", "The control or content", "Help text or an error"], data: ["The value it shows or edits"], interactions: ["Keyboard and pointer", "A clear focus ring"] },
};

export function localSpec(r: SpecRequest): ComponentSpec & { model: string } {
  const f = FAMILY_PARTS[r.family] ?? FAMILY_PARTS.core;
  const t = r.about.toLowerCase();
  const extra = {
    parts: [
      ...(/replay|timeline|history|playback/.test(t) ? ["Replay timeline: play, pause, speed and a scrubber"] : []),
      ...(/speed|colou?r/.test(t) ? ["Colour scale for the measure (light is low, dark is high)"] : []),
      ...(/stop|event|alert/.test(t) ? ["Marks for stops or events, with their time"] : []),
    ],
    states: [...(/live|real.?time/.test(t) ? ["Live, and connection lost (shows when it last updated)"] : [])],
  };
  return {
    purpose: `${r.name}: ${r.about.replace(/\s+/g, " ").trim()}`,
    parts: [...f.parts, ...extra.parts],
    states: ["Loading, with the layout kept so nothing jumps", "Empty: says why and what to do", "Error: says what failed and offers to try again", ...extra.states, "Many items: groups or simplifies so it stays readable"],
    data: f.data,
    interactions: f.interactions,
    accessibility: ["Meaning never by colour alone: a word, an icon or a pattern too", "Works with a keyboard; focus is visible", "A text or table version of what it shows", "Text and lines meet WCAG 2.2 AA contrast"],
    mobile: ["Full width, with controls big enough to tap (44 px)", "Details open in a bottom sheet instead of a side panel"],
    options: [{ name: "Density", values: ["Compact", "Normal"] }, { name: "Colour", values: ["Brand", "Status colours"] }],
    similar: f.similar,
    notes: "Drafted in demo mode from your description and the family; with the backend connected, the agent reads your products and design system.",
    model: "Demo agent (simulated)",
  };
}

// Words in a product's name or description, and the catalog components they point to.
const NEEDS: [RegExp, string[], string][] = [
  [/\b(map|maps|site|sites|fleet|vehicle|utv|truck|route|delivery|gps|location|track)/, ["map", "marker", "route", "geofence", "maplegend"], "it works with places and things that move"],
  [/\b(trajector|replay|history|playback)/, ["route", "replay"], "people need to replay where things went"],
  [/\b(emission|methane|sensor|air|pollut|density|heat|hotspot)/, ["heatmap", "gauge", "line_chart"], "it shows readings across an area or over time"],
  [/\b(floor|building|indoor|occupan|people|footfall|visitor|wayfind)/, ["floorplan", "movement", "pathway", "heatmap"], "it shows people or spaces inside buildings"],
  [/\b(live|real.?time|monitor|operations|ops|control room|dispatch)/, ["live_status", "live_feed", "alert_stream", "device_card"], "people watch it as it happens"],
  [/\b(camera|cctv|inspection)/, ["camera", "snapshots"], "it shows camera feeds or inspection pictures"],
  [/\b(fitness|gym|class|classes|workout|yoga|trainer|studio)/, ["media_card", "hero", "day_picker", "slot_picker", "qr_code", "video_player", "streak", "progress_ring"], "classes and trainers are chosen by photo and time, and people check in and track progress"],
  [/\b(food|restaurant|meal|menu|grocer|delivery app|order)/, ["media_card", "rating", "chips", "sticky_tabs", "bottom_sheet", "quantity", "checkout_summary", "live_tracker"], "people pick by photo and rating, customise items and follow the order"],
  [/\b(travel|stay|hotel|booking|rental|property|home)/, ["gallery", "date_range", "quantity", "filter_panel", "media_card", "key_value", "review"], "people compare places by photos, dates and reviews"],
  [/\b(shop|store|retail|product|cart|ecommerce|e-commerce)/, ["product_tile", "filter_panel", "sort", "swatches", "gallery", "review", "checkout_summary"], "people browse, filter and buy products"],
  [/\b(social|community|feed|post|follow|creator)/, ["feed_post", "stories", "comment_thread", "composer", "profile_header", "follow_button", "reactions"], "people post, react and follow each other"],
  [/\b(chat|messag|inbox|support)/, ["messages", "chat_row", "composer"], "people talk in conversations"],
  [/\b(learn|course|lesson|school|student|quiz)/, ["media_card", "video_player", "checklist", "streak", "progress_ring", "accordion"], "people follow lessons and track progress"],
  [/\b(music|podcast|audio|meditat|stream|video)/, ["audio_player", "video_player", "carousel", "hero"], "people play media and browse rows of it"],
  [/\b(assistant|ai|copilot|chatbot|agent)/, ["prompt_input", "ai_answer", "suggested_prompts", "ai_steps"], "people ask an assistant and check its answers"],
  [/\b(phone|mobile|ios|android)/, ["app_bar", "bottom_tabs", "bottom_sheet", "action_sheet", "list_row"], "it's a phone app"],
  [/\b(subscription|plan|pricing|trial|paywall)/, ["pricing_table", "usage_meter"], "people choose and pay for plans"],
  [/\b(dashboard|report|insight|analytics|trend|payout|revenue)/, ["line_chart", "bar_chart", "sparkline"], "it shows numbers over time"],
];

export function localGaps(list: DSComponent[], products: Product[]): GapCheck {
  const have = new Set(list.map((c) => c.id));
  const found = new Map<string, ComponentGap>();
  for (const p of products) {
    const text = `${p.name} ${p.description}`.toLowerCase();
    for (const [re, ids, why] of NEEDS) {
      if (!re.test(text)) continue;
      for (const id of ids) {
        if (have.has(id) || !BY_ID[id] || !isOptional(BY_ID[id])) continue;
        const g = found.get(id) ?? { component: id, products: [], why: `${p.name}: ${why}.`, when: p.kind === "new" ? "later" : "now" };
        if (!g.products.includes(p.id)) g.products.push(p.id);
        if (p.kind === "existing") g.when = "now";
        found.set(id, g);
      }
    }
  }
  const gaps = [...found.values()].sort((a, b) => (a.when === b.when ? 0 : a.when === "now" ? -1 : 1));
  const optional = COMPONENTS.filter(isOptional).length;
  return {
    summary: gaps.length
      ? `Read ${products.length} products. ${gaps.length} catalog components would help them; the ones needed now are first. Demo mode matches words in the product descriptions; the real agent reasons about each product.`
      : `Read ${products.length} products. None of them needs the ${optional} optional components yet (charts, maps, media, booking, social, AI and more). Demo mode matches words in the product descriptions.`,
    gaps,
    model: "Demo agent (simulated)",
  };
}

/** The providers the platform knows, as the demo shows them: none can fetch tiles without the platform. */
export const demoProviders = (keys: Set<string> = new Set()): MapProvider[] => {
  const k = (conn: string) => keys.has(conn);
  const demo = "Demo mode: no real tiles; the platform fetches them when it runs for real.";
  return [
    { id: "osm", name: "OpenStreetMap", kind: "streets", needs_key: false, ready: false, attribution: "© OpenStreetMap contributors", note: `${demo} Light use only, under the OpenStreetMap tile policy.` },
    { id: "maptiler-streets", name: "MapTiler Streets", kind: "streets", needs_key: true, ready: k("maptiler"), keychain: "agentready-maptiler", attribution: "© MapTiler © OpenStreetMap contributors" },
    { id: "maptiler-satellite", name: "MapTiler Satellite", kind: "satellite", needs_key: true, ready: k("maptiler"), keychain: "agentready-maptiler", attribution: "© MapTiler © OpenStreetMap contributors" },
    { id: "stadia-light", name: "Stadia Alidade Smooth", kind: "light", needs_key: true, ready: k("stadia"), keychain: "agentready-stadia", attribution: "© Stadia Maps © OpenMapTiles © OpenStreetMap contributors" },
    { id: "esri-imagery", name: "Esri World Imagery", kind: "satellite", needs_key: true, ready: k("esri"), keychain: "agentready-esri", attribution: "Esri, Maxar, Earthstar Geographics, and the GIS User Community", note: "Sharp satellite imagery: good for industrial sites." },
    { id: "thunderforest-atlas", name: "Thunderforest Atlas", kind: "streets", needs_key: true, ready: k("thunderforest"), keychain: "agentready-thunderforest", attribution: "© Thunderforest © OpenStreetMap contributors" },
    { id: "mapbox-streets", name: "Mapbox Streets", kind: "streets", needs_key: true, ready: k("mapbox"), keychain: "agentready-mapbox", attribution: "© Mapbox © OpenStreetMap contributors", note: "Check Mapbox's terms before using its tiles through the platform." },
  ];
};
