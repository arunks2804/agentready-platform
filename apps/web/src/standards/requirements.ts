/** The lean Requirements doc on the web side: which NFR numbers still need confirming, and the demo platform's own
 * rebuild after a hand edit (agent-runtime lean_steps.recheck does this for real runs). */
import type { LeanRequirementsOutput, Requirement } from "../api/outputs";
import { NFR_FIELDS, checkNfrs, nfrValue, type NfrKey } from "./nfr";

export const NFR_LABEL = Object.fromEntries(NFR_FIELDS.map((f) => [f.key, f.label])) as Record<NfrKey, string>;

/** The NFR numbers the agent guessed that nobody has confirmed yet. The PM confirms them before approving. */
export function unconfirmed(out: Pick<LeanRequirementsOutput, "nfr_sources">): NfrKey[] {
  return (Object.entries(out.nfr_sources ?? {}) as [NfrKey, string][]).filter(([, s]) => s === "default").map(([k]) => k);
}

/** The output with some NFR numbers confirmed as they are: they stop being defaults. */
export function confirmNfrs(out: LeanRequirementsOutput, keys: NfrKey[]): LeanRequirementsOutput {
  const src = { ...out.nfr_sources };
  for (const k of keys) if (src[k] === "default") src[k] = "run";
  return { ...out, nfr_sources: src };
}

const PRIORITY = { must: "P1", should: "P2", could: "P3" } as const;

export function allRequirements(out: Pick<LeanRequirementsOutput, "areas">): (Requirement & { area: string })[] {
  return out.areas.flatMap((a) => a.requirements.map((r) => ({ ...r, area: a.name })));
}

const SOURCE_NOTE = { product: "", run: " _(this run)_", default: " _(default: confirm it)_" } as const;

export function requirementsMarkdown(o: LeanRequirementsOutput): string {
  const b = o.research?.fields;
  const out = [`# ${o.title}`, "", "# Page 1: Why", ""];
  if (b) out.push(`**Problem.** ${b.problem}`, "", `**Who has it.** ${b.who}`, "", `**Why now.** ${b.why_now}`, "", `**Riskiest assumption.** ${b.riskiest_assumption}`, "");
  const m = o.research?.market;
  if (m) {
    out.push("## Market", "", `- **Industry:** ${m.industry}`, `- **Launch regions:** ${m.regions.join(", ")}`);
    if (m.size) for (const [k, label] of [["tam", "TAM"], ["sam", "SAM"], ["som", "SOM"]] as const) out.push(`- **${label}:** ${m.size[k].value}${m.size[k].basis === "estimate" ? " _(estimate)_" : ""}. ${m.size[k].how}`);
    if (m.internal) out.push(`- **Who uses it:** ${m.internal.teams.join(", ")}, about ${m.internal.people.toLocaleString("en-US")} people. Today: ${m.internal.today}`);
    for (const c of m.competitors ?? []) out.push(`- **${c.name}**: does well: ${c.does_well}; falls short: ${c.falls_short}`);
    out.push("");
  }
  out.push("## Goals", ...o.goals.map((g) => `- **${g.id}** ${g.text}: ${g.measure}, target ${g.target}`), "", "# Page 2: What", "", "## Personas");
  out.push(...o.personas.map((p) => `- **${p.name}** (${p.device}): ${p.who}. Job: ${p.job}. Pain: ${p.pain}.`), "", "## Feature areas and requirements");
  for (const a of o.areas) out.push(`### ${a.name}`, ...a.requirements.map((r) => `- **${r.id}** ${r.text} _(${r.priority}, ${r.release} release, ${r.persona})_`));
  out.push("", "## Key journeys", ...o.journeys.map((j) => `- **${j.job}** (${j.persona}): ${j.steps.join(" → ")}. Uses ${j.uses.join(", ")}.`), "", "# Page 3: How well", "", "## NFRs");
  for (const f of NFR_FIELDS) if (o.nfr[f.key] !== undefined) out.push(`- ${f.label}: ${nfrValue(f.key, o.nfr[f.key])}${SOURCE_NOTE[o.nfr_sources?.[f.key] ?? "run"]}`);
  out.push(...(o.nfr.other ?? []).map((x) => `- ${x}`), "", "## Out of scope", ...o.scope.out_of_scope.map((x) => `- ${x}`));
  if (o.scope.open_questions.length) out.push("", "## Open questions", ...o.scope.open_questions.map((x) => `- ${x}`));
  if (o.scope.risks.length) out.push("", "## Risks", ...o.scope.risks.map((x) => `- ${x}`));
  return out.join("\n") + "\n";
}

const PEOPLE = /\b(users?|people|members|customers|subscribers|sign-?ups|accounts|active|runners|riders|players|patients|students|learners|shoppers|buyers|sellers|drivers)\b/i;
const SCALE: Record<string, number> = { k: 1_000, thousand: 1_000, lakh: 100_000, m: 1_000_000, million: 1_000_000 };

/** The number of people a goal counts ("10,000 weekly active users"), or null when it counts something else. */
export function goalUsers(g: { text: string; measure: string; target: string }): number | null {
  const t = `${g.measure} ${g.target}`;
  if (!PEOPLE.test(t) || /[$€£₹%]/.test(`${g.text} ${t}`)) return null;
  const nums = [...t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|m|lakh|million|thousand)?\b/gi)]
    .filter((m) => m[2] || !/^(19|20|21)\d\d$/.test(m[1])) // "by 2027" is a date, not people
    .map((m) => Number(m[1].replace(/,/g, "")) * (SCALE[(m[2] ?? "").toLowerCase()] ?? 1));
  const top = nums.length ? Math.max(...nums) : 0;
  return top >= 100 ? Math.round(top) : null;
}

const GOAL_LIKE = /\b(by month \d+|within \d+ (days|weeks|months|years)|in (the first )?\d+ (weeks|months)|weekly active|monthly active|daily active|sign-?ups?|rsvps?|downloads|revenue|retention|conversion|paying (users|customers))\b/i;

/** After a hand edit: the doc rebuilt and checked, as agent-runtime's recheck does. `blocking` stops the approval. */
export function recheckRequirements(o: LeanRequirementsOutput): LeanRequirementsOutput {
  const blocking: string[] = [];
  const warnings: string[] = [];
  const reqs = allRequirements(o);
  const ids = reqs.map((r) => r.id);
  const dup = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
  if (!o.goals.length) blocking.push("Add at least one goal.");
  if (!ids.length) blocking.push("Add at least one requirement.");
  if (dup.length) blocking.push(`Requirement ids repeat: ${dup.join(", ")}.`);
  const bad = checkNfrs(o.nfr);
  if (bad.length) blocking.push(`An NFR number is out of range: ${bad[0]}`);
  const personas = new Set(o.personas.map((p) => p.name.toLowerCase()));
  for (const r of reqs) {
    if (!personas.has(r.persona.toLowerCase())) warnings.push(`${r.id} is for '${r.persona}', who isn't one of the personas.`);
    if (r.release === "first" && !r.done_when.length) warnings.push(`${r.id} is in the first release: give it 1 to 3 'done when' checks.`);
  }
  const used = new Set([...o.journeys.flatMap((j) => j.uses), ...o.not_in_journey.map((n) => n.id)]);
  for (const r of reqs) if (r.priority === "must" && r.release === "first" && !used.has(r.id)) warnings.push(`${r.id} is a first-release must-have but in no journey.`);
  const haveJourney = new Set(o.journeys.map((j) => j.persona.toLowerCase()));
  const owners = [...new Set(reqs.filter((r) => r.priority === "must" && r.release === "first" && personas.has(r.persona.toLowerCase()) && !haveJourney.has(r.persona.toLowerCase())).map((r) => r.persona))];
  if (owners.length) warnings.push(`${owners.sort().join(", ")} ${owners.length === 1 ? "has" : "have"} first-release must-haves but no journey.`);
  for (const g of o.goals) {
    const want = goalUsers(g);
    if (want && o.nfr.users_in_a_year !== undefined && o.nfr.users_in_a_year < want)
      warnings.push(`Users in a year (${o.nfr.users_in_a_year.toLocaleString("en-US")}) is below goal ${g.id} (${want.toLocaleString("en-US")}): raise users in a year, or lower the goal.`);
  }
  for (const x of o.nfr.other ?? []) if (GOAL_LIKE.test(x) && /\d/.test(x)) warnings.push(`'${x.slice(0, 80)}' in other NFRs is a goal, not how well the app works.`);
  for (const j of o.journeys) for (const u of j.uses) if (!ids.includes(u)) warnings.push(`The journey '${j.job}' uses ${u}, which isn't a requirement.`);
  const next: LeanRequirementsOutput = { ...o, problems: { blocking, warnings } };
  if (blocking.length) return next;
  next.requirements = reqs.map((r) => ({ id: r.id, priority: r.release === "first" ? PRIORITY[r.priority] : "P4", text: r.text, release: r.release, persona: r.persona, area: r.area, done_when: r.done_when }));
  next.prd = requirementsMarkdown(next);
  next.words = next.prd.split(/\s+/).length;
  return next;
}
