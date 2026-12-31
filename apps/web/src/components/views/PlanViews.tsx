import { ArrowRight, Boxes, CircleCheck, ExternalLink, FileText, GitBranch, ListChecks, Plus, Trash2, X } from "lucide-react";
import type { BreakdownOutput, DiscoveryOutput, Story } from "../../api/outputs";
import { ScoreRing } from "../charts";
import { SecTitle } from "./common";

const SIZE_HINT = { S: "Under a day", M: "1–2 days", L: "3+ days: consider splitting" };

/** Stories as cards; in edit mode every field is editable in place. */
export function BreakdownView({ out, draft, onDraft }: { out: BreakdownOutput; draft?: BreakdownOutput; onDraft?: (o: BreakdownOutput) => void }) {
  const editing = !!draft && !!onDraft;
  const data = draft ?? out;
  const set = (i: number, patch: Partial<Story>) => onDraft?.({ ...data, stories: data.stories.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const order = new Map(data.stories.map((s, i) => [s.id, i]));
  return (
    <div className="stack-lg">
      {data.coverage && !editing && (
        <p className="small muted" style={{ margin: 0 }}>
          Covers {data.coverage.covered} of the spec's {data.coverage.criteria} acceptance criteria. Each story is one pull request.
        </p>
      )}
      {data.notes && !editing && (
        <p className="lead" style={{ margin: 0, fontSize: 16 }}>
          {data.notes}
        </p>
      )}
      <div className="stories">
        {data.stories.map((s, i) => (
          <article key={s.id} className={`card story${editing ? " editing" : ""}`}>
            <div className="story-head">
              <span className="story-id mono">{s.id}</span>
              {editing ? (
                <input className="input input-inline" aria-label={`${s.id} title`} value={s.title} onChange={(e) => set(i, { title: e.target.value })} />
              ) : (
                <h4 className="story-title">{s.title}</h4>
              )}
              {editing ? (
                <select className="input" style={{ width: 70 }} aria-label={`${s.id} size`} value={s.size} onChange={(e) => set(i, { size: e.target.value as Story["size"] })}>
                  <option>S</option>
                  <option>M</option>
                  <option>L</option>
                </select>
              ) : (
                <span className={`size size-${s.size}`} title={SIZE_HINT[s.size]}>
                  {s.size}
                </span>
              )}
              {editing && (
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${s.id}`} onClick={() => onDraft({ ...data, stories: data.stories.filter((_, j) => j !== i) })}>
                  <Trash2 size={14} aria-hidden />
                </button>
              )}
            </div>
            {editing ? (
              <textarea className="input" rows={2} aria-label={`${s.id} user story`} value={s.user_story} onChange={(e) => set(i, { user_story: e.target.value })} />
            ) : (
              <p className="story-user">{s.user_story}</p>
            )}
            <div className="eyebrow" style={{ margin: "12px 0 6px", display: "flex", gap: 6, alignItems: "center" }}>
              <ListChecks size={13} aria-hidden /> Acceptance criteria
            </div>
            <ol className="ac">
              {s.acceptance.map((a, j) => (
                <li key={j}>
                  {editing ? (
                    <span className="row" style={{ gap: 6 }}>
                      <textarea className="input grow" rows={1} aria-label={`${s.id} criterion ${j + 1}`} value={a} onChange={(e) => set(i, { acceptance: s.acceptance.map((x, k) => (k === j ? e.target.value : x)) })} />
                      <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove criterion ${j + 1}`} onClick={() => set(i, { acceptance: s.acceptance.filter((_, k) => k !== j) })}>
                        <X size={14} aria-hidden />
                      </button>
                    </span>
                  ) : (
                    a
                  )}
                </li>
              ))}
            </ol>
            {editing && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => set(i, { acceptance: [...s.acceptance, "Given …, when …, then …"] })}>
                <Plus size={14} aria-hidden /> Add a criterion
              </button>
            )}
            {!editing && (
              <div className="story-foot">
                {s.requirement_refs.map((r) => (
                  <span key={r} className="chip">
                    <FileText size={12} aria-hidden /> {r.startsWith("US-") ? r : `PRD ${r}`}
                  </span>
                ))}
                {[...(s.endpoints ?? []), ...(s.tables ?? []).map((t) => `table ${t}`)].map((e) => (
                  <span key={e} className="chip mono">{e}</span>
                ))}
                {s.depends_on.map((d) => (
                  <span key={d} className="chip">
                    <GitBranch size={12} aria-hidden /> After {d}
                    {(order.get(d) ?? 0) > i ? " (reorder?)" : ""}
                  </span>
                ))}
                <span className="tiny muted grow" style={{ textAlign: "right" }}>
                  {SIZE_HINT[s.size]}
                </span>
              </div>
            )}
          </article>
        ))}
      </div>
      {editing && (
        <button
          type="button"
          className="btn"
          style={{ alignSelf: "flex-start" }}
          onClick={() => onDraft({ ...data, stories: [...data.stories, { id: `S${data.stories.length + 1}`, title: "New story", user_story: "As a …, I …, so that …", acceptance: ["Given …, when …, then …"], size: "S", requirement_refs: [], depends_on: [] }] })}
        >
          <Plus size={15} aria-hidden /> Add a story
        </button>
      )}
    </div>
  );
}

export function DiscoveryView({ out, stories }: { out: DiscoveryOutput; stories?: Story[] }) {
  const title = (id: string) => stories?.find((s) => s.id === id)?.title ?? id;
  return (
    <div className="stack-lg">
      <section>
        <SecTitle icon={ArrowRight}>Which service each story changes</SecTitle>
        <div className="card" style={{ overflow: "hidden" }}>
          <table className="tbl matrix">
            <thead>
              <tr>
                <th>Story</th>
                {out.services.map((s) => (
                  <th key={s.name} style={{ textAlign: "center" }}>
                    {s.name}
                  </th>
                ))}
                <th>Why</th>
                <th>Issue</th>
              </tr>
            </thead>
            <tbody>
              {out.mapping.map((m) => {
                const issue = out.issues.find((i) => i.story_id === m.story_id);
                return (
                  <tr key={m.story_id}>
                    <td>
                      <span className="story-id mono">{m.story_id}</span> <span className="small">{title(m.story_id)}</span>
                    </td>
                    {out.services.map((s) => (
                      <td key={s.name} style={{ textAlign: "center" }}>
                        {m.services.includes(s.name) ? <CircleCheck size={18} className="ok-ink" aria-label="Changes this service" /> : <span className="muted" aria-label="No change">·</span>}
                      </td>
                    ))}
                    <td className="small muted" style={{ maxWidth: 320 }}>
                      {m.reason} <span className={`chip conf-${m.confidence}`}>{m.confidence} confidence</span>
                    </td>
                    <td>
                      {issue && (
                        <a href={issue.url} target="_blank" rel="noreferrer noopener" className="small">
                          #{issue.number} <ExternalLink size={11} aria-hidden />
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <SecTitle icon={Boxes}>Services</SecTitle>
        <div className="svc-grid">
          {out.services.map((s) => (
            <article key={s.name} className="card card-pad svc">
              <div className="row" style={{ alignItems: "flex-start" }}>
                <div className="grow">
                  <a href={s.repo} target="_blank" rel="noreferrer noopener" className="svc-name">
                    {s.name}
                  </a>
                  <div className="tiny muted">
                    {s.owner} · {s.language}
                  </div>
                </div>
                <ScoreRing score={s.readiness} size={54} />
              </div>
              <p className="small" style={{ margin: "10px 0" }}>
                {s.description}
              </p>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className={`pill ${s.has_openapi ? "t-sage" : "t-rose"}`}>{s.has_openapi ? "OpenAPI" : "No OpenAPI"}</span>
                <span className={`pill ${s.has_agents_md ? "t-sage" : "t-rose"}`}>{s.has_agents_md ? "AGENTS.md" : "No AGENTS.md"}</span>
              </div>
            </article>
          ))}
        </div>
        <p className="tiny muted" style={{ marginTop: 10 }}>
          Readiness gaps are checked and fixed per story in stages 6 and 7.
        </p>
      </section>
    </div>
  );
}
