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
	CreatedBy    string    `json:"created_by"`
	CreatedAt    time.Time `json:"created_at"`
	CostUSD      float64   `json:"cost_usd"`
}

type Stage struct {
	Number     int             `json:"number"`
	Name       string          `json:"name"`
	Status     string          `json:"status"`
	Agent      *string         `json:"agent,omitempty"`
	Model      *string         `json:"model,omitempty"`
	Version    *string         `json:"version,omitempty"`
	Output     json.RawMessage `json:"output,omitempty"`
	Error      *string         `json:"error,omitempty"`
	StartedAt  *time.Time      `json:"started_at,omitempty"`
	FinishedAt *time.Time      `json:"finished_at,omitempty"`
}

type RunDetail struct {
	Run
	PRD    string  `json:"prd"`
	Stages []Stage `json:"stages"`
}

type Approval struct {
	ID        string     `json:"id"`
	RunID     string     `json:"run_id"`
	RunTitle  string     `json:"run_title"`
	Stage     int        `json:"stage"`
	Status    string     `json:"status"`
	Summary   *string    `json:"summary,omitempty"`
	DecidedBy *string    `json:"decided_by,omitempty"`
	Reason    *string    `json:"reason,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
	DecidedAt *time.Time `json:"decided_at,omitempty"`
}

// StageNames are the 13 stages, in order.
var StageNames = []string{"PRD review", "Design", "Breakdown", "Service discovery", "Readiness", "Fix gaps",
	"Build", "Unit tests", "QA", "Security and review", "CI", "Deploy", "Verify and operate"}

type Store struct{ Pool *pgxpool.Pool }

func (s *Store) CreateRun(ctx context.Context, id, title, prd, user string) (Run, error) {
	var r Run
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO runs (id, title, prd, status, created_by) VALUES ($1,$2,$3,'running',$4)
		RETURNING id, title, status, current_stage, created_by, created_at, cost_usd`, id, title, prd, user).
		Scan(&r.ID, &r.Title, &r.Status, &r.CurrentStage, &r.CreatedBy, &r.CreatedAt, &r.CostUSD)
	return r, err
}

func (s *Store) MarkRunFailed(ctx context.Context, id, msg string) error {
	_, err := s.Pool.Exec(ctx, `UPDATE runs SET status='failed', updated_at=now() WHERE id=$1`, id)
	if err == nil {
		_, err = s.Pool.Exec(ctx, `INSERT INTO stages (run_id, number, name, status, error) VALUES ($1,1,'PRD review','failed',$2)
			ON CONFLICT (run_id, number) DO UPDATE SET status='failed', error=EXCLUDED.error`, id, msg)
	}
	return err
}

func (s *Store) ListRuns(ctx context.Context, limit int) ([]Run, error) {
	rows, err := s.Pool.Query(ctx, `SELECT id, title, status, current_stage, created_by, created_at, cost_usd
		FROM runs ORDER BY created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Run, error) {
		var x Run
		err := r.Scan(&x.ID, &x.Title, &x.Status, &x.CurrentStage, &x.CreatedBy, &x.CreatedAt, &x.CostUSD)
		return x, err
	})
}

func (s *Store) GetRun(ctx context.Context, id string) (RunDetail, error) {
	var d RunDetail
	err := s.Pool.QueryRow(ctx, `SELECT id, title, status, current_stage, created_by, created_at, cost_usd, prd FROM runs WHERE id=$1`, id).
		Scan(&d.ID, &d.Title, &d.Status, &d.CurrentStage, &d.CreatedBy, &d.CreatedAt, &d.CostUSD, &d.PRD)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	if err != nil {
		return d, err
	}
	rows, err := s.Pool.Query(ctx, `SELECT number, name, status, agent, model, version, output, error, started_at, finished_at
		FROM stages WHERE run_id=$1`, id)
	if err != nil {
		return d, err
	}
	got, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Stage, error) {
		var st Stage
		var out []byte
		err := r.Scan(&st.Number, &st.Name, &st.Status, &st.Agent, &st.Model, &st.Version, &out, &st.Error, &st.StartedAt, &st.FinishedAt)
		if len(out) > 0 {
			st.Output = out
		}
		return st, err
	})
	if err != nil {
		return d, err
	}
	byNum := map[int]Stage{}
	for _, st := range got {
		byNum[st.Number] = st
	}
	// Always return all 13 stages so the UI can draw the strip.
	for i, name := range StageNames {
		if st, ok := byNum[i+1]; ok {
			d.Stages = append(d.Stages, st)
		} else {
			d.Stages = append(d.Stages, Stage{Number: i + 1, Name: name, Status: "pending"})
		}
	}
	return d, nil
}

const approvalCols = `a.id, a.run_id, r.title, a.stage, a.status, a.summary, a.decided_by, a.reason, a.created_at, a.decided_at`

func scanApproval(row pgx.Row) (Approval, error) {
	var a Approval
	err := row.Scan(&a.ID, &a.RunID, &a.RunTitle, &a.Stage, &a.Status, &a.Summary, &a.DecidedBy, &a.Reason, &a.CreatedAt, &a.DecidedAt)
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
