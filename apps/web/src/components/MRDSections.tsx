// The templated MRD: every section, in the template's order. Each section was written and checked on its own.
import { Building2, Quote, User } from "lucide-react";
import type { ReactNode } from "react";
import type { Claim, MRDOutput } from "../api/client";
import type { Persona, Segment, SizeEstimate, TemplatedMRD } from "../api/mrd";

type Sources = MRDOutput["sources"];

const domain = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function Cites({ ids, sources }: { ids?: string[]; sources: Sources }) {
  if (!ids?.length) return null;
  return (
    <>
      {ids.map((id) => {
        const s = sources.find((x) => x.id === id);
        return s ? (
          <a key={id} className="cite" href={s.url} target="_blank" rel="noreferrer noopener" title={`${s.title} · ${domain(s.url)}`}>
            {id}
          </a>
        ) : null;
      })}
    </>
  );
}

const ClaimText = ({ c, sources }: { c: Claim; sources: Sources }) => (
  <>
    {c.text} <Cites ids={c.sources} sources={sources} />
  </>
);

const list = (items: string[]) => items.filter(Boolean).join(", ");

function Fields({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="mrd-fields">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="mrd-section" aria-labelledby={`mrd-${id}`}>
      <h2 id={`mrd-${id}`}>{title}</h2>
      {children}
    </section>
  );
}

function Size({ label, s, sources }: { label: string; s: SizeEstimate; sources: Sources }) {
  return (
    <div className="mrd-size">
      <div className="tiny muted">{label}</div>
      <div className="mrd-size-value">{s.value}</div>
      <div className="small">{s.formula}</div>
      <div className="tiny muted" style={{ marginTop: 4 }}>
        {s.basis === "estimate" ? "Estimate" : "From sources"} · assumes {s.assumptions.join("; ")} <Cites ids={s.sources} sources={sources} />
      </div>
    </div>
  );
}

function SegmentCard({ s, sources }: { s: Segment; sources: Sources }) {
  const b = s.b2b;
  const c = s.b2c;
  return (
    <div className="mrd-card">
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <b>
          {s.priority}. {s.name}
        </b>
        <span className="chip">{s.kind}</span>
      </div>
      <p className="small" style={{ margin: "6px 0 10px" }}>
        {s.description} <Cites ids={s.sources} sources={sources} />
      </p>
      {b && (
        <Fields
          rows={[
            ["Industries", list(b.firmographics.industries)],
            ["Company size", `${b.firmographics.company_size} · revenue ${b.firmographics.revenue}`],
            ["Regions", list(b.firmographics.regions)],
            ["Growth stage", b.firmographics.growth_stage],
            ["Tools today", list(b.technographics.current_tools)],
            ["Set-up", `${b.technographics.deployment} · tech maturity ${b.technographics.tech_maturity}`],
            ["Who pays", b.roles.buyer],
            ["Who uses it", list(b.roles.users)],
            ["Influencers", b.roles.influencers.length ? list(b.roles.influencers) : "None named"],
            ["Buying", `${b.buying.decision_maker} decides · ${b.buying.cycle} · ${b.buying.budget} · ${b.buying.contract}`],
          ]}
        />
      )}
      {c && (
        <Fields
          rows={[
            ["Who", `${c.demographics.age} · ${c.demographics.income} · ${c.demographics.location} · ${c.demographics.life_stage}`],
            ["Values", list(c.psychographics.values)],
            ["Attitudes", list(c.psychographics.attitudes)],
            ["Motivations", list(c.psychographics.motivations)],
            ["Habits", list(c.behaviour.habits)],
            ["Apps today", list(c.behaviour.current_apps)],
            ["How often", c.behaviour.frequency],
            ["Devices", list(c.channels.devices)],
            ["Finds apps through", list(c.channels.discovery)],
          ]}
        />
      )}
      <Fields
        rows={[
          ["Needs", list(s.needs)],
          ["Pains", list(s.pains)],
          ["Alternatives", list(s.alternatives)],
          ["Size", <ClaimText key="size" c={s.size} sources={sources} />],
          ["Would pay", s.willingness_to_pay],
          ["Why this priority", s.priority_why],
        ]}
      />
    </div>
  );
}

function PersonaCard({ p, sources }: { p: Persona; sources: Sources }) {
  return (
    <div className="mrd-card">
      <div className="row" style={{ gap: 10 }}>
        <span className="item-icon t-lav">{p.type === "buyer" ? <Building2 aria-hidden /> : <User aria-hidden />}</span>
        <div className="grow">
          <b>{p.name}</b>, {p.role} {p.reused ? <span className="pill t-stone">From the product</span> : <span className="pill t-lav">New</span>}
          <div className="tiny muted">
            {p.age_range} · {p.location} · {p.segment} · {p.type}
          </div>
        </div>
      </div>
      <blockquote className="mrd-quote">
        <Quote size={14} aria-hidden /> {p.quote}
      </blockquote>
      <Fields
        rows={[
          ["Goals", list(p.goals)],
          ["Frustrations", list(p.frustrations)],
          ["A day", p.day_in_life],
          ["Tools today", list(p.tools)],
          ["Decides and buys", p.decides_and_buys],
          ["Success", p.success],
        ]}
      />
      <div className="tiny muted" style={{ marginTop: 6 }}>
        Based on <Cites ids={p.sources} sources={sources} />
        {!p.sources.length && "the segments"}
        {p.assumptions.length > 0 && ` · assumed: ${p.assumptions.join("; ")}`}
      </div>
    </div>
  );
}

const LEVEL: Record<string, string> = { low: "Low", medium: "Medium", high: "High" };
const KIND: Record<string, string> = { direct: "Direct", indirect: "Indirect", status_quo: "Doing nothing" };

export function MRDSections({ m, sources }: { m: TemplatedMRD; sources: Sources }) {
  return (
    <>
      <p className="lede">{m.summary}</p>

      <Section id="problem" title="Problem">
        <p>
          <b>Who:</b> {m.problem.who}. <b>How often:</b> {m.problem.frequency}.
        </p>
        <ul>
          {m.problem.pains.map((c, i) => (
            <li key={i}>
              <ClaimText c={c} sources={sources} />
            </li>
          ))}
        </ul>
        <p>
          <b>What it costs today:</b> <ClaimText c={m.problem.cost_today} sources={sources} />
        </p>
      </Section>

      <Section id="why-now" title="Why now">
        <ul>
          {m.why_now.points.map((c, i) => (
            <li key={i}>
              <ClaimText c={c} sources={sources} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="market" title="Market size">
        <div className="tiny muted" style={{ marginBottom: 8 }}>
          {m.market_size.region_currency}
        </div>
        <div className="mrd-sizes">
          <Size label="TAM · everyone who could use it" s={m.market_size.tam} sources={sources} />
          <Size label="SAM · who we can reach" s={m.market_size.sam} sources={sources} />
          <Size label="SOM · what we can win in 1-3 years" s={m.market_size.som} sources={sources} />
        </div>
      </Section>

      <Section id="segments" title="Customer segments">
        <p>
          <b>{m.segments.model === "both" ? "B2B and B2C" : m.segments.model}.</b> {m.segments.why}
        </p>
        <div className="mrd-cards">
          {[...m.segments.segments].sort((a, b) => a.priority - b.priority).map((s) => (
            <SegmentCard key={s.name} s={s} sources={sources} />
          ))}
        </div>
      </Section>

      <Section id="personas" title="Personas">
        <div className="mrd-cards">
          {m.personas.personas.map((p) => (
            <PersonaCard key={`${p.segment}-${p.name}`} p={p} sources={sources} />
          ))}
        </div>
      </Section>

      <Section id="competitors" title="Competitors">
        <div className="comp-grid">
          {m.competitors.competitors.map((c) => (
            <div key={c.name} className="comp">
              <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                <b>
                  {c.name} <Cites ids={c.sources} sources={sources} />
                </b>
                <span className="chip">{KIND[c.kind]}</span>
              </div>
              <div style={{ marginTop: 6 }}>{c.offering}</div>
              <Fields rows={[["Targets", c.target_segment], ["Pricing", c.pricing], ["Strengths", list(c.strengths)], ["Gaps", list(c.gaps)]]} />
            </div>
          ))}
        </div>
      </Section>

      <Section id="differentiation" title="How we win">
        <ul>
          {m.differentiation.points.map((d, i) => (
            <li key={i}>
              {d.text} <span className="muted small">For {d.segment}; beats {d.beats.join(", ")}.</span> <Cites ids={d.sources} sources={sources} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="business-model" title="Business model and pricing">
        <Fields
          rows={[
            ["Who pays", m.business_model.who_pays],
            ["Pricing model", m.business_model.pricing_model],
            ["Prices", list(m.business_model.price_points)],
            ["Revenue streams", list(m.business_model.revenue_streams)],
            ["Why these prices", <ClaimText key="why" c={m.business_model.rationale} sources={sources} />],
          ]}
        />
      </Section>

      <Section id="gtm" title="Go-to-market">
        <Fields rows={m.go_to_market.channels.map((c) => [c.segment, <>{c.channels.join(", ")}. First step: {c.first_step}</>] as [string, ReactNode])} />
      </Section>

      {m.market_entry && m.market_entry.markets.length > 0 && (
        <Section id="market-entry" title="Market entry by region">
          {m.market_entry.markets.map((x) => (
            <div key={x.market} className="stack" style={{ gap: 6, marginBottom: 14 }}>
              <b>
                {x.market} <Cites ids={x.sources} sources={sources} />
              </b>
              <Fields
                rows={[
                  ["Language and formats", x.localisation],
                  ["Payments", x.payments],
                  ["Pricing", x.pricing],
                  ["Local rules", x.local_rules],
                  ["Devices", x.devices],
                  ["Local competitors", list(x.local_competitors)],
                  ["Differences inside it", x.differences_within],
                ]}
              />
            </div>
          ))}
        </Section>
      )}

      <Section id="regulation" title="Rules and regulation">
        {m.regulation.relevant ? (
          <ul>
            {m.regulation.items.map((r, i) => (
              <li key={i}>
                <b>{r.rule}</b> ({r.region}): {r.impact} <Cites ids={r.sources} sources={sources} />
              </li>
            ))}
          </ul>
        ) : (
          <p>None apply: {m.regulation.not_relevant_why}</p>
        )}
      </Section>

      <Section id="risks" title="Risks">
        <table className="mrd-table">
          <thead>
            <tr>
              <th>Risk</th>
              <th>Likelihood</th>
              <th>Impact</th>
              <th>What we'd do</th>
            </tr>
          </thead>
          <tbody>
            {m.risks.risks.map((r, i) => (
              <tr key={i}>
                <td>
                  {r.risk} <Cites ids={r.sources} sources={sources} />
                </td>
                <td>{LEVEL[r.likelihood]}</td>
                <td>{LEVEL[r.impact]}</td>
                <td>{r.mitigation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section id="success" title="Success measures">
        <table className="mrd-table">
          <thead>
            <tr>
              <th>Measure</th>
              <th>Target</th>
              <th>By</th>
              <th>Why</th>
            </tr>
          </thead>
          <tbody>
            {m.success_measures.measures.map((x, i) => (
              <tr key={i}>
                <td>{x.metric}</td>
                <td>{x.target}</td>
                <td>{x.timeframe}</td>
                <td>{x.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section id="questions" title="Open questions">
        <ul>
          {m.open_questions.questions.map((q, i) => (
            <li key={i}>
              {q.question} <span className="muted small">How we'll find out: {q.how}</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
