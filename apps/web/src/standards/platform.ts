// Platform defaults for a new design system: what "Start from the defaults" gives, and what every agent proposal starts
// from. Real reference data, not demo data: the server ships it too (services/platform-api/internal/standards/data,
// generated from here by src/test/catalogSync.test.ts).
import type { DesignSystemVersion } from "../api/standards";
import { defaultMaps } from "./components";

export const PLATFORM_RULES = [
  "One primary action per screen, for the screen's main job.",
  "Design every state: empty, loading, error with the fix, success, and edge cases.",
  "Status is always a word and an icon, never colour alone.",
  "Every input has a visible label; errors say how to fix it, next to the field.",
  "Text and controls meet WCAG 2.2 AA contrast; everything works with a keyboard.",
  "Lead with the answer (a number, a status), then the detail.",
];

/** The first draft of a new design system, before a person or the agent changes anything. */
export const defaultVersion = (): Omit<DesignSystemVersion, "version" | "state" | "changelog"> => ({
  brand: { primary: "#4f46e5", neutral: "slate", font_heading: "system", font_body: "system", radius: "soft", density: "comfortable", logo_text: "A" },
  voice: { tone: ["Clear", "Calm"], use: [] },
  libraries: [
    { kind: "primary", library: "shadcn", status: "proposed", reason: "Platform default: prototypes render it live, and you own the code, so the brand goes all the way down." },
    { kind: "tables", library: "tanstack-table", status: "proposed", reason: "Platform default: headless, so tables match the primary library." },
    { kind: "charts", library: "none", status: "guidance", reason: "Choose one when a product needs charts." },
    { kind: "editor", library: "none", status: "guidance", reason: "Choose one when a product needs rich text." },
    { kind: "diagrams", library: "none", status: "guidance", reason: "Choose one when a product needs diagrams." },
    { kind: "maps", library: "none", status: "guidance", reason: "Choose one when a product needs maps. Prototypes draw maps offline either way." },
    { kind: "spatial", library: "none", status: "guidance", reason: "Choose one when a product needs heatmaps, trajectories or large spatial data." },
  ],
  components: [
    { id: "button", name: "Button", from: "shadcn", status: "proposed" },
    { id: "input", name: "Input and Field", from: "shadcn", status: "proposed" },
    { id: "select", name: "Select", from: "shadcn", status: "proposed" },
    { id: "dialog", name: "Dialog", from: "shadcn", status: "proposed" },
    { id: "table", name: "Data table", from: "tanstack-table", status: "proposed", note: "TanStack logic with shadcn/ui table styles." },
    { id: "badge", name: "Status badge", from: "shadcn", status: "proposed" },
    { id: "empty", name: "Empty state", from: "custom", status: "proposed" },
    { id: "stat", name: "Stat card", from: "custom", status: "proposed" },
  ],
  rules: PLATFORM_RULES.map((text, i) => ({ id: `p${i}`, text, source: "platform", status: "guidance" })),
  domains: [],
  styles: {},
  maps: defaultMaps(),
});
