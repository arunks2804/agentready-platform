import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useSession } from "../session";
import { ErrorBox } from "../components/ui";

const MAX_PRD = 200_000;

export function NewRunPage() {
  const { api, has } = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [prd, setPrd] = useState("");
  const m = useMutation({
    mutationFn: (body: { title: string; prd: string }) => api.createRun(body),
    onSuccess: (run) => {
      qc.invalidateQueries({ queryKey: ["runs"] });
      nav(`/runs/${run.id}`);
    },
  });
  if (!has("pm")) return <p className="error">Starting a run needs the product manager (pm) role.</p>;

  async function loadFile(f: File | undefined) {
    if (!f) return;
    setPrd(await f.text());
    if (!title) setTitle(f.name.replace(/\.(md|markdown|txt)$/i, ""));
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    m.mutate({ title: title.trim(), prd });
  }
  const tooLong = prd.length > MAX_PRD;
  return (
    <form onSubmit={submit} className="narrow">
      <h1>New run from a PRD</h1>
      <p className="sub">Give it a PRD. The PRD Reviewer checks it first; you answer its questions and approve before design starts.</p>
      <label htmlFor="title">Title</label>
      <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      <label htmlFor="prd">PRD (Markdown)</label>
      <textarea id="prd" rows={18} value={prd} onChange={(e) => setPrd(e.target.value)} required aria-describedby="prd-help" />
      <p id="prd-help" className="muted small">
        {prd.length.toLocaleString()} of {MAX_PRD.toLocaleString()} characters.{" "}
        <label className="link">
          Or load a file
          <input type="file" accept=".md,.markdown,.txt" className="visually-hidden" onChange={(e) => loadFile(e.target.files?.[0])} />
        </label>
      </p>
      {tooLong && <p className="error">The PRD is too long.</p>}
      {m.isError && <ErrorBox error={m.error} />}
      <button className="btn primary" type="submit" disabled={m.isPending || !title.trim() || !prd.trim() || tooLong}>
        {m.isPending ? "Starting…" : "Start run"}
      </button>
    </form>
  );
}
