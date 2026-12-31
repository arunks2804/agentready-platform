-- The repositories Shipyard created, by GitHub's id (lean-flow security review). A repository's description can be
-- edited by anyone with access to it, so a new product only reuses an existing repository recorded here.
CREATE TABLE IF NOT EXISTS made_repos (
    full_name  text PRIMARY KEY, -- owner/name, lower case
    github_id  bigint NOT NULL DEFAULT 0, -- 0 while the create is in flight
    created_at timestamptz NOT NULL DEFAULT now()
);
