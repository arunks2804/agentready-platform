package store

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

// Uses platform-api's migrations, which own the schema. Skipped with -short.
func TestStoreLifecycle(t *testing.T) {
	if testing.Short() {
		t.Skip("integration test")
	}
	ctx := context.Background()
	pg, err := postgres.Run(ctx, "postgres:17-alpine", postgres.BasicWaitStrategies())
	require.NoError(t, err)
	t.Cleanup(func() { _ = pg.Terminate(context.Background()) })
	dsn, _ := pg.ConnectionString(ctx, "sslmode=disable")
	pool, err := pgxpool.New(ctx, dsn)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	files, _ := filepath.Glob("../../../platform-api/internal/db/migrations/*.sql")
	sort.Strings(files)
	require.NotEmpty(t, files)
	for _, f := range files {
		sql, err := os.ReadFile(f)
		require.NoError(t, err)
		_, err = pool.Exec(ctx, string(sql))
		require.NoError(t, err, f)
	}

	run := uuid.NewString()
	_, err = pool.Exec(ctx, `INSERT INTO runs (id, title, prd, status, created_by, start_from, brief) VALUES ($1,'t','# PRD','running','priya','idea','receipts')`, run)
	require.NoError(t, err)
	s := &Store{DB: pool}

	require.NoError(t, s.SetStageStatus(ctx, activities.SetStageStatusInput{RunID: run, Stage: 0, Name: "MRD", Agent: "research-agent", Status: "running", RunStatus: "running"}))
	v1 := activities.SaveVersionInput{RunID: run, Stage: 0, Version: 1, Source: "agent", Output: json.RawMessage(`{"mrd":1}`),
		Summary: "MRD with 5 sources", Agent: "research-agent", Model: "m", CostUSD: 0.5, CreatedBy: "research-agent"}
	require.NoError(t, s.SaveVersion(ctx, v1))
	require.NoError(t, s.SaveVersion(ctx, v1), "a retried activity keeps one version")
	var cost float64
	require.NoError(t, pool.QueryRow(ctx, `SELECT cost_usd FROM runs WHERE id=$1`, run).Scan(&cost))
	require.Equal(t, 0.5, cost)

	aid := uuid.NewString()
	ca := activities.CreateApprovalInput{ApprovalID: aid, RunID: run, Stage: 0, Kind: "approval", Role: "pm", Version: 1}
	require.NoError(t, s.CreateApproval(ctx, ca))
	require.NoError(t, s.CreateApproval(ctx, ca), "idempotent")
	var summary, role string
	require.NoError(t, pool.QueryRow(ctx, `SELECT summary, role FROM approvals WHERE id=$1`, aid).Scan(&summary, &role))
	require.Equal(t, "MRD with 5 sources", summary, "an approval takes its summary from the version")
	require.Equal(t, "pm", role)

	// Not approved yet: stage 1 sees no MRD.
	in, err := s.LoadInputs(ctx, activities.LoadInputsInput{RunID: run, Stage: 1, Deps: []int{0}})
	require.NoError(t, err)
	require.Equal(t, "receipts", in.Brief)
	require.Empty(t, in.Stages)

	require.NoError(t, s.ApproveVersion(ctx, activities.ApproveVersionInput{RunID: run, Stage: 0, Version: 1, ApprovalID: aid, User: "priya"}))
	in, err = s.LoadInputs(ctx, activities.LoadInputsInput{RunID: run, Stage: 1, Deps: []int{0}})
	require.NoError(t, err)
	require.JSONEq(t, `{"mrd":1}`, string(in.Stages[0]))
	var status string
	require.NoError(t, pool.QueryRow(ctx, `SELECT status FROM approvals WHERE id=$1`, aid).Scan(&status))
	require.Equal(t, "approved", status)

	out, err := s.LoadVersion(ctx, activities.LoadVersionInput{RunID: run, Stage: 0, Version: 1})
	require.NoError(t, err)
	require.JSONEq(t, `{"mrd":1}`, string(out))

	rep := activities.ReadinessReport{ID: uuid.NewString(), RunID: run, Stage: 1, Agent: "prd-reviewer", Ready: false, Items: json.RawMessage(`[{"id":"x"}]`)}
	require.NoError(t, s.SaveReadiness(ctx, rep))
	require.NoError(t, s.SaveReadiness(ctx, rep))

	ni := uuid.NewString()
	require.NoError(t, s.CreateApproval(ctx, activities.CreateApprovalInput{ApprovalID: ni, RunID: run, Stage: 1, Kind: "needs_input", Role: "pm", Summary: "Needs input: goals"}))
	require.NoError(t, s.CloseApproval(ctx, activities.CloseApprovalInput{ApprovalID: ni, Status: "resolved"}))
	require.NoError(t, pool.QueryRow(ctx, `SELECT status FROM approvals WHERE id=$1`, ni).Scan(&status))
	require.Equal(t, "resolved", status)

	require.NoError(t, s.SetRunControl(ctx, activities.SetRunControlInput{RunID: run, Mode: "custom", PauseAfter: []int{1, 3}, Paused: true}))
	var mode string
	var paused bool
	require.NoError(t, pool.QueryRow(ctx, `SELECT mode, paused FROM runs WHERE id=$1`, run).Scan(&mode, &paused))
	require.Equal(t, "custom", mode)
	require.True(t, paused)

	open := uuid.NewString()
	require.NoError(t, s.CreateApproval(ctx, activities.CreateApprovalInput{ApprovalID: open, RunID: run, Stage: 1, Kind: "approval", Role: "pm", Summary: "x"}))
	require.NoError(t, s.FinishRun(ctx, activities.FinishRunInput{RunID: run, RunStatus: "completed"}))
	require.NoError(t, pool.QueryRow(ctx, `SELECT status FROM approvals WHERE id=$1`, open).Scan(&status))
	require.Equal(t, "superseded", status, "open inbox items close when the run ends")

	_, _, found, err := s.LoadBox(ctx, run, "S-1")
	require.NoError(t, err)
	require.False(t, found)
	require.NoError(t, s.SaveBox(ctx, run, "S-1", []byte(`{"repo":"a"}`), []byte{1, 2}))
	require.NoError(t, s.SaveBox(ctx, run, "S-1", []byte(`{"repo":"b"}`), []byte{3}), "saving again replaces")
	info, saved, found, err := s.LoadBox(ctx, run, "S-1")
	require.NoError(t, err)
	require.True(t, found)
	require.JSONEq(t, `{"repo":"b"}`, string(info))
	require.Equal(t, []byte{3}, saved)
}

func TestStripUploadsKeepsTheRest(t *testing.T) {
	in := []byte(`{"name":"Ops","look":{"maps":[{"id":"site","upload":{"type":"image","data":"data:image/png;base64,AAAA","bounds":[1,2,3,4]}},{"id":"world","kind":"builtin"}]}}`)
	out := string(StripUploads(in))
	require.NotContains(t, out, "base64")
	require.Contains(t, out, `"bounds":[1,2,3,4]`)
	require.Contains(t, out, `"world"`)
	require.Nil(t, StripUploads(nil))
}
