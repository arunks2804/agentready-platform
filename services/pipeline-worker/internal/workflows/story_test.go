package workflows

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/gitbroker"
)

const plan = `{"stories":[{"id":"S-1","title":"List"},{"id":"S-2","title":"Search","depends_on":["S-1"]}],"order":["S-1","S-2"]}`

type boxLog struct {
	prepared []activities.PrepareBoxInput
	saved    []int
	finished []activities.FinishCodeInput
	stopped  []string
}

// storyHarness runs a whole run with two stories; the box activities are fakes that record what they were asked.
func storyHarness(t *testing.T) (*harness, *boxLog) {
	h := fullHarness(t)
	h.env.RegisterWorkflow(StoryWorkflow)
	log := &boxLog{}
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(plan), 5: json.RawMessage(`{"repo":"fitness","new_repo":true,"runtime":"node"}`),
	}}
	var c *activities.Code
	h.env.RegisterActivity(c)
	h.env.OnActivity(c.PrepareBox, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.PrepareBoxInput) (activities.BoxInfo, error) {
		h.mu.Lock()
		defer h.mu.Unlock()
		log.prepared = append(log.prepared, in)
		if in.Current != nil {
			return *in.Current, nil
		}
		return activities.BoxInfo{ID: "sbx-" + in.StoryID, Address: "http://10.42.0.9:7070", Runtime: in.Runtime, Repo: in.Repo}, nil
	})
	h.env.OnActivity(c.SaveBox, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.SaveBoxInput) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		log.saved = append(log.saved, len(log.saved))
		return nil
	})
	h.env.OnActivity(c.FinishCode, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.FinishCodeInput) (activities.BoxInfo, error) {
		h.mu.Lock()
		defer h.mu.Unlock()
		log.finished = append(log.finished, in)
		out := in.Info
		out.Note = "kept with the run"
		if h.withPR {
			out.Branch, out.Attempt = "shipyard/s-1-r1-v1", in.Attempt
			out.PR = &gitbroker.PullRequest{Number: 7, URL: "https://github.com/arun/fitness/pull/7", Branch: out.Branch}
		}
		return out, nil
	})
	h.env.OnActivity(c.StopBox, mock.Anything, mock.Anything).Return(func(_ context.Context, id string) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		log.stopped = append(log.stopped, id)
		return nil
	})
	return h, log
}

func TestEachStoryRunsItsStagesInItsOwnBox(t *testing.T) {
	h, log := storyHarness(t)
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", Title: "t", StartFrom: "idea", Brief: "b", Mode: Autopilot})
	require.Equal(t, "completed", h.result())
	for n := 6; n <= 14; n++ {
		require.Len(t, h.agentRuns[n], 2, "stage %d runs once per story", n)
		require.Equal(t, "S-1", h.agentRuns[n][0].StoryID, "stories run in build order")
		require.Equal(t, "S-2", h.agentRuns[n][1].StoryID)
		var box activities.BoxInfo
		require.NoError(t, json.Unmarshal(h.agentRuns[n][0].Inputs.Box, &box), "stage %d gets the box", n)
		require.Equal(t, "sbx-S-1", box.ID)
	}
	require.Equal(t, "fitness", log.prepared[0].Repo)
	require.True(t, log.prepared[0].NewRepo)
	require.Nil(t, log.prepared[0].Current, "the first stage starts a box")
	require.NotNil(t, log.prepared[1].Current, "later stages reuse it")
	require.Len(t, log.saved, 10, "files saved after stages 7 to 11, for each story")
	require.Len(t, log.finished, 2, "the change is worked out once per story, at CI and merge")
	require.Equal(t, 1, log.finished[0].Attempt)
	require.Equal(t, "S-1: List", log.finished[0].Title)
	var box activities.BoxInfo
	require.NoError(t, json.Unmarshal(h.agentRuns[12][0].Inputs.Box, &box))
	require.Equal(t, "kept with the run", box.Note, "stage 12 sees what FinishCode found")
	require.Equal(t, []string{"sbx-S-1", "sbx-S-2"}, log.stopped, "each story's box is removed when it ends")
	require.Equal(t, []string{"completed"}, h.finished)
}

func TestReviewModeWaitsOnlyAtPeopleCheckpointsAndForwardsApprovals(t *testing.T) {
	h, _ := storyHarness(t)
	// Start from a PRD, with only one story, so the checkpoints are: 1, 2, 3, 4, then 7, 12, 13 for the story.
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"S-1","title":"List"}]}`), 5: json.RawMessage(`{"repo":"fitness","runtime":"node"}`),
	}}
	approveStory := func(stage int) {
		h.send(Event{Type: "approve", Stage: stage, StoryID: "S-1", ApprovalID: h.lastApproval("approval").ApprovalID, User: "priya"})
	}
	for i, n := range []int{1, 2, 3, 4} {
		h.at(time.Duration(i+1)*time.Hour, func() { h.approve(n) })
	}
	for i, n := range []int{7, 12, 13} {
		h.at(time.Duration(i+5)*time.Hour, func() { approveStory(n) })
	}
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	var stages []int
	for _, ap := range h.approvals {
		stages = append(stages, ap.Stage)
		if ap.Stage >= 6 {
			require.Equal(t, "S-1", ap.StoryID)
		}
	}
	require.Equal(t, []int{1, 2, 3, 4, 7, 12, 13}, stages)
}

func TestAStopInTheOutputWaitsForAPersonEvenInAutopilot(t *testing.T) {
	h, _ := storyHarness(t)
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"S-1","title":"List"}]}`), 5: json.RawMessage(`{"repo":"fitness","runtime":"node"}`),
	}}
	h.output = func(in activities.RunStageInput) json.RawMessage {
		if in.Stage == 9 {
			return json.RawMessage(`{"stop":"Tests fail in the sandbox."}`)
		}
		return json.RawMessage(`{"ok":true}`)
	}
	h.at(time.Hour, func() {
		ap := h.lastApproval("approval")
		require.Equal(t, 9, ap.Stage)
		require.Equal(t, "Tests fail in the sandbox.", ap.Summary)
		h.send(Event{Type: "approve", Stage: 9, StoryID: "S-1", ApprovalID: ap.ApprovalID, User: "tom"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, prdRun(Autopilot))
	require.Equal(t, "completed", h.result())
	require.Len(t, h.approvals, 1, "only the stopped stage waited")
}

func TestARejectedStoryStopsTheRun(t *testing.T) {
	h, log := storyHarness(t)
	h.at(time.Hour, func() {
		ap := h.lastApproval("approval")
		require.Equal(t, 7, ap.Stage)
		require.Equal(t, "S-1", ap.StoryID)
		h.send(Event{Type: "reject", Stage: 7, StoryID: "S-1", ApprovalID: ap.ApprovalID, User: "olga"})
	})
	run := prdRun("custom")
	run.PauseAfter = []int{7}
	h.env.ExecuteWorkflow(RunWorkflow, run)
	require.Equal(t, "rejected", h.result())
	require.Equal(t, []string{"rejected"}, h.finished)
	require.Empty(t, h.agentRuns[8], "nothing after the rejected stage")
	require.Equal(t, []string{"sbx-S-1"}, log.stopped, "its box is removed")
}

func TestARetryAtCIAndMergeKeepsThePullRequestAlreadyOpened(t *testing.T) {
	h, log := storyHarness(t)
	h.withPR = true
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"S-1","title":"List"}]}`), 5: json.RawMessage(`{"repo":"arun/fitness","runtime":"node"}`),
	}}
	h.failAgent[12] = 1 // the pull request opens, then the CI step fails
	h.at(time.Hour, func() {
		f := h.lastApproval("failed")
		require.Equal(t, 12, f.Stage)
		h.send(Event{Type: "retry", Stage: 12, StoryID: "S-1", User: "priya"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, prdRun(Autopilot))
	require.Equal(t, "completed", h.result())
	require.Len(t, log.finished, 1, "the retry reuses the open pull request instead of opening one on the same branch")
	require.Len(t, h.agentRuns[12], 2)
	var box activities.BoxInfo
	require.NoError(t, json.Unmarshal(h.agentRuns[12][1].Inputs.Box, &box))
	require.Equal(t, 7, box.PR.Number)
}
