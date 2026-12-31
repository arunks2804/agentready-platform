-- The chat: one conversation per page (a run stage, a product, a design system, a person's New Run), as a document.
ALTER TABLE standard_docs DROP CONSTRAINT IF EXISTS standard_docs_kind_check;
ALTER TABLE standard_docs ADD CONSTRAINT standard_docs_kind_check
    CHECK (kind IN ('company','design_system','tech_profile','product','talk','chat'));
