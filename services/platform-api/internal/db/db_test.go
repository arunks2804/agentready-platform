package db

import (
	"context"
	"encoding/json"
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
	r, err := s.CreateRun(ctx, NewRun{ID: id, Title: "Payouts", StartFrom: "prd", PRD: "# PRD", Mode: "custom", PauseAfter: []int{1, 3}, User: "priya"})
	require.NoError(t, err)
	require.Equal(t, "running", r.Status)
	require.Equal(t, "custom", r.Mode)
	require.Equal(t, []int{1, 3}, r.PauseAfter)
	require.Equal(t, 1, r.CurrentStage)

	d, err := s.GetRun(ctx, id)
	require.NoError(t, err)
	require.Len(t, d.Stages, 15)
	require.Equal(t, "MRD", d.Stages[0].Name)
	require.Equal(t, "pending", d.Stages[1].Status)
	_, err = s.GetRun(ctx, uuid.NewString())
	require.ErrorIs(t, err, ErrNotFound)

	// What pipeline-worker does when stage 1 finishes.
	aid := uuid.NewString()
	_, err = pool.Exec(ctx, `INSERT INTO stages (run_id, number, name, status, output, cost_usd, current_version) VALUES ($1,1,'PRD','waiting','{"summary":"s"}',0.004,1)`, id)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO stage_versions (run_id, stage, version, source, output, summary, created_by) VALUES ($1,1,1,'agent','{"summary":"s"}','2 questions','prd-reviewer')`, id)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO approvals (id, run_id, stage, status, summary, kind, role, version) VALUES ($1,$2,1,'waiting','2 questions','approval','pm',1)`, aid, id)
	require.NoError(t, err)

	d, err = s.GetRun(ctx, id)
	require.NoError(t, err)
	require.JSONEq(t, `{"summary":"s"}`, string(d.Stages[1].Output))

	// A story's stage: not in GetRun, in StoryStages.
	_, err = pool.Exec(ctx, `INSERT INTO stages (run_id, story_id, number, name, status, cost_usd, current_version, approved_version) VALUES ($1,'S-1',12,'CI build and merge','done',0,1,1)`, id)
	require.NoError(t, err)
	d, err = s.GetRun(ctx, id)
	require.NoError(t, err)
	for _, sg := range d.Stages {
		require.Empty(t, sg.StoryID, "GetRun has only the run's own stages")
	}
	story, err := s.StoryStages(ctx, id)
	require.NoError(t, err)
	require.Len(t, story, 1)
	require.Equal(t, "S-1", story[0].StoryID)
	require.Equal(t, 1, story[0].ApprovedVersion)

	sd, err := s.GetStage(ctx, id, "", 1)
	require.NoError(t, err)
	require.Len(t, sd.Versions, 1)
	require.Len(t, sd.Approvals, 1)
	require.Equal(t, "pm", sd.Approvals[0].Role)
	_, err = s.GetStage(ctx, uuid.NewString(), "", 1)
	require.ErrorIs(t, err, ErrNotFound)
	pending, err := s.GetStage(ctx, id, "", 5)
	require.NoError(t, err)
	require.Equal(t, "pending", pending.Status)

	v, err := s.GetVersion(ctx, id, "", 1, 1)
	require.NoError(t, err)
	require.JSONEq(t, `{"summary":"s"}`, string(v.Output))
	_, err = s.GetVersion(ctx, id, "", 1, 9)
	require.ErrorIs(t, err, ErrNotFound)

	ev, err := s.AddEvent(ctx, id, "", 1, "change", "Add refunds", []byte(`{"answers":null}`), "priya")
	require.NoError(t, err)
	require.Equal(t, "change", ev.Kind)
	sd, err = s.GetStage(ctx, id, "", 1)
	require.NoError(t, err)
	require.Len(t, sd.Events, 1)
	require.NoError(t, s.DeleteEvent(ctx, ev.ID))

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

	// Company standards documents.
	require.NoError(t, s.SeedDocs(ctx, []Doc{{"design_system", "a", json.RawMessage(`{"id":"a","n":1}`)}, {"design_system", "b", json.RawMessage(`{"id":"b"}`)}}))
	require.NoError(t, s.SeedDocs(ctx, []Doc{{"design_system", "a", json.RawMessage(`{"id":"a","n":9}`)}}), "seeding keeps existing docs")
	require.ErrorIs(t, s.CreateDoc(ctx, "design_system", "a", json.RawMessage(`{}`)), ErrConflict)
	require.NoError(t, s.CreateDoc(ctx, "design_system", "c", json.RawMessage(`{"id":"c"}`)))
	docs, err := s.ListDocs(ctx, "design_system")
	require.NoError(t, err)
	require.Len(t, docs, 3)
	require.JSONEq(t, `{"id":"c"}`, string(docs[0]), "newest first")
	require.JSONEq(t, `{"id":"a","n":1}`, string(docs[1]), "then seed order")
	up, err := s.UpdateDoc(ctx, "design_system", "a", func(json.RawMessage) (json.RawMessage, error) { return json.RawMessage(`{"id":"a","n":2}`), nil })
	require.NoError(t, err)
	require.JSONEq(t, `{"id":"a","n":2}`, string(up))
	_, err = s.GetDoc(ctx, "design_system", "zzz")
	require.ErrorIs(t, err, ErrNotFound)
}
