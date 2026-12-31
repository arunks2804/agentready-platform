// Package store implements activities.Store on PostgreSQL. The schema is owned by platform-api's migrations.
package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

type Store struct{ DB *pgxpool.Pool }

func (s *Store) tx(ctx context.Context, fn func(pgx.Tx) error) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) SetStageStatus(ctx context.Context, in activities.SetStageStatusInput) error {
	return s.tx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO stages (run_id, story_id, number, name, status, agent, error, started_at)
			VALUES ($1, $2, $3, $4, $5, NULLIF($6,''), NULLIF($7,''), CASE WHEN $5 IN ('checking','running') THEN now() END)
			ON CONFLICT (run_id, story_id, number) DO UPDATE SET
			  status=EXCLUDED.status,
			  agent=COALESCE(EXCLUDED.agent, stages.agent),
			  error=EXCLUDED.error,
			  started_at=CASE WHEN EXCLUDED.status='checking' THEN now() ELSE stages.started_at END,
			  finished_at=CASE WHEN EXCLUDED.status IN ('done','rejected','failed','skipped') THEN now() ELSE NULL END`,
			in.RunID, in.StoryID, in.Stage, in.Name, in.Status, in.Agent, in.Error); err != nil {
			return fmt.Errorf("stage status: %w", err)
		}
		if in.RunStatus != "" {
			if _, err := tx.Exec(ctx, `UPDATE runs SET status=$2, current_stage=$3, updated_at=now() WHERE id=$1`,
				in.RunID, in.RunStatus, in.Stage); err != nil {
				return fmt.Errorf("run status: %w", err)
			}
		}
		return nil
	})
}

func (s *Store) SetStageSteps(ctx context.Context, in activities.SetStageStepsInput) error {
	_, err := s.DB.Exec(ctx, `UPDATE stages SET steps=$3 WHERE run_id=$1 AND story_id='' AND number=$2`, in.RunID, in.Stage, in.Steps)
	if err != nil {
		return fmt.Errorf("stage steps: %w", err)
	}
	return nil
}

func (s *Store) LoadInputs(ctx context.Context, in activities.LoadInputsInput) (activities.Inputs, error) {
	out := activities.Inputs{Stages: map[int]json.RawMessage{}}
	var product, scope []byte
	err := s.DB.QueryRow(ctx, `SELECT title, start_from, brief, prd, product, scope FROM runs WHERE id=$1`, in.RunID).
		Scan(&out.Title, &out.StartFrom, &out.Brief, &out.PRD, &product, &scope)
	if err != nil {
		return out, fmt.Errorf("load run: %w", err)
	}
	out.Product = StripUploads(product)
	if len(scope) > 0 {
		out.Scope = scope
	}
	if len(in.Deps) == 0 {
		return out, nil
	}
	// Run-level stages have story_id ''; a story stage may depend on both.
	rows, err := s.DB.Query(ctx, `
		SELECT v.stage, v.output FROM stages st
		JOIN stage_versions v ON v.run_id=st.run_id AND v.story_id=st.story_id AND v.stage=st.number AND v.version=st.approved_version
		WHERE st.run_id=$1 AND st.number = ANY($2) AND st.story_id IN ('', $3) AND st.approved_version > 0`,
		in.RunID, in.Deps, in.StoryID)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var n int
		var b []byte
		if err := rows.Scan(&n, &b); err != nil {
			return out, err
		}
		out.Stages[n] = b
	}
	return out, rows.Err()
}

func (s *Store) LoadVersion(ctx context.Context, in activities.LoadVersionInput) (json.RawMessage, error) {
	var b []byte
	err := s.DB.QueryRow(ctx, `SELECT output FROM stage_versions WHERE run_id=$1 AND story_id=$2 AND stage=$3 AND version=$4`,
		in.RunID, in.StoryID, in.Stage, in.Version).Scan(&b)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return b, err
}

func (s *Store) SaveReadiness(ctx context.Context, in activities.ReadinessReport) error {
	_, err := s.DB.Exec(ctx, `
		INSERT INTO readiness_reports (id, run_id, story_id, stage, agent, ready, items, cost_usd)
		VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) ON CONFLICT (id) DO NOTHING`,
		in.ID, in.RunID, in.StoryID, in.Stage, in.Agent, in.Ready, string(in.Items), in.CostUSD)
	return err
}

// SaveVersion is idempotent on (run, story, stage, version), so a retried activity keeps one row.
func (s *Store) SaveVersion(ctx context.Context, in activities.SaveVersionInput) error {
	inputs := map[string]int{}
	for k, v := range in.InputVersions {
		inputs[strconv.Itoa(k)] = v
	}
	iv, _ := json.Marshal(inputs)
	return s.tx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO stage_versions (run_id, story_id, stage, version, source, output, summary, agent, model, model_version,
			                            spec_hash, cost_usd, latency_ms, input_versions, reason, created_by)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,NULLIF($7,''),NULLIF($8,''),NULLIF($9,''),NULLIF($10,''),NULLIF($11,''),$12,$13,$14::jsonb,NULLIF($15,''),$16)
			ON CONFLICT (run_id, story_id, stage, version) DO NOTHING`,
			in.RunID, in.StoryID, in.Stage, in.Version, in.Source, string(in.Output), in.Summary, in.Agent, in.Model,
			in.ModelVersion, in.SpecHash, in.CostUSD, in.LatencyMS, string(iv), in.Reason, in.CreatedBy); err != nil {
			return fmt.Errorf("save version: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			UPDATE stages SET current_version=$4, output=$5::jsonb, summary=NULLIF($6,''),
			       model=COALESCE(NULLIF($7,''), model), version=COALESCE(NULLIF($8,''), version)
			WHERE run_id=$1 AND story_id=$2 AND number=$3`,
			in.RunID, in.StoryID, in.Stage, in.Version, string(in.Output), in.Summary, in.Model, in.ModelVersion); err != nil {
			return fmt.Errorf("stage version: %w", err)
		}
		// Stage cost is the sum of its versions; run cost the sum of all versions. Retries don't double count.
		if _, err := tx.Exec(ctx, `
			UPDATE stages SET cost_usd=(SELECT COALESCE(SUM(cost_usd),0) FROM stage_versions WHERE run_id=$1 AND story_id=$2 AND stage=$3)
			WHERE run_id=$1 AND story_id=$2 AND number=$3`, in.RunID, in.StoryID, in.Stage); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE runs SET cost_usd=
			(SELECT COALESCE(SUM(cost_usd),0) FROM stage_versions WHERE run_id=$1) +
			(SELECT COALESCE(SUM(cost_usd),0) FROM readiness_reports WHERE run_id=$1), updated_at=now() WHERE id=$1`, in.RunID)
		return err
	})
}

func (s *Store) ApproveVersion(ctx context.Context, in activities.ApproveVersionInput) error {
	return s.tx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE stages SET approved_version=$4, status='done', finished_at=now()
			WHERE run_id=$1 AND story_id=$2 AND number=$3`, in.RunID, in.StoryID, in.Stage, in.Version); err != nil {
			return err
		}
		if in.ApprovalID != "" {
			// The approval row itself was decided by platform-api; make sure it is closed.
			if _, err := tx.Exec(ctx, `UPDATE approvals SET status='approved', decided_by=COALESCE(decided_by,$2), decided_at=COALESCE(decided_at, now())
				WHERE id=$1 AND status='waiting'`, in.ApprovalID, in.User); err != nil {
				return err
			}
			return nil
		}
		detail, _ := json.Marshal(map[string]any{"run_id": in.RunID, "story_id": in.StoryID, "stage": in.Stage, "version": in.Version})
		_, err := tx.Exec(ctx, `INSERT INTO audit_log (actor, action, target, detail) VALUES ($1,'stage.autoapprove',$2,$3)`,
			in.User, in.RunID, detail)
		return err
	})
}

func (s *Store) CreateApproval(ctx context.Context, in activities.CreateApprovalInput) error {
	return s.tx(ctx, func(tx pgx.Tx) error {
		summary := in.Summary
		if summary == "" {
			_ = tx.QueryRow(ctx, `SELECT COALESCE(summary,'') FROM stage_versions WHERE run_id=$1 AND story_id=$2 AND stage=$3 AND version=$4`,
				in.RunID, in.StoryID, in.Stage, in.Version).Scan(&summary)
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO approvals (id, run_id, story_id, stage, kind, role, version, status, summary, created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,'waiting',NULLIF($8,''),now()) ON CONFLICT (id) DO NOTHING`,
			in.ApprovalID, in.RunID, in.StoryID, in.Stage, in.Kind, in.Role, in.Version, summary)
		return err
	})
}

func (s *Store) CloseApproval(ctx context.Context, in activities.CloseApprovalInput) error {
	_, err := s.DB.Exec(ctx, `UPDATE approvals SET status=$2, decided_at=COALESCE(decided_at, now()) WHERE id=$1 AND status='waiting'`,
		in.ApprovalID, in.Status)
	return err
}

func (s *Store) SetApprovalVersion(ctx context.Context, in activities.SetApprovalVersionInput) error {
	_, err := s.DB.Exec(ctx, `UPDATE approvals SET version=$2 WHERE id=$1`, in.ApprovalID, in.Version)
	return err
}

func (s *Store) SetRunControl(ctx context.Context, in activities.SetRunControlInput) error {
	pa := in.PauseAfter
	if pa == nil {
		pa = []int{}
	}
	_, err := s.DB.Exec(ctx, `UPDATE runs SET mode=$2, pause_after=$3, paused=$4, updated_at=now() WHERE id=$1`,
		in.RunID, in.Mode, pa, in.Paused)
	return err
}

func (s *Store) FinishRun(ctx context.Context, in activities.FinishRunInput) error {
	return s.tx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE runs SET status=$2, updated_at=now() WHERE id=$1`, in.RunID, in.RunStatus); err != nil {
			return err
		}
		// Anything still open for this run is no longer actionable.
		_, err := tx.Exec(ctx, `UPDATE approvals SET status='superseded', decided_at=now() WHERE run_id=$1 AND status='waiting'`, in.RunID)
		return err
	})
}

// StripUploads drops uploaded map files from a product snapshot, keeping the rest of each map source.
func StripUploads(product []byte) json.RawMessage {
	if len(product) == 0 {
		return nil
	}
	var snap map[string]any
	if json.Unmarshal(product, &snap) != nil {
		return nil
	}
	if look, ok := snap["look"].(map[string]any); ok {
		if maps, ok := look["maps"].([]any); ok {
			for _, m := range maps {
				if mm, ok := m.(map[string]any); ok {
					if up, ok := mm["upload"].(map[string]any); ok {
						delete(up, "data")
					}
				}
			}
		}
	}
	b, _ := json.Marshal(snap)
	return b
}

// SaveBox keeps a story's sandbox files (gzipped tar) and what the workflow knows about its box.
func (s *Store) SaveBox(ctx context.Context, runID, storyID string, info, tgz []byte) error {
	_, err := s.DB.Exec(ctx, `
		INSERT INTO story_boxes (run_id, story_id, info, files) VALUES ($1, $2, $3, $4)
		ON CONFLICT (run_id, story_id) DO UPDATE SET info=EXCLUDED.info, files=EXCLUDED.files, updated_at=now()`,
		runID, storyID, info, tgz)
	return err
}

// WillCreate, Forget, Created and IsOurs keep made_repos: the repositories Shipyard created, by GitHub's id.
func (s *Store) WillCreate(ctx context.Context, fullName string) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO made_repos (full_name, github_id) VALUES ($1, 0) ON CONFLICT (full_name) DO NOTHING`, fullName)
	return err
}

func (s *Store) Forget(ctx context.Context, fullName string) error {
	_, err := s.DB.Exec(ctx, `DELETE FROM made_repos WHERE full_name=$1 AND github_id=0`, fullName)
	return err
}

func (s *Store) Created(ctx context.Context, fullName string, id int64) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO made_repos (full_name, github_id) VALUES ($1, $2)
		ON CONFLICT (full_name) DO UPDATE SET github_id=EXCLUDED.github_id`, fullName, id)
	return err
}

// IsOurs: the recorded id matches, or Shipyard was creating it (id 0: the create answered but wasn't recorded).
func (s *Store) IsOurs(ctx context.Context, fullName string, id int64) (bool, error) {
	tag, err := s.DB.Exec(ctx, `UPDATE made_repos SET github_id=$2 WHERE full_name=$1 AND github_id IN (0, $2)`, fullName, id)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (s *Store) LoadBox(ctx context.Context, runID, storyID string) (info, tgz []byte, found bool, err error) {
	err = s.DB.QueryRow(ctx, `SELECT info, files FROM story_boxes WHERE run_id=$1 AND story_id=$2`, runID, storyID).Scan(&info, &tgz)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, false, nil
	}
	return info, tgz, err == nil, err
}
