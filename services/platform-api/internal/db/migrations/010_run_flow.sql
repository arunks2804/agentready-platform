-- Which flow a run follows: lean (5 stages people see, 5 approvals) or full (every stage and document).
-- Runs made before this column existed followed the full flow.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS flow text NOT NULL DEFAULT 'full' CHECK (flow IN ('lean','full'));
