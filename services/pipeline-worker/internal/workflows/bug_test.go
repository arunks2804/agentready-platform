package workflows

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

// bugHarness runs a bug run whose triage agent answers kind, and counts how often it's asked.
func bugHarness(t *testing.T, kind string) (*harness, *int) {
	h, _ := storyHarness(t)
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"B-1","title":"Fix: button hidden"}],"order":["B-1"]}`), 5: json.RawMessage(`{"repo":"arun/fitness","runtime":"node"}`),
	}}
	asked := 0
	h.env.OnActivity(ActAgentTask, mock.Anything, mock.Anything).Return(func(_ context.Context, in TaskInput) (TaskResult, error) {
		require.Equal(t, bugTask, in.Task)
		asked++
		return TaskResult{Output: json.RawMessage(`{"kind":"` + kind + `","why":"The button is covered on small screens."}`), Model: "m"}, nil
	})
	return h, &asked
}

func (h *harness) ranStage(n int) bool {
	for _, sc := range h.sections {
		if sc.Stage == n && sc.StoryID == "" {
			return true
		}
	}
	return len(h.agentRuns[n]) > 0
}

var bugRun = RunInput{RunID: "r1", Title: "Bug: hidden button", StartFrom: StartBug, Brief: "What happened: the Save button is hidden on my phone",
	Mode: Autopilot, Flow: Lean, Seeded: []int{0, 1, 2, 3, 4, 5}}

func TestACodeBugGoesStraightToItsStoryWithoutAnyoneConfirming(t *testing.T) {
	h, asked := bugHarness(t, "code")
	h.env.ExecuteWorkflow(RunWorkflow, bugRun)
	require.Equal(t, "completed", h.result())
	require.Equal(t, 1, *asked, "nobody said where the fix is, so the triage agent decides")
	for n := range 6 {
		require.False(t, h.ranStage(n), "stage %d is the feature's and needs no change for a code bug", n)
	}
	for _, a := range h.approvals {
		require.NotEqual(t, 4, a.Stage, "a code fix isn't confirmed by a person")
	}
}

func TestADesignBugIsConfirmedThenChangesTheDesignAndWhatFollowsFromIt(t *testing.T) {
	h, _ := bugHarness(t, "design")
	run := bugRun
	run.Mode = "review"
	h.at(time.Minute, func() {
		a := h.lastApproval("approval")
		require.Equal(t, 4, a.Stage)
		require.Contains(t, a.Summary, "fix it in the design first?")
		h.send(Event{Type: "approve", Stage: 4, ApprovalID: a.ApprovalID, User: "priya"})
	})
	// Then the lean flow's approvals from the design on: the design (2) and the tech plan (4).
	h.at(2*time.Hour, func() { h.approve(2) })
	h.at(4*time.Hour, func() { h.approve(4) })
	h.at(6*time.Hour, func() {
		h.send(Event{Type: "reject", Stage: 12, StoryID: "B-1", ApprovalID: h.lastApproval("approval").ApprovalID, User: "priya"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, run)
	require.Equal(t, "rejected", h.result())
	require.False(t, h.ranStage(0) || h.ranStage(1), "the idea and spec were right")
	require.True(t, h.ranStage(2) && h.ranStage(3) && h.ranStage(4), "the design changed, so the architecture and plan are brought up to date")
	var triage Triage
	for _, v := range h.versions {
		if v.Stage == 4 && v.Agent == "bug-triage" {
			var out struct {
				Triage Triage `json:"triage"`
			}
			require.NoError(t, json.Unmarshal(v.Output, &out))
			triage = out.Triage
		}
	}
	require.Equal(t, Triage{Kind: "design", Why: "The button is covered on small screens.", By: "agent", Confirmed: true}, triage)
}

func TestAPersonCanSayWhereABugIsFixedInsteadOfTheTriage(t *testing.T) {
	h, _ := bugHarness(t, "spec")
	h.at(time.Minute, func() {
		h.send(Event{Type: "answer", Stage: 4, Answers: json.RawMessage(`[{"item_id":"triage.kind","answer":"code"}]`), User: "tom"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, bugRun)
	require.Equal(t, "completed", h.result())
	require.False(t, h.ranStage(1), "tom said it's a code bug, so the spec stays")
}

func TestTheReporterCanSayWhereTheBugIsSoNoTriageRuns(t *testing.T) {
	h, asked := bugHarness(t, "code")
	run := bugRun
	run.BugKind = "architecture"
	h.env.ExecuteWorkflow(RunWorkflow, run)
	require.Equal(t, "completed", h.result())
	require.Zero(t, *asked)
	require.False(t, h.ranStage(2), "the design stays")
	require.True(t, h.ranStage(3), "the architecture changes for the fix")
	found := false
	for _, r := range h.agentRuns[3] {
		found = found || len(r.Requests) > 0
	}
	for _, sc := range h.sections {
		if sc.Stage == 3 {
			found = found || len(sc.Requests) > 2
		}
	}
	require.True(t, found, "the architecture is asked to fix the bug")
}
