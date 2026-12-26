// Talk it through before creating: the Design System agent says what it understood against the north star and goals,
// asks a designer's questions, then suggests each area with reasons and other choices. The design lead answers with a
// click, their own words, or the chat; nothing is created until they press Create.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CircleAlert, Compass, Loader2, MessageCircle, RotateCcw, Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { BriefAnswer, BriefArea, BriefPick, BriefQuestion, BriefSuggestion, ChatMessage, DesignBrief, ProductBrief, SavedBrief } from "../api/standards";
import { ProductBriefView } from "../components/ProductBriefFields";
import { AREA_LABEL } from "../standards/brief";
import { useSession } from "../session";
import { useToast } from "../toast";
import { plainError } from "./DesignSystemPages";

// Against the company's north star only when the company's goals are in use; otherwise against the design system brief.
const FIT_LABEL = { fits: "Fits the north star", unclear: "Not sure yet", conflict: "Doesn't match the north star" } as const;
const FIT_LABEL_BRIEF = { fits: "Clear brief", unclear: "Not sure yet", conflict: "Doesn't match the brief" } as const;
const FIT_TONE = { fits: "t-sage", unclear: "t-honey", conflict: "t-rose" } as const;
const FIT_QUESTION = "How does this fit the north star?";

interface Draft {
  name: string;
  description: string;
  product_brief?: ProductBrief;
}
interface State {
  brief: DesignBrief | null;
  answered: BriefAnswer[]; // every answer so far, across turns
  picks: Record<string, { picked: string[]; custom: string }>; // the questions on screen now
  choices: Partial<Record<BriefArea, BriefPick>>; // the design lead's picks per area
  chat: ChatMessage[];
  product?: ProductBrief; // what's being built, from the New design system form; saved with the talk
}
const empty: State = { brief: null, answered: [], picks: {}, choices: {}, chat: [] };
const storeKey = (d: Draft) => `brief:${d.name}`;
/** The server's key for a design system name (same rule as platform-api's Slug). */
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "design-system";


export function DesignBriefPage() {
  const loc = useLocation();
  const draft = (loc.state as Draft | null) ?? null;
  if (!draft?.name) {
    return (
      <div className="page">
        <p>Start a new design system from the <Link to="/design-systems">Design systems</Link> page.</p>
      </div>
    );
  }
  return <Brief draft={draft} />;
}

function Brief({ draft }: { draft: Draft }) {
  const { api } = useSession();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [st, setSt] = useState<State>(() => {
    try {
      return { ...empty, product: draft.product_brief, ...JSON.parse(sessionStorage.getItem(storeKey(draft)) ?? "{}") };
    } catch {
      return empty;
    }
  });
  const key = slugOf(draft.name);
  // The talk is also saved on the server as it goes, so closing the browser or signing in again doesn't lose it.
  const [loaded, setLoaded] = useState(() => !!st.brief);
  const [saved, setSaved] = useState<"saved" | "failed" | null>(null);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    api
      .getTalk(key)
      .then((t) => live && t.state && setSt({ ...empty, product: draft.product_brief, ...(t.state as Partial<State>) }))
      .catch(() => undefined) // none saved yet
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- load the saved talk once, on arrival
  useEffect(() => {
    if (!loaded || !st.brief) return;
    const t = setTimeout(() => {
      api.saveTalk(key, { name: draft.name, description: draft.description, state: st as unknown as Record<string, unknown> }).then(
        () => setSaved("saved"),
        () => setSaved("failed"),
      );
    }, 800);
    return () => clearTimeout(t);
  }, [st, loaded]); // eslint-disable-line react-hooks/exhaustive-deps -- save when the talk changes
  const [err, setErr] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0); // seconds the agent has been thinking
  const [msg, setMsg] = useState("");
  const chatEnd = useRef<HTMLDivElement>(null);
  const asked = useRef(false); // this turn answers a chat message, so the agent's reply goes in the chat
  useEffect(() => {
    sessionStorage.setItem(storeKey(draft), JSON.stringify(st));
  }, [st, draft]);
  useEffect(() => {
    void chatEnd.current?.scrollIntoView({ block: "nearest" });
  }, [st.chat.length]);

  // The agent's turn: it gets everything so far (the page keeps the conversation; the server saves nothing).
  const turn = useMutation({
    mutationFn: (s: State) =>
      api.designBrief({
        name: draft.name,
        description: draft.description,
        answers: s.answered,
        choices: Object.fromEntries(Object.entries(s.choices).filter(([, p]) => p?.label || p?.custom).map(([a, p]) => [a, { label: p!.label, custom: p!.custom }])),
        chat: s.chat,
        product_brief: s.product,
      }),
    onMutate: () => (setErr(null), setElapsed(0)),
    onSuccess: (b, s) => {
      const first = !s.brief;
      const chatTurn = asked.current;
      asked.current = false;
      const say = (chatTurn && b.reply) || (first ? `I've read ${draft.name}'s context. ${b.questions.length ? `I have ${b.questions.length} questions before I suggest anything.` : ""}` : b.suggestions.length && !s.brief?.suggestions.length ? "Thanks. Here's what I suggest for each area, and why. Change anything, then create." : "");
      setSt({ ...s, brief: b, picks: {}, chat: say ? [...s.chat, { role: "agent", text: say }] : s.chat });
    },
    onError: (e) => setErr(plainError(e)),
  });
  useEffect(() => {
    if (!turn.isPending) return;
    const t = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [turn.isPending]);
  const started = useRef(false);
  useEffect(() => {
    if (!loaded || started.current || st.brief) return;
    started.current = true;
    turn.mutate(st);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps -- the first turn runs once, after any saved talk loads

  const create = useMutation({
    mutationFn: () => {
      const b = st.brief!;
      const choices: SavedBrief["choices"] = {};
      for (const s of b.suggestions) {
        const p = st.choices[s.area];
        const rec = s.choices.find((c) => c.id === s.recommended);
        choices[s.area] = { label: p?.custom ? undefined : (p?.label ?? rec?.label), custom: p?.custom || undefined, title: s.title, why: s.why, bullets: s.bullets };
      }
      const brief: SavedBrief = { understanding: b.understanding, fit: b.fit, answers: st.answered, choices, chat: st.chat, model: b.model };
      return api.createDesignSystem({ name: draft.name, description: draft.description, start: "agent", brief, product_brief: st.product });
    },
    onSuccess: (d) => {
      sessionStorage.removeItem(storeKey(draft));
      qc.invalidateQueries({ queryKey: ["design-systems"] });
      qc.invalidateQueries({ queryKey: ["talks"] });
      toast(d.job ? "The agent is creating it on the server. You can leave this page; it carries on." : "Created from your brief. Every part is marked Proposed until you accept it.");
      nav(`/design-systems/${d.id}`);
    },
    onError: (e) => setErr(plainError(e)),
  });

  const busy = turn.isPending || create.isPending;
  const b = st.brief;
  const questions = b?.questions ?? [];
  const answeredNow = questions.filter((q) => (st.picks[q.id]?.picked.length ?? 0) > 0 || st.picks[q.id]?.custom.trim());

  const sendAnswers = () => {
    const now = questions
      .map((q) => ({ q, p: st.picks[q.id] }))
      .filter(({ p }) => p && (p.picked.length || p.custom.trim()))
      .map(({ q, p }) => ({ question: q.text, answer: [...p!.picked, p!.custom.trim()].filter(Boolean).join("; ") }));
    const answered = [...st.answered.filter((a) => !now.some((n) => n.question === a.question)), ...now];
    const fit = st.answered.find((a) => a.question === FIT_QUESTION);
    const said = [...(fit && !st.chat.some((m) => m.text.includes(fit.answer)) ? [fit.answer] : []), ...now.map((a) => `${a.question} ${a.answer}`)].join("\n");
    turn.mutate({ ...st, answered, chat: [...st.chat, { role: "user", text: said }] });
  };
  // While questions are open, the answer about the north star goes with the other answers; after that it's its own turn.
  const answerFit = (option: string) => {
    const answered = [...st.answered.filter((a) => a.question !== FIT_QUESTION), { question: FIT_QUESTION, answer: option }];
    if (questions.length) setSt((s) => ({ ...s, answered }));
    else turn.mutate({ ...st, answered, chat: [...st.chat, { role: "user", text: option }] });
  };
  const sendChat = () => {
    const text = msg.trim();
    if (!text || busy) return;
    setMsg("");
    asked.current = true;
    turn.mutate({ ...st, chat: [...st.chat, { role: "user", text }] });
  };
  const setPick = (id: string, p: { picked: string[]; custom: string }) => setSt((s) => ({ ...s, picks: { ...s.picks, [id]: p } }));
  const setChoice = (area: BriefArea, p: BriefPick | undefined) => setSt((s) => ({ ...s, choices: { ...s.choices, [area]: p } }));
  const startOver = () => {
    sessionStorage.removeItem(storeKey(draft));
    void api.deleteTalk(key).catch(() => undefined);
    const fresh = { ...empty, product: st.product };
    setSt(fresh);
    turn.mutate(fresh);
  };

  const step = !b ? 1 : b.suggestions.length ? 3 : 2;
  return (
    <div className="page page-wide">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/design-systems">Design systems</Link><span aria-hidden>/</span><span>New</span></nav>
      <header className="page-head">
        <div className="stack" style={{ gap: 6 }}>
          <div className="eyebrow">New design system · talk it through with the agent</div>
          <h1 className="display">{draft.name}</h1>
          {draft.description && <p className="lead">{draft.description}</p>}
        </div>
        <div className="row" style={{ gap: 10 }}>
          {saved && <span className={`tiny ${saved === "saved" ? "muted" : "rose-ink"}`} role="status">{saved === "saved" ? "Saved. You can close this page and come back." : "Couldn't save the talk; keep this page open."}</span>}
          <button type="button" className="btn btn-sm" onClick={startOver} disabled={busy}><RotateCcw size={14} aria-hidden /> Start over</button>
        </div>
      </header>
      {st.product && Object.values(st.product).some((v) => typeof v === "string" && v.trim()) && (
        <details className="card card-pad small" style={{ marginBottom: 14 }}>
          <summary>Design system brief (the agent works to this)</summary>
          <div style={{ marginTop: 10 }}><ProductBriefView b={st.product} /></div>
        </details>
      )}
      <ol className="brief-steps" aria-label="Steps">
        {["What I understood", "Questions", "Suggestions", "Create"].map((t, i) => (
          <li key={t} className={i + 1 < step ? "done" : i + 1 === step ? "on" : ""} aria-current={i + 1 === step ? "step" : undefined}>
            <span className="brief-step-n">{i + 1 < step ? <Check size={12} aria-hidden /> : i + 1}</span>{t}
          </li>
        ))}
      </ol>

      <div className="brief-split">
        <div className="stack-lg" style={{ minWidth: 0 }}>
          {!b && turn.isPending && <Thinking elapsed={elapsed} what={st.product?.use_company ? "Reading your north star, goals and products" : "Reading what you are building"} />}
          {b && (
            <section className="card card-pad stack" aria-labelledby="b-understood">
              <h2 id="b-understood" className="brief-h"><Sparkles size={16} aria-hidden /> What I understood</h2>
              <p style={{ margin: 0, lineHeight: 1.55 }}>{b.understanding}</p>
              <div className={`brief-fit ${b.fit.status}`}>
                <span className={`pill ${FIT_TONE[b.fit.status]}`}><Compass aria-hidden /> {(st.product?.use_company ? FIT_LABEL : FIT_LABEL_BRIEF)[b.fit.status]}</span>
                <p className="small" style={{ margin: 0 }}>{b.fit.note}</p>
                {!!b.fit.options?.length && (
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {b.fit.options.map((o) => {
                      const on = st.answered.some((a) => a.question === FIT_QUESTION && a.answer === o);
                      return <button key={o} type="button" className={`opt${on ? " on" : ""}`} aria-pressed={on} disabled={busy} onClick={() => answerFit(o)}>{o}</button>;
                    })}
                  </div>
                )}
                <OwnAnswer
                  label={b.fit.status === "fits" ? "Anything to add about how it fits?" : "Or say it in your own words"}
                  placeholder={b.fit.status === "conflict" ? "e.g. Nova is moving into health payments for clinics" : "e.g. It's for our merchants' customers"}
                  current={(() => {
                    const a = st.answered.find((x) => x.question === FIT_QUESTION)?.answer;
                    return a && !b.fit.options?.includes(a) ? a : "";
                  })()}
                  disabled={busy}
                  onUse={answerFit}
                />
              </div>
            </section>
          )}

          {questions.length > 0 && (
            <section className="card card-pad stack" aria-labelledby="b-questions">
              <h2 id="b-questions" className="brief-h"><MessageCircle size={16} aria-hidden /> {b?.suggestions.length ? "A few more questions" : "Before I suggest anything"}</h2>
              <p className="small muted" style={{ margin: 0 }}>Click an answer or type your own. Skip any you don't know.</p>
              {questions.map((q) => <QuestionCard key={q.id} q={q} value={st.picks[q.id] ?? { picked: [], custom: "" }} onChange={(p) => setPick(q.id, p)} disabled={busy} />)}
              <div className="row" style={{ gap: 10 }}>
                <span className="grow tiny muted">{answeredNow.length} of {questions.length} answered</span>
                <button type="button" className="btn btn-primary" disabled={busy || (!answeredNow.length && !st.answered.length)} onClick={sendAnswers}>
                  {turn.isPending ? <><Loader2 size={14} className="spin" aria-hidden /> The agent is thinking…</> : "Send answers"}
                </button>
              </div>
            </section>
          )}

          {b && b.suggestions.length > 0 && (
            <section className="stack" aria-labelledby="b-suggest" style={{ gap: 14 }}>
              <div>
                <h2 id="b-suggest" className="brief-h" style={{ marginBottom: 4 }}><Sparkles size={16} aria-hidden /> What I suggest</h2>
                <p className="small muted" style={{ margin: 0 }}>Pick another choice or type your own for any area. Nothing is created until you press Create.</p>
              </div>
              {b.suggestions.map((s) => <SuggestionCard key={s.area} s={s} pick={st.choices[s.area]} onPick={(p) => setChoice(s.area, p)} disabled={busy} />)}
            </section>
          )}

          {b && turn.isPending && <Thinking elapsed={elapsed} what={b.suggestions.length ? "Updating the suggestions" : "Working out what to suggest"} />}
          {err && (
            <div className="notice" role="alert">
              <CircleAlert size={15} aria-hidden /> <span className="grow">The agent couldn't answer: {err}</span>
              <button type="button" className="btn btn-sm" onClick={() => turn.mutate(st)}>Try again</button>
            </div>
          )}

          {b && b.suggestions.length > 0 && (
            <div className="save-bar" role="region" aria-label="Create">
              <span className="grow small">{create.isPending ? <><b>Saving {draft.name}…</b> The agent then builds it on the server; you can leave.</> : <><b>Happy with it?</b> The agent builds the design system from this brief on the server, so you can close the app while it works. You can still change everything after.</>}</span>
              <Link to="/design-systems" className="btn"><ArrowLeft size={14} aria-hidden /> Cancel</Link>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => create.mutate()}>
                {create.isPending ? <><Loader2 size={14} className="spin" aria-hidden /> Creating…</> : `Create ${draft.name}`}
              </button>
            </div>
          )}
        </div>

        <aside className="card brief-chat" aria-label="Chat with the agent">
          <div className="brief-chat-head"><MessageCircle size={16} aria-hidden /> <b>Chat with the agent</b></div>
          <div className="brief-chat-log" aria-live="polite">
            {!st.chat.length && <p className="small muted">Say anything: "it's for older patients", "use our blue #1d4ed8", "why not Material UI?"</p>}
            {st.chat.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                <span className="sr-only">{m.role === "user" ? "You:" : "Agent:"}</span>
                {m.text.split("\n").map((l, j) => <p key={j}>{l}</p>)}
              </div>
            ))}
            {turn.isPending && <div className="bubble agent typing"><Loader2 size={14} className="spin" aria-hidden /> Thinking… {elapsed}s</div>}
            <div ref={chatEnd} />
          </div>
          <form className="brief-chat-in" onSubmit={(e) => (e.preventDefault(), sendChat())}>
            <textarea
              className="input"
              rows={2}
              value={msg}
              aria-label="Message the agent"
              placeholder={b ? "Ask why, or ask for a change…" : "Wait for the agent…"}
              disabled={!b}
              onChange={(e) => setMsg(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey) return;
                e.preventDefault();
                sendChat();
              }}
            />
            <button type="submit" className="btn btn-primary" aria-label="Send" disabled={!msg.trim() || busy || !b}><Send size={15} /></button>
          </form>
        </aside>
      </div>
    </div>
  );
}

function Thinking({ elapsed, what }: { elapsed: number; what: string }) {
  return (
    <div className="card card-pad brief-thinking" role="status">
      <Loader2 size={18} className="spin" aria-hidden />
      <div className="stack" style={{ gap: 2 }}>
        <b>{what}…</b>
        <span className="small muted">{elapsed}s · runs on your configured models; free models can take a minute or two.</span>
      </div>
    </div>
  );
}

// A free-text answer next to clickable ones: the design lead can always say it their own way.
function OwnAnswer({ label, placeholder, current, disabled, onUse }: { label: string; placeholder: string; current: string; disabled: boolean; onUse: (text: string) => void }) {
  const [text, setText] = useState(current);
  return (
    <form
      className="row"
      style={{ gap: 6 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onUse(text.trim());
      }}
    >
      <input className="input input-sm" value={text} aria-label={label} placeholder={placeholder} disabled={disabled} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className={`btn btn-sm${current && current === text.trim() ? " on" : ""}`} disabled={disabled || !text.trim()}>{current && current === text.trim() ? <><Check size={13} aria-hidden /> Used</> : "Use this"}</button>
    </form>
  );
}

function QuestionCard({ q, value, onChange, disabled }: { q: BriefQuestion; value: { picked: string[]; custom: string }; onChange: (v: { picked: string[]; custom: string }) => void; disabled: boolean }) {
  const toggle = (o: string) => {
    const on = value.picked.includes(o);
    const picked = q.multi ? (on ? value.picked.filter((x) => x !== o) : [...value.picked, o]) : on ? [] : [o];
    onChange({ ...value, picked });
  };
  return (
    <fieldset className="brief-q" disabled={disabled}>
      <legend><b>{q.text}</b>{q.multi && <span className="tiny muted"> · pick any</span>}</legend>
      {q.why && <p className="tiny muted" style={{ margin: "0 0 8px" }}>{q.why}</p>}
      <div className="row-wrap" style={{ gap: 6 }}>
        {q.options.map((o) => {
          const on = value.picked.includes(o);
          return <button key={o} type="button" className={`opt${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(o)}>{on && <Check size={13} aria-hidden />}{o}</button>;
        })}
      </div>
      <input className="input input-sm" value={value.custom} aria-label={`Your own answer: ${q.text}`} placeholder="Or type your own" onChange={(e) => onChange({ ...value, custom: e.target.value })} />
    </fieldset>
  );
}

function SuggestionCard({ s, pick, onPick, disabled }: { s: BriefSuggestion; pick: BriefPick | undefined; onPick: (p: BriefPick | undefined) => void; disabled: boolean }) {
  const chosen = pick?.label ?? (pick?.custom ? undefined : s.choices.find((c) => c.id === s.recommended)?.label);
  const [custom, setCustom] = useState(pick?.custom ?? "");
  return (
    <article className="card card-pad brief-s" aria-labelledby={`s-${s.area}`}>
      <div className="eyebrow">{AREA_LABEL[s.area]}</div>
      <h3 id={`s-${s.area}`} className="brief-s-title">{pick?.custom || pick?.label || s.title}</h3>
      {pick?.custom || pick?.label ? (
        <p className="small brief-why">
          {pick.custom ? "Your words. The agent follows them when it creates the design system." : `${pick.label}: ${s.choices.find((c) => c.label === pick.label)?.summary || "your pick."}`}
          <br /><span className="muted">I suggested {s.title.toLowerCase()} because {s.why.charAt(0).toLowerCase() + s.why.slice(1)}</span>
        </p>
      ) : (
        <>
          <ul className="brief-bullets">{s.bullets.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="small brief-why"><b>Why:</b> {s.why}</p>
        </>
      )}
      <div className="row-wrap" style={{ gap: 6 }} role="group" aria-label={`Choices for ${AREA_LABEL[s.area]}`}>
        {s.choices.map((c) => {
          const on = !pick?.custom && chosen === c.label;
          return (
            <button key={c.id} type="button" className={`opt${on ? " on" : ""}`} aria-pressed={on} disabled={disabled} title={c.summary} onClick={() => (setCustom(""), onPick(c.id === s.recommended ? undefined : { label: c.label }))}>
              {on && <Check size={13} aria-hidden />}{c.label}{c.id === s.recommended && <span className="opt-tag">Suggested</span>}
            </button>
          );
        })}
      </div>
      <form className="row" style={{ gap: 6 }} onSubmit={(e) => {
          e.preventDefault();
          if (custom.trim()) onPick({ custom: custom.trim() });
        }}>
        <input className="input input-sm" value={custom} disabled={disabled} aria-label={`Your own choice for ${AREA_LABEL[s.area]}`} placeholder="Or type your own" onChange={(e) => setCustom(e.target.value)} />
        <button type="submit" className="btn btn-sm" disabled={disabled || !custom.trim()}>Use this</button>
      </form>
    </article>
  );
}
