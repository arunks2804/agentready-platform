// The templated PRD: product readiness first, then every section in the template's order. Each section was written
// and checked on its own; a person can edit any of them.
import { Check, CircleAlert, Lightbulb, ShieldCheck, Star } from "lucide-react";
import type { ReactNode } from "react";
import type { PRDReadiness, PRDSections as Sections, TemplatedPRD, Verdict } from "../api/prd";
import { plural } from "../format";
import { StatusPill } from "./ui";

const VERDICT: Record<Verdict, { label: string; status: string; cls: string }> = {
  ready: { label: "Ready for design", status: "pass", cls: "ok" },
  proceed_with_gaps: { label: "Proceed with gaps", status: "warn", cls: "warn" },
  gaps_first: { label: "Gaps first", status: "needs_input", cls: "warn" },
};

function Section({ id, title, onComment, children }: { id: string; title: string; onComment?: (s: string) => void; children: ReactNode }) {
  return (
    <section className="mrd-section prd-section" aria-labelledby={`prd-${id}`}>
      <h2 id={`prd-${id}`}>
        {onComment ? (
          <button type="button" className="prd-h-btn" title="Ask for a change to this section" onClick={() => onComment(title)}>
            {title}
          </button>
        ) : (
          title
        )}
      </h2>
      {children}
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="table-scroll">
      <table className="mrd-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Assumed = ({ items }: { items?: string[] }) =>
  items?.length ? (
    <div className="row-wrap" style={{ marginTop: 8 }}>
      {items.map((a, i) => (
        <span key={i} className="pill t-honey">
          <Lightbulb aria-hidden /> {a}
        </span>
      ))}
    </div>
  ) : null;

export function ReadinessPanel({ r, review, words }: { r: PRDReadiness; review: TemplatedPRD["review"]; words?: number }) {
  const v = VERDICT[r.verdict];
  const blocking = review.questions.filter((q) => q.blocking).length;
  return (
    <div className={`review-banner ${v.cls}`}>
      <span className="item-icon t-lav">
        <ShieldCheck aria-hidden />
      </span>
      <div className="grow">
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <b>Product readiness</b>
          <StatusPill status={v.status} label={`${v.label} · ${r.score}%`} />
        </div>
        <p style={{ margin: "6px 0 0" }}>{review.summary}</p>
        <ul className="prd-checks">
          {r.checks.map((c) => (
            <li key={c.id} className={c.ok ? "ok" : c.blocking ? "bad" : "gap"}>
              {c.ok ? <Check size={13} aria-hidden /> : <CircleAlert size={13} aria-hidden />}
              <span>
                {c.title}
                <span className="tiny muted"> · {c.note}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="tiny muted" style={{ marginTop: 6 }}>
          {plural(review.questions.length, "question")} ({blocking} blocking) · {plural(r.assumptions, "assumption")}
          {words ? ` · ${words} words` : ""} · Stories and epics are written later, at Breakdown.
        </div>
      </div>
    </div>
  );
}

const PRIORITY: Record<string, string> = { P1: "Must", P2: "Should", P3: "Could" };

export function PRDSections({ s, onComment }: { s: Sections; onComment?: (section: string) => void }) {
  const caps = Object.fromEntries(s.solution.capabilities.map((c) => [c.id, c.name]));
  return (
    <>
      <p className="lede">{s.summary.text}</p>

      <Section id="problem" title="Problem" onComment={onComment}>
        <p>{s.problem.statement}</p>
        <p className="small">
          <b>Who:</b> {s.problem.who}
        </p>
        <ul>
          {s.problem.evidence.map((e, i) => (
            <li key={i}>
              {e.text}
              {e.sources.length > 0 && <span className="tiny muted"> ({e.sources.join(", ")})</span>}
            </li>
          ))}
        </ul>
        <p className="small">
          <b>Cost today:</b> {s.problem.cost_today}
        </p>
        <Assumed items={s.problem.assumptions} />
      </Section>

      <Section id="solution" title="Proposed solution" onComment={onComment}>
        <p>{s.solution.idea}</p>
        <div className="row-wrap" style={{ margin: "8px 0" }}>
          {s.solution.value_proposition.map((v) => (
            <span key={v} className="pill t-sage">
              <Star aria-hidden /> {v}
            </span>
          ))}
        </div>
        <div className="mrd-cards">
          {s.solution.capabilities.map((c) => (
            <div key={c.id} className="mrd-card">
              <div className="tiny muted">{c.id}</div>
              <b>{c.name}</b>
              <div className="small">{c.description}</div>
            </div>
          ))}
        </div>
        <p className="small" style={{ marginTop: 10 }}>
          <b>Alternatives considered:</b>
        </p>
        <ul className="small">
          {s.solution.alternatives.map((a) => (
            <li key={a.option}>
              {a.option}: {a.why_not}
            </li>
          ))}
        </ul>
        <Assumed items={s.solution.assumptions} />
      </Section>

      <Section id="goals" title="Initiative and goals" onComment={onComment}>
        <p className="small">
          <b>Initiative:</b> {s.goals.initiative}
        </p>
        {s.goals.company_goal && (
          <p className="small">
            <b>Company goal:</b> {s.goals.company_goal}
          </p>
        )}
        <Table head={["Goal", "Metric", "Baseline", "Target", "By"]} rows={s.goals.goals.map((g) => [g.goal, g.metric, g.baseline, <b key="t">{g.target}</b>, g.by])} />
        <Assumed items={s.goals.assumptions} />
      </Section>

      <Section id="users" title="Users and roles" onComment={onComment}>
        <div className="mrd-cards">
          {s.users.personas.map((p) => (
            <div key={p.name} className="mrd-card">
              <div className="row" style={{ gap: 8 }}>
                <b>{p.name}</b>
                {p.primary && <span className="pill t-lav">Primary</span>}
              </div>
              <div className="tiny muted">{p.role}</div>
              <div className="small" style={{ marginTop: 6 }}>
                {p.needs}
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <Table head={["Role", "Can", "Can't"]} rows={s.users.roles.map((r) => [r.role, r.can.join(", "), r.cannot.join(", ") || "—"])} />
        </div>
        <Assumed items={s.users.assumptions} />
      </Section>

      <Section id="non_goals" title="Non-goals" onComment={onComment}>
        <ul>
          {s.non_goals.items.map((n) => (
            <li key={n.text}>
              <b>{n.text}</b>: {n.why}
            </li>
          ))}
        </ul>
        <Assumed items={s.non_goals.assumptions} />
      </Section>

      <Section id="journey" title="User journey" onComment={onComment}>
        <p className="small">
          <b>Starts at:</b> {s.journey.entry_point}
        </p>
        <ol className="prd-journey">
          {s.journey.steps.map((st, i) => (
            <li key={i}>
              <b>{st.actor}</b> {st.action}
              <div className="small muted">→ {st.response}</div>
            </li>
          ))}
        </ol>
        <p className="small">
          <b>Outcome:</b> {s.journey.outcome}
        </p>
        <Table head={["Edge case", "What happens"]} rows={s.journey.edge_cases.map((e) => [e.case, e.behaviour])} />
        <Assumed items={s.journey.assumptions} />
      </Section>

      <Section id="requirements" title="Requirements" onComment={onComment}>
        <Table
          head={["ID", "Priority", "Requirement", "Acceptance"]}
          rows={s.requirements.items.map((r) => [
            <b key="id" style={{ whiteSpace: "nowrap" }}>{r.id}</b>,
            <span key="p" className={`pill prio-${r.priority}`} title={PRIORITY[r.priority]}>
              {r.priority} · {PRIORITY[r.priority]}
            </span>,
            <span key="t">
              {r.text}
              <div className="tiny muted">
                {r.capability} {caps[r.capability] ?? ""}
              </div>
            </span>,
            <ul key="a" className="small" style={{ margin: 0, paddingLeft: 16 }}>
              {r.acceptance.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>,
          ])}
        />
        <p className="tiny muted">Priority is the PM's view of importance. Design covers every requirement; what's built first is decided at Breakdown.</p>
        <Assumed items={s.requirements.assumptions} />
      </Section>

      <Section id="information" title="Information involved" onComment={onComment}>
        <Table head={["Information", "What", "From", "Sensitive", "Kept"]} rows={s.information.items.map((i) => [i.name, i.description, i.source, i.sensitive ? "Yes" : "No", i.retention])} />
        <Assumed items={s.information.assumptions} />
      </Section>

      <Section id="nfr" title="Non-functional requirements" onComment={onComment}>
        <Table
          head={["Category", "Requirement", "Target"]}
          rows={s.nfr.items.map((n) => [
            <span key="c" style={{ textTransform: "capitalize" }}>
              {n.category}
            </span>,
            n.requirement || "—",
            n.target ? <b key="t">{n.target}</b> : <span key="t" className="muted">Not applicable: {n.not_applicable_why}</span>,
          ])}
        />
        <Assumed items={s.nfr.assumptions} />
      </Section>

      <Section id="integrations" title="Integrations and dependencies" onComment={onComment}>
        <Table head={["Depends on", "Kind", "Provides", "Status"]} rows={s.integrations.items.map((d) => [d.name, d.kind.replace("_", " "), d.provides, <span key="s" className={`pill dep-${d.status}`}>{d.status.replace("_", " ")}</span>])} />
        <p className="small" style={{ marginTop: 8 }}>
          <b>Services touched:</b> {s.integrations.services_touched.join(", ")}
        </p>
        <Assumed items={s.integrations.assumptions} />
      </Section>

      <Section id="analytics" title="Analytics" onComment={onComment}>
        <Table head={["Event", "When", "Details", "Measures"]} rows={s.analytics.events.map((e) => [<code key="n">{e.name}</code>, e.when, e.properties.join(", ") || "—", e.measures_goal])} />
        <Assumed items={s.analytics.assumptions} />
      </Section>

      <Section id="compliance" title="Compliance" onComment={onComment}>
        {s.compliance.relevant ? (
          <ul>
            {s.compliance.items.map((c) => (
              <li key={c.rule}>
                <b>{c.rule}</b>: {c.requirement}
                {c.requirement_ids.length > 0 && <span className="tiny muted"> ({c.requirement_ids.join(", ")})</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p>{s.compliance.not_relevant_why}</p>
        )}
        <Assumed items={s.compliance.assumptions} />
      </Section>

      <Section id="risks_questions" title="Risks and open questions" onComment={onComment}>
        <Table head={["Risk", "Likelihood", "Impact", "Mitigation"]} rows={s.risks_questions.risks.map((r) => [r.risk, r.likelihood, r.impact, r.mitigation])} />
        <div style={{ marginTop: 12 }}>
          <Table head={["Open question", "Who decides", "By"]} rows={s.risks_questions.questions.map((q) => [q.question, q.owner, q.needed_by])} />
        </div>
        <Assumed items={s.risks_questions.assumptions} />
      </Section>
    </>
  );
}
