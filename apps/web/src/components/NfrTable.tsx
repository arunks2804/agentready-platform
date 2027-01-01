import { Check, PencilLine, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { NFR_FIELDS, SENSITIVITIES, checkNfrs, nfrCost, nfrMeaning, nfrValue, type NFRs, type NfrKey, type Sensitivity } from "../standards/nfr";

/** Where a run's NFR number came from: the product, changed for this run (with a reason), or the agent's default. */
export type NfrSource = "product" | "run" | "default";

/** The NFRs as a table: each number, what it means and what it costs, in plain words. With `onSave`, an Edit button
 * turns it into a form. `marks` and `actions` add a run's per-number notes (where it came from, confirm buttons). */
export function NfrTable({ value, onSave, busy, marks, actions, empty }: {
  value: NFRs;
  onSave?: (next: NFRs) => void;
  busy?: boolean;
  marks?: Partial<Record<NfrKey, ReactNode>>;
  actions?: Partial<Record<NfrKey, ReactNode>>;
  empty?: string;
}) {
  const [draft, setDraft] = useState<NFRs | null>(null);
  if (draft) return <NfrForm value={draft} onChange={setDraft} busy={busy} onCancel={() => setDraft(null)} onSave={(v) => { onSave?.(v); setDraft(null); }} />;
  const rows = NFR_FIELDS.filter((f) => value[f.key] !== undefined || onSave);
  return (
    <div className="stack" style={{ gap: 8 }}>
      {rows.length ? (
        <table className="tbl" aria-label="NFRs">
          <thead><tr><th scope="col">What</th><th scope="col">Number</th><th scope="col">What it means</th></tr></thead>
          <tbody>
            {rows.map((f) => {
              const v = value[f.key];
              const cost = nfrCost(f.key, v);
              return (
                <tr key={f.key}>
                  <th scope="row" style={{ width: 180 }}>{f.label}</th>
                  <td style={{ width: 170 }}>
                    <span className={v === undefined ? "muted" : ""}>{nfrValue(f.key, v)}</span> {marks?.[f.key]}
                  </td>
                  <td>
                    <span className="small">{nfrMeaning(f.key, v) || <span className="muted">{f.hint}</span>}</span>
                    {cost && <div className="tiny muted">{cost}</div>}
                    {actions?.[f.key]}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>{empty ?? "No NFRs yet."}</p>
      )}
      {!!value.other?.length && <ul className="small" style={{ margin: 0 }}>{value.other.map((o) => <li key={o}>{o}</li>)}</ul>}
      {onSave && (
        <div><button type="button" className="btn btn-sm" disabled={busy} onClick={() => setDraft(structuredClone(value))}><PencilLine size={13} aria-hidden /> Edit NFRs</button></div>
      )}
    </div>
  );
}

/** The NFR numbers as a form. An empty box means "not decided". */
export function NfrForm({ value, onChange, onSave, onCancel, busy }: { value: NFRs; onChange: (v: NFRs) => void; onSave?: (v: NFRs) => void; onCancel?: () => void; busy?: boolean }) {
  const problems = checkNfrs(value);
  const set = (k: NfrKey, v: NFRs[NfrKey] | undefined) => {
    const next = { ...value } as Record<string, unknown>;
    if (v === undefined || (Array.isArray(v) && !v.length)) delete next[k];
    else next[k] = v;
    onChange(next as NFRs);
  };
  return (
    <div className="stack" style={{ gap: 10 }} aria-label="Edit NFRs">
      <div className="nfr-form" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
        {NFR_FIELDS.map((f) => {
          const id = `nfr-${f.key}`;
          const v = value[f.key];
          const name = `${f.label}${f.unit ? ` (${f.unit})` : ""}`;
          return (
            <label key={f.key} className="stack" style={{ gap: 4 }} htmlFor={id}>
              <span className="small" style={{ fontWeight: 500 }}>{f.label}{f.unit ? ` (${f.unit})` : ""}</span>
              {f.kind === "sensitivity" ? (
                <select id={id} aria-label={name} className="input" value={(v as string) ?? ""} onChange={(e) => set(f.key, (e.target.value || undefined) as Sensitivity | undefined)}>
                  <option value="">Not decided</option>
                  {SENSITIVITIES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                </select>
              ) : f.kind === "regions" ? (
                <input id={id} aria-label={name} className="input" value={((v as string[]) ?? []).join(", ")} placeholder="e.g. India (Mumbai)" onChange={(e) => set(f.key, e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} />
              ) : (
                <input id={id} aria-label={name} className="input" type="number" min={f.min} max={f.max} step={f.kind === "int" ? 1 : "any"} value={(v as number | undefined) ?? ""} onChange={(e) => set(f.key, e.target.value === "" ? undefined : Number(e.target.value))} />
              )}
              <span className="tiny muted">{f.hint}</span>
            </label>
          );
        })}
      </div>
      {problems.length > 0 && <ul className="small" role="alert" style={{ margin: 0, color: "var(--danger, #b42318)" }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {onSave && (
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || problems.length > 0} onClick={() => onSave(value)}><Check size={13} aria-hidden /> Save</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}><X size={13} aria-hidden /> Cancel</button>
        </div>
      )}
    </div>
  );
}
