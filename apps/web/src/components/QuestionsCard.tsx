// The agent's questions, as a message pinned at the top of the run's chat: an answer box for each, then one send.
import { ArrowUp, CircleHelp, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { plural } from "../format";

export interface AgentQuestion {
  id: string;
  question: string;
  why?: string;
  blocking: boolean;
  tag?: string; // section or check
  canAcceptRisk?: boolean;
}

export function QuestionsCard({
  title,
  questions,
  busy,
  onSend,
}: {
  title: string;
  questions: AgentQuestion[];
  busy?: boolean;
  onSend: (answers: { id: string; answer: string }[], risks: { id: string; reason: string }[]) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [risk, setRisk] = useState<Record<string, string | undefined>>({});
  const [confirmPartial, setConfirmPartial] = useState(false); // "2 unanswered. Send anyway?"
  const done = (id: string) => !!(answers[id]?.trim() || risk[id]?.trim());
  const filled = questions.filter((x) => done(x.id));
  const blockingLeft = questions.filter((x) => x.blocking && !done(x.id)).length;

  const send = () => {
    onSend(
      Object.entries(answers).filter(([id, v]) => v.trim() && !risk[id]).map(([id, answer]) => ({ id, answer: answer.trim() })),
      Object.entries(risk).filter(([, v]) => v?.trim()).map(([id, reason]) => ({ id, reason: reason!.trim() })),
    );
    setAnswers({});
    setRisk({});
    setConfirmPartial(false);
  };
  // Sending starts the agent again, so say when some questions are still unanswered before it goes.
  const trySend = () => {
    if (filled.length < questions.length && !confirmPartial) return setConfirmPartial(true);
    send();
  };
  const focusFirstUnanswered = () => {
    const q = questions.find((x) => !done(x.id));
    setConfirmPartial(false);
    if (q) document.getElementById(`answer-${q.id}`)?.focus();
  };

  return (
    <section className="q-card" id="agent-questions" aria-label="The agent's questions">
      <div className="q-card-head">
        <CircleHelp size={16} aria-hidden />
        <b className="grow">{title}</b>
        {questions.some((x) => x.blocking) && <span className="pill t-rose">{questions.filter((x) => x.blocking).length} blocking</span>}
      </div>
      <p className="tiny muted" style={{ margin: "2px 0 10px" }}>
        Answer here. Sending starts the agent again with your answers.
      </p>
      <ol className="q-list">
        {questions.map((q) => (
          <li key={q.id} className={`q-item${q.blocking ? " blocking" : ""}`}>
            <div className="q-text">
              {q.blocking ? <span className="pill t-rose">Blocking</span> : <span className="pill t-stone">Optional</span>} {q.question}
            </div>
            {(q.why || q.tag) && (
              <div className="tiny muted">
                {q.tag && <b style={{ fontWeight: 600 }}>{q.tag}</b>}
                {q.tag && q.why ? " · " : ""}
                {q.why}
              </div>
            )}
            {risk[q.id] !== undefined ? (
              <input id={`answer-${q.id}`} className="input q-answer" aria-label={`Why it's fine to go on without: ${q.question}`} placeholder="Why it's fine to go on without it" value={risk[q.id]} onChange={(e) => setRisk({ ...risk, [q.id]: e.target.value })} autoFocus />
            ) : (
              <textarea
                id={`answer-${q.id}`}
                className="input q-answer"
                rows={2}
                aria-label={`Answer: ${q.question}`}
                placeholder="Your answer"
                value={answers[q.id] ?? ""}
                onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
              />
            )}
            {q.canAcceptRisk && (
              <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 4 }} onClick={() => setRisk({ ...risk, [q.id]: risk[q.id] === undefined ? "" : undefined })}>
                <ShieldCheck size={14} aria-hidden /> {risk[q.id] === undefined ? "Accept the risk instead" : "Answer instead"}
              </button>
            )}
          </li>
        ))}
      </ol>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="tiny muted grow">
          {filled.length} of {questions.length} answered{blockingLeft ? ` · ${blockingLeft} blocking left` : ""}
        </span>
        <button type="button" className="btn btn-sm btn-primary" disabled={!filled.length || busy} onClick={trySend}>
          <ArrowUp size={14} aria-hidden /> Send {filled.length || ""} {filled.length === 1 ? "answer" : "answers"}
        </button>
      </div>
      {confirmPartial && (
        <div className="notice t-honey" role="alert" style={{ marginTop: 8 }}>
          <span className="grow small">
            <b>{plural(questions.length - filled.length, "question")} still unanswered.</b> Sending starts the agent again now; it may ask {questions.length - filled.length === 1 ? "it" : "them"} again afterwards.
          </span>
          <button type="button" className="btn btn-sm" onClick={focusFirstUnanswered}>
            Answer {questions.length - filled.length === 1 ? "it" : "them"}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={send} disabled={busy}>
            Send anyway
          </button>
        </div>
      )}
    </section>
  );
}
