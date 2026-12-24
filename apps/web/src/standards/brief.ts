// Names of the areas a design brief covers, in the order the agent suggests them.
import type { BriefArea } from "../api/standards";

export const AREA_LABEL: Record<BriefArea, string> = {
  direction: "Overall direction",
  libraries: "Libraries",
  brand: "Brand",
  forms: "Forms",
  tables: "Tables",
  domain: "Domain",
  words: "Rules and words",
};
