// "Ask about this component": turns a request into proposed changes to that one component's options.
// Demo mode matches the words of the catalog's options; with the backend connected, the Design System agent handles any
// wording through the configured models and returns the same shape (a list of changes to accept or undo).
import type { ComponentStyles } from "../api/standards";
import { BY_ID, COMPONENTS, type ComponentOption } from "../prototype/componentCatalog";

export interface StyleChange {
  key: string;
  label: string;
  from: string;
  to: string;
}
export interface AskResult {
  styles: ComponentStyles;
  changes: StyleChange[];
  outOfScope?: string;
  unknown?: boolean;
}

const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const phrase = (w: string) => new RegExp(`(^|[^a-z0-9])${esc(w.toLowerCase())}s?(?=$|[^a-z0-9])`);
const NEG = /\b(no|remove|without|hide|drop|not|don't|dont|turn off|get rid of|lose)\b[^.,;]{0,14}$/;
/** Where a phrase occurs (first time), and whether it's negated ("no borders"). */
function find(t: string, w: string): { at: number; neg: boolean } | null {
  const m = phrase(w).exec(t);
  if (!m) return null;
  const at = m.index + m[1].length;
  return { at, neg: NEG.test(t.slice(Math.max(0, at - 24), at)) };
}

const UP = /\b(bigger|larger|taller|wider|thicker|more space|roomier|increase)\b/;
const DOWN = /\b(smaller|shorter|narrower|thinner|tighter|less space|decrease|reduce)\b/;
const SCALE_KEYS = ["size", "height", "width", "density", "padding"];

/** The value a request asks for in one option, if any. Longer phrases win ("all cells" over "all"). */
function valueFor(o: ComponentOption, t: string): string | null {
  const isToggle = o.values.length === 2 && o.values.every(([v]) => v === "on" || v === "off");
  if (isToggle) {
    for (const w of o.say?.on ?? []) {
      const f = find(t, w);
      if (f) return f.neg ? "off" : "on";
    }
    return null;
  }
  let best: { v: string; len: number } | null = null;
  for (const [v, label] of o.values) {
    const words = [label, ...(o.say?.[v] ?? [])].filter((w) => w.length > 2 && !/^(default|normal|on|off)$/i.test(w));
    for (const w of words) {
      const f = find(t, w);
      if (f && !f.neg && (!best || w.length > best.len)) best = { v, len: w.length };
    }
  }
  return best?.v ?? null;
}

/** What changes between two settings of one component, in the options' own words. */
export function changesFor(id: string, before: Record<string, string>, after: Record<string, string>): StyleChange[] {
  return BY_ID[id].opts
    .filter((o) => (after[o.key] ?? before[o.key] ?? o.default) !== (before[o.key] ?? o.default))
    .map((o) => ({ key: o.key, label: o.label, from: label(o, before[o.key]), to: label(o, after[o.key]) }));
}

const label = (o: ComponentOption, v: string | undefined) => o.values.find(([x]) => x === (v ?? o.default))?.[1] ?? String(v);

export function askComponent(id: string, text: string, current: ComponentStyles): AskResult {
  const def = BY_ID[id];
  const t = ` ${text.toLowerCase().trim()} `;
  const mentions = (c: (typeof COMPONENTS)[number]) => c.names.some((n) => find(t, n));

  // A request that names another component (and not this one) belongs to that component's panel.
  const other = COMPONENTS.find((c) => c.id !== id && mentions(c));
  if (other && !mentions(def))
    return { styles: current, changes: [], outOfScope: `That sounds like the ${other.title.toLowerCase()}. Click it in the preview to change it, so this ${def.title.toLowerCase()} stays as it is.` };

  const before = current[id] ?? {};
  const after = { ...before };
  const changes: StyleChange[] = [];
  let matched = false;
  const named = new Set<string>();
  for (const o of def.opts) {
    const v = valueFor(o, t);
    if (!v) continue;
    matched = true;
    named.add(o.key);
    if ((before[o.key] ?? o.default) === v) continue;
    after[o.key] = v;
    changes.push({ key: o.key, label: o.label, from: label(o, before[o.key]), to: label(o, v) });
  }
  // "bigger" / "smaller" step through the first size-like option, unless the request already named its value.
  const dir = UP.test(t) ? 1 : DOWN.test(t) ? -1 : 0;
  if (dir) {
    const o = def.opts.find((x) => SCALE_KEYS.includes(x.key));
    if (o && !named.has(o.key)) {
      matched = true;
      const cur = before[o.key] ?? o.default;
      const i = o.values.findIndex(([v]) => v === cur);
      const next = o.values[Math.min(o.values.length - 1, Math.max(0, i + dir))][0];
      if (next !== cur) {
        after[o.key] = next;
        changes.push({ key: o.key, label: o.label, from: label(o, cur), to: label(o, next) });
      }
    }
  }
  if (changes.length) return { styles: { ...current, [id]: after }, changes };
  if (matched) return { styles: current, changes: [] }; // already like that
  if (/\b(colou?r|blue|purple|pink|teal|#[0-9a-f]{3,6})\b/.test(t))
    return { styles: current, changes: [], outOfScope: "Colours come from the brand, so every component stays in step. Pick one of the brand's colours in the options, or change the brand in the Brand tab." };
  return { styles: current, changes: [], unknown: true };
}
