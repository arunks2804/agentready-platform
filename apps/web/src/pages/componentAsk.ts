// "Ask about this component": turns a request into proposed style changes for that one component.
// Demo mode understands common style requests with rules; with the backend connected, the Design System agent handles
// any wording through the configured models and returns the same shape (a list of changes to accept or undo).
import type { ComponentKey, ComponentStyles } from "../api/standards";

export interface StyleChange {
  key: string; // property, e.g. "density"
  label: string; // "Density"
  from: string;
  to: string;
}
export interface AskResult {
  styles: ComponentStyles;
  changes: StyleChange[];
  outOfScope?: string; // the request is about something else (another component, colours)
  unknown?: boolean;
}

type Opt = { key: string; label: string; values: Record<string, string> }; // value -> words shown to people

/** The options each component offers. The panel's controls and the Ask box use the same list. */
export const OPTIONS: Record<ComponentKey, { title: string; screen: string; example: string; opts: Opt[] }> = {
  button: {
    title: "Button",
    screen: "actions",
    example: "Make buttons pill-shaped and bold",
    opts: [
      { key: "shape", label: "Shape", values: { square: "Square", rounded: "Rounded", pill: "Pill" } },
      { key: "weight", label: "Text", values: { medium: "Regular", bold: "Bold" } },
      { key: "size", label: "Size", values: { compact: "Compact", default: "Default", large: "Large" } },
    ],
  },
  input: {
    title: "Form field",
    screen: "forms",
    example: "Use filled fields, a bit taller",
    opts: [
      { key: "style", label: "Style", values: { outlined: "Outlined", filled: "Filled", underlined: "Underlined" } },
      { key: "size", label: "Height", values: { compact: "Compact", default: "Default", large: "Large" } },
    ],
  },
  table: {
    title: "Table",
    screen: "data",
    example: "Compact rows with striped background and a shaded header",
    opts: [
      { key: "density", label: "Density", values: { compact: "Compact", normal: "Normal", spacious: "Spacious" } },
      { key: "stripes", label: "Striped rows", values: { false: "Off", true: "On" } },
      { key: "borders", label: "Borders", values: { none: "None", rows: "Rows", all: "All cells" } },
      { key: "header", label: "Header", values: { plain: "Plain", shaded: "Shaded", bold: "Bold" } },
    ],
  },
  badge: {
    title: "Status badge",
    screen: "feedback",
    example: "Pill-shaped badges in capitals",
    opts: [
      { key: "shape", label: "Shape", values: { rounded: "Rounded", pill: "Pill" } },
      { key: "case", label: "Letters", values: { normal: "Normal", upper: "Capitals" } },
    ],
  },
  card: {
    title: "Card",
    screen: "data",
    example: "Cards with a soft shadow and no border",
    opts: [
      { key: "style", label: "Edge", values: { border: "Border", shadow: "Shadow", both: "Both" } },
      { key: "padding", label: "Padding", values: { compact: "Compact", normal: "Normal", spacious: "Spacious" } },
    ],
  },
};

const has = (t: string, ...words: (string | RegExp)[]) => words.some((w) => (typeof w === "string" ? t.includes(w) : w.test(t)));
const negated = (t: string, word: RegExp) => new RegExp(`\\b(no|remove|without|turn off|hide|drop|don't|dont)\\b[^.,;]{0,20}${word.source}`).test(t);

/** Rules for common requests: [property, value, matches?]. Order matters only within a property (first match wins). */
function rules(c: ComponentKey, t: string): [string, string][] {
  const out: [string, string][] = [];
  const add = (k: string, v: string, when: boolean) => when && !out.some(([x]) => x === k) && out.push([k, v]);
  const bigger = has(t, /\b(bigger|larger|large|taller|more room|roomier)\b/);
  const smaller = has(t, /\b(smaller|compact|tighter|tight|shorter|denser|dense|slimmer)\b/);
  switch (c) {
    case "button":
      add("shape", "pill", has(t, /\bpill|fully round|capsule/));
      add("shape", "square", has(t, /\bsquare|sharp|no round/));
      add("shape", "rounded", has(t, /\brounded|round corners|softer corners/));
      add("weight", "bold", has(t, /\bbold|heavier|stronger text/));
      add("weight", "medium", has(t, /\b(regular|lighter|not bold|normal weight)\b/));
      add("size", "large", bigger);
      add("size", "compact", smaller);
      break;
    case "input":
      add("style", "filled", has(t, /\bfill(ed)?\b|background|grey box|gray box/));
      add("style", "underlined", has(t, /\bunderline|line only|bottom border/));
      add("style", "outlined", has(t, /\boutline|border(ed)?\b|box\b/));
      add("size", "large", bigger);
      add("size", "compact", smaller);
      break;
    case "table":
      add("density", "compact", has(t, /\b(compact|dense|denser|tight|tighter|smaller rows|less padding)\b/));
      add("density", "spacious", has(t, /\b(spacious|roomy|airy|more padding|taller rows|breathing)\b/));
      if (has(t, /\bstrip|zebra|alternat/)) add("stripes", negated(t, /strip|zebra|alternat/) ? "false" : "true", true);
      if (has(t, /\bborder|grid ?lines|lines\b/)) {
        add("borders", negated(t, /border|lines/) ? "none" : has(t, /\b(all|every|grid|cells?)\b/) ? "all" : "rows", true);
      }
      add("header", "shaded", has(t, /\bheader\b.*\b(shaded|grey|gray|background|tinted|colou?r)\b|\b(shaded|grey|gray)\b.*\bheader\b/));
      add("header", "bold", has(t, /\bheader\b.*\b(bold|strong|dark)\b|\bbold\b.*\bheader\b/));
      add("header", "plain", has(t, /\b(plain|simple|light)\b.*\bheader\b|\bheader\b.*\b(plain|simple)\b/));
      break;
    case "badge":
      add("shape", "pill", has(t, /\bpill|round(ed)? ends|capsule|fully round/));
      add("shape", "rounded", has(t, /\bsquare|less round|rectangle/));
      add("case", "upper", has(t, /\b(capital|caps|uppercase|upper case)\b/));
      add("case", "normal", has(t, /\b(lowercase|normal case|sentence case|no caps)\b/));
      break;
    case "card":
      add("style", "shadow", has(t, /\b(no|without|remove|drop)\b[^.,]{0,12}border|shadow only|only (a )?shadow|instead of (a )?border/));
      add("style", "border", has(t, /\bflat\b|border only|only (a )?border/) || negated(t, /shadow/));
      add("style", "both", has(t, /\bshadow\b/));
      add("padding", "spacious", has(t, /\b(more padding|spacious|roomier|more space|airy)\b/));
      add("padding", "compact", has(t, /\b(less padding|compact|tighter|denser)\b/));
      break;
  }
  return out;
}

const OTHER: [ComponentKey, RegExp][] = [
  ["button", /\bbuttons?\b/],
  ["input", /\b(fields?|inputs?|forms?)\b/],
  ["table", /\b(tables?|rows?|columns?)\b/],
  ["badge", /\b(badges?|statuse?s?|tags?)\b/],
  ["card", /\bcards?\b/],
];

export function askComponent(c: ComponentKey, text: string, current: ComponentStyles): AskResult {
  const t = ` ${text.toLowerCase().trim()} `;
  const spec0 = OPTIONS[c];
  // A request that names another component (and not this one) belongs to that component's panel.
  const mentionsSelf = OTHER.find(([k]) => k === c)![1].test(t);
  const other = OTHER.find(([k, re]) => k !== c && re.test(t));
  if (other && !mentionsSelf)
    return { styles: current, changes: [], outOfScope: `That sounds like the ${OPTIONS[other[0]].title.toLowerCase()}. Open it to change it, so this ${spec0.title.toLowerCase()} stays as it is.` };
  const found = rules(c, t);
  const spec = OPTIONS[c];
  const before = current[c] as Record<string, string | boolean>;
  const after: Record<string, string | boolean> = { ...before };
  const changes: StyleChange[] = [];
  for (const [k, v] of found) {
    const opt = spec.opts.find((o) => o.key === k)!;
    const was = String(before[k]);
    if (was === v) continue;
    after[k] = v === "true" ? true : v === "false" ? false : v;
    changes.push({ key: k, label: opt.label, from: opt.values[was] ?? was, to: opt.values[v] ?? v });
  }
  const styles = { ...current, [c]: after } as ComponentStyles;
  if (found.length) return { styles, changes };
  if (/\b(colou?r|red|blue|green|orange|purple|#[0-9a-f]{3,6})\b/.test(t))
    return { styles: current, changes: [], outOfScope: "Colours come from the Brand tab, so every component stays consistent. Change the brand colour there." };
  return { styles: current, changes: [], unknown: true };
}
