import type { PRDReview } from "../api/client";

const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function PRDReviewView({ review }: { review: PRDReview }) {
  const blocking = review.questions.filter((q) => q.blocking).length;
  return (
    <div className="review">
      <p>{review.summary}</p>
      <p>
        <span className={`tag ${review.ready_for_design ? "tag-green" : "tag-amber"}`}>
          {review.ready_for_design ? "Ready for design" : "Not ready for design"}
        </span>{" "}
        {n(review.questions.length, "question")} ({blocking} blocking) · {n(review.suggested_edits.length, "suggested edit")}
      </p>
      {review.missing_sections.length > 0 && (
        <p>
          <b>Missing sections:</b> {review.missing_sections.join(", ")}
        </p>
      )}
      {review.questions.length > 0 && (
        <>
          <h3>Questions</h3>
          <ol className="questions">
            {review.questions.map((q, i) => (
              <li key={i} className={q.blocking ? "q blocking" : "q"}>
                {q.blocking && <b>Blocking. </b>}
                <span className="muted small">{q.section} · </span>
                {q.question}
                {q.why && <div className="muted small">{q.why}</div>}
              </li>
            ))}
          </ol>
        </>
      )}
      {review.suggested_edits.length > 0 && (
        <>
          <h3>Suggested edits</h3>
          <ul className="edits">
            {review.suggested_edits.map((e, i) => (
              <li key={i}>
                <b>{e.section}</b>
                {e.current ? <div className="was">Now: “{e.current}”</div> : <div className="was">Now: missing</div>}
                <div className="suggested">Suggested: “{e.suggested}”</div>
                {e.reason && <div className="muted small">{e.reason}</div>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
