-- Company standards: the company context, design systems, tech profiles and products, each a JSON document.
-- The API owns their shape (contracts/openapi/platform-api.yaml); versions live inside each document.
CREATE TABLE IF NOT EXISTS standard_docs (
    kind       text        NOT NULL CHECK (kind IN ('company','design_system','tech_profile','product')),
    id         text        NOT NULL,
    doc        jsonb       NOT NULL,
    seq        bigserial,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (kind, id)
);
