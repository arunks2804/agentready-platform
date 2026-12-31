-- What a run is and what it serves: its kind (a new product, an initiative or a feature), the company goal it serves,
-- the markets it targets, and where it came from (for example a chat in another run). Stages read it; the run page
-- shows it. NULL for runs started before this existed: they read as features.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS scope jsonb;
