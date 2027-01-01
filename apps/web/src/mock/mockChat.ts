// The chat agent, simulated for the demo: replies that show each case (an answer, a change here, a plan across
// stages, a design-system choice, a new run), worked out from the words, the way the real agent and its code checks
// decide. Nothing here ships in the production bundle.
import type { ChatReply } from "../api/client";
import { STAGES, stageNameIn } from "../stages";

export interface MockChatInput {
  message: string;
  mode: "auto" | "ask" | "plan";
  page: "stage" | "product" | "design_system" | "new_run" | "general";
  stage?: number;
  story?: string; // on a story's stages (6 to 14)
  storyState?: "not_started" | "building" | "merged";
  flow?: string;
  pointed: string[];
  have: number[]; // run stages with output
  screens: string[];
  styles: Record<string, Record<string, string>>; // the look's component styles
  brand: Record<string, string>;
  dsName: string;
  hasLook: boolean; // a run without a product has no design system to deviate from
  productName?: string;
  runs?: { id: string; title: string; status: string; stage: number }[]; // on the general chat
}

let flowNow: string | undefined;
const MARKETS = ["India", "UK", "US", "North America", "Europe", "Germany", "Brazil", "Japan", "Australia", "Canada", "France", "Spain"];
const COLOURS: Record<string, string> = { purple: "#7c3aed", red: "#dc2626", green: "#16a34a", blue: "#2563eb", orange: "#ea580c", black: "#111827", pink: "#db2777", teal: "#0f766e" };

const has = (t: string, ...words: string[]) => words.some((w) => new RegExp(`\\b${w}`, "i").test(t));
const isQuestion = (t: string) => /\?\s*$/.test(t) || /^(why|what|how|which|who|when|where|is|are|can|does|do|should|could|would|explain)\b/i.test(t.trim());

function change(stage: number, summary: string, request: string, parts: string[] = [], story = ""): ChatReply["changes"][number] {
  return { stage, story, name: stageNameIn(flowNow, stage) + (story ? ` · ${story}` : ""), parts, summary, request };
}

const TECH = ["nats", "kafka", "postgres", "mysql", "redis", "queue", "streaming", "pub/sub", "pubsub", "database", "architecture", "microservice", "graphql", "grpc", "serverless"];

/** On the Tech plan and a story's stages: the architecture, milestones and code. */
function buildReply(i: MockChatInput, base: ChatReply, here: number): ChatReply {
  const t = i.message;
  const story = i.story ?? "";
  if (has(t, ...TECH)) {
    return { ...base, kind: "change", answer: "This changes how it's built, so it starts at the architecture; the tech plan's stories are then redone to match. A story being built waits, then gets the new plan; merged stories keep their code.", changes: [change(3, t.slice(0, 120), t, ["shape", "contracts"])] };
  }
  if (here === 4 || here === 3) {
    if (isQuestion(t)) return { ...base, answer: here === 4 ? "The tech plan splits the spec into milestones, each a few stories built in order, one pull request per story. Say what to change: the stack, a part, or the milestones." : "The architecture is the simplest shape that meets the spec's numbers. Say what to change and the tech plan follows." };
    return { ...base, kind: "change", answer: "Here's the change to the tech plan. The stories are redone to match.", changes: [change(here, t.slice(0, 120), t)] };
  }
  if (!story) return { ...base, answer: "Pick a story on the board to talk about its code." };
  if (isQuestion(t)) {
    if (here >= 12) return { ...base, answer: `${story}'s pull request is on GitHub with what was done and how it was tested. Say what to fix and I'll send it back to its code; a merged story gets a fix run of its own.` };
    return { ...base, answer: `${story}'s code is written in its own box from the tech plan, then tested and checked. You can open the pull request to read it, or say what to change here.` };
  }
  const answer =
    i.storyState === "merged"
      ? `${story} is already merged, so its pull request stays as it is: this becomes a fix run of its own, starting at the code.`
      : `This goes back to ${story}'s code; its tests and checks run again and the same pull request is updated.`;
  return { ...base, kind: "change", answer, changes: [change(8, t.slice(0, 120), t, [], story)] };
}

export function mockReply(i: MockChatInput): ChatReply {
  const t = i.message;
  const markets = MARKETS.filter((m) => new RegExp(`\\b${m}\\b`, "i").test(t));
  const base: ChatReply = { kind: "answer", answer: "", changes: [], plan: false, goto: null, design: null, new_run: null, why: "" };

  if (i.page === "new_run") {
    const kind = markets.length || has(t, "segment", "persona", "audience", "region", "market") ? "initiative" : has(t, "new product", "new app", "platform for") ? "product" : "feature";
    if (isQuestion(t)) return { ...base, answer: "A feature goes straight to the PRD; an initiative or a new product starts with market research. Describe what you want and I'll fill in the form." };
    const title = t.split(/[.!\n]/)[0].slice(0, 60);
    return { ...base, kind: "new_run", answer: `This reads as ${kind === "initiative" ? "an initiative: it reaches new markets or people, so it starts with market research" : kind === "product" ? "a new product: it starts with market research" : "a feature: it goes straight to the PRD"}. I've filled in the form; check it and start.`, new_run: { kind, start: kind === "feature" ? "brief" : "idea", title, idea: t, markets } };
  }

  if (i.page === "product") {
    if (isQuestion(t)) return { ...base, answer: `${i.productName ?? "This product"} has the runs listed on this page. Ask about one, or say what you'd like to build or change.` };
    const feature = /\b(?:change|update|improve|fix)\s+(?:the\s+)?([\w\s]{3,40}?)(?:\s+(?:so|to|by|with)\b|$)/i.exec(t)?.[1]?.trim();
    if (feature) return { ...base, kind: "new_run", answer: `"${feature}" is already built, so a change needs its own run, starting from its PRD.`, new_run: { kind: "change", start: "brief", feature, title: `Change ${feature}`, idea: t, markets } };
    return { ...base, kind: "new_run", answer: "That's new work for this product, so it's best as its own run: its own requirements, checks and release.", new_run: { kind: markets.length ? "initiative" : "feature", start: markets.length ? "idea" : "brief", title: t.slice(0, 60), idea: t, markets } };
  }

  if (i.page === "general") {
    const runs = i.runs ?? [];
    if (has(t, "waiting", "approve", "inbox", "needs me", "my turn", "blocked")) {
      const w = runs.filter((r) => r.status === "awaiting_approval" || r.status === "needs_input");
      return { ...base, answer: w.length ? `${w.length} run${w.length > 1 ? "s are" : " is"} waiting for a person: ${w.slice(0, 4).map((r) => `${r.title} (${STAGES[r.stage]?.name ?? `stage ${r.stage}`})`).join(", ")}. Open the bell at the top, or Home, to see what each needs.` : "Nothing is waiting for a person right now." };
    }
    if (has(t, "running", "in progress", "how many runs", "status")) {
      const going = runs.filter((r) => r.status === "running");
      return { ...base, answer: `${runs.length} runs in all; ${going.length} running now${going.length ? `: ${going.slice(0, 4).map((r) => r.title).join(", ")}` : ""}. The Runs page lists them.` };
    }
    if (isQuestion(t)) return { ...base, answer: "I can tell you what's waiting, what's running, and how products, design systems and runs fit together. Changes are made where the thing lives: in a run, on a product or in a design system. Describe something new and I'll open New Run with it filled in." };
    const kind = markets.length || has(t, "market", "segment", "audience") ? "initiative" : has(t, "new product", "new app") ? "product" : "feature";
    return { ...base, kind: "new_run", answer: "That's new work, so it gets its own run. I've filled in New Run for you to check.", new_run: { kind, start: kind === "feature" ? "brief" : "idea", title: t.split(/[.!\n]/)[0].slice(0, 60), idea: t, markets } };
  }

  if (i.page === "design_system") {
    if (isQuestion(t) && has(t, "button", "table", "card", "rounded", "pill", "colour", "color", "font", "break", "affect"))
      return { ...base, answer: `A change in ${i.dsName} reaches every product that uses it, but only after you publish a new version and each product's owner upgrades. Components follow the brand's colours and corners, so changing those moves every component together; changing one component's options changes only that one.` };
    return { ...base, answer: isQuestion(t) ? `${i.dsName} sets the brand, the words and how each component looks. Open a component to change it; the change is previewed before you keep it.` : "Pick a component on the left and say what to change: I'll show the new settings next to the old ones before anything is saved." };
  }

  // A run stage.
  const here = i.stage ?? 1;
  flowNow = i.flow;
  if (here >= 3 || (i.flow === "lean" && has(t, ...TECH))) {
    const r = buildReply(i, base, here);
    if (i.mode === "ask" && r.changes.length) return { ...base, answer: `${r.answer} This would change: ${r.changes.map((c) => c.summary).join("; ")}. Switch to Auto to make it.` };
    if (r.changes.length) {
      r.plan = i.mode === "plan";
      r.goto = r.changes[0].stage !== here ? r.changes[0].stage : null;
    }
    return r;
  }
  if (isQuestion(t)) return { ...base, answer: answerFor(here, t) };

  let reply: ChatReply;
  if (markets.length || has(t, "segment", "persona", "over-60", "older", "sports", "students", "audience")) {
    const who = markets.length ? `the ${markets.join(" and ")} market${markets.length > 1 ? "s" : ""}` : "a new group of people";
    if (has(t, "new market", "launch in", "expand") && markets.length) {
      reply = { ...base, kind: "new_run", answer: `Reaching ${who} needs market research of its own (payments, rules, local rivals), so it's better as an initiative. You can still change this run instead.`, new_run: { kind: "initiative", start: "idea", title: `Expand to ${markets.join(", ")}`, idea: t, markets }, changes: i.have.includes(0) ? [change(0, `Add ${who}`, t, ["segments", "personas"])] : [] };
    } else if (i.have.includes(0)) {
      reply = { ...base, kind: "change", answer: `This adds ${who}, so it starts at the MRD (segments and personas); the PRD and Design then update to match.`, changes: [change(0, `Add ${who} to the segments and personas`, t, ["segments", "personas"]), ...(i.have.includes(1) ? [change(1, `Add ${who} to Users and roles`, t, ["users"])] : [])] };
    } else {
      reply = { ...base, kind: "change", answer: `This adds ${who}; the PRD's users change first, then Design.`, changes: [change(1, `Add ${who} to Users and roles`, t, ["users"]), ...(i.have.includes(2) ? [change(2, "Update the screens for them", t)] : [])] };
    }
  } else if (has(t, "new feature", "loyalty", "referral", "subscription")) {
    reply = { ...base, kind: "new_run", answer: "That's a new feature: it's better as its own run, with its own requirements, checks and release. You can still change this run instead.", new_run: { kind: "feature", start: "brief", title: t.slice(0, 60), idea: t, markets: [] }, changes: [change(here, t.slice(0, 120), t)] };
  } else if (here === 2) {
    reply = designReply(i, base);
  } else if (here === 1) {
    const ids = t.match(/\b(N?FR-?\d+)\b/gi)?.map((x) => x.toUpperCase()) ?? [];
    const parts = ids.length ? ids : i.pointed.length ? i.pointed : has(t, "goal") ? ["goals"] : has(t, "requirement", "sms", "export", "field") ? ["requirements"] : [];
    const design = i.have.includes(2) && has(t, "requirement", "sms", "export", "field", "add");
    reply = { ...base, kind: "change", answer: design ? "This changes a requirement, so the PRD changes first; Design then redoes the affected screens." : "Here's the change. Only what you named is rewritten; the rest is kept.", changes: [change(1, t.slice(0, 120), t, parts), ...(design ? [change(2, "Update the screens that show it", t)] : [])] };
  } else {
    const parts = i.pointed.length ? i.pointed : has(t, "competitor") ? ["competitors"] : has(t, "risk") ? ["risks"] : has(t, "market size", "tam") ? ["market_size"] : [];
    reply = { ...base, kind: "change", answer: "Here's the change to the MRD. Only what you named is rewritten, from the same sources.", changes: [change(0, t.slice(0, 120), t, parts), ...(i.have.includes(1) ? [change(1, "Update the PRD to match", "An earlier stage changed: update to match.")] : [])] };
  }
  reply.changes = reply.changes.filter((c) => i.have.includes(c.stage)).sort((a, b) => a.stage - b.stage);
  if (reply.kind === "change" && !reply.changes.length) return { ...base, answer: "There's nothing to change yet: the stage hasn't produced anything." };
  if (i.mode === "ask") {
    const would = reply.changes.map((c) => c.summary).join("; ");
    return { ...base, answer: `${reply.answer} ${would ? `This would change: ${would}. Switch to Auto to make it.` : ""}`.trim() };
  }
  if (reply.changes.length) {
    reply.plan = reply.changes.length > 1 || i.mode === "plan";
    reply.goto = reply.changes[0].stage !== here ? reply.changes[0].stage : null;
  }
  return reply;
}

function designReply(i: MockChatInput, base: ChatReply): ChatReply {
  const r = lookReply(i, base);
  if (!i.hasLook && r.design && r.design.route !== "none") {
    return { ...r, answer: "Here's the design change. This run has no product, so there's no design system to follow or deviate from.", design: { ...r.design, route: "none", touches: "none" } };
  }
  return r;
}

function lookReply(i: MockChatInput, base: ChatReply): ChatReply {
  const t = i.message;
  const everywhere = has(t, "every", "all ", "all$", "everywhere", "whole");
  const colour = Object.keys(COLOURS).find((c) => has(t, c));
  if (colour || has(t, "brand", "font", "colour", "color")) {
    const brand = colour ? { primary: COLOURS[colour] } : { font_heading: "serif" };
    return { ...base, kind: "change", answer: `That changes the brand of ${i.dsName}, which every screen uses.`, changes: [change(2, colour ? `Use ${colour} as the main colour` : "Change the heading font", t)], design: { route: "design_system", touches: "brand", what: colour ? `${colour} main colour` : "a different heading font", components: [], everywhere: true, styles: {}, brand } };
  }
  const comp = has(t, "button") ? "button" : has(t, "table") ? "table" : has(t, "card") ? "card" : null;
  if (comp) {
    const opts: Record<string, Record<string, string>> = { button: { shape: has(t, "square") ? "square" : "pill" }, table: { density: has(t, "roomy", "spacious") ? "comfortable" : "compact" }, card: { elevation: "flat" } };
    const styles = { [comp]: opts[comp] };
    const same = Object.entries(styles[comp]).every(([k, v]) => i.styles[comp]?.[k] === v);
    if (same) return { ...base, kind: "change", answer: `${i.dsName} already does that; I'll just redo the screens.`, changes: [change(2, t.slice(0, 120), t, i.pointed)], design: { route: "none", touches: "none", what: "", components: [], everywhere: false, styles: {}, brand: {} } };
    const what = `${Object.values(styles[comp]).join(" ")} ${comp}s`;
    return { ...base, kind: "change", answer: everywhere ? `Changing ${comp}s on every screen changes the look itself.` : `Here's the change, ${i.pointed.length ? `on ${i.pointed.join(", ")}` : "on these screens"}.`, changes: [change(2, `${what}${everywhere ? " on every screen" : ""}`, t, i.pointed)], design: { route: everywhere ? "design_system" : "deviation", touches: "component", what, components: [comp], everywhere, styles, brand: {} } };
  }
  if (i.have.includes(1) && has(t, "column", "field", "show the", "add a", "remove the", "sms", "export")) {
    return { ...base, kind: "change", answer: "The PRD lists what each screen shows, so this starts at the PRD (Information involved); Design then redoes the screens that show it.", changes: [change(1, `Update Information involved: ${t.slice(0, 80)}`, t, ["information"]), change(2, "Redo the screens that show it", t, i.pointed)], design: { route: "none", touches: "none", what: "", components: [], everywhere: false, styles: {}, brand: {} } };
  }
  return { ...base, kind: "change", answer: "Here's the design change. It doesn't touch the design system.", changes: [change(2, t.slice(0, 120), t, i.pointed)], design: { route: "none", touches: "none", what: "", components: [], everywhere: false, styles: {}, brand: {} } };
}

function answerFor(stage: number, t: string): string {
  if (stage === 0) return "The MRD is written from the web sources listed under each section. Point at a section with @ to ask about it, or say what to change.";
  if (stage === 1) return /fr-?\d+/i.test(t) ? "That requirement comes from the persona's main pain in the MRD; its acceptance criteria are what QA checks later." : "The PRD says what to build and why, from the MRD. Requirements are numbered FR-01 and up; P1 ones must ship first.";
  return "The prototype follows the PRD's requirements and the product's design system. Each screen lists what it covers; ask about one with @.";
}
