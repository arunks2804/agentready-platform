// Package store implements activities.Store on PostgreSQL. The schema is owned by platform-api's migrations.
package store

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

type Store struct{ DB *pgxpool.Pool }

func (s *Store) StageStarted(ctx context.Context, in activities.StageStartedInput) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx, `
		INSERT INTO stages (run_id, number, name, status, agent, started_at)
		VALUES ($1, $2, $3, 'running', $4, now())
		ON CONFLICT (run_id, number) DO UPDATE SET status='running', agent=EXCLUDED.agent, started_at=now(), error=NULL`,
		in.RunID, in.Stage, in.Name, in.Agent); err != nil {
		return fmt.Errorf("stage started: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE runs SET status='running', current_stage=$2, updated_at=now() WHERE id=$1`,
		in.RunID, in.Stage); err != nil {
		return fmt.Errorf("run running: %w", err)
	}
	return tx.Commit(ctx)
}

func (s *Store) StageFinished(ctx context.Context, in activities.StageFinishedInput) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	out := in.Output
	if len(out) == 0 {
		out = []byte("null")
	}
	if _, err := tx.Exec(ctx, `
		UPDATE stages SET status=$3, model=$4, version=$5, output=$6::jsonb, cost_usd=$7,
		       finished_at = CASE WHEN $3 = 'waiting' THEN NULL ELSE now() END
		WHERE run_id=$1 AND number=$2`,
		in.RunID, in.Stage, in.Status, in.Model, in.Version, string(out), in.CostUSD); err != nil {
		return fmt.Errorf("stage finished: %w", err)
	}
	// Run cost is the sum of its stages, so retries don't double count.
	if _, err := tx.Exec(ctx, `UPDATE runs SET cost_usd=(SELECT COALESCE(SUM(cost_usd),0) FROM stages WHERE run_id=$1), updated_at=now() WHERE id=$1`,
		in.RunID); err != nil {
		return fmt.Errorf("run cost: %w", err)
	}
	return tx.Commit(ctx)
}

func (s *Store) CreateApproval(ctx context.Context, in activities.CreateApprovalInput) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx, `
		INSERT INTO approvals (id, run_id, stage, status, summary, created_at)
		VALUES ($1, $2, $3, 'waiting', $4, now()) ON CONFLICT (id) DO NOTHING`,
		in.ApprovalID, in.RunID, in.Stage, in.Summary); err != nil {
		return fmt.Errorf("create approval: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE runs SET status='waiting', updated_at=now() WHERE id=$1`, in.RunID); err != nil {
		return fmt.Errorf("run waiting: %w", err)
	}
	return tx.Commit(ctx)
}

func (s *Store) FinishRun(ctx context.Context, in activities.FinishRunInput) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx, `UPDATE stages SET status=$3, error=NULLIF($4,''), finished_at=now() WHERE run_id=$1 AND number=$2`,
		in.RunID, in.Stage, in.StageStatus, in.Error); err != nil {
		return fmt.Errorf("finish stage: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE runs SET status=$2, updated_at=now() WHERE id=$1`, in.RunID, in.RunStatus); err != nil {
		return fmt.Errorf("finish run: %w", err)
	}
	return tx.Commit(ctx)
}
