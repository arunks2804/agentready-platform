// A link to the New Run screen with fields filled in, so another screen (such as a chat that suggests starting a new
// feature or initiative) can send people there with their words already in place. They check it and press Start.
import type { RunKind, StartFrom } from "./api/client";

export interface NewRunPrefill {
  product?: string;
  kind?: RunKind;
  start?: StartFrom;
  title?: string;
  idea?: string;
  goal?: string;
  markets?: string[];
  feature?: string; // for a change: the run whose approved PRD it revises
  fromRun?: string; // the run it came from
  note?: string; // why, in a few words: "Suggested in a chat in Payment receipts"
}

export function newRunLink(p: NewRunPrefill): string {
  const q = new URLSearchParams();
  const put = (k: string, v: string | undefined) => v && q.set(k, v);
  put("product", p.product);
  put("kind", p.kind);
  put("from", p.start);
  put("title", p.title);
  put("idea", p.idea);
  put("goal", p.goal);
  put("markets", p.markets?.join(", "));
  put("feature", p.feature);
  put("origin_run", p.fromRun);
  put("origin_note", p.note);
  const s = q.toString();
  return s ? `/runs/new?${s}` : "/runs/new";
}

const KINDS: RunKind[] = ["product", "initiative", "feature", "change"];
const STARTS: StartFrom[] = ["idea", "brief", "prd"];

/** Reads a prefill back from the New Run screen's address; anything unknown is ignored. */
export function readPrefill(q: URLSearchParams): NewRunPrefill {
  const kind = q.get("kind") as RunKind | null;
  const start = q.get("from") as StartFrom | null;
  const markets = (q.get("markets") ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return {
    product: q.get("product") ?? undefined,
    kind: kind && KINDS.includes(kind) ? kind : undefined,
    start: start && STARTS.includes(start) ? start : undefined,
    title: q.get("title")?.slice(0, 200) ?? undefined,
    idea: q.get("idea")?.slice(0, 5000) ?? undefined,
    goal: q.get("goal") ?? undefined,
    markets: markets.length ? markets.slice(0, 10) : undefined,
    feature: q.get("feature") ?? undefined,
    fromRun: q.get("origin_run") ?? undefined,
    note: q.get("origin_note")?.slice(0, 200) ?? undefined,
  };
}

/** Splits "India, UK; Brazil" into markets: trimmed, no repeats (ignoring case), at most 10. */
export function parseMarkets(text: string): string[] {
  const out: string[] = [];
  for (const m of text.split(/[,;\n]/)) {
    const t = m.trim().slice(0, 60);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.slice(0, 10);
}
