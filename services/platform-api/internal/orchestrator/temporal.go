// Package orchestrator starts and signals pipeline workflows. Names follow contracts/temporal.md.
package orchestrator

import (
	"context"

	"go.temporal.io/sdk/client"
)

const (
	TaskQueue      = "pipeline"
	Workflow       = "RunWorkflow"
	SignalApproval = "approval"
)

type RunInput struct {
	RunID string `json:"run_id"`
	PRD   string `json:"prd"`
}

type ApprovalSignal struct {
	ApprovalID string `json:"approval_id"`
	Decision   string `json:"decision"`
	Reason     string `json:"reason"`
	User       string `json:"user"`
}

type Orchestrator interface {
	StartRun(ctx context.Context, in RunInput) error
	SignalApproval(ctx context.Context, runID string, sig ApprovalSignal) error
}

type Temporal struct{ Client client.Client }

func WorkflowID(runID string) string { return "run-" + runID }

func (t *Temporal) StartRun(ctx context.Context, in RunInput) error {
	_, err := t.Client.ExecuteWorkflow(ctx, client.StartWorkflowOptions{ID: WorkflowID(in.RunID), TaskQueue: TaskQueue}, Workflow, in)
	return err
}

func (t *Temporal) SignalApproval(ctx context.Context, runID string, sig ApprovalSignal) error {
	return t.Client.SignalWorkflow(ctx, WorkflowID(runID), "", SignalApproval, sig)
}
