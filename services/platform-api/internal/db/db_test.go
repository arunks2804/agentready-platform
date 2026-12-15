package db

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
)

// Integration test against real PostgreSQL. Skipped with -short.
func TestStore(t *testing.T) {
	if testing.Short() {
		t.Skip("integration test")
	}
	ctx := context.Background()
	pg, err := postgres.Run(ctx, "postgres:17-alpine", postgres.WithDatabase("platform"), postgres.BasicWaitStrategies())
	require.NoError(t, err)
	t.Cleanup(func() { _ = pg.Terminate(context.Background()) })
	dsn, err := pg.ConnectionString(ctx, "sslmode=disable")
	require.NoError(t, err)
	pool, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	require.NoError(t, Migrate(ctx, pool))
	require.NoError(t, Migrate(ctx, pool), "migrations are idempotent")

	s := &Store{Pool: pool}
	id := uuid.NewString()
	r, err := s.CreateRun(ctx, id, "Payouts", "# PRD", "priya")
	require.NoError(t, err)
	require.Equal(t, "running", r.Status)

	d, err := s.GetRun(ctx, id)
	require.NoError(t, err)
	require.Len(t, d.Stages, 13)
	require.Equal(t, "pending", d.Stages[0].Status)
	_, err = s.GetRun(ctx, uuid.NewString())
	require.ErrorIs(t, err, ErrNotFound)

	// What pipeline-worker does when stage 1 finishes.
	aid := uuid.NewString()
	_, err = pool.Exec(ctx, `INSERT INTO stages (run_id, number, name, status, output, cost_usd) VALUES ($1,1,'PRD review','waiting','{"summary":"s"}',0.004)`, id)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO approvals (id, run_id, stage, status, summary) VALUES ($1,$2,1,'waiting','2 questions')`, aid, id)
	require.NoError(t, err)

	d, err = s.GetRun(ctx, id)
	require.NoError(t, err)
	require.JSONEq(t, `{"summary":"s"}`, string(d.Stages[0].Output))

	inbox, err := s.Inbox(ctx)
	require.NoError(t, err)
	require.Len(t, inbox, 1)
	require.Equal(t, "Payouts", inbox[0].RunTitle)

	a, err := s.Decide(ctx, aid, "approved", "priya", "")
	require.NoError(t, err)
	require.Equal(t, "approved", a.Status)
	_, err = s.Decide(ctx, aid, "rejected", "sam", "late")
	require.ErrorIs(t, err, ErrConflict, "a checkpoint is decided once")
	_, err = s.Decide(ctx, uuid.NewString(), "approved", "priya", "")
	require.ErrorIs(t, err, ErrNotFound)

	var audits int
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM audit_log WHERE target=$1`, aid).Scan(&audits))
	require.Equal(t, 1, audits)

	require.NoError(t, s.Undecide(ctx, aid))
	inbox, err = s.Inbox(ctx)
	require.NoError(t, err)
	require.Len(t, inbox, 1)
}
