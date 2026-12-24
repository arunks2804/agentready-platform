// Demo stand-in for the Design System agent's brief: what it understood, a designer's questions, then a suggestion per
// area. Matches words instead of calling a model, so it's predictable; the real agent reasons over the same inputs.
import type { BriefArea, BriefSuggestion, BriefTurn, CompanyContext, DesignBrief, DomainPack, LibraryEntry } from "../api/standards";

const WORDS: Record<string, string[]> = {
  payments: ["pay", "merchant", "checkout", "receipt", "invoice", "payout", "card", "bank", "money", "fintech"],
  retail: ["shop", "store", "cart", "order", "loyalty", "stamp", "catalog", "ecommerce", "e-commerce"],
  healthcare: ["health", "patient", "doctor", "clinic", "appointment", "medic", "care", "hospital", "therapy"],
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

export function localBrief(turn: BriefTurn, company: CompanyContext, packs: DomainPack[], catalog: LibraryEntry[]): DesignBrief {
  const about = `${turn.name} ${turn.description}`;
  const own = packFor(`${company.north_star ?? ""} ${company.goals.map((g) => g.title).join(" ")}`);
  const mine = packFor(about);
  const packName = (id: string | null) => packs.find((p) => p.id === id)?.name ?? id ?? "";
  const top = company.goals.slice(0, 2).map((g) => g.title.toLowerCase()).join(" and ");
  const star = company.north_star ? `${company.name}'s north star is "${company.north_star}"` : `${company.name} has no north star yet`;
  const understanding = `${star}, and the goals that matter most are to ${top}. You want ${turn.name} for ${turn.description ? turn.description[0].toLowerCase() + turn.description.slice(1).replace(/\.$/, "") : "something you haven't described yet"}.${mine ? ` That reads like ${packName(mine).toLowerCase()}.` : ""}`;

  const fit: DesignBrief["fit"] = !turn.description.trim()
    ? { status: "unclear", note: "Tell me what it's for, in a sentence, so I can check it against the north star.", options: [] }
    : mine && own && mine !== own
      ? {
          status: "conflict",
          note: `${company.name} is about ${packName(own).toLowerCase()}, but this is ${packName(mine).toLowerCase()}. That's fine, but it changes what I suggest.`,
          options: ["It's a new direction: update the north star", "It's a side product; keep the north star", "I typed the wrong thing"],
        }
      : { status: "fits", note: `It serves the north star directly, so I'll lean on ${company.name}'s existing goals.`, options: [] };

  const talked = turn.answers.some((a) => a.answer.trim()) || turn.chat.some((m) => m.role === "user");
  if (!talked) return { understanding, fit, questions: DESIGNER_QUESTIONS, suggestions: [], model: "demo" };

  const feel = answerOf(turn, "feel") || "Calm and reassuring";
  const phone = answerOf(turn, "devices").includes("phone");
  const data = answerOf(turn, "content").includes("data");
  const access = answerOf(turn, "access");
  const forms = answerOf(turn, "forms");
  const pack = mine ?? own ?? "payments";
  const live = catalog.filter((c) => c.kind === "primary").slice(0, 3);
  const pick = (area: BriefArea, s: Omit<BriefSuggestion, "area">): BriefSuggestion => {
    const p = turn.choices[area];
    const chosen = p?.label && s.choices.find((c) => c.label === p.label);
    return { area, ...s, recommended: chosen ? chosen.id : s.recommended, title: p?.custom ? p.custom : chosen ? chosen.label : s.title };
  };
  const tone = feel.split(" ")[0].toLowerCase();
  const suggestions: BriefSuggestion[] = [
    pick("direction", {
      title: feel,
      bullets: [phone ? "Phone first: one column, big tap targets" : "Desktop first, still works on a phone", access.includes("Older") ? "Larger text and generous spacing" : "Comfortable spacing"],
      why: `You said ${feel.toLowerCase()}; with ${company.goals[0]?.title.toLowerCase() ?? "your goals"} first, a quiet look builds trust.`,
      choices: [{ id: "calm", label: "Calm and reassuring" }, { id: "warm", label: "Friendly and warm" }, { id: "efficient", label: "Serious and efficient" }],
      recommended: tone === "friendly" ? "warm" : tone === "serious" ? "efficient" : "calm",
    }),
    pick("libraries", {
      title: "shadcn/ui, with TanStack Table",
      bullets: ["Open source, no licence cost", "Prototypes render it, so you see real screens", data ? "TanStack Table for the data-heavy screens" : "No table library until you need one"],
      why: "It fits a small React team and costs nothing, which serves the cost and speed goals.",
      choices: live.map((c) => ({ id: c.id, label: c.name })),
      recommended: live[0]?.id ?? "shadcn",
    }),
    pick("brand", {
      title: pack === "healthcare" ? "Soft teal, rounded" : "Deep green, soft corners",
      bullets: [pack === "healthcare" ? "Teal #0f766e: calm, reads as care" : "Green #1f7a5c: steady, reads as money done right", access ? "AAA contrast for text" : "AA contrast for text", "Humanist font for warmth"],
      why: "Status colours (red, amber) stay for status only, so the brand colour never looks like an alarm.",
      choices: [{ id: "teal", label: "Soft teal" }, { id: "green", label: "Deep green" }, { id: "blue", label: "Trust blue" }],
      recommended: pack === "healthcare" ? "teal" : "green",
    }),
    pick("forms", {
      title: forms.includes("Long") || forms.includes("Sensitive") ? "Step by step, saved as you go" : "Short, one page",
      bullets: ["Labels above fields", "Errors under the field, in plain words", forms.includes("Sensitive") ? "Explain why each personal detail is needed" : "Only ask what you need"],
      why: "Calm, clear forms lose fewer people, and errors that explain themselves cut support.",
      choices: [{ id: "steps", label: "Step by step" }, { id: "single", label: "One page" }],
      recommended: forms.includes("Long") || forms.includes("Sensitive") ? "steps" : "single",
    }),
    pick("tables", {
      title: data ? "Compact with stripes" : "Roomy, few columns",
      bullets: [data ? "Compact rows, striped, numbers right-aligned" : "Comfortable rows, 3–5 columns", phone ? "On a phone, rows become cards" : "Sticky header on long lists"],
      why: data ? "You said screens are data-heavy; compact rows show more without scrolling." : "Simple screens don't need dense tables.",
      choices: [{ id: "compact", label: "Compact with stripes" }, { id: "roomy", label: "Roomy" }],
      recommended: data ? "compact" : "roomy",
    }),
    pick("domain", {
      title: packName(pack),
      bullets: [packs.find((p) => p.id === pack)?.summary ?? "Business items for your domain", "Sample items in the preview match your business"],
      why: mine ? `What you described is ${packName(mine).toLowerCase()}.` : `${company.name}'s products are ${packName(own).toLowerCase()}.`,
      choices: [...packs.filter((p) => p.id === pack), ...packs.filter((p) => p.id !== pack).slice(0, 2), { id: "none", name: "None" } as DomainPack].map((p) => ({ id: p.id, label: p.name })),
      recommended: pack,
    }),
    pick("words", {
      title: `${feel.split(" and ")[0]}, plain words`,
      bullets: ["Short sentences, no jargon", pack === "healthcare" ? 'Say "appointment", avoid "encounter"' : 'Say "payout", avoid "disbursement"'],
      why: "Plain words work for every reader and translate well.",
      choices: [{ id: "plain", label: "Plain and warm" }, { id: "formal", label: "Formal" }],
      recommended: "plain",
    }),
  ];
  const last = [...turn.chat].reverse().find((m) => m.role === "user");
  const reply = !last
    ? ""
    : last.text.trim().endsWith("?")
      ? "Demo mode can't reason about free questions. With real agents I answer from your north star, goals and answers, and change the suggestions if you ask."
      : `Noted: "${last.text.slice(0, 120)}". I'll follow it when I create the design system. (Demo mode: the real agent also rewrites the suggestions to match.)`;
  return { understanding, fit, questions: [], suggestions, reply, model: "demo" };
}
