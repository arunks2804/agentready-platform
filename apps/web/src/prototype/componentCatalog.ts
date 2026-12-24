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
export type Group = (typeof GROUPS)[number];
export interface ComponentDef {
  id: string;
  title: string;
  group: Group;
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

export const GROUPS = ["Actions", "Forms", "Feedback", "Data", "Navigation", "Overlays", "Charts", "Maps and spatial", "Live operations", "Media"] as const;
/** Families a design system adds when its products need them; the core UI is always in. */
export const OPTIONAL_GROUPS: readonly Group[] = ["Charts", "Maps and spatial", "Live operations", "Media"];
export const FAMILIES: { id: string; name: string; groups: readonly Group[]; screen?: string; about: string }[] = [
  { id: "core", name: "Core UI", groups: ["Actions", "Forms", "Feedback", "Data", "Navigation", "Overlays"], about: "Buttons, forms, tables, navigation and overlays. Every product uses these." },
  { id: "charts", name: "Charts", groups: ["Charts"], screen: "charts", about: "Time series, bars, sparklines and sensor readings." },
  { id: "maps", name: "Maps and spatial", groups: ["Maps and spatial"], screen: "maps", about: "Maps, markers, routes, geofences, heatmaps, floor plans, people movement, pathways and replay." },
  { id: "live", name: "Live operations", groups: ["Live operations"], screen: "live", about: "Live status, event feeds, device and vehicle cards, and alert streams." },
  { id: "media", name: "Media", groups: ["Media"], screen: "media", about: "Camera tiles and snapshots." },
];
export const isOptional = (c: { group: Group }) => OPTIONAL_GROUPS.includes(c.group);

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
  // ---------- Charts (optional family) ----------
  {
    id: "line_chart",
    title: "Line chart",
    group: "Charts",
    screen: "charts",
    root: '[data-slot="line-chart"]',
    about: "A measure over time, up to four series, with a hover readout.",
    example: "Thicker lines with points and no grid",
    names: ["line chart", "time series", "trend chart", "line graph"],
    opts: [
      { key: "width", label: "Line", values: [["thin", "Thin"], ["default", "Default"], ["thick", "Thick"]], default: "default", say: { thick: ["thicker", "bold"], thin: ["thinner", "fine"] }, css: { thin: [['& [data-slot="chart-line"]', "stroke-width:1.5px"]], thick: [['& [data-slot="chart-line"]', "stroke-width:3px"]] } },
      onOff("points", "Points", "off", [], [['& [data-slot="chart-points"]', "display:inline"]], ["points", "dots", "markers"]),
      onOff("area", "Area fill", "on", [['& [data-slot="chart-area"]', "display:none"]], [], ["area", "fill", "shading"]),
      onOff("grid", "Grid lines", "on", [['& [data-slot="chart-grid"] line', "display:none"]], [], ["grid", "gridlines"]),
      { key: "palette", label: "Series colours", values: [["brand", "Brand first"], ["safe", "Colour-blind safe"], ["mono", "Brand shades"]], default: "brand", say: { safe: ["colour blind", "color blind", "accessible colours"], mono: ["one colour", "shades", "monochrome"] }, css: { safe: [["&", "--chart-1:#0072b2;--chart-2:#e69f00;--chart-3:#009e73;--chart-4:#cc79a7"]], mono: [["&", "--chart-2:color-mix(in srgb,var(--ds-primary) 65%,white);--chart-3:color-mix(in srgb,var(--ds-primary) 40%,white);--chart-4:color-mix(in srgb,var(--ds-primary) 70%,black)"]] } },
    ],
  },
  {
    id: "bar_chart",
    title: "Bar chart",
    group: "Charts",
    screen: "charts",
    root: '[data-slot="bar-chart"]',
    about: "One measure across categories or days.",
    example: "Square bars in dark grey",
    names: ["bar chart", "bars", "column chart", "histogram"],
    opts: [
      { key: "corners", label: "Bar ends", values: [["square", "Square"], ["rounded", "Rounded"], ["round", "Round"]], default: "rounded", say: { square: ["sharp"], round: ["pill", "very round"] }, css: { square: [['& [data-slot="chart-bar"]', "rx:0"]], round: [['& [data-slot="chart-bar"]', "rx:10px"]] } },
      colour("colour", "Colour", ["brand", "dark", "grey"], (r) => [["&", `--chart-1:${COLOUR_ROLES[r].bg};--chart-1-strong:${COLOUR_ROLES[r].bg}`]]),
      onOff("grid", "Grid lines", "on", [['& [data-slot="chart-grid"] line', "display:none"]], [], ["grid", "gridlines"]),
    ],
  },
  {
    id: "sparkline",
    title: "Sparkline",
    group: "Charts",
    screen: "charts",
    root: '[data-slot="sparkline"]',
    about: "A tiny trend next to a number, with no axes.",
    example: "Sparklines without the shaded area",
    names: ["sparkline", "sparklines", "mini chart", "trend line"],
    opts: [
      onOff("area", "Shaded area", "on", [['& [data-slot="spark-area"]', "display:none"]], [], ["area", "fill", "shading"]),
      { key: "width", label: "Line", values: [["thin", "Thin"], ["default", "Default"], ["thick", "Thick"]], default: "default", css: { thin: [['& [data-slot="spark-line"]', "stroke-width:1px"]], thick: [['& [data-slot="spark-line"]', "stroke-width:2.4px"]] } },
    ],
  },
  {
    id: "gauge",
    title: "Sensor reading",
    group: "Charts",
    screen: "charts",
    root: '[data-slot="gauge"]',
    about: "One reading against its safe range, with a word for its state.",
    example: "Readings as bars instead of rings",
    names: ["gauge", "gauges", "sensor reading", "meter", "dial", "reading"],
    opts: [
      { key: "style", label: "Shape", values: [["ring", "Ring"], ["bar", "Bar"]], default: "ring", say: { bar: ["bars", "horizontal", "linear"], ring: ["dial", "circle", "donut"] }, css: { bar: [['& [data-slot="gauge-ring"]', "display:none"], ['& [data-slot="gauge-bar"]', "display:grid"]] } },
      { key: "colour", label: "Colour", values: [["status", "By state"], ["brand", "Brand only"]], default: "status", say: { brand: ["brand colour", "one colour"] }, css: { brand: [["&", "--gauge-success:var(--ds-primary);--gauge-warning:var(--ds-primary);--gauge-destructive:var(--ds-primary)"]] } },
    ],
  },
  // ---------- Maps and spatial (optional family) ----------
  {
    id: "map",
    title: "Map",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="map"]',
    about: "The base map: drag to move, buttons or Ctrl and scroll to zoom. Its look sets the mood for every layer on it.",
    example: "A dark map with square corners",
    names: ["map", "maps", "base map", "basemap", "map style"],
    opts: [
      {
        key: "style", label: "Map style", values: [["light", "Light"], ["muted", "Muted grey"], ["dark", "Dark"], ["brand", "Brand tint"]], default: "light",
        say: { dark: ["dark mode", "night", "black"], muted: ["grey", "gray", "quiet", "neutral"], brand: ["brand colour", "tinted", "coloured"] },
        css: {
          muted: [["&", "--map-water:#e5e7eb;--map-land:#f9fafb;--map-border:#d1d5db;--map-area:#f3f4f6;--map-road:#ffffff;--map-building:#e5e7eb;--map-text:#6b7280"]],
          dark: [["&", "--map-water:color-mix(in srgb,var(--ds-foreground) 92%,black);--map-land:color-mix(in srgb,var(--ds-foreground) 82%,var(--ds-background));--map-border:color-mix(in srgb,var(--ds-foreground) 65%,var(--ds-background));--map-area:color-mix(in srgb,var(--ds-foreground) 76%,var(--ds-primary));--map-road:color-mix(in srgb,var(--ds-foreground) 55%,var(--ds-background));--map-building:color-mix(in srgb,var(--ds-foreground) 68%,var(--ds-background));--map-text:color-mix(in srgb,var(--ds-foreground) 20%,var(--ds-background))"]],
          brand: [["&", "--map-water:color-mix(in srgb,var(--ds-primary) 16%,white);--map-land:color-mix(in srgb,var(--ds-background) 97%,var(--ds-muted));--map-border:color-mix(in srgb,var(--ds-primary) 22%,var(--ds-border));--map-area:color-mix(in srgb,var(--ds-primary) 6%,white);--map-road:#ffffff;--map-building:color-mix(in srgb,var(--ds-primary) 14%,var(--ds-muted));--map-text:color-mix(in srgb,var(--ds-primary) 60%,black)"]],
        },
      },
      corners("0", "16px"),
      { key: "controls", label: "Zoom buttons", values: [["top", "Top right"], ["bottom", "Bottom right"]], default: "top", say: { bottom: ["at the bottom", "lower"] }, css: { bottom: [['& [data-slot="map-controls"]', "top:auto;bottom:1.6rem"]] } },
    ],
  },
  {
    id: "marker",
    title: "Markers",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="map-markers"]',
    about: "Things at a place: vehicles, sensors, sites. Close ones are grouped with a count.",
    example: "Small dots without labels",
    names: ["marker", "markers", "pin", "pins", "map pin", "cluster", "clusters"],
    opts: [
      { key: "shape", label: "Shape", values: [["pin", "Pin"], ["dot", "Dot"]], default: "pin", say: { dot: ["dots", "circles", "points"], pin: ["pins", "drop"] }, css: { dot: [['& [data-slot="marker-pin"]', "display:none"], ['& [data-slot="marker-dot"]', "display:inline"]] } },
      { key: "size", label: "Size", values: [["small", "Small"], ["default", "Default"], ["large", "Large"]], default: "default", say: { large: ["bigger", "larger"], small: ["smaller", "tiny"] }, css: { small: [['& :is([data-slot="marker-pin"],[data-slot="marker-dot"])', "scale:.75"]], large: [['& :is([data-slot="marker-pin"],[data-slot="marker-dot"])', "scale:1.3"]] } },
      onOff("labels", "Labels", "on", [['& [data-slot="marker-label"]', "display:none"]], [], ["label", "labels", "names", "text"]),
    ],
  },
  {
    id: "route",
    title: "Routes and trajectories",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="map-route"]',
    about: "Where a vehicle went or will go, with its direction. In a replay the part ahead is lighter.",
    example: "Thick dashed routes without arrows",
    names: ["route", "routes", "trajectory", "trajectories", "track", "trail", "path line"],
    opts: [
      { key: "width", label: "Line", values: [["thin", "Thin"], ["default", "Default"], ["thick", "Thick"]], default: "default", say: { thick: ["thicker", "bold", "wider"], thin: ["thinner", "fine"] }, css: { thin: [['& :is([data-slot="route-line"],[data-slot="route-ahead"])', "stroke-width:2px"], ['& [data-slot="route-casing"]', "stroke-width:5px"]], thick: [['& :is([data-slot="route-line"],[data-slot="route-ahead"])', "stroke-width:5.5px"], ['& [data-slot="route-casing"]', "stroke-width:9px"]] } },
      { key: "line", label: "Style", values: [["solid", "Solid"], ["dashed", "Dashed"]], default: "solid", say: { dashed: ["dashes", "dotted"] }, css: { dashed: [['& [data-slot="route-line"]', "stroke-dasharray:9 6"]] } },
      onOff("arrows", "Direction arrows", "on", [['& [data-slot="route-arrows"]', "display:none"]], [], ["arrow", "arrows", "direction"]),
      onOff("time", "Time points", "off", [], [['& [data-slot="route-time"]', "display:inline"]], ["time", "time points", "stops", "breadcrumbs"]),
    ],
  },
  {
    id: "geofence",
    title: "Geofences and zones",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="map-zone"]',
    about: "Areas with a meaning: allowed, restricted, a site, a charging area.",
    example: "Solid borders with a stronger fill",
    names: ["geofence", "geofences", "zone", "zones", "area", "areas", "boundary"],
    opts: [
      { key: "fill", label: "Fill", values: [["none", "None"], ["light", "Light"], ["strong", "Strong"]], default: "light", say: { none: ["outline only", "no fill"], strong: ["darker", "stronger"] }, css: { none: [['& [data-slot="zone-area"]', "fill-opacity:0"]], strong: [['& [data-slot="zone-area"]', "fill-opacity:.28"]] } },
      { key: "border", label: "Border", values: [["dashed", "Dashed"], ["solid", "Solid"]], default: "dashed", css: { solid: [['& [data-slot="zone-area"]', "stroke-dasharray:none"]] } },
      onOff("labels", "Labels", "on", [['& [data-slot="zone-label"]', "display:none"]], [], ["label", "labels", "names"]),
    ],
  },
  {
    id: "heatmap",
    title: "Heatmap",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="map-heat"]',
    about: "Where things happen most: emissions, people, stops, alerts. Light is low, dark is high.",
    example: "A magma scale with crisp cells",
    names: ["heatmap", "heat map", "density", "hotspots", "colour scale", "color scale"],
    opts: [
      {
        key: "scale", label: "Colour scale", kind: "choice", values: [["viridis", "Viridis"], ["magma", "Magma"], ["cividis", "Cividis"], ["brand", "Brand"]], default: "viridis",
        say: { magma: ["warm", "fire", "red"], cividis: ["colour blind", "color blind", "blue yellow"], brand: ["brand colour", "one colour"] },
        css: {
          magma: [['[data-slot="map"],[data-slot="floorplan"],[data-slot="map-legend"]', "--heat-1:#fcfdbf;--heat-2:#fe9f6d;--heat-3:#de4968;--heat-4:#8c2981;--heat-5:#3b0f70;--heat-6:#000004"]],
          cividis: [['[data-slot="map"],[data-slot="floorplan"],[data-slot="map-legend"]', "--heat-1:#fee838;--heat-2:#c8b866;--heat-3:#948e77;--heat-4:#666970;--heat-5:#35456c;--heat-6:#00224e"]],
          brand: [['[data-slot="map"],[data-slot="floorplan"],[data-slot="map-legend"]', "--heat-1:color-mix(in srgb,var(--ds-primary) 14%,white);--heat-2:color-mix(in srgb,var(--ds-primary) 32%,white);--heat-3:color-mix(in srgb,var(--ds-primary) 52%,white);--heat-4:color-mix(in srgb,var(--ds-primary) 76%,white);--heat-5:var(--ds-primary);--heat-6:color-mix(in srgb,var(--ds-primary) 70%,black)"]],
        },
      },
      { key: "opacity", label: "Strength", values: [["light", "Light"], ["default", "Default"], ["strong", "Strong"]], default: "default", say: { light: ["lighter", "subtle", "see-through"], strong: ["stronger", "solid", "opaque"] }, css: { light: [["&", "opacity:.45"]], strong: [["&", "opacity:.9"]] } },
      { key: "edges", label: "Edges", values: [["soft", "Soft"], ["cells", "Crisp cells"]], default: "soft", say: { cells: ["grid", "crisp", "squares", "pixels"] }, css: { cells: [['& [data-slot="heat-cells"]', "filter:none"]] } },
    ],
  },
  {
    id: "floorplan",
    title: "Floor plan",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="floorplan"]',
    about: "A building floor in metres, from your own plan. Every map layer works on it too.",
    example: "Blueprint style without the grid",
    names: ["floor plan", "floorplan", "floor", "building plan", "indoor map", "rooms"],
    opts: [
      {
        key: "style", label: "Style", values: [["plain", "Plain"], ["blueprint", "Blueprint"], ["dark", "Dark"]], default: "plain", say: { blueprint: ["blue", "technical"], dark: ["dark mode", "night"] },
        css: {
          blueprint: [["&", "--fp-bg:#0c3b7a;--fp-room:rgb(255 255 255 / .06);--fp-wall:rgb(255 255 255 / .85);--fp-grid:rgb(255 255 255 / .12);--fp-text:rgb(255 255 255 / .85)"]],
          dark: [["&", "--fp-bg:color-mix(in srgb,var(--ds-foreground) 90%,black);--fp-room:color-mix(in srgb,var(--ds-foreground) 82%,var(--ds-background));--fp-wall:color-mix(in srgb,var(--ds-foreground) 50%,var(--ds-background));--fp-grid:color-mix(in srgb,var(--ds-foreground) 82%,var(--ds-background));--fp-text:color-mix(in srgb,var(--ds-foreground) 20%,var(--ds-background))"]],
        },
      },
      onOff("grid", "Metre grid", "on", [['& [data-slot="fp-grid"]', "display:none"]], [], ["grid", "metre grid", "meter grid"]),
      onOff("labels", "Room names", "on", [['& [data-slot="fp-label"]', "display:none"]], [], ["labels", "room names", "names"]),
    ],
  },
  {
    id: "movement",
    title: "People movement",
    group: "Maps and spatial",
    screen: "maps",
    root: ':is([data-slot="map-people"],[data-slot="map-flows"])',
    about: "Where people or assets are, the trail behind them, and flows between places (width shows how many).",
    example: "Bigger dots without trails",
    names: ["people movement", "movement", "people", "flows", "flow", "occupancy", "trails", "footfall"],
    opts: [
      onOff("trails", "Trails", "on", [['& [data-slot="person-trail"]', "display:none"]], [], ["trail", "trails", "history"]),
      { key: "size", label: "Dots", values: [["small", "Small"], ["default", "Default"], ["large", "Large"]], default: "default", say: { large: ["bigger"], small: ["smaller"] }, css: { small: [['& [data-slot="person"]', "r:2.6px"]], large: [['& [data-slot="person"]', "r:5.5px"]] } },
      colour("flows", "Flow colour", ["brand", "dark", "warning"], (r) => [['& [data-slot="flow-line"]', `stroke:${COLOUR_ROLES[r].bg}`]]),
    ],
  },
  {
    id: "pathway",
    title: "Pathways and wayfinding",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="map-path"]',
    about: "The way to walk or drive somewhere, with numbered steps.",
    example: "Solid pathways without step numbers",
    names: ["pathway", "pathways", "wayfinding", "directions", "walking route", "way"],
    opts: [
      { key: "line", label: "Line", values: [["dotted", "Dotted"], ["solid", "Solid"], ["dashed", "Dashed"]], default: "dotted", say: { solid: ["continuous"], dashed: ["dashes"] }, css: { solid: [['& [data-slot="path-line"]', "stroke-dasharray:none;stroke-width:3.5px"]], dashed: [['& [data-slot="path-line"]', "stroke-dasharray:10 7;stroke-width:3.5px"]] } },
      onOff("steps", "Step numbers", "on", [['& [data-slot="path-step"]', "display:none"]], [], ["steps", "numbers", "step numbers"]),
    ],
  },
  {
    id: "replay",
    title: "Replay timeline",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="replay"]',
    about: "Play back what happened: a scrubber, play and pause, speed, and events along the way.",
    example: "A square play button without speed",
    names: ["replay", "timeline", "playback", "scrubber", "time slider", "history"],
    opts: [
      onOff("events", "Event marks", "on", [['& [data-slot="replay-events"]', "display:none"]], [], ["events", "event marks", "ticks"]),
      onOff("speed", "Speed control", "on", [['& [data-slot="replay-speed"]', "display:none"]], [], ["speed", "faster", "slower"]),
      { key: "button", label: "Play button", values: [["round", "Round"], ["square", "Rounded square"]], default: "round", css: { square: [['& [data-slot="replay-play"]', "border-radius:calc(var(--ds-radius) * .6)"]] } },
    ],
  },
  {
    id: "maplegend",
    title: "Map legend and layers",
    group: "Maps and spatial",
    screen: "maps",
    root: '[data-slot="map-legend"]',
    about: "What the colours and lines mean, with switches to show or hide layers.",
    example: "A minimal legend at the bottom",
    names: ["legend", "map legend", "layers", "layer switcher", "key"],
    opts: [
      { key: "position", label: "Position", values: [["top", "Top left"], ["bottom", "Bottom left"]], default: "top", say: { bottom: ["at the bottom", "lower"] }, css: { bottom: [["&", "top:auto;bottom:.5rem"]] } },
      { key: "style", label: "Style", values: [["card", "Card"], ["minimal", "Minimal"]], default: "card", say: { minimal: ["plain", "no box", "transparent"] }, css: { minimal: [["&", "background:transparent;border-color:transparent;box-shadow:none"]] } },
    ],
  },
  // ---------- Live operations (optional family) ----------
  {
    id: "live_status",
    title: "Live status",
    group: "Live operations",
    screen: "live",
    root: '[data-slot="live-status"]',
    about: "Says the data is live, and how fresh it is.",
    example: "Live status without the pill",
    names: ["live status", "live indicator", "connection status", "freshness"],
    opts: [{ key: "style", label: "Style", values: [["pill", "Pill"], ["plain", "Plain"]], default: "pill", say: { plain: ["no border", "text only"] }, css: { plain: [["&", "border-color:transparent;padding-left:0;background:transparent"]] } }],
  },
  {
    id: "live_feed",
    title: "Live event feed",
    group: "Live operations",
    screen: "live",
    root: '[data-slot="live-feed"]',
    about: "Events as they happen, newest first.",
    example: "A compact feed without details",
    names: ["live feed", "event feed", "activity feed", "events", "log"],
    opts: [
      { key: "density", label: "Rows", values: [["compact", "Compact"], ["normal", "Normal"]], default: "normal", say: { compact: ["tighter", "denser", "smaller"] }, css: { compact: [['& [data-slot="feed-item"]', "padding-top:.35rem;padding-bottom:.35rem"]] } },
      onOff("details", "Details", "on", [['& [data-slot="feed-detail"]', "display:none"]], [], ["details", "second line", "description"]),
      onOff("fresh", "Highlight new", "on", [['& [data-slot="feed-item"][data-fresh]', "background:transparent"]], [], ["highlight", "new items"]),
    ],
  },
  {
    id: "device_card",
    title: "Device and vehicle status",
    group: "Live operations",
    screen: "live",
    root: '[data-slot="device-card"]',
    about: "One vehicle, sensor or machine: its state, battery, signal and key facts.",
    example: "Compact cards without signal bars",
    names: ["device card", "vehicle card", "asset card", "device status", "vehicle status", "sensor card"],
    opts: [
      { key: "layout", label: "Layout", values: [["detailed", "Detailed"], ["compact", "Compact"]], default: "detailed", say: { compact: ["smaller", "less detail", "short"] }, css: { compact: [['& [data-slot="device-facts"]', "display:none"]] } },
      onOff("battery", "Battery", "on", [['& [data-slot="device-battery"]', "display:none"]], [], ["battery", "charge"]),
      onOff("signal", "Signal", "on", [['& [data-slot="device-signal"]', "display:none"]], [], ["signal", "connection", "bars"]),
    ],
  },
  {
    id: "alert_stream",
    title: "Alert stream",
    group: "Live operations",
    screen: "live",
    root: '[data-slot="alert-stream"]',
    about: "Alerts by severity, each with what to do: acknowledge it.",
    example: "Severity badges on a tinted background",
    names: ["alert stream", "alerts", "alarms", "incidents", "alert list"],
    opts: [
      { key: "mark", label: "Severity mark", values: [["bar", "Bar"], ["badge", "Badge"], ["both", "Both"]], default: "bar", say: { badge: ["badges", "label", "tag"], both: ["bar and badge"] }, css: { badge: [['& [data-slot="alert-bar"]', "display:none"], ['& [data-slot="alert-badge"]', "display:inline"]], both: [['& [data-slot="alert-badge"]', "display:inline"]] } },
      { key: "fill", label: "Background", values: [["plain", "Plain"], ["tinted", "Tinted by severity"]], default: "plain", say: { tinted: ["tint", "coloured background", "colored background"] }, css: { tinted: [['& [data-slot="stream-alert"]:is([data-severity="critical"],[data-severity="serious"])', "background:color-mix(in srgb,var(--ds-destructive) 8%,var(--ds-card))"], ['& [data-slot="stream-alert"][data-severity="warning"]', "background:color-mix(in srgb,var(--ds-warning) 9%,var(--ds-card))"]] } },
    ],
  },
  // ---------- Media (optional family) ----------
  {
    id: "camera",
    title: "Camera tile",
    group: "Media",
    screen: "media",
    root: '[data-slot="camera"]',
    about: "A camera or video feed with its name, state and time.",
    example: "Square camera tiles without the time",
    names: ["camera", "cameras", "video", "cctv", "feed tile", "stream"],
    opts: [
      corners("0", "18px"),
      onOff("time", "Time", "on", [['& [data-slot="camera-time"]', "display:none"]], [], ["time", "clock", "timestamp"]),
      onOff("name", "Name", "on", [['& [data-slot="camera-name"]', "display:none"]], [], ["name", "caption", "label"]),
    ],
  },
  {
    id: "snapshots",
    title: "Snapshots",
    group: "Media",
    screen: "media",
    root: '[data-slot="snapshots"]',
    about: "Pictures from an event or inspection, in a grid.",
    example: "Three snapshots per row",
    names: ["snapshots", "photos", "gallery", "images", "thumbnails"],
    opts: [{ key: "columns", label: "Per row", values: [["2", "2"], ["3", "3"], ["4", "4"]], default: "4", say: { "2": ["two", "bigger"], "3": ["three"], "4": ["four"] }, css: { "2": [["&", "grid-template-columns:repeat(2,minmax(0,1fr))"]], "3": [["&", "grid-template-columns:repeat(3,minmax(0,1fr))"]] } }],
  },
];

export const BY_ID: Record<string, ComponentDef> = Object.fromEntries(COMPONENTS.map((c) => [c.id, c]));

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
    family: FAMILIES.find((f) => f.groups.includes(c.group))?.id ?? "core",
    about: c.about,
    ...(c.follows ? { follows: c.follows } : {}),
    options: Object.fromEntries(c.opts.map((o) => [o.key, { label: o.label, values: o.values.map(([v]) => v), default: o.default }])),
  }));
}
