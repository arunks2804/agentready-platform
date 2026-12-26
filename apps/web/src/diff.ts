export type DiffLine = { kind: "same" | "add" | "del"; text: string };

/** Line diff (longest common subsequence). Fine for PRD-sized text. */
export function lineDiff(a: string, b: string): DiffLine[] {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = x.length;
  const m = y.length;
  if (n * m > 4_000_000) return [...x.map((text) => ({ kind: "del" as const, text })), ...y.map((text) => ({ kind: "add" as const, text }))];
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ kind: "same", text: x[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ kind: "del", text: x[i++] });
    else out.push({ kind: "add", text: y[j++] });
  }
  while (i < n) out.push({ kind: "del", text: x[i++] });
  while (j < m) out.push({ kind: "add", text: y[j++] });
  return out;
}

/** The text a stage's output is best compared by: its main document, or the whole output. */
export function mainText(stage: number, output: unknown): string {
  const o = (output ?? {}) as Record<string, unknown>;
  if (stage === 1 && o.sections && typeof o.sections === "object") return JSON.stringify(o.sections, null, 2);
  if (stage === 1 && typeof o.prd === "string") return o.prd;
  if (stage === 0 && o.mrd) return JSON.stringify(o.mrd, null, 2) + (o.prd_draft ? "\n\n" + String(o.prd_draft) : "");
  if (stage === 2 && typeof o.doc === "string") {
    const { doc, ...rest } = o;
    return doc + "\n\n" + JSON.stringify(rest, null, 2);
  }
  if (stage === 3 && Array.isArray(o.stories))
    return (o.stories as { id: string; title: string; user_story: string; size: string; acceptance: string[] }[])
      .map((s) => [`${s.id} ${s.title} (${s.size})`, s.user_story, ...s.acceptance.map((a) => `  - ${a}`)].join("\n"))
      .join("\n\n");
  return JSON.stringify(output, null, 2);
}

export type DiffChunk = DiffLine | { kind: "gap"; count: number };

/** Keeps `context` unchanged lines around each change and folds the rest into gaps. */
export function foldDiff(lines: DiffLine[], context = 2): DiffChunk[] {
  const keep = lines.map(() => false);
  lines.forEach((l, i) => {
    if (l.kind === "same") return;
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) keep[k] = true;
  });
  const out: DiffChunk[] = [];
  let gap = 0;
  lines.forEach((l, i) => {
    if (keep[i]) {
      if (gap) out.push({ kind: "gap", count: gap });
      gap = 0;
      out.push(l);
    } else gap++;
  });
  if (gap) out.push({ kind: "gap", count: gap });
  return out;
}
