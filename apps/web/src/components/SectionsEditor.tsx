// Edit a templated document (MRD or PRD) section by section: change, add or remove any field. Generic over the
// section shapes, so a new template section needs no new editor code.
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

/** Fields with a fixed set of values, by section and field name ("*" for any section). */
const CHOICES: Record<string, string[]> = {
  "*.priority": ["P1", "P2", "P3"],
  "*.likelihood": ["low", "medium", "high"],
  "*.impact": ["low", "medium", "high"],
  "*.basis": ["sourced", "estimate"],
  "segments.kind": ["B2B", "B2C"],
  "personas.type": ["buyer", "user", "both", "consumer"],
  "competitors.kind": ["direct", "indirect", "status_quo"],
  "integrations.kind": ["internal", "external", "team", "other_work"],
  "integrations.status": ["exists", "needs_change", "new", "unknown"],
  "nfr.category": ["performance", "availability", "security", "privacy", "accessibility", "scale", "localisation", "compatibility"],
};

const label = (k: string) => {
  const s = k.replace(/_/g, " ");
  const up = { tam: "TAM", sam: "SAM", som: "SOM", b2b: "B2B", b2c: "B2C", nfr: "Non-functional" } as Record<string, string>;
  return up[k] ?? s.charAt(0).toUpperCase() + s.slice(1);
};

/** An empty item shaped like an existing one, for "Add". */
function blank(v: Json): Json {
  if (typeof v === "string") return "";
  if (typeof v === "number") return 0;
  if (typeof v === "boolean") return false;
  if (Array.isArray(v)) return [];
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)]));
  return "";
}

function Field({ section, name, value, onChange, depth }: { section: string; name: string; value: Json; onChange: (v: Json) => void; depth: number }) {
  const id = `${section}-${name}-${depth}`;
  const choices = CHOICES[`${section}.${name}`] ?? CHOICES[`*.${name}`];
  if (typeof value === "boolean") {
    return (
      <label className="se-check">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> {label(name)}
      </label>
    );
  }
  if (typeof value === "number") {
    return (
      <label className="se-field">
        <span>{label(name)}</span>
        <input className="input" type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </label>
    );
  }
  if (typeof value === "string" || value === null) {
    const v = typeof value === "string" ? value : "";
    if (choices && (choices.includes(v) || v === "")) {
      return (
        <label className="se-field">
          <span>{label(name)}</span>
          <select className="input" value={v} onChange={(e) => onChange(e.target.value)}>
            {choices.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
      );
    }
    const long = v.length > 70 || v.includes("\n") || ["text", "statement", "idea", "description", "impact", "mitigation"].includes(name);
    return (
      <label className="se-field" htmlFor={id}>
        <span>{label(name)}</span>
        {long ? (
          <textarea id={id} className="input" rows={Math.min(6, Math.max(2, Math.ceil(v.length / 90)))} value={v} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <input id={id} className="input" value={v} onChange={(e) => onChange(e.target.value)} />
        )}
      </label>
    );
  }
  if (Array.isArray(value)) {
    const objects = value.length > 0 && value.every((x) => x && typeof x === "object" && !Array.isArray(x));
    const set = (i: number, x: Json) => onChange(value.map((y, j) => (j === i ? x : y)));
    const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
    return (
      <fieldset className="se-list">
        <legend>{label(name)}</legend>
        {value.map((x, i) =>
          objects ? (
            <div key={i} className="se-item">
              <Obj section={section} value={x as Obj} onChange={(y) => set(i, y)} depth={depth + 1} />
              <button type="button" className="btn btn-sm btn-ghost se-remove" onClick={() => remove(i)} aria-label={`Remove ${label(name)} ${i + 1}`}>
                <Trash2 size={13} aria-hidden /> Remove
              </button>
            </div>
          ) : (
            <div key={i} className="se-row">
              <input className="input grow" value={String(x ?? "")} aria-label={`${label(name)} ${i + 1}`} onChange={(e) => set(i, e.target.value)} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(i)} aria-label={`Remove ${label(name)} ${i + 1}`}>
                <Trash2 size={13} aria-hidden />
              </button>
            </div>
          ),
        )}
        <button type="button" className="btn btn-sm" onClick={() => onChange([...value, value.length ? blank(value[0]) : ""])}>
          <Plus size={13} aria-hidden /> Add
        </button>
      </fieldset>
    );
  }
  return (
    <fieldset className="se-group">
      <legend>{label(name)}</legend>
      <Obj section={section} value={value} onChange={onChange} depth={depth + 1} />
    </fieldset>
  );
}

function Obj({ section, value, onChange, depth }: { section: string; value: Obj; onChange: (v: Obj) => void; depth: number }) {
  return (
    <div className="se-obj">
      {Object.entries(value).map(([k, v]) => (
        <Field key={k} section={section} name={k} value={v} depth={depth} onChange={(x) => onChange({ ...value, [k]: x })} />
      ))}
    </div>
  );
}

/** Edit every section of a templated document. `value` maps section keys to their content. */
export function SectionsEditor({ value, titles, onChange }: { value: Record<string, unknown>; titles: [string, string][]; onChange: (v: Record<string, unknown>) => void }) {
  const [open, setOpen] = useState<string | null>(titles[0]?.[0] ?? null);
  return (
    <div className="se" aria-label="Edit sections">
      <p className="tiny muted" style={{ marginTop: 0 }}>
        Change, add or remove anything. Saving makes a new version; the agent's checks run again on the next agent revision.
      </p>
      {titles
        .filter(([k]) => k in value)
        .map(([k, title]) => (
          <details key={k} className="se-section" open={open === k} onToggle={(e) => (e.currentTarget.open ? setOpen(k) : open === k && setOpen(null))}>
            <summary>{title}</summary>
            {typeof value[k] === "object" && value[k] !== null ? (
              <Obj section={k} value={value[k] as Obj} onChange={(v) => onChange({ ...value, [k]: v })} depth={0} />
            ) : (
              <Field section={k} name="text" value={(value[k] as Json) ?? ""} depth={0} onChange={(v) => onChange({ ...value, [k]: v })} />
            )}
          </details>
        ))}
    </div>
  );
}
