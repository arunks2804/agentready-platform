package workflows

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/testsuite"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

const reviewJSON = `{"summary":"s","ready_for_design":false,"missing_sections":["Non-goals"],
 "questions":[{"section":"G","question":"q1","blocking":true},{"section":"G","question":"q2","blocking":false}],
 "suggested_edits":[{"section":"M","suggested":"x"}]}`

type harness struct {
	env      *testsuite.TestWorkflowEnvironment
	finished []activities.FinishRunInput
	approval activities.CreateApprovalInput
}

func newHarness(t *testing.T, reviewErr error) *harness {
	var s testsuite.WorkflowTestSuite
	h := &harness{env: s.NewTestWorkflowEnvironment()}
	var a *activities.Activities
	h.env.RegisterActivity(a)
	h.env.RegisterActivityWithOptions(func(context.Context, RunInput) (ReviewResult, error) { return ReviewResult{}, nil },
		activity.RegisterOptions{Name: ActReviewPRD})
	h.env.OnActivity(a.StageStarted, mock.Anything, mock.Anything).Return(nil)
	h.env.OnActivity(a.StageFinished, mock.Anything, mock.Anything).Return(nil)
	h.env.OnActivity(a.CreateApproval, mock.Anything, mock.Anything).Return(
		func(_ context.Context, in activities.CreateApprovalInput) error { h.approval = in; return nil })
	h.env.OnActivity(a.FinishRun, mock.Anything, mock.Anything).Return(
		func(_ context.Context, in activities.FinishRunInput) error {
			h.finished = append(h.finished, in)
			return nil
		})
	if reviewErr != nil {
		h.env.OnActivity(ActReviewPRD, mock.Anything, mock.Anything).Return(ReviewResult{}, reviewErr)
	} else {
		h.env.OnActivity(ActReviewPRD, mock.Anything, mock.Anything).Return(ReviewResult{
			Agent: "prd-reviewer", Output: json.RawMessage(reviewJSON), Model: "m", Version: "v", CostUSD: 0.01,
		}, nil)
	}
	return h
}

func (h *harness) signalLater(d time.Duration, decision, approvalID string) {
	h.env.RegisterDelayedCallback(func() {
		id := approvalID
		if id == "" {
			id = h.approval.ApprovalID
		}
		h.env.SignalWorkflow(SignalApproval, ApprovalSignal{ApprovalID: id, Decision: decision, Reason: "not clear", User: "priya"})
	}, d)
}

func (h *harness) result(t *testing.T) string {
	require.True(t, h.env.IsWorkflowCompleted())
	require.NoError(t, h.env.GetWorkflowError())
	var out string
	require.NoError(t, h.env.GetWorkflowResult(&out))
	return out
}

func TestApproveCompletesRun(t *testing.T) {
	h := newHarness(t, nil)
	h.signalLater(time.Hour, "approve", "")
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", PRD: "# PRD"})
	require.Equal(t, "completed", h.result(t))
	require.Equal(t, "2 questions (1 blocking), 1 suggested edits, 1 missing sections", h.approval.Summary)
	require.Equal(t, []activities.FinishRunInput{{RunID: "r1", Stage: 1, RunStatus: "completed", StageStatus: "done"}}, h.finished)
}

func TestRejectRecordsReason(t *testing.T) {
	h := newHarness(t, nil)
	h.signalLater(time.Hour, "reject", "")
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", PRD: "# PRD"})
	require.Equal(t, "rejected", h.result(t))
	require.Equal(t, "rejected by priya: not clear", h.finished[0].Error)
}

func TestSignalForOtherApprovalIsIgnored(t *testing.T) {
	h := newHarness(t, nil)
	h.signalLater(time.Hour, "approve", "someone-else")
	h.signalLater(2*time.Hour, "reject", "")
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", PRD: "# PRD"})
	require.Equal(t, "rejected", h.result(t))
}

func TestApprovalTimesOut(t *testing.T) {
	h := newHarness(t, nil)
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", PRD: "# PRD"})
	require.Equal(t, "failed", h.result(t))
	require.Equal(t, "approval timed out", h.finished[0].Error)
}

func TestAgentFailureFailsRun(t *testing.T) {
	h := newHarness(t, temporal.NewNonRetryableApplicationError("bad spec", "SpecError", errors.New("x")))
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", PRD: "# PRD"})
	require.Equal(t, "failed", h.result(t))
	require.Contains(t, h.finished[0].Error, "PRD review failed")
	require.Empty(t, h.approval.ApprovalID)
}

func TestQueryStateWhileWaiting(t *testing.T) {
	h := newHarness(t, nil)
	h.env.RegisterDelayedCallback(func() {
		v, err := h.env.QueryWorkflow(QueryState)
		require.NoError(t, err)
		var s State
		require.NoError(t, v.Get(&s))
		require.Equal(t, State{Stage: 1, Status: "waiting"}, s)
		h.env.SignalWorkflow(SignalApproval, ApprovalSignal{ApprovalID: h.approval.ApprovalID, Decision: "approve"})
	}, time.Hour)
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", PRD: "# PRD"})
	require.Equal(t, "completed", h.result(t))
}

func TestSummaryHandlesBadOutput(t *testing.T) {
	require.Equal(t, "PRD review finished", Summary(json.RawMessage("not json")))
}
