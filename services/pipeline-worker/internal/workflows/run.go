// Package workflows holds the Temporal workflows. Workflow code must be deterministic: no I/O, clocks or randomness.
package workflows

import (
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

// Names shared with platform-api and agent-runtime; see contracts/temporal.md.
const (
	TaskQueue       = "pipeline"
	AgentsQueue     = "agents"
	SignalApproval  = "approval"
	QueryState      = "state"
	ActReviewPRD    = "review_prd"
	ApprovalTimeout = 7 * 24 * time.Hour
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

type ReviewResult struct {
	Agent     string          `json:"agent"`
	Output    json.RawMessage `json:"output"`
	Model     string          `json:"model"`
	Version   string          `json:"version"`
	Provider  string          `json:"provider"`
	SpecHash  string          `json:"spec_hash"`
	CostUSD   float64         `json:"cost_usd"`
	LatencyMS int             `json:"latency_ms"`
	Attempts  int             `json:"attempts"`
}

type State struct {
	Stage  int    `json:"stage"`
	Status string `json:"status"`
}

// RunWorkflow, phase 0: stage 1 (PRD review) → human approval → completed or rejected.
func RunWorkflow(ctx workflow.Context, in RunInput) (string, error) {
	state := State{Stage: 1, Status: "running"}
	if err := workflow.SetQueryHandler(ctx, QueryState, func() (State, error) { return state, nil }); err != nil {
		return "", err
	}
	var a *activities.Activities
	db := workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy:         &temporal.RetryPolicy{MaximumAttempts: 5},
	})
	agent := workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		TaskQueue:           AgentsQueue,
		StartToCloseTimeout: 6 * time.Minute,
		RetryPolicy: &temporal.RetryPolicy{
			InitialInterval:        10 * time.Second,
			BackoffCoefficient:     2,
			MaximumAttempts:        3,
			NonRetryableErrorTypes: []string{"InvalidInput", "SpecError"},
		},
	})
	finish := func(runStatus, stageStatus, msg string) (string, error) {
		state.Status = runStatus
		err := workflow.ExecuteActivity(db, a.FinishRun, activities.FinishRunInput{
			RunID: in.RunID, Stage: 1, RunStatus: runStatus, StageStatus: stageStatus, Error: msg,
		}).Get(ctx, nil)
		return runStatus, err
	}

	if err := workflow.ExecuteActivity(db, a.StageStarted, activities.StageStartedInput{
		RunID: in.RunID, Stage: 1, Name: "PRD review", Agent: "prd-reviewer",
	}).Get(ctx, nil); err != nil {
		return "", err
	}

	var res ReviewResult
	if err := workflow.ExecuteActivity(agent, ActReviewPRD, in).Get(ctx, &res); err != nil {
		return finish("failed", "failed", "PRD review failed: "+err.Error())
	}

	if err := workflow.ExecuteActivity(db, a.StageFinished, activities.StageFinishedInput{
		RunID: in.RunID, Stage: 1, Status: "waiting", Model: res.Model, Version: res.Version,
		Output: res.Output, CostUSD: res.CostUSD,
	}).Get(ctx, nil); err != nil {
		return "", err
	}

	var approvalID string
	if err := workflow.SideEffect(ctx, func(workflow.Context) any { return uuid.NewString() }).Get(&approvalID); err != nil {
		return "", err
	}
	if err := workflow.ExecuteActivity(db, a.CreateApproval, activities.CreateApprovalInput{
		ApprovalID: approvalID, RunID: in.RunID, Stage: 1, Summary: Summary(res.Output),
	}).Get(ctx, nil); err != nil {
		return "", err
	}
	state.Status = "waiting"

	sig, ok := waitForApproval(ctx, approvalID)
	switch {
	case !ok:
		return finish("failed", "failed", "approval timed out")
	case sig.Decision == "approve":
		return finish("completed", "done", "")
	default:
		return finish("rejected", "rejected", "rejected by "+sig.User+": "+sig.Reason)
	}
}

// waitForApproval waits for a signal for this approval; signals for other approvals are ignored.
func waitForApproval(ctx workflow.Context, approvalID string) (ApprovalSignal, bool) {
	ch := workflow.GetSignalChannel(ctx, SignalApproval)
	timerCtx, cancel := workflow.WithCancel(ctx)
	defer cancel()
	timer := workflow.NewTimer(timerCtx, ApprovalTimeout)
	for {
		var sig ApprovalSignal
		timedOut := false
		sel := workflow.NewSelector(ctx)
		sel.AddReceive(ch, func(c workflow.ReceiveChannel, _ bool) { c.Receive(ctx, &sig) })
		sel.AddFuture(timer, func(workflow.Future) { timedOut = true })
		sel.Select(ctx)
		if timedOut {
			return ApprovalSignal{}, false
		}
		if sig.ApprovalID == approvalID && (sig.Decision == "approve" || sig.Decision == "reject") {
			return sig, true
		}
		workflow.GetLogger(ctx).Warn("ignoring approval signal", "approval_id", sig.ApprovalID)
	}
}

// Summary describes the PRD review for the inbox, e.g. "4 questions (2 blocking), 2 suggested edits".
func Summary(output json.RawMessage) string {
	var o struct {
		Questions []struct {
			Blocking bool `json:"blocking"`
		} `json:"questions"`
		SuggestedEdits  []json.RawMessage `json:"suggested_edits"`
		MissingSections []string          `json:"missing_sections"`
	}
	if err := json.Unmarshal(output, &o); err != nil {
		return "PRD review finished"
	}
	blocking := 0
	for _, q := range o.Questions {
		if q.Blocking {
			blocking++
		}
	}
	s := fmt.Sprintf("%s (%d blocking), %s", plural(len(o.Questions), "question"), blocking, plural(len(o.SuggestedEdits), "suggested edit"))
	if n := len(o.MissingSections); n > 0 {
		s += ", " + plural(n, "missing section")
	}
	return s
}

func plural(n int, word string) string {
	if n == 1 {
		return fmt.Sprintf("1 %s", word)
	}
	return fmt.Sprintf("%d %ss", n, word)
}
