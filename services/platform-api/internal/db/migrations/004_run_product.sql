-- A run belongs to a product. `product` is a snapshot taken when the run starts: the product and its combined design
-- system (main design system, add-ons, approved adjustments), so every stage designs with the look that was pinned then.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS product_id text NOT NULL DEFAULT '';
ALTER TABLE runs ADD COLUMN IF NOT EXISTS product jsonb;
