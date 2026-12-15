// Package activities holds the Go activities of the pipeline: database updates for runs, stages and approvals.
package activities

import (
	"context"
	"encoding/json"
	"fmt"
)

// Store is what the activities need from the database. The pgx implementation lives in internal/store.
type Store interface {
	StageStarted(ctx context.Context, in StageStartedInput) error
	StageFinished(ctx context.Context, in StageFinishedInput) error
	CreateApproval(ctx context.Context, in CreateApprovalInput) error
	FinishRun(ctx context.Context, in FinishRunInput) error
}

type StageStartedInput struct {
	RunID string `json:"run_id"`
	Stage int    `json:"stage"`
	Name  string `json:"name"`
	Agent string `json:"agent"`
}

type StageFinishedInput struct {
	RunID   string          `json:"run_id"`
	Stage   int             `json:"stage"`
	Status  string          `json:"status"`
	Model   string          `json:"model"`
	Version string          `json:"version"`
	Output  json.RawMessage `json:"output"`
	CostUSD float64         `json:"cost_usd"`
}

type CreateApprovalInput struct {
	ApprovalID string `json:"approval_id"`
	RunID      string `json:"run_id"`
	Stage      int    `json:"stage"`
	Summary    string `json:"summary"`
}

type FinishRunInput struct {
	RunID       string `json:"run_id"`
	Stage       int    `json:"stage"`
	RunStatus   string `json:"run_status"`   // completed, rejected, failed
	StageStatus string `json:"stage_status"` // done, rejected, failed
	Error       string `json:"error,omitempty"`
}

type Activities struct {
	Store Store
}

var validRun = map[string]bool{"completed": true, "rejected": true, "failed": true}
var validStage = map[string]bool{"done": true, "rejected": true, "failed": true, "waiting": true}

func (a *Activities) StageStarted(ctx context.Context, in StageStartedInput) error {
	return a.Store.StageStarted(ctx, in)
}

func (a *Activities) StageFinished(ctx context.Context, in StageFinishedInput) error {
	if !validStage[in.Status] {
		return fmt.Errorf("invalid stage status %q", in.Status)
	}
	return a.Store.StageFinished(ctx, in)
}

// CreateApproval is idempotent: the workflow supplies the approval ID, so a retried activity doesn't duplicate it.
func (a *Activities) CreateApproval(ctx context.Context, in CreateApprovalInput) error {
	if in.ApprovalID == "" {
		return fmt.Errorf("approval id required")
	}
	return a.Store.CreateApproval(ctx, in)
}

func (a *Activities) FinishRun(ctx context.Context, in FinishRunInput) error {
	if !validRun[in.RunStatus] || !validStage[in.StageStatus] {
		return fmt.Errorf("invalid status run=%q stage=%q", in.RunStatus, in.StageStatus)
	}
	return a.Store.FinishRun(ctx, in)
}
