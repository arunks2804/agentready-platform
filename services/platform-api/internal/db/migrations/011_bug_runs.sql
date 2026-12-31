-- Runs may start from a brief (straight to the PRD) and from a bug report (docs/plans/lean-flow.md, Bugs); the
-- first check only knew idea and prd. Stage 14 (Verify) exists, so stage numbers and the run's stage go to 14.
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_start_from_check;
ALTER TABLE runs ADD CONSTRAINT runs_start_from_check CHECK (start_from IN ('idea','brief','prd','bug'));
ALTER TABLE runs DROP CONSTRAINT IF EXISTS runs_current_stage_check;
ALTER TABLE runs ADD CONSTRAINT runs_current_stage_check CHECK (current_stage BETWEEN 0 AND 14);
ALTER TABLE stages DROP CONSTRAINT IF EXISTS stages_number_check;
ALTER TABLE stages ADD CONSTRAINT stages_number_check CHECK (number BETWEEN 0 AND 14);
