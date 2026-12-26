import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, X } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { NewProduct as NewProductBody } from "../api/standards";
import { useSession } from "../session";
import { useToast } from "../toast";
import { plainError } from "./DesignSystemPages";

const REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,99})?$/;

/** Adds a product: a new idea with no code yet, or an existing product with its repositories. */
export function NewProduct({ onClose }: { onClose: () => void }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ name: "", description: "", kind: "new" as NewProductBody["kind"], repos: "" });
  const [err, setErr] = useState<string | null>(null);
  const repos = f.repos.split(/[\s,]+/).map((r) => r.trim()).filter(Boolean);
  const create = useMutation({
    mutationFn: () => api.createProduct({ name: f.name.trim(), description: f.description.trim(), kind: f.kind, repos: f.kind === "existing" ? repos : [] }),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["products"] });
      toast(`Added ${p.name}`);
      nav(`/products/${p.id}`);
    },
    onError: (e) => setErr(plainError(e)),
  });
  function check() {
    if (!f.name.trim()) return "Give the product a name, like the app people know it by.";
    if (f.description.trim().length < 10) return "Say what it is and who it's for, in a sentence. Agents read this before every run.";
    if (f.kind === "existing" && !repos.length) return "Add the repositories its code lives in, so agents can read it.";
    const bad = repos.find((r) => !REPO.test(r));
    if (f.kind === "existing" && bad) return `"${bad}" isn't a repository name. Use a name like care-api or acme/care-api.`;
    return null;
  }
  return (
    <div className="drawer-wrap" role="presentation" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-product-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          const problem = check();
          setErr(problem);
          if (!problem) create.mutate();
        }}
      >
        <div className="row" style={{ alignItems: "flex-start" }}>
          <h2 id="new-product-title" className="serif grow" style={{ margin: 0, fontSize: 28, fontWeight: 400 }}>New product</h2>
          <button type="button" className="tb" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <label className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 500 }}>Name</span>
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="CareCircle" autoFocus maxLength={80} />
        </label>
        <label className="stack" style={{ gap: 6 }}>
          <span className="small" style={{ fontWeight: 500 }}>What it is, and who it's for</span>
          <textarea className="input" rows={3} value={f.description} maxLength={500} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="A mobile app that helps family caregivers manage medicines for someone they look after." />
          <span className="tiny muted">Every agent reads this before it works on the product.</span>
        </label>
        <fieldset className="stack" style={{ gap: 8, border: "none", padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 500, marginBottom: 6 }}>Is there code yet?</legend>
          {([
            ["new", "New: no code yet", "Agents design it from scratch. The Architect proposes the tech at the Design stage."],
            ["existing", "Existing: it has code", "Agents read its repositories and follow how it's built."],
          ] as const).map(([id, title, body]) => (
            <label key={id} className={`choice-card${f.kind === id ? " on" : ""}`}>
              <input type="radio" name="kind" value={id} checked={f.kind === id} onChange={() => setF({ ...f, kind: id })} />
              <span className="stack" style={{ gap: 2 }}>
                <b className="small">{title}</b>
                <span className="tiny muted">{body}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {f.kind === "existing" && (
          <label className="stack" style={{ gap: 6 }}>
            <span className="small" style={{ fontWeight: 500 }}>Repositories</span>
            <input className="input mono" value={f.repos} onChange={(e) => setF({ ...f, repos: e.target.value })} placeholder="care-mobile, care-api" />
            <span className="tiny muted">Separate them with commas. Up to 10.</span>
          </label>
        )}
        {err && <p className="small rose-ink" role="alert" style={{ margin: 0 }}><CircleAlert size={14} aria-hidden style={{ verticalAlign: -2 }} /> {err}</p>}
        <div className="row" style={{ marginTop: "auto", gap: 8 }}>
          <span className="grow tiny muted">Pick its design system next, on the product page.</span>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={create.isPending}>{create.isPending ? "Adding…" : "Add product"}</button>
        </div>
      </form>
    </div>
  );
}
