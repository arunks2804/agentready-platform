// Every component a design system can restyle, with the options designers use most.
// One list drives three things: the controls in the component panel, the CSS the preview and prototypes apply,
// and the option list the Design System agent may choose from (skills/component-options.json is generated from it).
// Colours are never free values: colour options pick one of the brand's colours, so a brand change carries through.
import type { ComponentStyles, DomainArea } from "../api/standards";

/** [selector, declarations]. "&" in the selector is the component's root; a selector without "&" is used as written. */
type Rule = [string, string];
export interface ComponentOption {
  key: string;
  label: string;
  /** colour options show swatches of brand colours */
  kind?: "choice" | "colour";
  /** ordered: smaller/lighter first, so "bigger" and "smaller" can step through them */
  values: [value: string, label: string][];
  default: string;
  /** words people use for a value, beyond its label */
  say?: Record<string, string[]>;
  css: Record<string, Rule[]>;
}
export interface ComponentDef {
  id: string;
  title: string;
  group: "Actions" | "Forms" | "Feedback" | "Data" | "Navigation" | "Overlays";
  /** the gallery screen that shows it */
  screen: string;
  root: string;
  about: string;
  example: string;
  /** words people use for the component itself, so a request about another component can be redirected */
  names: string[];
  /** other components whose settings it also follows */
  follows?: string[];
  /** the domain group that adds business-specific versions of it */
  domain?: DomainArea;
  opts: ComponentOption[];
}

// Colour roles: the brand's colours only. [background, text]
export const COLOUR_ROLES: Record<string, { label: string; bg: string; fg: string }> = {
  brand: { label: "Brand", bg: "var(--ds-primary)", fg: "var(--ds-primary-foreground)" },
  dark: { label: "Dark", bg: "var(--ds-foreground)", fg: "var(--ds-background)" },
  soft: { label: "Brand tint", bg: "var(--ds-accent)", fg: "var(--ds-accent-foreground)" },
  grey: { label: "Grey", bg: "var(--ds-muted)", fg: "var(--ds-foreground)" },
  success: { label: "Success", bg: "var(--ds-success)", fg: "#ffffff" },
  warning: { label: "Warning", bg: "var(--ds-warning)", fg: "#ffffff" },
  danger: { label: "Danger", bg: "var(--ds-destructive)", fg: "#ffffff" },
};
const fill = (role: string) => `background:${COLOUR_ROLES[role].bg};color:${COLOUR_ROLES[role].fg}`;
const ROLE_WORDS: Record<string, string[]> = { brand: ["brand colour", "brand color"], dark: ["black", "dark"], soft: ["tint", "tinted", "light brand"], grey: ["grey", "gray", "neutral"], success: ["green"], warning: ["amber", "orange", "yellow"], danger: ["red"] };
const colour = (key: string, label: string, roles: string[], css: (role: string) => Rule[], def = roles[0]): ComponentOption => ({
  key,
  label,
  kind: "colour",
  values: roles.map((r) => [r, COLOUR_ROLES[r].label]),
  default: def,
  say: Object.fromEntries(roles.map((r) => [r, ROLE_WORDS[r] ?? []])),
  css: Object.fromEntries(roles.filter((r) => r !== def).map((r) => [r, css(r)])),
});
const corners = (sq: string, round: string, def: "square" | "rounded" | "round" = "rounded", label = "Corners"): ComponentOption => ({
  key: "corners",
  label,
  values: [["square", "Square"], ["rounded", "Rounded"], ["round", "Round"]],
  default: def,
  say: { square: ["sharp", "no rounding"], round: ["pill", "fully round", "capsule", "very round"] },
  css: { square: [["&", `border-radius:${sq}`]], rounded: [], round: [["&", `border-radius:${round}`]] },
});
/** An on/off option. `words` name the feature, so "no stripes" or "add an icon" can be understood. */
const onOff = (key: string, label: string, def: "on" | "off", off: Rule[], on: Rule[] = [], words: string[] = []): ComponentOption => ({
  key,
  label,
  values: [["off", "Off"], ["on", "On"]],
  default: def,
  say: { on: words },
  css: { off: def === "off" ? [] : off, on: def === "on" ? [] : on },
});
const shadow = (def: "none" | "soft" | "strong" = "soft"): ComponentOption => ({
  key: "shadow",
  label: "Shadow",
  values: [["none", "None"], ["soft", "Soft"], ["strong", "Strong"]],
  default: def,
  say: { none: ["flat", "no shadow"], strong: ["deep shadow", "heavy shadow", "elevated"] },
  css: {
    none: [["&", "box-shadow:none"]],
    soft: [["&", "box-shadow:0 1px 3px rgb(0 0 0 / .08),0 4px 12px -4px rgb(0 0 0 / .1)"]],
    strong: [["&", "box-shadow:0 4px 8px rgb(0 0 0 / .08),0 16px 32px -8px rgb(0 0 0 / .22)"]],
  },
});
const R = "calc(var(--ds-radius) * .35)";

export const COMPONENTS: ComponentDef[] = [
  // ---------- Actions ----------
  {
    id: "button",
    title: "Button",
    group: "Actions",
    screen: "actions",
    root: '[data-slot="button"]',
    about: "Main and secondary actions.",
    example: "Pill-shaped, bold buttons in dark",
    names: ["button", "buttons", "cta"],
    opts: [
      { key: "shape", label: "Shape", values: [["square", "Square"], ["rounded", "Rounded"], ["pill", "Pill"]], default: "rounded", say: { pill: ["fully round", "capsule", "round"], square: ["sharp", "no rounding"] }, css: { square: [["&", `border-radius:${R}`]], pill: [["&", "border-radius:9999px"]] } },
      { key: "size", label: "Size", values: [["compact", "Compact"], ["default", "Default"], ["large", "Large"]], default: "default", css: { compact: [['&:not([data-size="icon"])', "height:2rem;padding-inline:.75rem"]], large: [['&:not([data-size="icon"])', "height:2.75rem;padding-inline:1.5rem;font-size:.9375rem"]] } },
      { key: "weight", label: "Text", values: [["medium", "Regular"], ["bold", "Bold"]], default: "medium", say: { bold: ["heavier", "stronger"], medium: ["regular", "lighter", "not bold"] }, css: { bold: [["&", "font-weight:650"]] } },
      { key: "case", label: "Letters", values: [["normal", "Normal"], ["upper", "Capitals"]], default: "normal", say: { upper: ["caps", "uppercase", "capital"] }, css: { upper: [["&", "text-transform:uppercase;letter-spacing:.04em;font-size:.8125rem"]] } },
      colour("colour", "Main button colour", ["brand", "dark"], (r) => [['&[data-variant="default"]', fill(r)], ['&[data-variant="default"]:hover', "filter:brightness(1.15)"]]),
    ],
  },
  {
    id: "menu",
    title: "Menu",
    group: "Actions",
    screen: "actions",
    root: '[data-slot="menu"]',
    about: "Dropdown menus and the list a select opens.",
    example: "Roomier menu items with a strong shadow",
    names: ["menu", "menus", "dropdown", "dropdowns"],
    opts: [
      { key: "density", label: "Items", values: [["compact", "Compact"], ["normal", "Normal"], ["spacious", "Spacious"]], default: "normal", say: { compact: ["tighter", "denser", "smaller"], spacious: ["roomier", "bigger", "taller", "more space"] }, css: { compact: [['& [data-slot="menu-item"]', "padding-block:.25rem"]], spacious: [['& [data-slot="menu-item"]', "padding-block:.55rem"]] } },
      corners("2px", "14px"),
      shadow("soft"),
    ],
  },
  {
    id: "link",
    title: "Link",
    group: "Actions",
    screen: "actions",
    root: ':is([data-slot="link"],[data-slot="button"][data-variant="link"])',
    about: "Text that goes somewhere.",
    example: "Links always underlined, in the text colour",
    names: ["link", "links"],
    opts: [
      { key: "colour", label: "Colour", kind: "colour", values: [["brand", "Brand"], ["dark", "Text colour"]], default: "brand", css: { dark: [["&", "color:var(--ds-foreground)"]] } },
      { key: "underline", label: "Underline", values: [["hover", "On hover"], ["always", "Always"], ["never", "Never"]], default: "hover", say: { always: ["underlined"], never: ["no underline"] }, css: { always: [["&", "text-decoration:underline;text-underline-offset:4px"]], never: [["&:hover", "text-decoration:none"]] } },
    ],
  },
  // ---------- Forms ----------
  {
    id: "input",
    title: "Text field",
    group: "Forms",
    screen: "forms",
    root: ':is([data-slot="input"],[data-slot="textarea"],[data-slot="select-trigger"],[data-slot="date-trigger"])',
    about: "Text, number and money fields. Selects and date pickers look the same.",
    example: "Filled fields, a bit taller, with the label beside",
    names: ["field", "fields", "input", "inputs", "form", "forms", "text box"],
    domain: "forms",
    opts: [
      { key: "style", label: "Style", values: [["outlined", "Outlined"], ["filled", "Filled"], ["underlined", "Underlined"]], default: "outlined", say: { filled: ["fill", "grey box", "gray box", "background"], underlined: ["underline", "line only", "bottom border"], outlined: ["outline", "bordered", "border"] }, css: { filled: [["&", "background:var(--ds-muted);border-color:transparent;box-shadow:none"]], underlined: [["&", "border-width:0 0 1px 0;border-radius:0;box-shadow:none;padding-inline:0;background:transparent"]] } },
      { key: "size", label: "Height", values: [["compact", "Compact"], ["default", "Default"], ["large", "Large"]], default: "default", say: { large: ["taller", "bigger"], compact: ["shorter", "smaller"] }, css: { compact: [['&:not([data-slot="textarea"])', "height:2rem"]], large: [['&:not([data-slot="textarea"])', "height:2.75rem;font-size:.9375rem"]] } },
      corners(`${R}`, "9999px"),
      { key: "label", label: "Label", values: [["above", "Above"], ["beside", "Beside"]], default: "above", say: { beside: ["left of", "next to", "inline label", "side"] }, css: { beside: [['[data-slot="field"]', "grid-template-columns:11rem 1fr;align-items:start;column-gap:1rem"], ['[data-slot="field-label"]', "padding-top:.6rem"]] } },
      { key: "required", label: "Mark", values: [["required", "* on required"], ["optional", '"optional" on the rest']], default: "required", say: { optional: ["optional label", "mark optional"], required: ["asterisk", "star"] }, css: { optional: [['[data-slot="mark-required"]', "display:none"], ['[data-slot="mark-optional"]', "display:inline"]] } },
      { key: "focus", label: "Focus", values: [["glow", "Soft glow"], ["border", "Strong border"]], default: "glow", say: { border: ["thick border", "strong focus"] }, css: { border: [["&:focus-visible", "box-shadow:0 0 0 2px var(--ds-ring);border-color:transparent"]] } },
    ],
  },
  {
    id: "select",
    title: "Select",
    group: "Forms",
    screen: "forms",
    root: '[data-slot="select-trigger"]',
    about: "Pick one of many. Follows the text field and menu settings.",
    example: "Full-width selects",
    names: ["select", "selects", "picker"],
    follows: ["input", "menu"],
    opts: [{ key: "width", label: "Width", values: [["full", "Full width"], ["fit", "Fit the text"]], default: "full", css: { fit: [["&", "width:auto;min-width:10rem"]] } }],
  },
  {
    id: "checkbox",
    title: "Checkbox",
    group: "Forms",
    screen: "forms",
    root: '[data-slot="checkbox"]',
    about: "Choices saved with a form.",
    example: "Larger, round checkboxes",
    names: ["checkbox", "checkboxes", "tick box"],
    opts: [
      corners("0", "9999px", "rounded"),
      { key: "size", label: "Size", values: [["default", "Default"], ["large", "Large"]], default: "default", say: { large: ["bigger"] }, css: { large: [["&", "width:1.25rem;height:1.25rem"]] } },
      colour("colour", "Ticked colour", ["brand", "dark", "success"], (r) => [['&[data-state="checked"]', `${fill(r)};border-color:${COLOUR_ROLES[r].bg}`]]),
    ],
  },
  {
    id: "radio",
    title: "Radio",
    group: "Forms",
    screen: "forms",
    root: '[data-slot="radio"]',
    about: "One choice of 2–5.",
    example: "Larger radios in dark",
    names: ["radio", "radios", "radio button", "radio buttons"],
    opts: [
      { key: "size", label: "Size", values: [["default", "Default"], ["large", "Large"]], default: "default", say: { large: ["bigger"] }, css: { large: [["&", "width:1.25rem;height:1.25rem"]] } },
      colour("colour", "Selected colour", ["brand", "dark"], (r) => [['&[data-state="checked"]', `border-color:${COLOUR_ROLES[r].bg}`], ['& [data-slot="radio-dot"]', `background:${COLOUR_ROLES[r].bg}`]]),
    ],
  },
  {
    id: "switch",
    title: "Switch",
    group: "Forms",
    screen: "forms",
    root: '[data-slot="switch"]',
    about: "On or off, applied at once.",
    example: "Green switches, a bit larger",
    names: ["switch", "switches", "toggle", "toggles"],
    opts: [
      { key: "size", label: "Size", values: [["small", "Small"], ["default", "Default"], ["large", "Large"]], default: "default", say: { large: ["bigger"], small: ["smaller"] }, css: { small: [["&", "height:1rem;width:1.75rem"], ['& [data-slot="switch-thumb"]', "width:.75rem;height:.75rem"], ['& [data-slot="switch-thumb"][data-state="checked"]', "transform:translateX(.8rem)"]], large: [["&", "height:1.5rem;width:2.75rem"], ['& [data-slot="switch-thumb"]', "width:1.25rem;height:1.25rem"], ['& [data-slot="switch-thumb"][data-state="checked"]', "transform:translateX(1.3rem)"]] } },
      colour("colour", "On colour", ["brand", "dark", "success"], (r) => [['&[data-state="checked"]', `background:${COLOUR_ROLES[r].bg}`]]),
    ],
  },
  {
    id: "datepicker",
    title: "Date picker",
    group: "Forms",
    screen: "forms",
    root: '[data-slot="calendar"]',
    about: "Pick a date from a calendar. The field follows the text field settings.",
    example: "Round days with a dot for today",
    names: ["date", "dates", "date picker", "calendar"],
    follows: ["input", "popover"],
    opts: [
      { key: "day", label: "Day shape", values: [["square", "Square"], ["rounded", "Rounded"], ["round", "Round"]], default: "rounded", say: { round: ["circle", "circles"] }, css: { square: [['& [data-slot="day"]', "border-radius:2px"]], round: [['& [data-slot="day"]', "border-radius:9999px"]] } },
      { key: "today", label: "Today", values: [["ring", "Ring"], ["dot", "Dot"], ["none", "Not marked"]], default: "ring", css: { ring: [['& [data-slot="day"][data-today]:not([data-selected])', "box-shadow:inset 0 0 0 1px var(--ds-border);font-weight:600"]], dot: [['& [data-slot="day"][data-today]', "position:relative;font-weight:600"], ['& [data-slot="day"][data-today]::after', 'content:"";position:absolute;bottom:3px;width:4px;height:4px;border-radius:9999px;background:currentColor']], none: [] } },
      colour("colour", "Selected day", ["brand", "dark"], (r) => [['& [data-slot="day"][data-selected]', fill(r)]]),
    ],
  },
  {
    id: "upload",
    title: "File upload",
    group: "Forms",
    screen: "forms",
    root: '[data-slot="upload"]',
    about: "Choose or drop a file.",
    example: "A compact upload with a solid border",
    names: ["upload", "uploads", "file", "files", "dropzone"],
    opts: [
      { key: "size", label: "Size", values: [["compact", "Compact"], ["default", "Large drop area"]], default: "default", say: { compact: ["smaller", "small"] }, css: { compact: [["&", "flex-direction:row;justify-content:flex-start;padding:.75rem 1rem;text-align:left"], ['& [data-slot="upload-drag"]', "display:none"]] } },
      { key: "border", label: "Border", values: [["dashed", "Dashed"], ["solid", "Solid"]], default: "dashed", css: { solid: [["&", "border-style:solid"]] } },
      onOff("icon", "Icon", "on", [['& [data-slot="upload-icon"]', "display:none"]], [], ["icon", "icons"]),
    ],
  },
  // ---------- Feedback ----------
  {
    id: "alert",
    title: "Alert",
    group: "Feedback",
    screen: "feedback",
    root: '[data-slot="alert"]',
    about: "The state of a page or section.",
    example: "Alerts with a coloured bar on the left",
    names: ["alert", "alerts", "banner", "banners", "notice"],
    opts: [
      { key: "style", label: "Style", values: [["soft", "Soft fill"], ["outline", "Outline"], ["bar", "Bar on the left"]], default: "soft", say: { bar: ["left bar", "side bar", "stripe", "left border"], outline: ["outlined", "no fill", "white"] }, css: { outline: [["&", "background:var(--ds-background)"]], bar: [["&", "background:var(--ds-background);border-width:0 0 0 4px;border-radius:4px"]] } },
      onOff("icon", "Icon", "on", [["& > svg", "display:none"], ["&", "grid-template-columns:0 1fr;column-gap:0"]], [], ["icon", "icons"]),
      corners("2px", "16px"),
    ],
  },
  {
    id: "toast",
    title: "Toast",
    group: "Feedback",
    screen: "feedback",
    root: '[data-slot="toast"]',
    about: "A short note that an action finished.",
    example: "Dark toasts at the top in the middle",
    names: ["toast", "toasts", "snackbar", "notification", "notifications"],
    opts: [
      { key: "position", label: "Position", values: [["bottom-right", "Bottom right"], ["top-right", "Top right"], ["bottom-center", "Bottom middle"], ["top-center", "Top middle"]], default: "bottom-right", say: { "top-center": ["top middle", "top centre", "top center", "top in the middle"], "bottom-center": ["bottom middle", "bottom centre", "bottom center", "bottom in the middle"], "top-right": ["top right"] }, css: { "top-right": [['[data-slot="toaster"]', "top:1rem;bottom:auto"]], "bottom-center": [['[data-slot="toaster"]', "right:50%;transform:translateX(50%)"]], "top-center": [['[data-slot="toaster"]', "top:1rem;bottom:auto;right:50%;transform:translateX(50%)"]] } },
      { key: "style", label: "Style", values: [["soft", "Soft colour"], ["dark", "Dark"]], default: "soft", say: { dark: ["black", "inverted"] }, css: { dark: [["&", "background:var(--ds-foreground);color:var(--ds-background);border-color:transparent"]] } },
    ],
  },
  {
    id: "progress",
    title: "Progress bar",
    group: "Feedback",
    screen: "feedback",
    root: '[data-slot="progress"]',
    about: "How far a task has got.",
    example: "A thicker, green progress bar",
    names: ["progress", "progress bar", "loading bar"],
    opts: [
      { key: "height", label: "Thickness", values: [["thin", "Thin"], ["default", "Default"], ["thick", "Thick"]], default: "default", say: { thick: ["thicker", "bigger", "taller"], thin: ["thinner", "slimmer"] }, css: { thin: [["&", "height:.25rem"]], thick: [["&", "height:.75rem"]] } },
      { key: "ends", label: "Ends", values: [["round", "Round"], ["square", "Square"]], default: "round", css: { square: [["&", "border-radius:2px"]] } },
      colour("colour", "Colour", ["brand", "dark", "success"], (r) => [["&", `background:color-mix(in oklab,${COLOUR_ROLES[r].bg} 20%,transparent)`], ['& [data-slot="progress-bar"]', `background:${COLOUR_ROLES[r].bg}`]]),
    ],
  },
  {
    id: "skeleton",
    title: "Skeleton",
    group: "Feedback",
    screen: "feedback",
    root: '[data-slot="skeleton"]',
    about: "A placeholder while content loads.",
    example: "Skeletons without animation",
    names: ["skeleton", "skeletons", "placeholder", "shimmer"],
    opts: [
      onOff("animation", "Pulse", "on", [["&", "animation:none"]], [], ["pulse", "animation", "animated", "shimmer"]),
      { key: "tone", label: "Tone", values: [["light", "Light"], ["grey", "Grey"]], default: "light", say: { grey: ["darker", "gray"] }, css: { grey: [["&", "background:var(--ds-muted)"]] } },
    ],
  },
  {
    id: "empty",
    title: "Empty state",
    group: "Feedback",
    screen: "feedback",
    root: '[data-slot="empty"]',
    about: "What to do when there's nothing yet.",
    example: "Left-aligned empty states without an icon",
    names: ["empty state", "empty states", "empty"],
    opts: [
      { key: "align", label: "Align", values: [["center", "Centre"], ["left", "Left"]], default: "center", say: { center: ["centre", "middle", "centered"] }, css: { left: [["&", "align-items:flex-start;text-align:left"]] } },
      onOff("icon", "Icon", "on", [['& [data-slot="empty-icon"]', "display:none"]], [], ["icon", "icons", "illustration"]),
      { key: "size", label: "Space", values: [["compact", "Compact"], ["normal", "Normal"]], default: "normal", say: { compact: ["smaller", "tighter", "less space"] }, css: { compact: [["&", "padding-block:1.5rem"]] } },
    ],
  },
  // ---------- Data ----------
  {
    id: "table",
    title: "Table",
    group: "Data",
    screen: "data",
    root: '[data-slot="table"]',
    about: "Lists people scan and compare.",
    example: "Compact rows, striped, with a shaded header",
    names: ["table", "tables", "rows", "row", "columns", "grid"],
    domain: "tables",
    opts: [
      { key: "density", label: "Rows", values: [["compact", "Compact"], ["normal", "Normal"], ["spacious", "Spacious"]], default: "normal", say: { compact: ["dense", "denser", "tight", "tighter", "smaller rows", "less padding"], spacious: ["roomy", "roomier", "airy", "more padding", "taller rows", "breathing"] }, css: { compact: [['& [data-slot="table-cell"]', "padding:.3rem .5rem"], ['& [data-slot="table-head"]', "height:auto;padding:.3rem .5rem"]], spacious: [['& [data-slot="table-cell"]', "padding:.85rem .75rem"], ['& [data-slot="table-head"]', "height:auto;padding:.85rem .75rem"]] } },
      onOff("stripes", "Striped rows", "off", [], [['& [data-slot="table-body"] [data-slot="table-row"]:nth-child(even)', "background:color-mix(in oklab,var(--ds-muted) 70%,transparent)"]], ["stripe", "stripes", "striped", "zebra", "alternating"]),
      { key: "borders", label: "Lines", values: [["none", "None"], ["rows", "Between rows"], ["all", "All cells"]], default: "rows", say: { none: ["no borders", "no lines", "borderless"], all: ["grid lines", "every cell", "all borders", "borders on all"] }, css: { none: [['& [data-slot="table-row"]', "border-bottom-width:0"]], all: [["&", "border:1px solid var(--ds-border)"], ['& :is([data-slot="table-cell"],[data-slot="table-head"])', "border:1px solid var(--ds-border)"]] } },
      { key: "header", label: "Header", values: [["plain", "Plain"], ["shaded", "Shaded"], ["bold", "Bold"]], default: "plain", say: { shaded: ["grey header", "gray header", "tinted header", "header background", "shaded header"], bold: ["bold header", "strong header", "dark header"] }, css: { shaded: [['& [data-slot="table-header"]', "background:var(--ds-muted)"]], bold: [['& [data-slot="table-head"]', "color:var(--ds-foreground);font-weight:650"]] } },
      onOff("hover", "Highlight on hover", "on", [['& [data-slot="table-row"]:hover', "background:transparent"]], [], ["hover", "highlight"]),
    ],
  },
  {
    id: "badge",
    title: "Status badge",
    group: "Data",
    screen: "data",
    root: '[data-slot="badge"]',
    about: "A status in a word and a colour.",
    example: "Solid pill badges in capitals",
    names: ["badge", "badges", "status", "statuses", "tag", "tags", "chip", "chips"],
    domain: "statuses",
    opts: [
      { key: "shape", label: "Shape", values: [["square", "Square"], ["rounded", "Rounded"], ["pill", "Pill"]], default: "rounded", say: { pill: ["round", "rounded ends", "capsule", "fully round"], square: ["sharp", "rectangle"] }, css: { square: [["&", "border-radius:2px"]], pill: [["&", "border-radius:9999px;padding-inline:.6rem"]] } },
      { key: "style", label: "Fill", values: [["soft", "Soft"], ["solid", "Solid"], ["outline", "Outline"]], default: "soft", say: { solid: ["strong", "filled", "bold colour"], outline: ["outlined", "border only", "no fill"] }, css: { solid: [['&[data-variant="success"]', fill("success")], ['&[data-variant="warning"]', fill("warning")], ['&[data-variant="destructive"]', fill("danger")]], outline: [['&:is([data-variant="success"],[data-variant="warning"],[data-variant="destructive"])', "background:transparent;border-color:currentColor"]] } },
      { key: "case", label: "Letters", values: [["normal", "Normal"], ["upper", "Capitals"]], default: "normal", say: { upper: ["caps", "uppercase", "capital"], normal: ["lowercase", "sentence case", "no caps"] }, css: { upper: [["&", "text-transform:uppercase;letter-spacing:.04em;font-size:.6875rem"]] } },
      onOff("icon", "Icon", "on", [["& svg", "display:none"]], [], ["icon", "icons"]),
    ],
  },
  {
    id: "stat",
    title: "Stat card",
    group: "Data",
    screen: "data",
    root: '[data-slot="stat"]',
    about: "The few numbers that say whether it's working.",
    example: "Bigger numbers, centred",
    names: ["stat", "stats", "stat card", "kpi", "kpis", "metric", "metrics", "number"],
    opts: [
      { key: "size", label: "Number size", values: [["medium", "Medium"], ["large", "Large"], ["xl", "Extra large"]], default: "large", say: { xl: ["bigger", "huge", "larger"], medium: ["smaller"] }, css: { medium: [['& [data-slot="stat-value"]', "font-size:1.5rem"]], xl: [['& [data-slot="stat-value"]', "font-size:2.5rem"]] } },
      { key: "trend", label: "Change", values: [["colour", "Green / red"], ["neutral", "Grey"]], default: "colour", say: { neutral: ["no colour", "grey", "gray"] }, css: { neutral: [['& [data-slot="stat-note"]', "color:var(--ds-muted-foreground)"]] } },
      { key: "align", label: "Align", values: [["left", "Left"], ["center", "Centre"]], default: "left", say: { center: ["centre", "centered", "middle"] }, css: { center: [["&", "text-align:center;justify-items:center"]] } },
      { key: "edge", label: "Edge", values: [["border", "Border"], ["shadow", "Shadow"], ["both", "Both"]], default: "both", css: { border: [["&", "box-shadow:none"]], shadow: [["&", "border-color:transparent;box-shadow:0 1px 3px rgb(0 0 0 / .08),0 6px 16px -4px rgb(0 0 0 / .1)"]] } },
    ],
  },
  {
    id: "card",
    title: "Card",
    group: "Data",
    screen: "data",
    root: '[data-slot="card"]',
    about: "A box that groups related content.",
    example: "Cards with a soft shadow and no border",
    names: ["card", "cards", "panel", "box"],
    domain: "components",
    opts: [
      { key: "edge", label: "Edge", values: [["border", "Border"], ["shadow", "Shadow"], ["both", "Both"]], default: "both", say: { shadow: ["shadow only", "no border", "without border"], border: ["flat", "border only", "no shadow"] }, css: { border: [["&", "box-shadow:none"]], shadow: [["&", "border-color:transparent;box-shadow:0 1px 3px rgb(0 0 0 / .08),0 6px 16px -4px rgb(0 0 0 / .1)"]] } },
      { key: "padding", label: "Padding", values: [["compact", "Compact"], ["normal", "Normal"], ["spacious", "Spacious"]], default: "normal", say: { compact: ["less padding", "tighter", "denser"], spacious: ["more padding", "roomier", "more space", "airy"] }, css: { compact: [["&", "padding-block:1rem"], ["& > div", "padding-inline:1rem"]], spacious: [["&", "padding-block:2rem"], ["& > div", "padding-inline:2rem"]] } },
      corners("4px", "24px"),
    ],
  },
  {
    id: "avatar",
    title: "Avatar",
    group: "Data",
    screen: "data",
    root: '[data-slot="avatar"]',
    about: "A person or business, as initials or a photo.",
    example: "Rounded square avatars in the brand tint",
    names: ["avatar", "avatars", "initials", "profile picture"],
    opts: [
      { key: "shape", label: "Shape", values: [["circle", "Circle"], ["rounded", "Rounded square"], ["square", "Square"]], default: "circle", say: { rounded: ["rounded square", "squircle"] }, css: { rounded: [[':is(&,& [data-slot="avatar-fallback"])', "border-radius:30%"]], square: [[':is(&,& [data-slot="avatar-fallback"])', "border-radius:3px"]] } },
      colour("colour", "Colour", ["grey", "soft", "brand"], (r) => [['& [data-slot="avatar-fallback"]', fill(r)]]),
    ],
  },
  {
    id: "pagination",
    title: "Pagination",
    group: "Data",
    screen: "data",
    root: '[data-slot="pagination"]',
    about: "Moving through long lists.",
    example: "Simple pagination: page 1 of 5",
    names: ["pagination", "pager", "pages", "paging"],
    opts: [
      { key: "style", label: "Style", values: [["numbers", "Page numbers"], ["simple", "Page x of y"]], default: "numbers", say: { simple: ["page x of y", "no numbers", "minimal"] }, css: { simple: [['& [data-slot="page"]', "display:none"], ['& [data-slot="page-of"]', "display:inline"]] } },
      colour("current", "Current page", ["grey", "brand", "dark"], (r) => [['& [data-slot="page"][aria-current="page"]', `${fill(r)};border-color:transparent`]]),
    ],
  },
  // ---------- Navigation ----------
  {
    id: "tabs",
    title: "Tabs",
    group: "Navigation",
    screen: "navigation",
    root: '[data-slot="tabs-list"]',
    about: "Views of the same thing.",
    example: "Underlined tabs across the full width",
    names: ["tab", "tabs"],
    opts: [
      { key: "style", label: "Style", values: [["pills", "Pills"], ["underline", "Underline"]], default: "pills", say: { underline: ["underlined", "line", "bottom line"], pills: ["pill", "segmented", "boxed"] }, css: { underline: [["&", "background:transparent;border-radius:0;border-bottom:1px solid var(--ds-border);padding:0;gap:1rem"], ['& [data-slot="tabs-trigger"]', "border-radius:0;padding-inline:.25rem;box-shadow:none !important;background:transparent !important;border-bottom:2px solid transparent"], ['& [data-slot="tabs-trigger"][data-state="active"]', "border-bottom-color:var(--ds-primary);color:var(--ds-foreground)"]] } },
      { key: "width", label: "Width", values: [["fit", "Fit"], ["full", "Full width"]], default: "fit", say: { full: ["full width", "stretch", "fill"] }, css: { full: [["&", "width:100%"]] } },
    ],
  },
  {
    id: "sidenav",
    title: "Side navigation",
    group: "Navigation",
    screen: "navigation",
    root: '[data-slot="sidenav"]',
    about: "Moving between sections of an app or settings.",
    example: "Selected item filled with the brand colour",
    names: ["sidebar", "side navigation", "side nav", "navigation", "nav", "menu items"],
    opts: [
      { key: "selected", label: "Selected item", values: [["tint", "Tint"], ["fill", "Brand fill"], ["bar", "Bar on the left"]], default: "tint", say: { fill: ["brand fill", "filled", "solid"], bar: ["left bar", "line", "indicator"] }, css: { fill: [['& [data-slot="sidenav-item"][aria-current="page"]', fill("brand")]], bar: [['& [data-slot="sidenav-item"][aria-current="page"]', "background:transparent;color:var(--ds-foreground);border-radius:0 6px 6px 0;box-shadow:inset 3px 0 0 var(--ds-primary)"]] } },
      { key: "density", label: "Items", values: [["compact", "Compact"], ["normal", "Normal"]], default: "normal", say: { compact: ["tighter", "denser", "smaller"] }, css: { compact: [['& [data-slot="sidenav-item"]', "height:2rem"]] } },
    ],
  },
  {
    id: "breadcrumbs",
    title: "Breadcrumbs",
    group: "Navigation",
    screen: "navigation",
    root: '[data-slot="breadcrumbs"]',
    about: "Where you are, and the way back.",
    example: "Breadcrumbs separated by slashes",
    names: ["breadcrumb", "breadcrumbs", "trail"],
    opts: [{ key: "separator", label: "Separator", values: [["chevron", "Chevron ›"], ["slash", "Slash /"]], default: "chevron", say: { slash: ["slashes", "/"], chevron: ["arrow", "arrows", ">"] }, css: { slash: [['& [data-slot="crumb-chevron"]', "display:none"], ['& [data-slot="crumb-slash"]', "display:inline"]] } }],
  },
  {
    id: "stepper",
    title: "Steps",
    group: "Navigation",
    screen: "navigation",
    root: '[data-slot="stepper"]',
    about: "Progress through a task in steps.",
    example: "Green steps when done, without lines",
    names: ["stepper", "steps", "step", "wizard"],
    opts: [
      colour("done", "Done steps", ["brand", "success", "dark"], (r) => [['& [data-state="done"] [data-slot="step-dot"]', `${fill(r)};border-color:transparent`]]),
      { key: "shape", label: "Shape", values: [["circle", "Circle"], ["square", "Rounded square"]], default: "circle", css: { square: [['& [data-slot="step-dot"]', "border-radius:6px"]] } },
      onOff("lines", "Lines between", "on", [['& [data-slot="step-line"]', "display:none"]], [], ["line", "lines", "connector", "connectors"]),
    ],
  },
  // ---------- Overlays ----------
  {
    id: "dialog",
    title: "Dialog",
    group: "Overlays",
    screen: "overlays",
    root: '[data-slot="dialog"]',
    about: "A decision that needs full attention.",
    example: "Wide dialogs with a blurred background",
    names: ["dialog", "dialogs", "modal", "modals", "popup", "pop-up"],
    opts: [
      { key: "width", label: "Width", values: [["narrow", "Narrow"], ["default", "Default"], ["wide", "Wide"]], default: "default", say: { wide: ["wider", "bigger", "larger"], narrow: ["narrower", "smaller"] }, css: { narrow: [["&", "max-width:24rem"]], wide: [["&", "max-width:42rem"]] } },
      corners("4px", "22px"),
      { key: "backdrop", label: "Background", values: [["dim", "Dim"], ["dark", "Dark"], ["blur", "Blur"], ["light", "Light"]], default: "dim", say: { blur: ["blurred", "frosted"], dark: ["darker"], light: ["lighter", "white"] }, css: { dark: [['[data-slot="overlay"]', "background:rgb(0 0 0 / .7)"]], blur: [['[data-slot="overlay"]', "background:rgb(0 0 0 / .25);backdrop-filter:blur(4px)"]], light: [['[data-slot="overlay"]', "background:rgb(255 255 255 / .6)"]] } },
    ],
  },
  {
    id: "sheet",
    title: "Side panel",
    group: "Overlays",
    screen: "overlays",
    root: '[data-slot="sheet"]',
    about: "Details or a short task without leaving the page.",
    example: "A wider panel from the left",
    names: ["side panel", "sheet", "drawer", "slide-over", "panel"],
    opts: [
      { key: "side", label: "Side", values: [["right", "Right"], ["left", "Left"]], default: "right", css: { left: [["&", "right:auto;left:0;border-left:0;border-right:1px solid var(--ds-border)"]] } },
      { key: "width", label: "Width", values: [["narrow", "Narrow"], ["default", "Default"], ["wide", "Wide"]], default: "default", say: { wide: ["wider", "bigger"], narrow: ["narrower", "smaller"] }, css: { narrow: [["&", "max-width:20rem"]], wide: [["&", "max-width:36rem"]] } },
    ],
  },
  {
    id: "popover",
    title: "Popover",
    group: "Overlays",
    screen: "overlays",
    root: '[data-slot="popover"]',
    about: "A small panel next to what opened it.",
    example: "Popovers with a strong shadow and round corners",
    names: ["popover", "popovers", "flyout"],
    opts: [corners("2px", "16px"), shadow("soft")],
  },
  {
    id: "tooltip",
    title: "Tooltip",
    group: "Overlays",
    screen: "overlays",
    root: '[data-slot="tooltip"]',
    about: "Names an icon-only button.",
    example: "Light tooltips",
    names: ["tooltip", "tooltips", "hint bubble"],
    opts: [
      { key: "style", label: "Style", values: [["dark", "Dark"], ["light", "Light"], ["brand", "Brand"]], default: "dark", say: { light: ["white"], brand: ["brand colour", "coloured"] }, css: { light: [["&", "background:var(--ds-popover);color:var(--ds-popover-foreground);border:1px solid var(--ds-border);box-shadow:0 4px 12px rgb(0 0 0 / .1)"]], brand: [["&", fill("brand")]] } },
      { key: "size", label: "Size", values: [["small", "Small"], ["default", "Default"]], default: "default", css: { small: [["&", "padding:.2rem .5rem;font-size:.6875rem"]] } },
    ],
  },
];

export const BY_ID: Record<string, ComponentDef> = Object.fromEntries(COMPONENTS.map((c) => [c.id, c]));
export const GROUPS = ["Actions", "Forms", "Feedback", "Data", "Navigation", "Overlays"] as const;

export const defaultsFor = (c: ComponentDef) => Object.fromEntries(c.opts.map((o) => [o.key, o.default]));

/** Fill in every component and option, dropping anything that isn't in the catalog (old or invalid values). */
export function withDefaults(s?: ComponentStyles): ComponentStyles {
  return Object.fromEntries(
    COMPONENTS.map((c) => [c.id, Object.fromEntries(c.opts.map((o) => {
      const v = s?.[c.id]?.[o.key];
      return [o.key, v !== undefined && o.values.some(([x]) => x === v) ? v : o.default];
    }))]),
  );
}

/** Only what differs from the defaults: what a design system stores and what a change list shows. */
export function changedFromDefaults(s: ComponentStyles): ComponentStyles {
  const out: ComponentStyles = {};
  for (const c of COMPONENTS) for (const o of c.opts) {
    const v = s[c.id]?.[o.key];
    if (v !== undefined && v !== o.default) (out[c.id] ??= {})[o.key] = v;
  }
  return out;
}

/**
 * Plain CSS on the foundation's data-slot markers. It sits outside Tailwind's layers, so it wins over utility classes;
 * colours are brand variables, so a brand change still carries through.
 */
export function componentCss(input?: ComponentStyles): string {
  const s = withDefaults(input);
  const out: string[] = [];
  for (const c of COMPONENTS) for (const o of c.opts) {
    for (const [sel, decl] of o.css[s[c.id][o.key]] ?? []) out.push(`${sel.replaceAll("&", c.root)}{${decl}}`);
  }
  return out.join("\n");
}

/** The option list the agent may choose from (written to skills/component-options.json). */
export function catalogForAgents() {
  return COMPONENTS.map((c) => ({
    id: c.id,
    title: c.title,
    group: c.group,
    about: c.about,
    ...(c.follows ? { follows: c.follows } : {}),
    options: Object.fromEntries(c.opts.map((o) => [o.key, { label: o.label, values: o.values.map(([v]) => v), default: o.default }])),
  }));
}
