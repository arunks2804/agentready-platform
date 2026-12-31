// Package activities holds the Go activities of the pipeline: database updates for runs, stages, versions,
// readiness reports and inbox items. Agent activities run in agent-runtime (Python) on the `agents` queue.
package activities

import (
	"context"
	"encoding/json"
	"fmt"
)

// Store is what the activities need from the database. The pgx implementation lives in internal/store.
type Store interface {
	SetStageStatus(ctx context.Context, in SetStageStatusInput) error
	LoadInputs(ctx context.Context, in LoadInputsInput) (Inputs, error)
	LoadVersion(ctx context.Context, in LoadVersionInput) (json.RawMessage, error)
	SaveReadiness(ctx context.Context, in ReadinessReport) error
	SaveVersion(ctx context.Context, in SaveVersionInput) error
	ApproveVersion(ctx context.Context, in ApproveVersionInput) error
	CreateApproval(ctx context.Context, in CreateApprovalInput) error
	CloseApproval(ctx context.Context, in CloseApprovalInput) error
	SetApprovalVersion(ctx context.Context, in SetApprovalVersionInput) error
	SetRunControl(ctx context.Context, in SetRunControlInput) error
	FinishRun(ctx context.Context, in FinishRunInput) error
	SetStageSteps(ctx context.Context, in SetStageStepsInput) error
}

// SetStageStepsInput saves a templated stage's step progress, which the run page shows live.
type SetStageStepsInput struct {
	RunID string          `json:"run_id"`
	Stage int             `json:"stage"`
	Steps json.RawMessage `json:"steps"`
}

type SetStageStatusInput struct {
	RunID     string `json:"run_id"`
	StoryID   string `json:"story_id,omitempty"`
	Stage     int    `json:"stage"`
	Name      string `json:"name"`
	Agent     string `json:"agent"`
	Status    string `json:"status"`
	RunStatus string `json:"run_status,omitempty"` // empty leaves the run status alone
	Error     string `json:"error,omitempty"`
}

type LoadInputsInput struct {
	RunID   string `json:"run_id"`
	StoryID string `json:"story_id,omitempty"`
	Stage   int    `json:"stage"`
	Deps    []int  `json:"deps"`
}

// Inputs is what a stage's agent and readiness check receive: the run's own inputs and the approved
// output of each stage it depends on, keyed by stage number.
type Inputs struct {
	Title     string                  `json:"title"`
	StartFrom string                  `json:"start_from"`
	Brief     string                  `json:"brief"`
	PRD       string                  `json:"prd"`
	Stages    map[int]json.RawMessage `json:"stages"`
	// Product is the run's product and its combined design system, as snapshotted when the run started.
	// Uploaded map images are left out: agents don't need them, and they would make the activity payload large.
	Product json.RawMessage `json:"product,omitempty"`
	// Scope is what the run is (kind), the company goal it serves, its markets and where it came from.
	Scope json.RawMessage `json:"scope,omitempty"`
	// Box is the story's sandbox (box stages only): its address, repository and, at stage 12, the pull request.
	Box json.RawMessage `json:"box,omitempty"`
	// Flow is the run's flow (lean or full; empty for runs from before flows existed), set by the workflow.
	Flow string `json:"flow,omitempty"`
}

type LoadVersionInput struct {
	RunID   string `json:"run_id"`
	StoryID string `json:"story_id,omitempty"`
	Stage   int    `json:"stage"`
	Version int    `json:"version"`
}

type PreflightInput struct {
	RunID       string            `json:"run_id"`
	StoryID     string            `json:"story_id,omitempty"`
	Stage       int               `json:"stage"`
	Agent       string            `json:"agent"`
	Inputs      Inputs            `json:"inputs"`
	Resolutions []json.RawMessage `json:"resolutions"`
}

type ReadinessReport struct {
	ID        string          `json:"id"`
	RunID     string          `json:"run_id"`
	StoryID   string          `json:"story_id,omitempty"`
	Stage     int             `json:"stage"`
	Agent     string          `json:"agent"`
	Ready     bool            `json:"ready"`
	Items     json.RawMessage `json:"items"`
	Summary   string          `json:"summary"`
	OwnerRole string          `json:"owner_role"`
	CostUSD   float64         `json:"cost_usd"`
}

type RunStageInput struct {
	RunID       string            `json:"run_id"`
	StoryID     string            `json:"story_id,omitempty"`
	Stage       int               `json:"stage"`
	Agent       string            `json:"agent"`
	Inputs      Inputs            `json:"inputs"`
	Previous    json.RawMessage   `json:"previous,omitempty"`
	Requests    json.RawMessage   `json:"requests"`
	Resolutions []json.RawMessage `json:"resolutions"`
}

// AgentResult is what agent-runtime's run_stage returns.
type AgentResult struct {
	Agent     string          `json:"agent"`
	Output    json.RawMessage `json:"output"`
	Summary   string          `json:"summary"`
	Model     string          `json:"model"`
	Version   string          `json:"version"`
	Provider  string          `json:"provider"`
	SpecHash  string          `json:"spec_hash"`
	CostUSD   float64         `json:"cost_usd"`
	LatencyMS int             `json:"latency_ms"`
	Attempts  int             `json:"attempts"`
}

type SaveVersionInput struct {
	RunID         string          `json:"run_id"`
	StoryID       string          `json:"story_id,omitempty"`
	Stage         int             `json:"stage"`
	Version       int             `json:"version"`
	Source        string          `json:"source"` // agent | human
	Output        json.RawMessage `json:"output"`
	Summary       string          `json:"summary"`
	Agent         string          `json:"agent,omitempty"`
	Model         string          `json:"model,omitempty"`
	ModelVersion  string          `json:"model_version,omitempty"`
	SpecHash      string          `json:"spec_hash,omitempty"`
	CostUSD       float64         `json:"cost_usd"`
	LatencyMS     int             `json:"latency_ms"`
	InputVersions map[int]int     `json:"input_versions,omitempty"`
	Reason        string          `json:"reason,omitempty"`
	CreatedBy     string          `json:"created_by"`
}

type ApproveVersionInput struct {
	RunID      string `json:"run_id"`
	StoryID    string `json:"story_id,omitempty"`
	Stage      int    `json:"stage"`
	Version    int    `json:"version"`
	ApprovalID string `json:"approval_id,omitempty"` // empty when autopilot approves
	User       string `json:"user"`
}

type CreateApprovalInput struct {
	ApprovalID string `json:"approval_id"`
	RunID      string `json:"run_id"`
	StoryID    string `json:"story_id,omitempty"`
	Stage      int    `json:"stage"`
	Kind       string `json:"kind"` // approval | needs_input | failed | merge | promote
	Role       string `json:"role"`
	Summary    string `json:"summary"` // empty: use the version's summary
	Version    int    `json:"version"`
}

type CloseApprovalInput struct {
	ApprovalID string `json:"approval_id"`
	Status     string `json:"status"` // resolved | superseded | rejected
}

type SetApprovalVersionInput struct {
	ApprovalID string `json:"approval_id"`
	Version    int    `json:"version"`
}

type SetRunControlInput struct {
	RunID      string `json:"run_id"`
	Mode       string `json:"mode"`
	PauseAfter []int  `json:"pause_after"`
	Paused     bool   `json:"paused"`
}

type FinishRunInput struct {
	RunID     string `json:"run_id"`
	RunStatus string `json:"run_status"` // completed | rejected | failed
}

type Activities struct {
	Store Store
}

var (
	validStage  = map[string]bool{"pending": true, "checking": true, "needs_input": true, "running": true, "waiting": true, "done": true, "stale": true, "rejected": true, "failed": true, "skipped": true}
	validRun    = map[string]bool{"": true, "running": true, "waiting": true, "needs_input": true}
	validFinal  = map[string]bool{"completed": true, "rejected": true, "failed": true}
	validKind   = map[string]bool{"approval": true, "needs_input": true, "failed": true, "merge": true, "promote": true}
	validClose  = map[string]bool{"resolved": true, "superseded": true, "rejected": true}
	validSource = map[string]bool{"agent": true, "human": true}
	validMode   = map[string]bool{"review": true, "autopilot": true, "custom": true}
)

func (a *Activities) SetStageStatus(ctx context.Context, in SetStageStatusInput) error {
	if !validStage[in.Status] || !validRun[in.RunStatus] {
		return fmt.Errorf("invalid status stage=%q run=%q", in.Status, in.RunStatus)
	}
	return a.Store.SetStageStatus(ctx, in)
}

func (a *Activities) SetStageSteps(ctx context.Context, in SetStageStepsInput) error {
	if len(in.Steps) > 64<<10 {
		return fmt.Errorf("stage steps too large: %d bytes", len(in.Steps))
	}
	return a.Store.SetStageSteps(ctx, in)
}

func (a *Activities) LoadInputs(ctx context.Context, in LoadInputsInput) (Inputs, error) {
	return a.Store.LoadInputs(ctx, in)
}

func (a *Activities) LoadVersion(ctx context.Context, in LoadVersionInput) (json.RawMessage, error) {
	return a.Store.LoadVersion(ctx, in)
}

// SaveReadiness is idempotent: the workflow supplies the report ID.
func (a *Activities) SaveReadiness(ctx context.Context, in ReadinessReport) error {
	if in.ID == "" || in.Agent == "" {
		return fmt.Errorf("report id and agent required")
	}
	if len(in.Items) == 0 {
		in.Items = json.RawMessage("[]")
	}
	return a.Store.SaveReadiness(ctx, in)
}

func (a *Activities) SaveVersion(ctx context.Context, in SaveVersionInput) error {
	if !validSource[in.Source] || in.Version < 1 || in.CreatedBy == "" {
		return fmt.Errorf("invalid version source=%q version=%d", in.Source, in.Version)
	}
	if len(in.Output) == 0 || !json.Valid(in.Output) {
		return fmt.Errorf("version output must be JSON")
	}
	return a.Store.SaveVersion(ctx, in)
}

func (a *Activities) ApproveVersion(ctx context.Context, in ApproveVersionInput) error {
	if in.Version < 1 || in.User == "" {
		return fmt.Errorf("version and user required")
	}
	return a.Store.ApproveVersion(ctx, in)
}

// CreateApproval is idempotent: the workflow supplies the approval ID, so a retried activity doesn't duplicate it.
func (a *Activities) CreateApproval(ctx context.Context, in CreateApprovalInput) error {
	if in.ApprovalID == "" || !validKind[in.Kind] || in.Role == "" {
		return fmt.Errorf("invalid approval id=%q kind=%q role=%q", in.ApprovalID, in.Kind, in.Role)
	}
	return a.Store.CreateApproval(ctx, in)
}

func (a *Activities) CloseApproval(ctx context.Context, in CloseApprovalInput) error {
	if in.ApprovalID == "" || !validClose[in.Status] {
		return fmt.Errorf("invalid close %q", in.Status)
	}
	return a.Store.CloseApproval(ctx, in)
}

func (a *Activities) SetApprovalVersion(ctx context.Context, in SetApprovalVersionInput) error {
	return a.Store.SetApprovalVersion(ctx, in)
}

func (a *Activities) SetRunControl(ctx context.Context, in SetRunControlInput) error {
	if !validMode[in.Mode] {
		return fmt.Errorf("invalid mode %q", in.Mode)
	}
	return a.Store.SetRunControl(ctx, in)
}

func (a *Activities) FinishRun(ctx context.Context, in FinishRunInput) error {
	if !validFinal[in.RunStatus] {
		return fmt.Errorf("invalid run status %q", in.RunStatus)
	}
	return a.Store.FinishRun(ctx, in)
}
