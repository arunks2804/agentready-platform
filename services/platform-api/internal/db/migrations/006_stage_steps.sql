-- A stage that runs as template steps (the MRD: research, then one step per section) saves its progress here, so the
-- run page can show each section being written, checked and redone.
ALTER TABLE stages ADD COLUMN IF NOT EXISTS steps jsonb;
