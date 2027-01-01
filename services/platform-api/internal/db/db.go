// Package db owns the schema and the queries of platform-api.
package db

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/*.sql
var migrations embed.FS

var (
	ErrNotFound = errors.New("not found")
	ErrConflict = errors.New("conflict")
)

// Migrate applies migrations in order under an advisory lock, recording applied versions.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock(727001)`); err != nil {
		return err
	}
	defer conn.Exec(context.Background(), `SELECT pg_advisory_unlock(727001)`) //nolint:errcheck
	if _, err := conn.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`); err != nil {
		return err
	}
	files, err := fs.Glob(migrations, "migrations/*.sql")
	if err != nil {
		return err
	}
	sort.Strings(files)
	for _, f := range files {
		var done bool
		if err := conn.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version=$1)`, f).Scan(&done); err != nil {
			return err
		}
		if done {
			continue
		}
		sql, err := migrations.ReadFile(f)
		if err != nil {
			return err
		}
		tx, err := conn.Begin(ctx)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, string(sql)); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("migration %s: %w", f, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, f); err != nil {
			_ = tx.Rollback(ctx)
			return err
		}
		if err := tx.Commit(ctx); err != nil {
			return err
		}
	}
	return nil
}

type Run struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	Status       string    `json:"status"`
	CurrentStage int       `json:"current_stage"`
	StartFrom    string    `json:"start_from"`
	Mode         string    `json:"mode"`
	PauseAfter   []int     `json:"pause_after"`
	Paused       bool      `json:"paused"`
	CreatedBy    string    `json:"created_by"`
	CreatedAt    time.Time `json:"created_at"`
	CostUSD      float64   `json:"cost_usd"`
	ProductID    string    `json:"product_id"`
	// Flow is lean (the 6 stages people see, 6 approvals) or full (every stage and document).
	Flow string `json:"flow"`
	// Scope is what the run is (kind), the company goal it serves, its markets and where it came from; nil for older
	// runs, which read as features.
	Scope json.RawMessage `json:"scope,omitempty"`
}

type Stage struct {
	Number          int             `json:"number"`
	StoryID         string          `json:"story_id"`
	Name            string          `json:"name"`
	Status          string          `json:"status"`
	Agent           *string         `json:"agent,omitempty"`
	Model           *string         `json:"model,omitempty"`
	Version         *string         `json:"version,omitempty"`
	CurrentVersion  int             `json:"current_version"`
	ApprovedVersion int             `json:"approved_version"`
	Summary         *string         `json:"summary,omitempty"`
	Output          json.RawMessage `json:"output,omitempty"`
	Error           *string         `json:"error,omitempty"`
	CostUSD         float64         `json:"cost_usd"`
	StartedAt       *time.Time      `json:"started_at,omitempty"`
	FinishedAt      *time.Time      `json:"finished_at,omitempty"`
	// Steps is a templated stage's progress: research, then each section written, checked and redone.
	Steps json.RawMessage `json:"steps,omitempty"`
}

type RunDetail struct {
	Run
	PRD    string  `json:"prd"`
	Brief  string  `json:"brief"`
	Stages []Stage `json:"stages"`
	// Product is the snapshot of the product and its combined design system taken when the run started.
	Product json.RawMessage `json:"product,omitempty"`
}

type VersionMeta struct {
	Version   int       `json:"version"`
	Source    string    `json:"source"`
	Summary   *string   `json:"summary,omitempty"`
	Agent     *string   `json:"agent,omitempty"`
	Model     *string   `json:"model,omitempty"`
	CostUSD   float64   `json:"cost_usd"`
	LatencyMS int       `json:"latency_ms"`
	Reason    *string   `json:"reason,omitempty"`
	CreatedBy string    `json:"created_by"`
	CreatedAt time.Time `json:"created_at"`
}

type Version struct {
	VersionMeta
	Output        json.RawMessage `json:"output"`
	InputVersions json.RawMessage `json:"input_versions"`
}

type Readiness struct {
	ID        string          `json:"id"`
	Agent     string          `json:"agent"`
	Ready     bool            `json:"ready"`
	Items     json.RawMessage `json:"items"`
	CostUSD   float64         `json:"cost_usd"`
	CreatedAt time.Time       `json:"created_at"`
}

type Event struct {
	ID        int64           `json:"id"`
	Kind      string          `json:"kind"`
	Text      *string         `json:"text,omitempty"`
	Payload   json.RawMessage `json:"payload,omitempty"`
	Actor     string          `json:"actor"`
	CreatedAt time.Time       `json:"created_at"`
}

type StageDetail struct {
	Stage
	Versions  []VersionMeta `json:"versions"`
	Readiness []Readiness   `json:"readiness"`
	Events    []Event       `json:"events"`
	Approvals []Approval    `json:"approvals"`
	// Progress is what the agent is doing while the stage runs (filled in by the API from the orchestrator).
	Progress any `json:"progress,omitempty"`
}

type Approval struct {
	ID        string     `json:"id"`
	RunID     string     `json:"run_id"`
	RunTitle  string     `json:"run_title"`
	RunFlow   string     `json:"run_flow"` // lean or full: the stage names people see
	StoryID   string     `json:"story_id"`
	Stage     int        `json:"stage"`
	Kind      string     `json:"kind"`
	Role      string     `json:"role"`
	Version   int        `json:"version"`
	Status    string     `json:"status"`
	Summary   *string    `json:"summary,omitempty"`
	DecidedBy *string    `json:"decided_by,omitempty"`
	Reason    *string    `json:"reason,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
	DecidedAt *time.Time `json:"decided_at,omitempty"`
}

type NewRun struct {
	ID, Title, StartFrom, Brief, PRD, Mode, User string
	Flow                                         string // lean or full
	PauseAfter                                   []int
	ProductID                                    string
	Product                                      json.RawMessage // snapshot; nil for a run without a product
	Scope                                        json.RawMessage // kind, goal, markets, origin
}

// LeanStageNames are the same stages as the lean flow names them: people see them grouped as Idea, Spec, Design,
// Build (3 to 11) and Ship (12 to 14).
var LeanStageNames = []string{"Idea", "Spec", "Design", "Architecture", "Tech plan", "Repository", "Readiness",
	"Starting point and fixes", "Code", "Unit tests", "QA", "Security and review", "Pull request and merge",
	"Preview and production", "Verify"}

// StageName is stage n's name in a flow.
func StageName(flow string, n int) string {
	if n < 0 || n >= len(StageNames) {
		return ""
	}
	if flow == "lean" {
		return LeanStageNames[n]
	}
	return StageNames[n]
}

// StageNames are stage 0 (MRD, optional) and the 14 stages, in order.
var StageNames = []string{"MRD", "PRD", "Design", "Architecture", "Breakdown", "Service discovery", "Readiness", "Fix gaps",
	"Code", "Unit tests", "QA", "Security and review", "CI build and merge", "Deploy", "Verify and operate"}

type Store struct{ Pool *pgxpool.Pool }

const runCols = `id, title, status, current_stage, start_from, mode, pause_after, paused, created_by, created_at, cost_usd, product_id, scope, flow`

func scanRun(row pgx.Row, extra ...any) (Run, error) {
	var r Run
	var scope []byte
	dest := append([]any{&r.ID, &r.Title, &r.Status, &r.CurrentStage, &r.StartFrom, &r.Mode, &r.PauseAfter, &r.Paused, &r.CreatedBy, &r.CreatedAt, &r.CostUSD, &r.ProductID, &scope, &r.Flow}, extra...)
	err := row.Scan(dest...)
	if len(scope) > 0 {
		r.Scope = scope
	}
	return r, err
}

func (s *Store) CreateRun(ctx context.Context, n NewRun) (Run, error) {
	pa := n.PauseAfter
	if pa == nil {
		pa = []int{}
	}
	first := 1
	switch n.StartFrom {
	case "idea":
		first = 0
	case "bug":
		first = 6 // stages 0 to 5 are copied from the feature
	}
	return scanRun(s.Pool.QueryRow(ctx, `
		INSERT INTO runs (id, title, prd, brief, start_from, mode, pause_after, status, current_stage, created_by, product_id, product, scope, flow)
		VALUES ($1,$2,$3,$4,$5,$6,$7,'running',$8,$9,$10,$11,$12,$13) RETURNING `+runCols,
		n.ID, n.Title, n.PRD, n.Brief, n.StartFrom, n.Mode, pa, first, n.User, n.ProductID, nullJSON(n.Product), nullJSON(n.Scope), flowOr(n.Flow)))
}

// Seed is a stage a new run starts with already done: a bug run's architecture, story and repository, copied from
// the run it reports a bug in. Output nil means the stage is skipped.
type Seed struct {
	Number  int
	Name    string
	Output  json.RawMessage
	Summary string
}

// SeedStages writes stages a run starts with, each approved as version 1 by user (or skipped), in one transaction.
func (s *Store) SeedStages(ctx context.Context, runID, user string, seeds []Seed) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	for _, sd := range seeds {
		if sd.Output == nil {
			if _, err := tx.Exec(ctx, `INSERT INTO stages (run_id, story_id, number, name, status) VALUES ($1,'',$2,$3,'skipped')
				ON CONFLICT (run_id, story_id, number) DO UPDATE SET status='skipped'`, runID, sd.Number, sd.Name); err != nil {
				return err
			}
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO stage_versions (run_id, story_id, stage, version, source, output, summary, created_by)
			VALUES ($1,'',$2,1,'human',$3,$4,$5)`, runID, sd.Number, []byte(sd.Output), sd.Summary, user); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO stages (run_id, story_id, number, name, status, output, summary, current_version, approved_version, finished_at)
			VALUES ($1,'',$2,$3,'done',$4,$5,1,1,now())
			ON CONFLICT (run_id, story_id, number) DO UPDATE SET status='done', output=EXCLUDED.output, summary=EXCLUDED.summary,
				current_version=1, approved_version=1, finished_at=now()`, runID, sd.Number, sd.Name, []byte(sd.Output), sd.Summary); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// flowOr is the flow to store: lean or full, full when unset (the column's default for older runs).
func flowOr(f string) string {
	if f == "lean" {
		return "lean"
	}
	return "full"
}

// nullJSON stores an empty snapshot as SQL NULL.
func nullJSON(b json.RawMessage) any {
	if len(b) == 0 {
		return nil
	}
	return []byte(b)
}

func (s *Store) MarkRunFailed(ctx context.Context, id, msg string) error {
	_, err := s.Pool.Exec(ctx, `UPDATE runs SET status='failed', updated_at=now() WHERE id=$1`, id)
	if err == nil {
		_, err = s.Pool.Exec(ctx, `INSERT INTO stages (run_id, story_id, number, name, status, error)
			SELECT id, '', current_stage, 'Start', 'failed', $2 FROM runs WHERE id=$1
			ON CONFLICT (run_id, story_id, number) DO UPDATE SET status='failed', error=EXCLUDED.error`, id, msg)
	}
	return err
}

func (s *Store) ListRuns(ctx context.Context, limit int) ([]Run, error) {
	rows, err := s.Pool.Query(ctx, `SELECT `+runCols+` FROM runs ORDER BY created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Run, error) { return scanRun(r) })
}

const stageCols = `number, story_id, name, status, agent, model, version, current_version, approved_version, summary, output, error, cost_usd, started_at, finished_at, steps`

func scanStage(row pgx.Row) (Stage, error) {
	var st Stage
	var out, steps []byte
	err := row.Scan(&st.Number, &st.StoryID, &st.Name, &st.Status, &st.Agent, &st.Model, &st.Version, &st.CurrentVersion,
		&st.ApprovedVersion, &st.Summary, &out, &st.Error, &st.CostUSD, &st.StartedAt, &st.FinishedAt, &steps)
	if len(out) > 0 {
		st.Output = out
	}
	if len(steps) > 0 {
		st.Steps = steps
	}
	return st, err
}

// StoryStages are the stages of a run's stories (6 to 14, each with its story's id); GetRun has only the run's own.
func (s *Store) StoryStages(ctx context.Context, runID string) ([]Stage, error) {
	rows, err := s.Pool.Query(ctx, `SELECT `+stageCols+` FROM stages WHERE run_id=$1 AND story_id<>'' ORDER BY story_id, number`, runID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Stage, error) { return scanStage(r) })
}

func (s *Store) GetRun(ctx context.Context, id string) (RunDetail, error) {
	var d RunDetail
	var product []byte
	r, err := scanRun(s.Pool.QueryRow(ctx, `SELECT `+runCols+`, prd, brief, product FROM runs WHERE id=$1`, id), &d.PRD, &d.Brief, &product)
	if len(product) > 0 {
		d.Product = product
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	if err != nil {
		return d, err
	}
	d.Run = r
	rows, err := s.Pool.Query(ctx, `SELECT `+stageCols+` FROM stages WHERE run_id=$1 AND story_id='' ORDER BY number`, id)
	if err != nil {
		return d, err
	}
	got, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Stage, error) { return scanStage(r) })
	if err != nil {
		return d, err
	}
	byNum := map[int]Stage{}
	for _, st := range got {
		byNum[st.Number] = st
	}
	// Always return all 15 stages so the UI can draw the strip.
	for i := range StageNames {
		name := StageName(r.Flow, i)
		if st, ok := byNum[i]; ok {
			st.Name = name
			d.Stages = append(d.Stages, st)
		} else {
			d.Stages = append(d.Stages, Stage{Number: i, Name: name, Status: "pending"})
		}
	}
	return d, nil
}

// GetStage returns one stage with its versions, readiness reports, discussion and inbox items.
func (s *Store) GetStage(ctx context.Context, runID, storyID string, number int) (StageDetail, error) {
	var d StageDetail
	st, err := scanStage(s.Pool.QueryRow(ctx, `SELECT `+stageCols+` FROM stages WHERE run_id=$1 AND story_id=$2 AND number=$3`, runID, storyID, number))
	if errors.Is(err, pgx.ErrNoRows) {
		var exists bool
		if err := s.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM runs WHERE id=$1)`, runID).Scan(&exists); err != nil {
			return d, err
		}
		if !exists || number < 0 || number >= len(StageNames) {
			return d, ErrNotFound
		}
		st = Stage{Number: number, StoryID: storyID, Status: "pending"}
	} else if err != nil {
		return d, err
	}
	var flow string
	if err := s.Pool.QueryRow(ctx, `SELECT flow FROM runs WHERE id=$1`, runID).Scan(&flow); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return d, err
	}
	st.Name = StageName(flow, number)
	d.Stage = st

	rows, err := s.Pool.Query(ctx, `SELECT version, source, summary, agent, model, cost_usd, latency_ms, reason, created_by, created_at
		FROM stage_versions WHERE run_id=$1 AND story_id=$2 AND stage=$3 ORDER BY version`, runID, storyID, number)
	if err != nil {
		return d, err
	}
	if d.Versions, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (VersionMeta, error) {
		var v VersionMeta
		err := r.Scan(&v.Version, &v.Source, &v.Summary, &v.Agent, &v.Model, &v.CostUSD, &v.LatencyMS, &v.Reason, &v.CreatedBy, &v.CreatedAt)
		return v, err
	}); err != nil {
		return d, err
	}

	rows, err = s.Pool.Query(ctx, `SELECT id, agent, ready, items, cost_usd, created_at FROM readiness_reports
		WHERE run_id=$1 AND story_id=$2 AND stage=$3 ORDER BY created_at DESC LIMIT 20`, runID, storyID, number)
	if err != nil {
		return d, err
	}
	if d.Readiness, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Readiness, error) {
		var x Readiness
		var items []byte
		err := r.Scan(&x.ID, &x.Agent, &x.Ready, &items, &x.CostUSD, &x.CreatedAt)
		x.Items = items
		return x, err
	}); err != nil {
		return d, err
	}

	rows, err = s.Pool.Query(ctx, `SELECT id, kind, text, payload, actor, created_at FROM stage_events
		WHERE run_id=$1 AND story_id=$2 AND stage=$3 ORDER BY id`, runID, storyID, number)
	if err != nil {
		return d, err
	}
	if d.Events, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Event, error) {
		var e Event
		var p []byte
		err := r.Scan(&e.ID, &e.Kind, &e.Text, &p, &e.Actor, &e.CreatedAt)
		if len(p) > 0 {
			e.Payload = p
		}
		return e, err
	}); err != nil {
		return d, err
	}

	rows, err = s.Pool.Query(ctx, `SELECT `+approvalCols+` FROM approvals a JOIN runs r ON r.id=a.run_id
		WHERE a.run_id=$1 AND a.story_id=$2 AND a.stage=$3 ORDER BY a.created_at DESC LIMIT 20`, runID, storyID, number)
	if err != nil {
		return d, err
	}
	d.Approvals, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Approval, error) { return scanApproval(r) })
	return d, err
}

func (s *Store) GetVersion(ctx context.Context, runID, storyID string, number, version int) (Version, error) {
	var v Version
	var out, iv []byte
	err := s.Pool.QueryRow(ctx, `SELECT version, source, summary, agent, model, cost_usd, latency_ms, reason, created_by, created_at, output, input_versions
		FROM stage_versions WHERE run_id=$1 AND story_id=$2 AND stage=$3 AND version=$4`, runID, storyID, number, version).
		Scan(&v.Version, &v.Source, &v.Summary, &v.Agent, &v.Model, &v.CostUSD, &v.LatencyMS, &v.Reason, &v.CreatedBy, &v.CreatedAt, &out, &iv)
	if errors.Is(err, pgx.ErrNoRows) {
		return v, ErrNotFound
	}
	v.Output, v.InputVersions = out, iv
	return v, err
}

// AddEvent records a discussion entry or decision on a stage, and audits it.
func (s *Store) AddEvent(ctx context.Context, runID, storyID string, stage int, kind, text string, payload json.RawMessage, actor string) (Event, error) {
	var e Event
	var p any
	if len(payload) > 0 {
		p = string(payload)
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return e, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	var pb []byte
	err = tx.QueryRow(ctx, `INSERT INTO stage_events (run_id, story_id, stage, kind, text, payload, actor)
		VALUES ($1,$2,$3,$4,NULLIF($5,''),$6::jsonb,$7) RETURNING id, kind, text, payload, actor, created_at`,
		runID, storyID, stage, kind, text, p, actor).Scan(&e.ID, &e.Kind, &e.Text, &pb, &e.Actor, &e.CreatedAt)
	if err != nil {
		return e, err
	}
	if len(pb) > 0 {
		e.Payload = pb
	}
	detail, _ := json.Marshal(map[string]any{"run_id": runID, "story_id": storyID, "stage": stage, "event_id": e.ID})
	if _, err := tx.Exec(ctx, `INSERT INTO audit_log (actor, action, target, detail) VALUES ($1,$2,$3,$4)`,
		actor, "stage."+kind, runID, detail); err != nil {
		return e, err
	}
	return e, tx.Commit(ctx)
}

// DeleteEvent removes an event that could not be delivered to the workflow, so it isn't shown as applied.
func (s *Store) DeleteEvent(ctx context.Context, id int64) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM stage_events WHERE id=$1`, id)
	return err
}

const approvalCols = `a.id, a.run_id, r.title, r.flow, a.story_id, a.stage, a.kind, a.role, a.version, a.status, a.summary, a.decided_by, a.reason, a.created_at, a.decided_at`

func scanApproval(row pgx.Row) (Approval, error) {
	var a Approval
	err := row.Scan(&a.ID, &a.RunID, &a.RunTitle, &a.RunFlow, &a.StoryID, &a.Stage, &a.Kind, &a.Role, &a.Version, &a.Status, &a.Summary, &a.DecidedBy, &a.Reason, &a.CreatedAt, &a.DecidedAt)
	return a, err
}
func (s *Store) Inbox(ctx context.Context) ([]Approval, error) {
	rows, err := s.Pool.Query(ctx, `SELECT `+approvalCols+` FROM approvals a JOIN runs r ON r.id=a.run_id
		WHERE a.status='waiting' ORDER BY a.created_at`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Approval, error) { return scanApproval(r) })
}

func (s *Store) GetApproval(ctx context.Context, id string) (Approval, error) {
	a, err := scanApproval(s.Pool.QueryRow(ctx, `SELECT `+approvalCols+` FROM approvals a JOIN runs r ON r.id=a.run_id WHERE a.id=$1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return a, ErrNotFound
	}
	return a, err
}

// Decide records a decision once. A second decision on the same approval returns ErrConflict.
func (s *Store) Decide(ctx context.Context, id, status, user, reason string) (Approval, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return Approval{}, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	tag, err := tx.Exec(ctx, `UPDATE approvals SET status=$2, decided_by=$3, reason=NULLIF($4,''), decided_at=now()
		WHERE id=$1 AND status='waiting'`, id, status, user, reason)
	if err != nil {
		return Approval{}, err
	}
	if tag.RowsAffected() == 0 {
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM approvals WHERE id=$1)`, id).Scan(&exists); err != nil {
			return Approval{}, err
		}
		if !exists {
			return Approval{}, ErrNotFound
		}
		return Approval{}, ErrConflict
	}
	detail, _ := json.Marshal(map[string]string{"decision": status, "reason": reason})
	if _, err := tx.Exec(ctx, `INSERT INTO audit_log (actor, action, target, detail) VALUES ($1,'approval.decide',$2,$3)`,
		user, id, detail); err != nil {
		return Approval{}, err
	}
	a, err := scanApproval(tx.QueryRow(ctx, `SELECT `+approvalCols+` FROM approvals a JOIN runs r ON r.id=a.run_id WHERE a.id=$1`, id))
	if err != nil {
		return Approval{}, err
	}
	return a, tx.Commit(ctx)
}

// Undecide reverts a decision when the workflow could not be signalled, so the user can retry.
func (s *Store) Undecide(ctx context.Context, id string) error {
	_, err := s.Pool.Exec(ctx, `UPDATE approvals SET status='waiting', decided_by=NULL, reason=NULL, decided_at=NULL WHERE id=$1`, id)
	return err
}
