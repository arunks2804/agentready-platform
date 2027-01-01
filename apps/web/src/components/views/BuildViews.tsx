import {
  Activity,
  ArrowRight,
  Bug,
  CircleCheck,
  ClipboardCheck,
  Cloud,
  ExternalLink,
  FileCode2,
  FilePlus2,
  FlaskConical,
  Gauge,
  GitMerge,
  ListOrdered,
  MessageSquareCode,
  Rocket,
  ShieldCheck,
  TriangleAlert,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import type {
  BuildOutput,
  CIOutput,
  DeployOutput,
  FixOutput,
  NfrCheck,
  QAOutput,
  RepoCheck,
  RepoReadinessOutput,
  SecurityOutput,
  TestsOutput,
  VerifyOutput,
} from "../../api/outputs";
import { ago, plural } from "../../format";
import { Line, ScoreRing } from "../charts";
import { CheckState, Diff, PRCard, SecTitle, Stat } from "./common";

const fmtNum = (v: number) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);

const NFR_NAME: Record<string, string> = {
  response_ms_p95: "Response time (p95)",
  peak_requests_per_second: "Peak load",
  data_sensitivity: "Data protection",
  uptime_percent: "Uptime",
  hosting_regions: "Hosting regions",
};
const NFR_STATUS: Record<NfrCheck["status"], [string, string]> = {
  passed: ["Passed", "t-sage"],
  missed: ["Missed", "t-rose"],
  not_measured: ["Not measured", ""],
  after_production: ["After production", "t-sky"],
};

/** The NFRs this stage tested in the sandbox: each passed, missed, not measured (with why), or waits for production. */
export function NfrChecks({ rows, note }: { rows?: NfrCheck[]; note?: string }) {
  if (!rows?.length) return null;
  return (
    <section>
      <SecTitle icon={Gauge}>NFR checks</SecTitle>
      <div className="card" style={{ overflow: "hidden" }}>
        <table className="tbl" aria-label="NFR checks">
          <thead><tr><th scope="col">NFR</th><th scope="col">Target</th><th scope="col">Result</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{NFR_NAME[r.nfr] ?? r.nfr}{(r.endpoint || r.check) && <div className="tiny muted mono">{r.endpoint ?? r.check}</div>}</td>
                <td>{r.target}</td>
                <td className="small">{r.result && <b>{r.result} </b>}<span className="muted">{r.detail}</span></td>
                <td><span className={`pill ${NFR_STATUS[r.status][1]}`}>{NFR_STATUS[r.status][0]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {note && <p className="tiny muted" style={{ margin: "6px 0 0" }}>{note}</p>}
    </section>
  );
}

const CAT: Record<RepoCheck["category"], string> = { docs: "Docs", tests: "Tests", api: "API", ci: "CI", security: "Security", structure: "Structure" };

export function RepoReadinessView({ out }: { out: RepoReadinessOutput }) {
  const gaps = out.checks.filter((c) => c.status !== "pass");
  const groups = [...new Set(out.checks.map((c) => c.category))];
  return (
    <div className="stack-lg">
      <div className="hero-row">
        <ScoreRing score={out.score} size={96} />
        <div className="grow">
          <div className="serif" style={{ fontSize: 28, lineHeight: 1.15 }}>
            {out.repo} is {out.score >= 80 ? "ready for agents" : out.score >= 60 ? "nearly ready" : "not ready yet"}
          </div>
          <p className="muted" style={{ margin: "6px 0 0" }}>
            {gaps.filter((g) => g.status === "fail").length} gaps, {gaps.filter((g) => g.fixable && g.status === "fail").length} the Fix Agent can close. The readiness checks look at the
            repository before any coding agent touches it, so agents don't guess how to build, test or call it.
          </p>
        </div>
        <div className="stats" style={{ gridTemplateColumns: "repeat(3, minmax(90px, 1fr))" }}>
          <Stat label="Pass" value={out.checks.filter((c) => c.status === "pass").length} tone="sage" />
          <Stat label="Warn" value={out.checks.filter((c) => c.status === "warn").length} tone="honey" />
          <Stat label="Fail" value={out.checks.filter((c) => c.status === "fail").length} tone="rose" />
        </div>
      </div>
      {groups.map((g) => (
        <section key={g}>
          <SecTitle icon={ClipboardCheck}>{CAT[g]}</SecTitle>
          <ul className="checklist">
            {out.checks
              .filter((c) => c.category === g)
              .map((c) => (
                <li key={c.id} className={`ck ${c.status}`}>
                  <span className={`ck-icon t-${c.status === "fail" ? "rose" : c.status === "warn" ? "honey" : "sage"}`}>{c.status === "fail" ? <X aria-hidden /> : c.status === "warn" ? <TriangleAlert aria-hidden /> : <CircleCheck aria-hidden />}</span>
                  <div>
                    <div className="ck-title">
                      {c.title}
                      {c.status === "fail" && c.fixable && (
                        <span className="chip">
                          <Wrench size={11} aria-hidden /> Fix Agent can fix
                        </span>
                      )}
                      {c.blocking && c.status === "fail" && <span className="pill t-rose">Blocks coding agents</span>}
                    </div>
                    <div className="tiny muted">
                      {c.kind === "semantic" ? "Judged by a model" : "Script check"} · {c.id}
                    </div>
                  </div>
                  <div className="ck-body">{c.evidence}</div>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Lean flow: a new repository's starting point, written by code, and the CI file only a person may add. */
function StartingPoint({ out }: { out: FixOutput }) {
  if (!out.template?.length && !out.ci) return null;
  return (
    <section aria-label="Starting point">
      <SecTitle icon={FilePlus2}>Starting point</SecTitle>
      {out.template && out.template.length > 0 && <p className="small" style={{ margin: "0 0 8px" }}>Written by code, the same for every new repository of this stack: <span className="mono">{out.template.join(", ")}</span></p>}
      {out.ci && (
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <b className="small">Add the CI file yourself, once: {out.ci.path}</b>
          <span className="tiny muted">{out.ci.note}</span>
          <pre className="mono tiny" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{out.ci.content}</pre>
        </div>
      )}
    </section>
  );
}

/** Lean flow: what Code's steps decided and checked. */
function CodeSteps({ out }: { out: BuildOutput }) {
  if (!out.lld && !out.checks?.length) return null;
  return (
    <section aria-label="Code steps" className="stack" style={{ gap: 10 }}>
      {out.reproduction && (
        <p className="small" style={{ margin: 0 }}>
          <Bug size={14} aria-hidden style={{ verticalAlign: -2 }} /> Reproduced first by <span className="mono">{out.reproduction.test_path}</span>, which failed before the fix: {out.reproduction.expected_failure}
        </p>
      )}
      {out.checks && out.checks.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Quick checks">
          {out.checks.map((c) => (
            <span key={c.check} className={`chip ${c.ok ? "t-sage" : "t-rose"}`}>{c.check} {c.ok ? "passes" : "fails"}</span>
          ))}
          {(out.generated ?? []).length > 0 && <span className="chip">{out.generated!.length} generated from openapi.yaml</span>}
        </div>
      )}
      {out.lld && (
        <details className="card card-pad">
          <summary style={{ cursor: "pointer" }}>Low-level design: {out.lld.files.length} files, {out.lld.tests.length} tests</summary>
          <ol className="small" style={{ margin: "8px 0 0" }}>{out.lld.flow.map((f) => <li key={f}>{f}</li>)}</ol>
          {out.lld.failures.length > 0 && <p className="small muted" style={{ margin: "6px 0 0" }}>When it fails: {out.lld.failures.join(" · ")}</p>}
          <ul className="small" style={{ margin: "6px 0 0" }}>{out.lld.tests.map((t) => <li key={t.file + t.proves}><span className="mono">{t.file}</span>: {t.proves}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

export function FixView({ out }: { out: FixOutput }) {
  return (
    <div className="stack-lg">
      <StartingPoint out={out} />
      <div className="hero-row">
        <ScoreRing score={out.before} size={72} label="Before" />
        <ArrowRight size={22} className="muted" aria-hidden />
        <ScoreRing score={out.after} size={96} label="After" />
        <div className="grow">
          <div className="serif" style={{ fontSize: 28, lineHeight: 1.15 }}>
            Readiness {out.before} → {out.after}
          </div>
          <p className="muted" style={{ margin: "6px 0 0" }}>
            {out.prs.length ? `${plural(out.prs.length, "pull request")} close${out.prs.length === 1 ? "s" : ""} the gaps. Each fix was checked again before it counts.` : out.template?.length ? "The starting point was written by code and checked again." : "Nothing to fix: the repository already has what agents need."}
          </p>
        </div>
      </div>
      {out.prs.length > 0 && (
        <section>
          <SecTitle icon={GitMerge}>Fix pull requests</SecTitle>
          <div className="stack">
            {out.prs.map((p) => (
              <PRCard key={p.number} pr={p}>
                <div className="row" style={{ gap: 6, marginTop: 6 }}>
                  {p.fixes.map((f) => (
                    <span key={f} className="chip mono">
                      fixes {f}
                    </span>
                  ))}
                </div>
              </PRCard>
            ))}
          </div>
        </section>
      )}
      {out.rechecked.length > 0 && (
        <section>
          <SecTitle icon={ClipboardCheck}>Checked again</SecTitle>
          <ul className="checklist">
            {out.rechecked.map((c) => (
              <li key={c.id} className={`ck ${c.status}`}>
                <span className="ck-icon t-sage">
                  <CircleCheck aria-hidden />
                </span>
                <div className="ck-title">{c.title}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function BuildView({ out }: { out: BuildOutput }) {
  return (
    <div className="stack-lg">
      <PRCard pr={out.pr} />
      <CodeSteps out={out} />
      <div className="two-col">
        <section>
          <SecTitle icon={ListOrdered}>The agent's plan</SecTitle>
          <ol className="plan">
            {out.plan.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </section>
        <section>
          <SecTitle icon={FileCode2}>Files changed</SecTitle>
          <ul className="files">
            {out.files.map((f) => (
              <li key={f.path}>
                {f.status === "added" ? <FilePlus2 size={14} className="ok-ink" aria-label="Added" /> : <FileCode2 size={14} className="muted" aria-label="Modified" />}
                <span className="mono small grow">{f.path}</span>
                <span className="tiny num">
                  <span className="add">+{f.additions}</span> <span className="del">−{f.deletions}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section>
        <SecTitle icon={MessageSquareCode} aside={out.pr.url ? <a className="tiny" href={out.pr.url} target="_blank" rel="noreferrer noopener">Full diff on GitHub <ExternalLink size={11} aria-hidden /></a> : undefined}>
          The key change
        </SecTitle>
        <Diff text={out.diff} />
      </section>
    </div>
  );
}

export function TestsView({ out }: { out: TestsOutput }) {
  const c = out.coverage;
  return (
    <div className="stack-lg">
      <NfrChecks rows={out.nfr_checks} />
      <div className="stats">
        <Stat label="Tests added" value={out.added.length} sub={`${out.totals.passed} passing in the suite`} />
        <Stat label="Failed" value={out.totals.failed} tone={out.totals.failed ? "rose" : "sage"} sub={`${out.totals.skipped} skipped · ${out.totals.seconds}s`} />
        {c.measured === false ? (
          <Stat label="Changed lines covered" value="Not measured" sub={`${plural(c.changed, "changed file")}; coverage isn't measured in the sandbox yet`} />
        ) : (
          <Stat label="Changed lines covered" value={`${c.pct}%`} tone={c.pct >= c.threshold ? "sage" : "rose"} sub={`${c.covered} of ${c.changed} · needs ${c.threshold}%`} />
        )}
      </div>
      <div className="two-col">
        <section>
          <SecTitle icon={FlaskConical}>New tests</SecTitle>
          <ul className="files">
            {out.added.map((t) => (
              <li key={t.name}>
                <CheckState state={t.status} label="" />
                <span className="mono small grow">{t.name}</span>
                <span className="tiny muted mono">{t.file.split("/").pop()}</span>
              </li>
            ))}
          </ul>
        </section>
        {c.files.length > 0 && <section>
          <SecTitle icon={Activity}>Coverage of changed lines</SecTitle>
          <div className="stack" style={{ gap: 10 }}>
            {c.files.map((f) => (
              <div key={f.path}>
                <div className="row small" style={{ justifyContent: "space-between" }}>
                  <span className="mono">{f.path}</span>
                  <span className="num">{f.pct}%</span>
                </div>
                <div className="meter" role="img" aria-label={`${f.path}: ${f.pct}% covered`}>
                  <i style={{ width: `${f.pct}%` }} className={f.pct < c.threshold ? "low" : undefined} />
                  <b style={{ left: `${c.threshold}%` }} title={`Threshold ${c.threshold}%`} />
                </div>
              </div>
            ))}
          </div>
        </section>}
      </div>
    </div>
  );
}

export function QAView({ out }: { out: QAOutput }) {
  const passed = out.checks.filter((c) => c.status === "passed").length;
  return (
    <div className="stack-lg">
      <div className="preview-card card card-pad">
        <span className="item-icon t-lav">
          <Cloud aria-hidden />
        </span>
        <div className="grow">
          <div style={{ fontWeight: 600 }}>Preview deploy</div>
          {out.preview.url ? (
            <a href={out.preview.url} target="_blank" rel="noreferrer noopener" className="mono small">
              {out.preview.url} <ExternalLink size={11} aria-hidden />
            </a>
          ) : (
            <div className="small muted">Tested inside the story's sandbox; it has no public address.</div>
          )}
          <div className="tiny muted mono">
            {out.preview.namespace} · {out.preview.image}
          </div>
        </div>
        <span className={`pill ${out.preview.ready ? "t-sage" : "t-honey"}`}>{out.preview.ready ? "Running" : "Starting"}</span>
      </div>
      <section>
        <SecTitle icon={ClipboardCheck} aside={<span className="small num">{passed} of {out.checks.length} pass</span>}>
          Acceptance criteria, tested on the preview
        </SecTitle>
        <ul className="checklist">
          {out.checks.map((c) => (
            <li key={c.test} className={`ck ${c.status === "passed" ? "pass" : "fail"}`}>
              <span className={`ck-icon t-${c.status === "passed" ? "sage" : "rose"}`}>{c.status === "passed" ? <CircleCheck aria-hidden /> : <X aria-hidden />}</span>
              <div>
                <div className="ck-title" style={{ fontWeight: 500 }}>
                  {c.criterion}
                </div>
                <div className="tiny muted mono">
                  {c.test} · {(c.ms / 1000).toFixed(1)}s
                </div>
              </div>
              <div className="ck-body">{c.evidence}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const SEV_TONE = { high: "t-rose", medium: "t-honey", low: "t-stone", blocker: "t-rose", suggestion: "t-lav", nit: "t-stone" };

export function SecurityView({ out }: { out: SecurityOutput }) {
  const verdict = { approve: ["Approves", "t-sage"], request_changes: ["Requests changes", "t-rose"], comment: ["Comments", "t-honey"] }[out.review.verdict];
  return (
    <div className="stack-lg">
      <NfrChecks rows={out.nfr_checks} />
      <div className={`notice ${out.blocking ? "t-rose" : "t-sage"}`} style={{ margin: 0 }}>
        {out.blocking ? <TriangleAlert aria-hidden /> : <ShieldCheck aria-hidden />}
        <div>
          <b>{out.blocking ? "High-severity findings block this pull request." : "Nothing blocks this pull request."}</b> {plural(out.scanners.reduce((t, s) => t + s.findings.length, 0), "finding")} across {plural(out.scanners.length, "scanner")}.
        </div>
      </div>
      <div className="scanners">
        {out.scanners.map((s) => (
          <article key={s.name} className="card card-pad">
            <div className="row">
              <Bug size={16} aria-hidden className="muted" />
              <b className="grow">{s.name}</b>
              <span className={`pill ${s.status === "clean" ? "t-sage" : "t-honey"}`}>{s.status === "clean" ? "Clean" : `${s.findings.length} finding${s.findings.length > 1 ? "s" : ""}`}</span>
            </div>
            <div className="tiny muted" style={{ marginTop: 4 }}>
              {s.what}
            </div>
            {s.findings.map((f) => (
              <div key={f.rule} className="finding">
                <span className={`pill ${SEV_TONE[f.severity]}`}>{f.severity}</span>
                <div className="small">
                  <div className="mono tiny muted">
                    {f.file}:{f.line} · {f.rule}
                  </div>
                  {f.message}
                </div>
              </div>
            ))}
          </article>
        ))}
      </div>
      <section>
        <SecTitle icon={MessageSquareCode} aside={<span className={`pill ${verdict[1]}`}>{verdict[0]}</span>}>
          Code review
        </SecTitle>
        <p style={{ margin: "0 0 12px" }}>{out.review.summary}</p>
        <div className="stack" style={{ gap: 8 }}>
          {out.review.comments.map((c) => (
            <div key={c.file + c.line} className="review-c">
              <div className="row" style={{ gap: 8 }}>
                <span className={`pill ${SEV_TONE[c.severity]}`}>{c.severity}</span>
                <span className="mono tiny muted">
                  {c.file}:{c.line}
                </span>
              </div>
              <div className="small" style={{ marginTop: 6 }}>
                {c.body}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function CIView({ out }: { out: CIOutput }) {
  return (
    <div className="stack-lg">
      <PRCard pr={out.pr} />
      {out.workflow_added && (
        <div className="notice t-lav" style={{ margin: 0 }}>
          <Wrench aria-hidden />
          <div>The repository had no CI, so the DevOps Agent added .github/workflows/ci.yml in this pull request.</div>
        </div>
      )}
      <section>
        <SecTitle icon={ClipboardCheck}>Checks</SecTitle>
        <ul className="files">
          {out.checks.map((c) => (
            <li key={c.name}>
              <CheckState state={c.status} label="" />
              <span className="grow">{c.name}</span>
              <span className="tiny muted num">{c.seconds}s</span>
            </li>
          ))}
        </ul>
      </section>
      <div className={`merge-box ${out.merge.state}`}>
        <GitMerge size={20} aria-hidden />
        <div className="grow">
          {out.merge.state === "merged" ? (
            <>
              <b>Merged</b> as <span className="mono">{out.merge.sha}</span> by {out.merge.by}
              {out.merge.at ? ` · ${ago(out.merge.at)}` : ""}
            </>
          ) : out.merge.state === "ready" ? (
            <>
              <b>Ready to merge.</b> All checks pass. The service owner merges; the platform never merges on its own without approval.
              <div className="tiny muted" style={{ marginTop: 4 }}>
                You can push to this branch yourself: within about 3 minutes Shipyard picks up your commits, runs the tests and checks again, and keeps this pull request. It never overwrites your commits.
              </div>
            </>
          ) : out.github === false ? (
            <>
              <b>Not on GitHub.</b> {out.note || "Connect GitHub in Settings → Connections to open a pull request."} The change is kept with this run.
            </>
          ) : (
            <>
              <b>Blocked.</b> Fix the failing checks first.
            </>
          )}
        </div>
      </div>
      {out.change_files && out.change_files.length > 0 && (
        <section>
          <SecTitle icon={FileCode2} aside={<span className="tiny muted">{plural(out.change_files.length, "file")}</span>}>
            The change, kept with the run
          </SecTitle>
          <div className="stack" style={{ gap: 8 }}>
            {out.change_files.map((f) => (
              <details key={f.path} className="card card-pad">
                <summary className="mono small" style={{ cursor: "pointer" }}>
                  {f.path}
                  {f.deleted ? " (deleted)" : ""}
                  {f.hidden_lines ? <span className="tiny muted"> · {plural(f.hidden_lines, "line")} hidden: looks like a key or password</span> : null}
                </summary>
                {!f.deleted && <pre className="mono tiny" style={{ whiteSpace: "pre-wrap", maxHeight: 360, overflow: "auto", margin: "10px 0 0" }}>{f.content}</pre>}
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function DeployView({ out }: { out: DeployOutput }) {
  return (
    <div className="stack-lg">
      <NfrChecks rows={out.nfr_checks} note={out.nfr_note} />
      <div className="envs">
        {out.envs.map((e, i) => (
          <div key={e.name} className="env-wrap">
            <article className={`card card-pad env ${e.status}`}>
              <div className="row">
                <Rocket size={16} aria-hidden />
                <b className="grow" style={{ textTransform: "capitalize" }}>
                  {e.name}
                </b>
                <span className={`pill ${e.status === "deployed" ? "t-sage" : e.status === "awaiting_approval" ? "t-honey" : e.status === "failed" ? "t-rose" : "t-stone"}`}>
                  {{ deployed: "Deployed", awaiting_approval: "Waiting for promotion", deploying: "Deploying", failed: "Failed", not_started: "Not started" }[e.status]}
                </span>
              </div>
              <div className="mono small" style={{ marginTop: 10 }}>
                {out.release.version}
              </div>
              {e.url && (
                <a href={e.url} target="_blank" rel="noreferrer noopener" className="tiny mono">
                  {e.url}
                </a>
              )}
              <div className="tiny muted" style={{ marginTop: 8 }}>
                {e.why ??
                  (e.where && e.status === "deployed"
                    ? `Running in ${e.where}${e.at ? ` · ${ago(e.at)}` : ""}`
                    : e.status === "deployed"
                      ? `Revision ${e.revision} · ${e.replicas.ready}/${e.replicas.total} pods ready${e.at ? ` · ${ago(e.at)}` : ""}`
                      : e.where
                        ? `Didn't start in ${e.where}`
                        : `${e.replicas.total} pods after promotion`)}
              </div>
            </article>
            {i < out.envs.length - 1 && <ArrowRight className="muted env-arrow" aria-hidden />}
          </div>
        ))}
      </div>
      <section>
        <SecTitle icon={ListOrdered}>In this release</SecTitle>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          {out.changes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="tiny muted mono" style={{ marginTop: 10 }}>
          {out.release.image} · helm chart {out.release.chart}
        </div>
      </section>
    </div>
  );
}

export function VerifyView({ out }: { out: VerifyOutput }) {
  const v = { healthy: ["Healthy", "t-sage", ShieldCheck], degraded: ["Degraded", "t-honey", TriangleAlert], rolled_back: ["Rolled back", "t-rose", Undo2] } as const;
  const [label, tone, Icon] = v[out.verdict];
  return (
    <div className="stack-lg">
      <div className={`notice ${tone}`} style={{ margin: 0 }}>
        <Icon aria-hidden />
        <div>
          <b>{label}</b> after watching production for {out.window_minutes} minutes. {out.rollback ? `Rolled back ${out.rollback.from} → ${out.rollback.to}: ${out.rollback.reason}` : "No rollback needed."}
        </div>
      </div>
      <div className="watch">
        {out.series.map((s) => (
          <article key={s.label} className="card card-pad">
            <div className="row" style={{ alignItems: "baseline" }}>
              <b className="grow">{s.label}</b>
              <span className="serif num" style={{ fontSize: 24 }}>
                {fmtNum(s.values.at(-1) ?? 0)}
                <small className="muted" style={{ fontSize: 13 }}>
                  {s.unit}
                </small>
              </span>
            </div>
            <Line values={s.values} unit={s.unit} baseline={s.baseline} threshold={s.threshold || undefined} name={s.label} height={70} labels={s.values.map((_, i) => `${Math.round((i / s.values.length) * out.window_minutes * 60)}s in`)} />
            <div className="tiny muted">
              Before release {s.baseline}
              {s.unit}
              {s.threshold ? ` · rolls back above ${s.threshold}${s.unit}` : ""}
            </div>
          </article>
        ))}
      </div>
      <section>
        <SecTitle icon={ClipboardCheck}>Smoke tests</SecTitle>
        <ul className="files">
          {out.smoke.map((t) => (
            <li key={t.name}>
              <CheckState state={t.status} label="" />
              <span className="grow">{t.name}</span>
              <span className="tiny muted num">{t.ms} ms</span>
            </li>
          ))}
        </ul>
      </section>
      {out.findings.length > 0 && (
        <section>
          <SecTitle icon={TriangleAlert}>Findings sent back to readiness</SecTitle>
          <ul className="small">
            {out.findings.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
