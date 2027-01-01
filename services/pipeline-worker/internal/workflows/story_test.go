package workflows

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/gitbroker"
)

const (
	shipyardSHA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	pushedSHA   = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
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
			out := *in.Current
			if in.Sync {
				out.Head = pushedSHA // the box syncs to a person's push
			}
			return out, nil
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
			out.GitHub, out.Owner, out.Name = true, "arun", "fitness"
			out.Branch, out.Attempt = "shipyard/s-1-r1-v1", in.Attempt
			out.PR = &gitbroker.PullRequest{Number: 7, URL: "https://github.com/arun/fitness/pull/7", Branch: out.Branch}
			if out.Head == "" {
				out.Head = shipyardSHA
			}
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

func TestALeanStoryWritesItsCodeAsStepsInItsBox(t *testing.T) {
	h, log := storyHarness(t)
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", Title: "t", StartFrom: "idea", Brief: "b", Mode: Autopilot, Flow: Lean})
	require.Equal(t, "completed", h.result())
	var code []StepInput
	for _, s := range h.sections {
		if s.Stage == 8 {
			code = append(code, s)
		}
	}
	require.Len(t, code, 4, "two steps for each of the two stories")
	for _, s := range code {
		require.Equal(t, "code", s.Template)
		require.Equal(t, Lean, s.Inputs.Flow, "the steps know the run is lean")
		var box activities.BoxInfo
		require.NoError(t, json.Unmarshal(s.Inputs.Box, &box), "the steps get the story's box")
		require.Equal(t, "sbx-"+s.StoryID, box.ID)
	}
	require.Equal(t, []string{"S-1", "S-1", "S-2", "S-2"}, []string{code[0].StoryID, code[1].StoryID, code[2].StoryID, code[3].StoryID})
	require.Len(t, log.saved, 10, "the code's files are saved after the stage, as before")
}

func TestALeanStoryMovesOnWhenItsPullRequestMergesOnGitHub(t *testing.T) {
	h, _ := storyHarness(t)
	h.withPR = true
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"S-1","title":"List"}]}`), 5: json.RawMessage(`{"repo":"arun/fitness","runtime":"node"}`),
	}}
	var c *activities.Code
	asked := 0
	h.env.OnActivity(c.PRState, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.PRStateInput) (gitbroker.PRState, error) {
		asked++
		require.Equal(t, activities.PRStateInput{Owner: "arun", Name: "fitness", Number: 7}, in)
		if asked < 3 {
			return gitbroker.PRState{State: "open", Branch: "shipyard/s-1-r1-v1"}, nil
		}
		return gitbroker.PRState{State: "merged", Branch: "shipyard/s-1-r1-v1"}, nil
	})
	in := RunInput{RunID: "r1", Title: "t", StartFrom: "prd", PRD: "# p", Mode: "custom", PauseAfter: []int{12}, Flow: Lean}
	h.env.ExecuteWorkflow(RunWorkflow, in)
	require.Equal(t, "completed", h.result(), "nobody approved in Shipyard: the merge on GitHub was enough")
	require.Equal(t, 3, asked, "asked GitHub every few minutes until it merged")
	var merge activities.ApproveVersionInput
	for _, a := range h.approved {
		if a.Stage == 12 {
			merge = a
		}
	}
	require.Equal(t, "github", merge.User)
}

func TestALeanStoryStopsWhenItsPullRequestIsClosedWithoutMerging(t *testing.T) {
	h, _ := storyHarness(t)
	h.withPR = true
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"S-1","title":"List"}]}`), 5: json.RawMessage(`{"repo":"arun/fitness","runtime":"node"}`),
	}}
	var c *activities.Code
	h.env.OnActivity(c.PRState, mock.Anything, mock.Anything).Return(gitbroker.PRState{State: "closed", Branch: "shipyard/s-1-r1-v1"}, nil)
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", Title: "t", StartFrom: "prd", PRD: "# p", Mode: "custom", PauseAfter: []int{12}, Flow: Lean})
	require.Equal(t, "rejected", h.result())
}

func TestABugRunGoesStraightToItsBugStory(t *testing.T) {
	h, _ := storyHarness(t)
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"B-1","title":"Fix: totals wrong"}],"order":["B-1"]}`), 5: json.RawMessage(`{"repo":"arun/fitness","runtime":"node"}`),
	}}
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", Title: "Bug: totals", StartFrom: StartBug, Brief: "What happened: x", Mode: Autopilot, Flow: Lean})
	require.Equal(t, "completed", h.result())
	for n := range 6 {
		require.Empty(t, h.agentRuns[n], "stage %d was done before the bug run started", n)
	}
	var code []StepInput
	for _, sc := range h.sections {
		if sc.Stage == 8 {
			code = append(code, sc)
		}
	}
	require.NotEmpty(t, code, "the bug story is built")
	require.Equal(t, "B-1", code[0].StoryID)
}

func TestEvenInAutopilotALeanStoryWaitsForItsMergeOnGitHub(t *testing.T) {
	h, _ := storyHarness(t)
	h.withPR = true
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"S-1","title":"List"}]}`), 5: json.RawMessage(`{"repo":"arun/fitness","runtime":"node"}`),
	}}
	var c *activities.Code
	asked := 0
	h.env.OnActivity(c.PRState, mock.Anything, mock.Anything).Return(func(context.Context, activities.PRStateInput) (gitbroker.PRState, error) {
		asked++
		if asked < 2 {
			return gitbroker.PRState{State: "open", Branch: "shipyard/s-1-r1-v1"}, nil
		}
		return gitbroker.PRState{State: "merged", Branch: "shipyard/s-1-r1-v1"}, nil
	})
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", Title: "t", StartFrom: "prd", PRD: "# p", Mode: Autopilot, Flow: Lean})
	require.Equal(t, "completed", h.result())
	require.Equal(t, 2, asked, "autopilot doesn't count as merging: it waited for GitHub")
	for _, a := range h.approved {
		if a.Stage == 12 {
			require.Equal(t, "github", a.User)
		}
	}
}

func TestAChangeToTheTechPlanWhileAStoryIsBuiltHoldsItThenUpdatesItsCode(t *testing.T) {
	h, _ := storyHarness(t)
	approveStory := func(id string) func() {
		return func() {
			h.send(Event{Type: "approve", Stage: 12, StoryID: id, ApprovalID: h.lastApproval("approval").ApprovalID, User: "tom"})
		}
	}
	h.at(1*time.Hour, func() { h.approve(4) })
	// S-1 waits at its merge: now the architecture changes.
	h.at(2*time.Hour, func() {
		require.Equal(t, 12, h.lastApproval("approval").Stage)
		h.send(Event{Type: "change", Stage: 3, Text: "Use NATS instead of Kafka", User: "tom"})
	})
	h.at(3*time.Hour, func() {
		a := h.lastApproval("approval")
		require.Equal(t, 4, a.Stage, "the new tech plan waits for a person")
		require.Empty(t, a.StoryID)
		h.approve(4)
	})
	h.at(4*time.Hour, approveStory("S-1"))
	h.at(5*time.Hour, approveStory("S-2"))
	run := RunInput{RunID: "r1", Title: "t", StartFrom: "prd", PRD: "# p", Mode: "custom", PauseAfter: []int{4, 12}, Flow: Lean}
	h.env.ExecuteWorkflow(RunWorkflow, run)
	require.Equal(t, "completed", h.result())
	count := func(stage int, story string) int {
		n := 0
		for _, v := range h.versions {
			if v.Stage == stage && v.StoryID == story {
				n++
			}
		}
		return n
	}
	require.Equal(t, 2, count(3, ""), "the architecture was redone")
	require.Equal(t, 2, count(4, ""), "and the tech plan from it")
	require.Equal(t, 2, count(8, "S-1"), "S-1's code was brought up to date with the new plan")
	require.Equal(t, 1, count(8, "S-2"), "S-2 started after the new plan, so it was written once")
	var stages []string
	for _, a := range h.approvals {
		stages = append(stages, fmt.Sprintf("%d%s", a.Stage, a.StoryID))
	}
	require.Equal(t, []string{"4", "12S-1", "4", "12S-1", "12S-2"}, stages)
}

func TestAPersonsPushToTheStorysBranchRerunsItsTestsAndChecksOnTheSamePullRequest(t *testing.T) {
	h, log := storyHarness(t)
	h.withPR = true
	h.inputs = activities.Inputs{Title: "t", Stages: map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"S-1","title":"List"}]}`), 5: json.RawMessage(`{"repo":"arun/fitness","runtime":"node"}`),
	}}
	var c *activities.Code
	asked := 0
	h.env.OnActivity(c.PRState, mock.Anything, mock.Anything).Return(func(context.Context, activities.PRStateInput) (gitbroker.PRState, error) {
		asked++
		switch asked {
		case 1:
			return gitbroker.PRState{State: "open", Branch: "shipyard/s-1-r1-v1", Head: shipyardSHA}, nil
		case 2:
			return gitbroker.PRState{State: "open", Branch: "shipyard/s-1-r1-v1", Head: pushedSHA}, nil // a person pushed
		}
		return gitbroker.PRState{State: "merged", Branch: "shipyard/s-1-r1-v1", Head: pushedSHA}, nil
	})
	in := RunInput{RunID: "r1", Title: "t", StartFrom: "prd", PRD: "# p", Mode: "custom", PauseAfter: []int{12}, Flow: Lean}
	h.env.ExecuteWorkflow(RunWorkflow, in)
	require.Equal(t, "completed", h.result())
	var synced []int
	for i, p := range log.prepared {
		if p.Sync {
			synced = append(synced, i)
		}
	}
	require.Len(t, synced, 1, "the box syncs once, to the person's commit")
	require.Len(t, log.finished, 2, "the pull request is finished again after the tests and checks")
	again := log.finished[1].Info
	require.Equal(t, 7, again.PR.Number, "the same pull request")
	require.Equal(t, "shipyard/s-1-r1-v1", again.Branch, "on the same branch")
	require.Equal(t, pushedSHA, again.Head, "from the person's commit, so theirs is kept")
	require.Len(t, h.agentRuns[9], 2, "the tests ran again")
	require.Contains(t, string(h.agentRuns[9][1].Requests), "New commits were pushed")
	require.Equal(t, 3, asked)
}
