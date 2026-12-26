// Demo stand-in for the Design System agent's brief: what it understood, a designer's questions, then a suggestion per
// area. Matches words instead of calling a model, so it's predictable; the real agent reasons over the same inputs.
import { scopeOf } from "../standards/productBrief";
import type { BrandTokens, BriefArea, BriefSuggestion, BriefTurn, CompanyContext, DesignBrief, DomainPack, LibraryEntry, ProductBrief } from "../api/standards";

const WORDS: Record<string, string[]> = {
  payments: ["pay", "merchant", "checkout", "receipt", "invoice", "payout", "card", "bank", "money", "fintech"],
  retail: ["shop", "store", "cart", "order", "loyalty", "stamp", "catalog", "ecommerce", "e-commerce"],
  healthcare: ["health", "patient", "doctor", "clinic", "appointment", "medic", "care", "hospital", "therapy", "wellness", "wellbeing", "fitness", "yoga", "workout", "meal", "sleep", "mood", "period", "cycle", "habit", "meditat"],
  energy: ["energy", "meter", "tariff", "solar", "emission", "electric", "carbon", "grid"],
  logistics: ["parcel", "delivery", "shipping", "warehouse", "tracking"],
  fleet: ["utv", "vehicle", "fleet", "trajectory", "geofence", "driver", "mobility", "telematics"],
  buildings: ["floor", "building", "occupancy", "venue", "room", "desk", "people movement", "footfall"],
  environment: ["air quality", "pollution", "noise", "sensor", "emission", "weather", "water quality"],
  industrial: ["machine", "factory", "plant", "production", "oee", "alarm", "iot", "manufactur"],
  saas: ["admin", "seat", "subscription", "dashboard", "workspace", "b2b"],
};

export function packFor(text: string): string | null {
  const t = text.toLowerCase();
  let best: string | null = null;
  let hits = 0;
  for (const [pack, words] of Object.entries(WORDS)) {
    const n = words.filter((w) => t.includes(w)).length;
    if (n > hits) [best, hits] = [pack, n];
  }
  return best;
}

export const DESIGNER_QUESTIONS: DesignBrief["questions"] = [
  { id: "users", area: "users", text: "Who mostly uses it?", why: "Sets how much the screens explain and how dense they can be.", options: ["Customers or the public", "Professionals at work", "Our own staff", "A mix"] },
  { id: "devices", area: "devices", text: "Where do they use it?", why: "Phone first changes navigation, tables and tap sizes.", options: ["Mostly on a phone", "Mostly on a desktop", "Both equally"] },
  { id: "feel", area: "feel", text: "How should it feel?", why: "Picks the colours, corners and tone of voice.", options: ["Calm and reassuring", "Friendly and warm", "Serious and efficient", "Playful"] },
  { id: "brand", area: "feel", text: "Do you already have brand colours or a logo?", why: "If you do, they win over anything I suggest.", options: ["Yes, I'll paste them in the chat", "No, suggest some"] },
  { id: "access", area: "accessibility", text: "Anything special about who can use it?", why: "Older users or low vision mean bigger text and stronger contrast.", options: ["Older users", "Low vision or colour blindness", "Used in a hurry or under stress", "Nothing special"], multi: true },
  { id: "content", area: "content", text: "What's on most screens?", why: "Decides whether tables and charts matter.", options: ["Lots of data: tables, numbers", "Simple screens: a few actions", "A mix"] },
  { id: "forms", area: "forms", text: "What are the forms like?", why: "Long or sensitive forms need steps, saved progress and calm errors.", options: ["Short and simple", "Long, with several steps", "Sensitive personal data"], multi: true },
  { id: "team", area: "constraints", text: "Anything the team must use or avoid?", why: "A library the team knows ships faster.", options: ["React with Tailwind", "We already use Material UI", "No paid libraries", "No preference"], multi: true },
];

const answerOf = (turn: BriefTurn, id: string) => {
  const q = DESIGNER_QUESTIONS.find((x) => x.id === id);
  return turn.answers.find((a) => a.question === q?.text)?.answer ?? "";
};

// Brand colours the demo agent can suggest, and the feel or domain each fits.
const COLOURS: { id: string; label: string; hex: string; says: string }[] = [
  { id: "teal", label: "Soft teal", hex: "#0f766e", says: "calm, reads as care" },
  { id: "coral", label: "Warm coral", hex: "#c2410c", says: "warm and encouraging" },
  { id: "plum", label: "Soft plum", hex: "#8a4f7d", says: "gentle and personal" },
  { id: "green", label: "Deep green", hex: "#1f7a5c", says: "steady, reads as money done right" },
  { id: "blue", label: "Trust blue", hex: "#2563eb", says: "clear and dependable" },
];
const HEX = /#[0-9a-f]{6}\b/i;

/** The brand a design system starts with, from the brief's brand and feel picks and the design system brief: the colour,
 *  and the words people used for greys, fonts and corners ("warm", "rounded font", "sharp corners"). */
export function brandFromBrief(
  brief: { choices?: Partial<Record<BriefArea, { label?: string; custom?: string }>>; chat?: { role: string; text: string }[] } | undefined,
  pb: ProductBrief | undefined,
  base: BrandTokens,
): Partial<BrandTokens> {
  const b = brief?.choices?.brand;
  const said = (brief?.chat ?? []).filter((m) => m.role === "user").map((m) => m.text).join(" ");
  const words = `${b?.custom ?? ""} ${b?.label ?? ""} ${brief?.choices?.direction?.custom ?? brief?.choices?.direction?.label ?? ""} ${pb?.feel ?? ""} ${said}`.toLowerCase();
  const colour = (b?.custom ?? b?.label ?? "").match(HEX)?.[0] ?? COLOURS.find((c) => (b?.label ?? "").toLowerCase() === c.label.toLowerCase())?.hex ?? said.match(HEX)?.[0];
  const out: Partial<BrandTokens> = {};
  if (colour) out.primary = colour;
  if (/\bwarm|cream|off-white|beige/.test(words)) out.neutral = "stone";
  else if (/\bcool|crisp/.test(words)) out.neutral = "slate";
  const font = /rounded (friendly )?font|rounded type|friendly font/.test(words) ? "rounded" : /serif/.test(words) && !/sans/.test(words) ? "serif" : /geometric/.test(words) ? "geometric" : /humanist|warm|friendly|gentle/.test(words) ? "humanist" : null;
  if (font) [out.font_heading, out.font_body] = [font, font];
  if (/round(ed)? corners|rounded|pill/.test(words)) out.radius = "round";
  else if (/soft corners/.test(words)) out.radius = "soft";
  else if (/sharp|square/.test(words)) out.radius = "square";
  else if (/friendly|warm|gentle|playful/.test(words)) out.radius = "round"; // what the warm brand suggestion says
  if (/spacious|airy|roomy/.test(words)) out.density = "spacious";
  else if (/dense|compact/.test(words)) out.density = "compact";
  // Accessibility and feel, from the brief's must-haves and the access answer.
  const needs = `${pb?.must ?? ""} ${pb?.who ?? ""} ${(brief as { answers?: { answer: string }[] } | undefined)?.answers?.map((a) => a.answer).join(" ") ?? ""}`.toLowerCase();
  if (/\baaa\b|older|low vision|50\+|60\+|elderly/.test(needs)) Object.assign(out, { contrast: "AAA", text_size: "large", tap: "large" });
  else if (/large tap|big tap|one-handed|under stress|in a hurry/.test(needs)) out.tap = "large";
  if (/calm|gentle|serious|quiet/.test(words)) out.motion = "subtle";
  if (/playful|lively|fun/.test(words)) out.motion = "lively";
  if (/gentle|soft|warm/.test(words)) out.shadow = "subtle";
  return Object.fromEntries(Object.entries(out).filter(([k, v]) => v !== base[k as keyof BrandTokens]));
}

export function localBrief(turn: BriefTurn, company: CompanyContext, packs: DomainPack[], catalog: LibraryEntry[]): DesignBrief {
  const pb = turn.product_brief;
  // The company's goals only when the brief says the design system serves the whole company, as platform-api does for
  // the real agent. Otherwise the design system brief is the north star.
  const useCompany = scopeOf(pb) === "company";
  const briefText = pb ? [pb.who, pb.feel, pb.apps, pb.must, pb.avoid, pb.promise, pb.focus].filter(Boolean).join(" ") : "";
  const about = `${turn.name} ${turn.description} ${briefText}`;
  const own = useCompany ? packFor(`${company.north_star ?? ""} ${company.goals.map((g) => g.title).join(" ")}`) : null;
  const mine = packFor(about);
  const packName = (id: string | null) => packs.find((p) => p.id === id)?.name ?? id ?? "";
  const what = turn.description ? turn.description[0].toLowerCase() + turn.description.slice(1).replace(/\.$/, "") : "something you haven't described yet";
  const low = (t: string) => t[0].toLowerCase() + t.slice(1);
  const lines = pb ? [pb.who && `for ${low(pb.who)}`, pb.feel && `feeling ${low(pb.feel)}`, pb.apps && `on ${low(pb.apps)}`].filter(Boolean).join(", ") : "";
  const rules = pb ? [pb.must && ` It must have: ${low(pb.must).replace(/\.$/, "")}.`, pb.avoid && ` It should avoid: ${low(pb.avoid).replace(/\.$/, "")}.`].filter(Boolean).join("") : "";
  const understanding = useCompany
    ? `${company.north_star ? `${company.name}'s north star is "${company.north_star}"` : `${company.name} has no north star yet`}, and the goals that matter most are to ${company.goals.slice(0, 2).map((g) => g.title.toLowerCase()).join(" and ")}. You want ${turn.name} for ${what}.${mine ? ` That reads like ${packName(mine).toLowerCase()}.` : ""}`
    : `You want ${turn.name} for ${what}${lines ? `, ${lines}` : ""}.${rules}${pb?.focus ? ` Success is: ${low(pb.focus)}.` : ""}${scopeOf(pb) === "group" ? " It serves a group of related products." : ""}${mine ? ` That's closest to ${packName(mine).toLowerCase()}.` : ""}`;

  const fit: DesignBrief["fit"] = !turn.description.trim()
    ? { status: "unclear", note: "Tell me what it's for, in a sentence, so I can work to it.", options: [] }
    : !useCompany
      ? { status: "fits", note: pb && (pb.who || pb.feel || pb.must) ? `I'll work to this brief${pb.must ? `, keeping the must-haves` : ""}, not ${company.name}'s goals.` : `I'll work to what you described, not ${company.name}'s goals.`, options: [] }
      : mine && own && mine !== own
        ? {
            status: "conflict",
            note: `${company.name} is about ${packName(own).toLowerCase()}, but this is ${packName(mine).toLowerCase()}. That's fine, but it changes what I suggest.`,
            options: ["It's a new direction: update the north star", "It's a side product; keep the north star", "I typed the wrong thing"],
          }
        : { status: "fits", note: `It serves the north star directly, so I'll lean on ${company.name}'s existing goals.`, options: [] };

  const talked = turn.answers.some((a) => a.answer.trim()) || turn.chat.some((m) => m.role === "user");
  if (!talked) return { understanding, fit, questions: DESIGNER_QUESTIONS, suggestions: [], model: "demo" };

  const feelAnswer = answerOf(turn, "feel");
  const feel = feelAnswer || (pb?.feel ? pb.feel : "Calm and reassuring");
  const feelWords = `${feelAnswer} ${pb?.feel ?? ""}`.toLowerCase();
  const phone = answerOf(turn, "devices").includes("phone") || /phone|android|iphone|ios|mobile/i.test(pb?.apps ?? "");
  const data = answerOf(turn, "content").includes("data");
  const access = answerOf(turn, "access");
  const forms = answerOf(turn, "forms");
  const team = answerOf(turn, "team");
  const pack = mine ?? own; // no guess: no domain when nothing matches
  const words = packs.find((p) => p.id === pack)?.words?.[0];
  const pasted = turn.chat.filter((m) => m.role === "user").map((m) => m.text).join(" ").match(HEX)?.[0];
  const goal = pb?.focus ? `"${pb.focus}"` : pb?.who ? `making it easy for ${low(pb.who)}` : useCompany ? (company.goals[0]?.title.toLowerCase() ?? "your goals") : "what you described";
  const live = catalog.filter((c) => c.kind === "primary").slice(0, 3);
  // A suggestion with the details of each choice, so picking another one shows that choice's details, not ours.
  type Choice = { id: string; label: string; bullets?: string[] };
  const pick = (area: BriefArea, s: Omit<BriefSuggestion, "area" | "choices"> & { choices: Choice[] }): BriefSuggestion => {
    const p = turn.choices[area];
    const chosen = p?.label ? s.choices.find((c) => c.label === p.label) : undefined;
    const base = { area, ...s, choices: s.choices.map(({ id, label }) => ({ id, label })) };
    if (p?.custom) return { ...base, title: p.custom, bullets: ["Your words: I follow them when I create the design system"] };
    if (chosen && chosen.id !== s.recommended) return { ...base, recommended: chosen.id, title: chosen.label, bullets: chosen.bullets ?? s.bullets };
    return base;
  };
  const tone = /friendly|warm|encourag|gentle/.test(feelWords) ? "warm" : /serious|efficient/.test(feelWords) ? "efficient" : "calm";
  const colour = pasted ? undefined : pack === "payments" ? "green" : tone === "warm" ? (/gentle|personal|private/.test(`${feelWords} ${pb?.who ?? ""} ${pb?.must ?? ""} ${pb?.promise ?? ""}`.toLowerCase()) ? "plum" : "coral") : tone === "efficient" ? "blue" : "teal";
  const colourBullets = (c: (typeof COLOURS)[number]) => [`${c.label} ${c.hex}: ${c.says}`, /Older|Low vision/.test(access) || /\bAAA\b/.test(pb?.must ?? "") ? "AAA contrast for text" : "AA contrast for text", tone === "warm" ? "Humanist font, round corners" : "Humanist font, soft corners"];
  const shortForms = forms.includes("Short") && !forms.includes("Long");
  const stepForms = forms.includes("Long");
  const suggestions: BriefSuggestion[] = [
    pick("direction", {
      title: tone === "warm" ? "Friendly and warm" : tone === "efficient" ? "Serious and efficient" : "Calm and reassuring",
      bullets: [phone ? "Phone first: one column, big tap targets" : "Desktop first, still works on a phone", access.includes("Older") ? "Larger text and generous spacing" : access.includes("hurry") ? "One main action per screen, nothing to hunt for" : "Comfortable spacing"],
      why: `You said ${feel.toLowerCase()}, and what matters most is ${goal}; the look should do that quietly, not loudly.`,
      choices: [{ id: "calm", label: "Calm and reassuring" }, { id: "warm", label: "Friendly and warm" }, { id: "efficient", label: "Serious and efficient" }],
      recommended: tone,
    }),
    pick("libraries", {
      title: data ? "shadcn/ui, with TanStack Table" : "shadcn/ui",
      bullets: ["Open source, no licence cost", "Prototypes render it, so you see real screens", data ? "TanStack Table for the data-heavy screens" : "No table library until you need one"],
      why: team.includes("Material") ? "You already use Material UI; shadcn/ui is lighter, but keep MUI if the team knows it well." : `It fits React with Tailwind${team.includes("paid") ? " and has no licence cost, as you asked" : ""}.`,
      choices: live.map((c) => ({ id: c.id, label: c.name })),
      recommended: team.includes("Material") ? (live.find((c) => /material/i.test(c.name))?.id ?? live[0]?.id ?? "shadcn") : (live[0]?.id ?? "shadcn"),
    }),
    pick("brand", pasted
      ? { title: `Your colour ${pasted}`, bullets: [`Brand colour ${pasted}, from the chat`, "I check its contrast and fix shades automatically"], why: "Your own colours win over anything I suggest.", choices: [{ id: "pasted", label: `Your colour ${pasted}` }, ...COLOURS.map((c) => ({ id: c.id, label: c.label, bullets: colourBullets(c) }))], recommended: "pasted" }
      : (() => {
          const c = COLOURS.find((x) => x.id === colour)!;
          return { title: `${c.label}, ${tone === "warm" ? "rounded" : "soft corners"}`, bullets: colourBullets(c), why: `${c.label} feels ${c.says.split(",")[0]}. Status colours (red, amber) stay for status only, so the brand colour never looks like an alarm.`, choices: COLOURS.map((x) => ({ id: x.id, label: x.label, bullets: colourBullets(x) })), recommended: c.id };
        })()),
    pick("forms", {
      title: stepForms ? "Step by step, saved as you go" : "Short, one page",
      bullets: ["Labels above fields", "Errors under the field, in plain words", forms.includes("Sensitive") ? "Explain why each personal detail is needed, and keep it private" : "Only ask what you need"],
      why: shortForms ? "You said forms are short, so one page is fastest." : stepForms ? "Long forms lose fewer people in steps, with progress saved." : "Calm, clear forms lose fewer people.",
      choices: [
        { id: "steps", label: "Step by step", bullets: ["One topic per step, progress shown", "Saved as you go", "Errors under the field, in plain words"] },
        { id: "single", label: "One page", bullets: ["Everything on one short page", "Labels above fields", "Errors under the field, in plain words"] },
      ],
      recommended: stepForms ? "steps" : "single",
    }),
    pick("tables", {
      title: data ? "Compact with stripes" : "Roomy, few columns",
      bullets: [data ? "Compact rows, striped, numbers right-aligned" : "Comfortable rows, 3–5 columns", phone ? "On a phone, rows become cards" : "Sticky header on long lists"],
      why: data ? "You said screens are data-heavy; compact rows show more without scrolling." : "Simple screens don't need dense tables.",
      choices: [
        { id: "compact", label: "Compact with stripes", bullets: ["Compact rows, striped, numbers right-aligned", "Sticky header on long lists"] },
        { id: "roomy", label: "Roomy", bullets: ["Comfortable rows, 3–5 columns", "On a phone, rows become cards"] },
      ],
      recommended: data ? "compact" : "roomy",
    }),
    pick("domain", {
      title: pack ? packName(pack) : "None",
      bullets: pack ? [packs.find((p) => p.id === pack)?.summary ?? "Business items for your domain", "Sample items in the preview match your business"] : ["No domain pack fits closely, so none is added", "You can add one later on the Domain tab"],
      why: pack ? (mine ? `What you described is closest to ${packName(mine).toLowerCase()}.` : `${company.name}'s products are ${packName(own).toLowerCase()}.`) : "Nothing you described matches a domain pack closely.",
      choices: [...packs.filter((p) => p.id === pack), ...packs.filter((p) => p.id !== pack).slice(0, 2), { id: "none", name: "None", summary: "" } as DomainPack].map((p) => ({ id: p.id, label: p.name, bullets: p.id === "none" ? ["No domain pack", "Add one later on the Domain tab"] : [p.summary, "Sample items in the preview match it"] })),
      recommended: pack ?? "none",
    }),
    pick("words", {
      title: tone === "efficient" ? "Clear and direct" : "Plain and warm",
      bullets: ["Short sentences, no jargon", words ? `Say "${words.say}", avoid "${words.avoid}"` : 'Say "you", avoid "the user"', tone === "warm" ? "Encourage, never blame: \"Missed a day? Pick up today\"" : "Say what happened and what to do next"],
      why: "Plain words work for every reader and translate well.",
      choices: [
        { id: "plain", label: "Plain and warm", bullets: ["Short sentences, no jargon", "Encourage, never blame"] },
        { id: "formal", label: "Formal", bullets: ["Complete sentences, polite and precise", "No slang or emoji"] },
      ],
      recommended: tone === "efficient" ? "formal" : "plain",
    }),
  ];
  const last = [...turn.chat].reverse().find((m) => m.role === "user");
  const reply = !last
    ? ""
    : pasted && last.text.includes(pasted)
      ? `Got it: ${pasted} is the brand colour. I've put it in the brand suggestion.`
      : last.text.trim().endsWith("?")
        ? "Demo mode can't reason about free questions. With real agents I answer from your brief and answers, and change the suggestions if you ask."
        : `Noted: "${last.text.slice(0, 120)}". I'll follow it when I create the design system. (Demo mode: the real agent also rewrites the suggestions to match.)`;
  return { understanding, fit, questions: [], suggestions, reply, model: "demo" };
}


/** The demo Design System agent's full brand: every setting chosen, each with a reason, like the real agent returns.
 *  `picked` holds what the brief's words already decided (brandFromBrief); everything else gets a reasoned default. */
export function agentBrand(
  brief: Parameters<typeof brandFromBrief>[0],
  pb: ProductBrief | undefined,
  base: BrandTokens,
  picked: Partial<BrandTokens>,
): BrandTokens {
  const words = `${pb?.feel ?? ""} ${pb?.who ?? ""} ${pb?.must ?? ""} ${pb?.apps ?? ""} ${brief?.choices?.direction?.label ?? ""} ${brief?.choices?.direction?.custom ?? ""}`.toLowerCase();
  const older = picked.contrast === "AAA";
  const friendly = /friendly|warm|gentle|playful|soft|calm/.test(words);
  const phone = /phone|mobile|android|iphone|ios/.test(words);
  const dense = picked.density === "compact" || /dashboard|operations|ops|admin|back office|analyst/.test(words);
  const who = pb?.who?.trim() ? pb.who.trim().replace(/\.$/, "") : "the people it serves";
  const feel = pb?.feel?.trim() ? `"${pb.feel.trim()}"` : "the brief";
  const b: BrandTokens = {
    ...base,
    ...picked,
    shadow: picked.shadow ?? (dense ? "flat" : "subtle"),
    motion: picked.motion ?? (friendly ? "subtle" : dense ? "none" : "subtle"),
    text_size: picked.text_size ?? (older ? "large" : dense ? "small" : "regular"),
    contrast: picked.contrast ?? "AA",
    tap: picked.tap ?? (phone ? "large" : "standard"),
    border: dense ? "regular" : "hairline",
    icons: { style: friendly && !dense ? "filled" : "outline", weight: dense ? "regular" : friendly ? "regular" : "thin" },
    focus: { colour: older ? "high" : "brand", width: older ? "thick" : "thin" },
    imagery: { kind: dense ? "none" : friendly ? "illustrations" : "photos", note: dense ? "" : friendly ? "Soft, simple shapes in the brand colour; real people only with their permission." : "Real people at work, natural light, no staged stock photos." },
  };
  const why: NonNullable<BrandTokens["why"]> = {
    primary: picked.primary ? "The colour you picked in the brief." : "A clear, trustworthy default; change it to your company colour.",
    neutral: b.neutral === "stone" ? `Warm greys suit ${feel}.` : b.neutral === "slate" ? "Cool greys keep it crisp and focused." : "Plain greys stay out of the way.",
    fonts: b.font_heading === "humanist" ? `A humanist face reads friendly and clear for ${who}.` : `${b.font_heading[0].toUpperCase()}${b.font_heading.slice(1)} type matches ${feel}.`,
    radius: b.radius === "round" ? `Round corners feel approachable, matching ${feel}.` : b.radius === "square" ? "Square corners suit a precise, serious tool." : "Soft corners are friendly without looking playful.",
    density: b.density === "compact" ? "Compact spacing fits more on screen for people who work in it all day." : b.density === "spacious" ? "Extra space keeps screens calm and easy to scan." : "Comfortable spacing balances calm and how much fits.",
    shadow: b.shadow === "flat" ? "Flat surfaces keep busy screens quiet." : b.shadow === "raised" ? "Raised cards make tappable things obvious." : "Subtle depth shows what's on top without noise.",
    motion: b.motion === "none" ? "No decorative motion: people here want speed, not animation." : b.motion === "lively" ? "Lively motion matches a playful product." : "Gentle motion helps people follow changes without distracting them.",
    text_size: b.text_size === "large" ? `Larger text, because ${who} includes older readers.` : b.text_size === "small" ? "Smaller text fits dense data for expert users." : "Regular text size suits most readers.",
    contrast: b.contrast === "AAA" ? `AAA contrast, because ${who} includes older readers and low vision.` : "AA contrast is the usual accessibility standard and reads well for most people.",
    tap: b.tap === "large" ? (phone ? "Larger taps for a phone app used one-handed and on the move." : "Larger taps help older users and shaky hands.") : "Standard 44 px taps on touch screens are enough here.",
    border: b.border === "regular" ? "Slightly heavier borders keep tables and panels clear." : "Hairline borders keep the look light.",
    icons: b.icons?.style === "filled" ? "Softly filled icons feel friendly and are easier to spot." : "Outline icons stay quiet in busy screens.",
    focus: b.focus?.colour === "high" ? "A thick, high-contrast focus ring helps people with low vision who use a keyboard." : "A brand-coloured focus ring is visible and on-brand.",
    imagery: b.imagery?.kind === "none" ? "Work screens need data, not pictures; icons and colour do the job." : b.imagery?.kind === "illustrations" ? "Illustrations feel warm and avoid stock photos that don't look like real users." : "Real photos build trust when they show real people.",
  };
  return { ...b, why };
}
