-- Each story's sandbox files between stages: the box can end (its time runs out, or a stage waits for a person),
-- so after every stage that changes code its files are saved here and a new box starts from them.
CREATE TABLE IF NOT EXISTS story_boxes (
    run_id     uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    story_id   text NOT NULL,
    info       jsonb NOT NULL,
    files      bytea NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, story_id),
    CHECK (octet_length(files) <= 50 * 1024 * 1024)
);
