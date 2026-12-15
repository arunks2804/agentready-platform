-- Phase 0 schema. platform-api owns migrations; pipeline-worker writes to these tables.
CREATE TABLE IF NOT EXISTS runs (
    id            uuid PRIMARY KEY,
    title         text NOT NULL,
    prd           text NOT NULL,
    status        text NOT NULL CHECK (status IN ('running','waiting','completed','rejected','failed')),
    current_stage int  NOT NULL DEFAULT 1 CHECK (current_stage BETWEEN 1 AND 13),
    created_by    text NOT NULL,
    cost_usd      double precision NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS runs_created_at ON runs (created_at DESC);

CREATE TABLE IF NOT EXISTS stages (
    run_id      uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    number      int  NOT NULL CHECK (number BETWEEN 1 AND 13),
    name        text NOT NULL,
    status      text NOT NULL CHECK (status IN ('pending','running','waiting','done','rejected','failed')),
    agent       text,
    model       text,
    version     text,
    output      jsonb,
    error       text,
    cost_usd    double precision NOT NULL DEFAULT 0,
    started_at  timestamptz,
    finished_at timestamptz,
    PRIMARY KEY (run_id, number)
);

CREATE TABLE IF NOT EXISTS approvals (
    id          uuid PRIMARY KEY,
    run_id      uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    stage       int  NOT NULL,
    status      text NOT NULL CHECK (status IN ('waiting','approved','rejected')),
    summary     text,
    decided_by  text,
    reason      text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    decided_at  timestamptz
);
CREATE INDEX IF NOT EXISTS approvals_waiting ON approvals (created_at) WHERE status = 'waiting';

-- Audit of every human decision (who, what, when).
CREATE TABLE IF NOT EXISTS audit_log (
    id         bigserial PRIMARY KEY,
    actor      text NOT NULL,
    action     text NOT NULL,
    target     text NOT NULL,
    detail     jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
