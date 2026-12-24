-- Stage engine: run modes, stage 0 (MRD), per-story stages, versions, readiness reports and stage events.

-- Runs: how the run starts, its mode, and the wider set of statuses.
ALTER TABLE runs ALTER COLUMN prd SET DEFAULT '';
ALTER TABLE runs ADD COLUMN IF NOT EXISTS start_from  text NOT NULL DEFAULT 'prd' CHECK (start_from IN ('idea','prd'));
ALTER TABLE runs ADD COLUMN IF NOT EXISTS brief       text NOT NULL DEFAULT '';
ALTER TABLE runs ADD COLUMN IF NOT EXISTS mode        text NOT NULL DEFAULT 'review' CHECK (mode IN ('review','autopilot','custom'));
ALTER TABLE runs ADD COLUMN IF NOT EXISTS pause_after int[] NOT NULL DEFAULT '{}';
ALTER TABLE runs ADD COLUMN IF NOT EXISTS paused      boolean NOT NULL DEFAULT false;
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_status_check;
ALTER TABLE runs ADD CONSTRAINT runs_status_check
    CHECK (status IN ('running','waiting','needs_input','completed','rejected','failed'));
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_current_stage_check;
ALTER TABLE runs ADD CONSTRAINT runs_current_stage_check CHECK (current_stage BETWEEN 0 AND 13);

-- Stages: one row per stage (and per story for stages 5 to 13) with its current state.
ALTER TABLE stages ADD COLUMN IF NOT EXISTS story_id         text NOT NULL DEFAULT '';
ALTER TABLE stages ADD COLUMN IF NOT EXISTS current_version  int  NOT NULL DEFAULT 0;
ALTER TABLE stages ADD COLUMN IF NOT EXISTS approved_version int  NOT NULL DEFAULT 0;
ALTER TABLE stages ADD COLUMN IF NOT EXISTS summary          text;
ALTER TABLE stages DROP CONSTRAINT IF EXISTS stages_pkey;
ALTER TABLE stages ADD PRIMARY KEY (run_id, story_id, number);
ALTER TABLE stages DROP CONSTRAINT IF EXISTS stages_number_check;
ALTER TABLE stages ADD CONSTRAINT stages_number_check CHECK (number BETWEEN 0 AND 13);
ALTER TABLE stages DROP CONSTRAINT IF EXISTS stages_status_check;
ALTER TABLE stages ADD CONSTRAINT stages_status_check CHECK (status IN
    ('pending','checking','needs_input','running','waiting','done','stale','rejected','failed','skipped'));

-- Every output a stage has produced, by an agent or edited by a person.
CREATE TABLE IF NOT EXISTS stage_versions (
    run_id         uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    story_id       text NOT NULL DEFAULT '',
    stage          int  NOT NULL,
    version        int  NOT NULL,
    source         text NOT NULL CHECK (source IN ('agent','human')),
    output         jsonb NOT NULL,
    summary        text,
    agent          text,
    model          text,
    model_version  text,
    spec_hash      text,
    cost_usd       double precision NOT NULL DEFAULT 0,
    latency_ms     int NOT NULL DEFAULT 0,
    input_versions jsonb NOT NULL DEFAULT '{}',
    reason         text,
    created_by     text NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, story_id, stage, version)
);

-- The readiness check that ran before an agent: ready or blocked, with an item per requirement.
CREATE TABLE IF NOT EXISTS readiness_reports (
    id         uuid PRIMARY KEY,
    run_id     uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    story_id   text NOT NULL DEFAULT '',
    stage      int  NOT NULL,
    agent      text NOT NULL,
    ready      boolean NOT NULL,
    items      jsonb NOT NULL,
    cost_usd   double precision NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS readiness_reports_stage ON readiness_reports (run_id, story_id, stage, created_at DESC);

-- Discussion and decisions on a stage: asks, change requests, answers, edits, approvals.
CREATE TABLE IF NOT EXISTS stage_events (
    id         bigserial PRIMARY KEY,
    run_id     uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    story_id   text NOT NULL DEFAULT '',
    stage      int  NOT NULL,
    kind       text NOT NULL CHECK (kind IN ('ask','change','answer','edit','resolve','retry','approve','reject','pause','resume','mode')),
    text       text,
    payload    jsonb,
    actor      text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stage_events_stage ON stage_events (run_id, story_id, stage, id);

-- Approvals become inbox items of several kinds, routed to a role.
ALTER TABLE approvals ADD COLUMN IF NOT EXISTS kind     text NOT NULL DEFAULT 'approval';
ALTER TABLE approvals ADD COLUMN IF NOT EXISTS story_id text NOT NULL DEFAULT '';
ALTER TABLE approvals ADD COLUMN IF NOT EXISTS version  int  NOT NULL DEFAULT 0;
ALTER TABLE approvals ADD COLUMN IF NOT EXISTS role     text NOT NULL DEFAULT 'pm';
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_kind_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_kind_check CHECK (kind IN ('approval','needs_input','failed','merge','promote'));
ALTER TABLE approvals DROP CONSTRAINT IF EXISTS approvals_status_check;
ALTER TABLE approvals ADD CONSTRAINT approvals_status_check CHECK (status IN ('waiting','approved','rejected','resolved','superseded'));
