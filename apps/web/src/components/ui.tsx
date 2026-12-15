import type { Stage } from "../api/client";

const STATUS_TEXT: Record<string, string> = {
  running: "Running",
  waiting: "Waiting for approval",
  completed: "Completed",
  rejected: "Rejected",
  failed: "Failed",
  pending: "Not started",
  done: "Done",
  approved: "Approved",
};
const STATUS_TONE: Record<string, string> = {
  running: "blue",
  waiting: "amber",
  completed: "green",
  done: "green",
  approved: "green",
  rejected: "red",
  failed: "red",
  pending: "grey",
};

/** Status shown as text plus colour, never colour alone. */
export function StatusTag({ status }: { status: string }) {
  return <span className={`tag tag-${STATUS_TONE[status] ?? "grey"}`}>{STATUS_TEXT[status] ?? status}</span>;
}

const ICON: Record<string, string> = { done: "✓", waiting: "⏳", running: "…", failed: "✗", rejected: "✗", pending: "" };

export function StageStrip({ stages, onSelect, selected }: { stages: Stage[]; onSelect?: (n: number) => void; selected?: number }) {
  return (
    <ol className="stages" aria-label="Pipeline stages">
      {stages.map((s) => (
        <li key={s.number}>
          <button
            type="button"
            className={`stage stage-${s.status}${selected === s.number ? " stage-selected" : ""}`}
            onClick={() => onSelect?.(s.number)}
            aria-label={`Stage ${s.number}, ${s.name}: ${STATUS_TEXT[s.status] ?? s.status}`}
            aria-pressed={selected === s.number}
          >
            <b>{s.number}</b>
            <span>
              {s.name} {ICON[s.status]}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <p className="error" role="alert">
      {error instanceof Error ? error.message : "Something went wrong."}
    </p>
  );
}
