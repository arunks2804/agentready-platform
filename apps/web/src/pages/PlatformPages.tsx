// Backlog, Services, Agents, Insights and Settings: the platform around the runs.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  CircleCheck,
  ExternalLink,
  GitPullRequest,
  KeyRound,
  Layers,
  Lock,
  Rocket,
  ShieldCheck,
  TriangleAlert,
  Undo2,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { AgentInfo, ServiceInfo, Settings, StoryItem } from "../api/outputs";
import { ChartCard, HBars, Line, ScoreRing, SERIES, StackedBars } from "../components/charts";
import { Avatar, Empty, ErrorBox, Skeleton, StatusDot, StatusPill } from "../components/ui";
import { SecTitle, Stat } from "../components/views/common";
import { ago, money, plural } from "../format";
import { useSession } from "../session";
import { stageName, STAGES } from "../stages";
import { useToast } from "../toast";

function PageHead({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div className="eyebrow">{eyebrow}</div>
      <h1 className="display">{title}</h1>
      {children && <p className="lead">{children}</p>}
    </header>
  );
}

function Loadingish() {
  return (
    <div className="stack">
      <Skeleton h={120} r={16} />
      <Skeleton h={120} r={16} />
    </div>
  );
}

// ---------- Backlog ----------
const COLUMNS: { key: string; label: string; stages: number[]; hint: string }[] = [
  { key: "planned", label: "Planned", stages: [3, 4], hint: "Broken down, not started" },
  { key: "ready", label: "Readiness", stages: [5, 6], hint: "Repository checked and fixed" },
  { key: "build", label: "Building", stages: [7, 8, 9, 10], hint: "Code, tests, QA, security" },
  { key: "merge", label: "Merging", stages: [11], hint: "Waiting for CI and the owner" },
  { key: "ship", label: "Shipping", stages: [12, 13], hint: "Staging, production, watch" },
];

export function BacklogPage() {
  const { api } = useSession();
  const [svc, setSvc] = useState("all");
  const q = useQuery({ queryKey: ["stories"], queryFn: api.listStories, refetchInterval: 5000 });
  const all = q.data ?? [];
  const services = [...new Set(all.map((s) => s.service))].sort();
  const items = all.filter((s) => svc === "all" || s.service === svc);
  const delivered = items.filter((s) => s.stage === 13 && s.status === "done");
  const planned = (s: StoryItem) => s.stage <= 5 && s.status === "pending";
  const col = (c: (typeof COLUMNS)[number]) =>
    items.filter((s) => (c.key === "planned" ? planned(s) : c.stages.includes(s.stage) && !planned(s)) && !(s.stage === 13 && s.status === "done"));
  return (
    <div className="page page-wide">
      <PageHead eyebrow="Backlog" title="Every story, wherever it is">
        Stories from all runs, one pull request each. Open one to see its stage.
      </PageHead>
      <div className="row" style={{ marginBottom: 16, gap: 10 }}>
        <div className="seg" role="group" aria-label="Filter by service">
          <button type="button" aria-pressed={svc === "all"} onClick={() => setSvc("all")}>
            All services
          </button>
          {services.map((s) => (
            <button key={s} type="button" aria-pressed={svc === s} onClick={() => setSvc(s)}>
              {s.replace("-service", "")}
            </button>
          ))}
        </div>
        <span className="tiny muted grow" style={{ textAlign: "right" }}>
          {plural(items.length, "story", "stories")} · {delivered.length} delivered
        </span>
      </div>
      {q.isError && <ErrorBox error={q.error} />}
      {q.isPending ? (
        <Loadingish />
      ) : !all.length ? (
        <Empty icon={Layers} title="No stories yet">
          Stories appear when a run's breakdown is approved.
        </Empty>
      ) : (
        <div className="kanban">
          {[...COLUMNS.map((c) => ({ ...c, list: col(c) })), { key: "done", label: "Delivered", stages: [], hint: "Healthy in production", list: delivered }].map((c) => (
            <section key={c.key} className="kcol" aria-label={c.label}>
              <div className="kcol-head">
                <b>{c.label}</b> <span className="badge">{c.list.length}</span>
                <div className="tiny muted">{c.hint}</div>
              </div>
              <div className="kcol-body">
                {c.list.map((s) => (
                  <StoryCard key={`${s.run_id}:${s.id}`} s={s} />
                ))}
                {!c.list.length && <div className="kempty">Nothing here</div>}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function StoryCard({ s }: { s: StoryItem }) {
  return (
    <Link to={`/runs/${s.run_id}?stage=${s.stage}&story=${s.id}`} className={`kcard${["needs_input", "failed", "waiting"].includes(s.status) ? " attn" : ""}`}>
      <div className="row" style={{ gap: 6 }}>
        <span className="story-id mono">{s.id}</span>
        <span className="tiny muted grow">{s.service.replace("-service", "")}</span>
        <span className={`size size-${s.size}`}>{s.size}</span>
      </div>
      <div className="kcard-title">{s.title}</div>
      <div className="tiny muted kcard-run">{s.run_title}</div>
      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        <StatusDot status={s.status} />
        <span className="tiny grow">
          {stageName(s.stage)}
          {s.status !== "done" && s.status !== "pending" ? ` · ${s.status.replace("_", " ")}` : ""}
        </span>
        {s.pr && (
          <span className="tiny muted">
            <GitPullRequest size={11} aria-hidden /> #{s.pr.number}
          </span>
        )}
      </div>
    </Link>
  );
}

// ---------- Services ----------
export function ServicesPage() {
  const { api } = useSession();
  const q = useQuery({ queryKey: ["services"], queryFn: api.listServices });
  const [open, setOpen] = useState<string | null>(null);
  const list = q.data ?? [];
  const avg = list.length ? Math.round(list.reduce((t, s) => t + s.readiness, 0) / list.length) : 0;
  const sel = list.find((s) => s.name === open);
  return (
    <div className="page page-wide">
      <PageHead eyebrow="Services" title="How ready each repository is for agents">
        Scores come from AgentReady's checks: docs, tests, API contracts, CI and structure. Gaps found during runs are fixed by pull request and checked again.
      </PageHead>
      {q.isError && <ErrorBox error={q.error} />}
      {q.isPending ? (
        <Loadingish />
      ) : (
        <>
          <div className="stats" style={{ marginBottom: 18 }}>
            <Stat label="Services" value={list.length} sub="From catalog-info.yaml" />
            <Stat label="Average readiness" value={avg} tone={avg >= 80 ? "sage" : avg >= 60 ? "honey" : "rose"} sub="Out of 100" />
            <Stat label="Ready for agents" value={list.filter((s) => s.readiness >= 80).length} tone="sage" sub="Score 80 or more" />
            <Stat label="Open fix PRs" value={list.reduce((t, s) => t + s.open_prs.length, 0)} tone="lav" sub="Waiting for owners" />
          </div>
          <div className="svc-grid">
            {list.map((s) => (
              <ServiceTile key={s.name} s={s} onOpen={() => setOpen(s.name)} />
            ))}
          </div>
        </>
      )}
      {sel && <ServiceDrawer s={sel} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ServiceTile({ s, onOpen }: { s: ServiceInfo; onOpen: () => void }) {
  const fails = s.checks.filter((c) => c.status === "fail");
  const delta = s.history.length > 1 ? s.readiness - s.history[0] : 0;
  return (
    <button type="button" className="card card-pad svc svc-btn" onClick={onOpen} aria-label={`${s.name}: readiness ${s.readiness}. Open details`}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="grow" style={{ textAlign: "left" }}>
          <div className="svc-name">{s.name}</div>
          <div className="tiny muted">
            {s.owner} · {s.language} · {s.lifecycle}
          </div>
        </div>
        <ScoreRing score={s.readiness} size={58} />
      </div>
      <p className="small" style={{ margin: "10px 0", textAlign: "left" }}>
        {s.description}
      </p>
      <div className="row" style={{ gap: 8 }}>
        <span className="tiny muted grow" style={{ textAlign: "left" }}>
          {fails.length ? `${plural(fails.length, "gap")}: ${fails.slice(0, 2).map((f) => f.title.toLowerCase()).join(", ")}${fails.length > 2 ? "…" : ""}` : "No gaps"}
        </span>
        {delta !== 0 && <span className={`pill ${delta > 0 ? "t-sage" : "t-rose"}`}>{delta > 0 ? `+${delta}` : delta} in 8 weeks</span>}
      </div>
    </button>
  );
}

function ServiceDrawer({ s, onClose }: { s: ServiceInfo; onClose: () => void }) {
  return (
    <div className="drawer-wrap" role="presentation" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={s.name} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <ScoreRing score={s.readiness} size={72} />
          <div className="grow">
            <h2 className="serif" style={{ margin: 0, fontSize: 26, fontWeight: 400 }}>
              {s.name}
            </h2>
            <a href={s.repo} target="_blank" rel="noreferrer noopener" className="small">
              {s.repo.replace("https://", "")} <ExternalLink size={11} aria-hidden />
            </a>
            <div className="tiny muted">
              {s.system} · {s.owner} · {s.stories_in_flight ? `${plural(s.stories_in_flight, "story", "stories")} in flight` : "nothing in flight"}
            </div>
          </div>
          <button type="button" className="tb" aria-label="Close" onClick={onClose} autoFocus>
            <X size={18} />
          </button>
        </div>
        <div style={{ marginTop: 18 }}>
          <ChartCard title="Readiness over 8 weeks" table={{ head: ["Week", "Score"], rows: s.history.map((v, i) => [`Week ${i + 1}`, v]) }}>
            <Line values={s.history} labels={s.history.map((_, i) => `Week ${i + 1}`)} name="Readiness" height={90} threshold={80} />
          </ChartCard>
        </div>
        <SecTitle icon={ShieldCheck}>Checks</SecTitle>
        <ul className="checklist">
          {s.checks.map((c) => (
            <li key={c.id} className={`ck ${c.status}`}>
              <span className={`ck-icon t-${c.status === "fail" ? "rose" : c.status === "warn" ? "honey" : "sage"}`}>{c.status === "fail" ? <X aria-hidden /> : c.status === "warn" ? <TriangleAlert aria-hidden /> : <CircleCheck aria-hidden />}</span>
              <div>
                <div className="ck-title">
                  {c.title}
                  {c.status === "fail" && c.fixable && (
                    <span className="chip">
                      <Wrench size={11} aria-hidden /> fixable
                    </span>
                  )}
                </div>
                <div className="tiny muted">{c.evidence}</div>
              </div>
            </li>
          ))}
        </ul>
        {s.open_prs.length > 0 && (
          <>
            <SecTitle icon={GitPullRequest}>Open pull requests</SecTitle>
            <ul className="files">
              {s.open_prs.map((p) => (
                <li key={p.number}>
                  <a href={p.url} target="_blank" rel="noreferrer noopener" className="grow small">
                    #{p.number} {p.title}
                  </a>
                  <span className="tiny muted">{p.by}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <SecTitle icon={Rocket}>Recent deploys</SecTitle>
        {s.deploys.length ? (
          <ul className="files">
            {s.deploys.map((d, i) => (
              <li key={i}>
                {d.status === "healthy" ? <CircleCheck size={14} className="ok-ink" aria-label="Healthy" /> : <Undo2 size={14} className="rose-ink" aria-label="Rolled back" />}
                <span className="mono small grow">{d.version}</span>
                <span className="tiny muted">
                  {d.env} · {ago(d.at)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">No deploys yet.</p>
        )}
      </aside>
    </div>
  );
}

// ---------- Agents ----------
export function AgentsPage() {
  const { api } = useSession();
  const q = useQuery({ queryKey: ["agents"], queryFn: api.listAgents });
  return (
    <div className="page page-wide">
      <PageHead eyebrow="Agents" title="The agents, and what each needs before it starts">
        Every agent checks its requirements first. If something is missing it asks the owner instead of guessing; this page shows how often that happens and why.
      </PageHead>
      {q.isError && <ErrorBox error={q.error} />}
      {q.isPending ? <Loadingish /> : <div className="agent-grid">{(q.data ?? []).map((a) => <AgentCard key={a.name} a={a} />)}</div>}
    </div>
  );
}

function AgentCard({ a }: { a: AgentInfo }) {
  const s = a.stats;
  const pct = (n: number) => (s.runs ? Math.round((n / s.runs) * 100) : 0);
  return (
    <article className="card card-pad agent">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <span className="item-icon t-lav">
          <Bot aria-hidden />
        </span>
        <div className="grow">
          <b>{a.title}</b>
          <div className="tiny muted">
            Stage {a.stage} · {STAGES[a.stage]?.name} · <span className="mono">{a.model}</span>
          </div>
        </div>
      </div>
      <p className="small" style={{ margin: "10px 0" }}>
        {a.description}
      </p>
      {s.runs > 0 && (
        <>
          <div className="outcome" role="img" aria-label={`${s.runs} runs: ${pct(s.ok)}% went through, ${pct(s.blocked)}% blocked by readiness, ${pct(s.failed)}% failed`}>
            <i style={{ width: `${pct(s.ok)}%`, background: SERIES.green }} />
            <i style={{ width: `${pct(s.blocked)}%`, background: SERIES.amber }} />
            <i style={{ width: `${pct(s.failed)}%`, background: SERIES.magenta }} />
          </div>
          <div className="row tiny" style={{ gap: 12, marginTop: 6 }}>
            <span>
              <span className="sq" style={{ background: SERIES.green }} /> {s.ok} went through
            </span>
            <span>
              <span className="sq" style={{ background: SERIES.amber }} /> {s.blocked} blocked
            </span>
            <span>
              <span className="sq" style={{ background: SERIES.magenta }} /> {s.failed} failed
            </span>
            <span className="muted grow" style={{ textAlign: "right" }}>
              {money(s.avg_cost)} · {Math.round(s.avg_seconds)}s avg
            </span>
          </div>
        </>
      )}
      <div className="eyebrow" style={{ margin: "14px 0 6px" }}>
        Checks before it starts
      </div>
      <ul className="reqs">
        {a.requires.map((r) => (
          <li key={r.id}>
            <span className="chip mono">{r.kind}</span> {r.title}
            {!r.blocking && <span className="tiny muted"> (optional)</span>}
          </li>
        ))}
      </ul>
      {a.blockers.length > 0 && (
        <>
          <div className="eyebrow" style={{ margin: "14px 0 6px" }}>
            Most often blocked by
          </div>
          <ul className="reqs">
            {a.blockers.map((b) => (
              <li key={b.item}>
                <TriangleAlert size={12} className="honey-ink" aria-hidden /> {b.item} <span className="tiny muted">× {b.count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="row tiny muted" style={{ marginTop: 12, gap: 6, flexWrap: "wrap" }}>
        {a.tools.map((t) => (
          <span key={t} className="chip mono">
            {t}
          </span>
        ))}
        {a.fallback.length > 0 && <span>falls back to {a.fallback.join(", ")}</span>}
      </div>
    </article>
  );
}

// ---------- Insights ----------
export function InsightsPage() {
  const { api } = useSession();
  const q = useQuery({ queryKey: ["insights"], queryFn: api.insights });
  if (q.isError) return <ErrorBox error={q.error} />;
  const d = q.data;
  const runSeries = [
    { key: "completed", label: "Delivered", color: SERIES.green },
    { key: "running", label: "In progress", color: SERIES.violet },
    { key: "blocked", label: "Blocked", color: SERIES.magenta },
  ];
  const timeSeries = [
    { key: "agent", label: "Agents working", color: SERIES.violet },
    { key: "waiting", label: "Waiting on people", color: SERIES.amber },
  ];
  return (
    <div className="page page-wide">
      <PageHead eyebrow="Insights" title="Where the time goes">
        The last 14 days across every run.
      </PageHead>
      {!d ? (
        <Loadingish />
      ) : (
        <div className="stack-lg">
          <div className="stats">
            {d.kpis.map((k) => (
              <Stat key={k.label} label={k.label} value={k.value} tone={k.good ? "sage" : "rose"} sub={<span title={k.hint}>{k.delta}</span>} />
            ))}
          </div>
          <div className="insight-grid">
            <ChartCard title="Runs per day" hint="By where each run ended the day" series={runSeries} table={{ head: ["Day", "Delivered", "In progress", "Blocked"], rows: d.runs_per_day.map((r) => [r.day, r.completed, r.running, r.blocked]) }}>
              <StackedBars data={d.runs_per_day.map((r) => ({ label: r.day, values: { completed: r.completed, running: r.running, blocked: r.blocked } }))} series={runSeries} />
            </ChartCard>
            <ChartCard
              title="Time per stage"
              hint="Average minutes per run. Waiting is time until a person acts."
              series={timeSeries}
              table={{ head: ["Stage", "Agents (min)", "Waiting (min)"], rows: d.time_by_stage.map((r) => [stageName(r.stage), r.agent_minutes, r.waiting_minutes]) }}
            >
              <HBars rows={d.time_by_stage.map((r) => ({ label: STAGES[r.stage].short, values: { agent: r.agent_minutes, waiting: r.waiting_minutes } }))} series={timeSeries} format={(v) => `${v} min`} labelWidth={84} />
            </ChartCard>
            <ChartCard title="Average readiness across services" hint="Weekly. Agents work better above 80." table={{ head: ["Week", "Average"], rows: d.readiness_trend.map((r) => [r.week, r.avg]) }}>
              <Line values={d.readiness_trend.map((r) => r.avg)} labels={d.readiness_trend.map((r) => r.week)} name="Average readiness" threshold={80} height={150} />
            </ChartCard>
            <ChartCard title="Spend by model" hint="Last 14 days" table={{ head: ["Model", "USD"], rows: d.cost_by_model.map((r) => [r.model, r.usd.toFixed(2)]) }}>
              <HBars rows={d.cost_by_model.map((r) => ({ label: r.model, values: { usd: r.usd } }))} series={[{ key: "usd", label: "Spend", color: SERIES.violet }]} format={(v) => money(v)} labelWidth={150} />
            </ChartCard>
          </div>
          <section>
            <SecTitle icon={TriangleAlert}>What blocks agents most</SecTitle>
            <div className="card" style={{ overflow: "hidden" }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Missing</th>
                    <th>Agent</th>
                    <th>Asked of</th>
                    <th style={{ textAlign: "right" }}>Times</th>
                  </tr>
                </thead>
                <tbody>
                  {d.blockers.map((b) => (
                    <tr key={b.item + b.agent}>
                      <td>{b.item}</td>
                      <td className="small">{b.agent}</td>
                      <td className="small">{b.owner}</td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {b.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

// ---------- Settings ----------
export function SettingsPage() {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const save = useMutation({
    mutationFn: (b: Partial<Settings["defaults"]>) => api.updateSettings(b),
    onSuccess: (s) => {
      qc.setQueryData(["settings"], s);
      toast("Settings saved");
    },
  });
  const admin = has("platform-admin");
  if (q.isError) return <ErrorBox error={q.error} />;
  const s = q.data;
  return (
    <div className="page">
      <PageHead eyebrow="Settings" title="Models, GitHub and defaults">
        Keys never pass through this page. Each one is read from the macOS Keychain into a Kubernetes secret that only the service that needs it can read.
      </PageHead>
      {!s ? (
        <Loadingish />
      ) : (
        <div className="stack-lg">
          <section>
            <SecTitle icon={KeyRound}>Model providers</SecTitle>
            <div className="card" style={{ overflow: "hidden" }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Models</th>
                    <th>Keychain secret</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {s.providers.map((p) => (
                    <tr key={p.name}>
                      <td>
                        <b>{p.name}</b>
                      </td>
                      <td className="small mono">{p.models.join(", ")}</td>
                      <td className="small mono">{p.secret}</td>
                      <td>
                        <StatusPill status={p.status === "connected" ? "pass" : p.status === "degraded" ? "warn" : "fail"} label={p.status === "connected" ? `Connected${p.latency_ms ? ` · ${p.latency_ms} ms` : ""}` : p.status === "degraded" ? "Slow" : "Not set"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny muted" style={{ marginTop: 8 }}>
              To add a key, run <code>security add-generic-password -s &lt;secret&gt; -a agentready -w</code> in a terminal (it prompts, so the key isn't saved in your shell history), then <code>make secrets</code>.
            </p>
          </section>

          <section>
            <SecTitle icon={GitPullRequest}>GitHub</SecTitle>
            <div className="card card-pad">
              <div className="row">
                <StatusPill status={s.github.connected ? "pass" : "fail"} label={s.github.connected ? "Connected" : "Not connected"} />
                <span className="small">
                  as <b>{s.github.account}</b> · secret <span className="mono">{s.github.secret}</span>, mounted only in git-broker
                </span>
              </div>
              <div className="row-wrap" style={{ marginTop: 10 }}>
                {s.github.repos.map((r) => (
                  <a key={r} className="chip mono" href={`https://github.com/${r}`} target="_blank" rel="noreferrer noopener">
                    {r}
                  </a>
                ))}
              </div>
              <div className="tiny muted" style={{ marginTop: 8 }}>
                Token permissions: {s.github.scopes.join(", ")}. Merges happen only after a service owner approves in the inbox.
              </div>
            </div>
          </section>

          <section>
            <SecTitle icon={ShieldCheck} aside={!admin && <span className="tiny muted"><Lock size={11} aria-hidden /> Only platform admins can change these</span>}>
              Run defaults
            </SecTitle>
            <div className="card card-pad settings-form">
              <label>
                <span>Default mode for new runs</span>
                <select className="input" disabled={!admin || save.isPending} value={s.defaults.mode} onChange={(e) => save.mutate({ mode: e.target.value as Settings["defaults"]["mode"] })}>
                  <option value="review">Review each stage</option>
                  <option value="autopilot">Autopilot</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
              <label className="toggle">
                <input type="checkbox" disabled={!admin || save.isPending} checked={s.defaults.autopilot_merges} onChange={(e) => save.mutate({ autopilot_merges: e.target.checked })} />
                <span>
                  Autopilot merges pull requests
                  <small>Only when CI is green and nothing high-severity was found.</small>
                </span>
              </label>
              <label className="toggle">
                <input type="checkbox" disabled={!admin || save.isPending} checked={s.defaults.autopilot_promotes} onChange={(e) => save.mutate({ autopilot_promotes: e.target.checked })} />
                <span>
                  Autopilot promotes to production
                  <small>Off: an SRE approves every production deploy.</small>
                </span>
              </label>
              <label>
                <span>Budget per run (USD)</span>
                <input className="input" type="number" min={0} step={1} disabled={!admin || save.isPending} defaultValue={s.defaults.budget_usd} onBlur={(e) => Number(e.target.value) !== s.defaults.budget_usd && save.mutate({ budget_usd: Number(e.target.value) })} />
              </label>
              <label>
                <span>Sandbox time limit (minutes)</span>
                <input className="input" type="number" min={1} step={1} disabled={!admin || save.isPending} defaultValue={s.defaults.sandbox_minutes} onBlur={(e) => Number(e.target.value) !== s.defaults.sandbox_minutes && save.mutate({ sandbox_minutes: Number(e.target.value) })} />
              </label>
            </div>
            {save.isError && <ErrorBox error={save.error} />}
          </section>

          <section>
            <SecTitle icon={Users}>People and roles</SecTitle>
            <div className="card" style={{ overflow: "hidden" }}>
              <table className="tbl">
                <tbody>
                  {s.people.map((p) => (
                    <tr key={p.name}>
                      <td style={{ width: 44 }}>
                        <Avatar name={p.name} />
                      </td>
                      <td>
                        <b style={{ textTransform: "capitalize" }}>{p.name}</b>
                        <div className="tiny muted">{p.email}</div>
                      </td>
                      <td>
                        <div className="row-wrap">
                          {p.roles.map((r) => (
                            <span key={r} className="chip">
                              {r}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny muted" style={{ marginTop: 8 }}>
              People and roles are managed in Keycloak.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
