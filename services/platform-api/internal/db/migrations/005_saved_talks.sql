-- Saved talks: a design lead's unfinished conversation with the Design System agent, kept so closing the browser
-- doesn't lose it. One document per person.
ALTER TABLE standard_docs DROP CONSTRAINT IF EXISTS standard_docs_kind_check;
ALTER TABLE standard_docs ADD CONSTRAINT standard_docs_kind_check
    CHECK (kind IN ('company','design_system','tech_profile','product','talk'));
