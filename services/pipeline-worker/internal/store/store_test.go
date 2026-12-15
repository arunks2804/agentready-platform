package store

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

// Uses platform-api's migration, which owns the schema. Skipped with -short.
func TestStoreLifecycle(t *testing.T) {
	if testing.Short() {
		t.Skip("integration test")
	}
	ctx := context.Background()
	schema, err := os.ReadFile("../../../platform-api/internal/db/migrations/001_init.sql")
	require.NoError(t, err)
	pg, err := postgres.Run(ctx, "postgres:17-alpine", postgres.BasicWaitStrategies())
	require.NoError(t, err)
	t.Cleanup(func() { _ = pg.Terminate(context.Background()) })
	dsn, _ := pg.ConnectionString(ctx, "sslmode=disable")
	pool, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	_, err = pool.Exec(ctx, string(schema))
	require.NoError(t, err)

	run := uuid.NewString()
	_, err = pool.Exec(ctx, `INSERT INTO runs (id, title, prd, status, created_by) VALUES ($1,'t','p','running','priya')`, run)
	require.NoError(t, err)
	s := &Store{DB: pool}

	require.NoError(t, s.StageStarted(ctx, activities.StageStartedInput{RunID: run, Stage: 1, Name: "PRD review", Agent: "prd-reviewer"}))
	in := activities.StageFinishedInput{RunID: run, Stage: 1, Status: "waiting", Model: "m", Version: "v", Output: json.RawMessage(`{"a":1}`), CostUSD: 0.5}
	require.NoError(t, s.StageFinished(ctx, in))
	require.NoError(t, s.StageFinished(ctx, in), "a retried activity must not double the cost")
	var cost float64
	require.NoError(t, pool.QueryRow(ctx, `SELECT cost_usd FROM runs WHERE id=$1`, run).Scan(&cost))
	require.Equal(t, 0.5, cost)

	aid := uuid.NewString()
	ap := activities.CreateApprovalInput{ApprovalID: aid, RunID: run, Stage: 1, Summary: "s"}
	require.NoError(t, s.CreateApproval(ctx, ap))
	require.NoError(t, s.CreateApproval(ctx, ap), "idempotent")
	var n int
	var status string
	require.NoError(t, pool.QueryRow(ctx, `SELECT count(*) FROM approvals WHERE run_id=$1`, run).Scan(&n))
	require.NoError(t, pool.QueryRow(ctx, `SELECT status FROM runs WHERE id=$1`, run).Scan(&status))
	require.Equal(t, 1, n)
	require.Equal(t, "waiting", status)

	require.NoError(t, s.FinishRun(ctx, activities.FinishRunInput{RunID: run, Stage: 1, RunStatus: "completed", StageStatus: "done"}))
	var stage string
	require.NoError(t, pool.QueryRow(ctx, `SELECT r.status, s.status FROM runs r JOIN stages s ON s.run_id=r.id WHERE r.id=$1`, run).Scan(&status, &stage))
	require.Equal(t, []string{"completed", "done"}, []string{status, stage})
}
