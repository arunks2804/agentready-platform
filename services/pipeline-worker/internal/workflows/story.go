package workflows

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

// The story phase: after stages 3 to 5 are approved, each story runs StoryStages (6 to 14) in a child workflow,
// one story at a time in build order (sandboxes are few, and later stories build on earlier ones). The parent
// passes on the events people send for a story, and pause and mode changes to every story.

// StoryInput starts a story's workflow.
type StoryInput struct {
	Run     RunInput     `json:"run"`
	StoryID string       `json:"story_id"`
	Title   string       `json:"title"`
	Repo    string       `json:"repo"`
	NewRepo bool         `json:"new_repo"`
	Runtime string       `json:"runtime"`
	Mode    string       `json:"mode"`
	Pause   []int        `json:"pause_after,omitempty"`
	Paused  bool         `json:"paused,omitempty"`
	State   *EngineState `json:"state,omitempty"`
}

// StoryWorkflowID is a story's workflow, under its run's.
func StoryWorkflowID(runID, storyID string) string { return "run-" + runID + "-story-" + storyID }

// StoryWorkflow runs one story's stages. It returns "completed" or "rejected"; the run finishes in its parent.
func StoryWorkflow(ctx workflow.Context, in StoryInput) (string, error) {
	run := in.Run
	run.Mode, run.PauseAfter, run.State = in.Mode, in.Pause, in.State
	e := newEngine(ctx, run)
	e.story = in.StoryID
	e.stages = slices.Clone(storyStagesFor(run.Flow))
	if in.State == nil {
		e.st.Mode, e.st.PauseAfter, e.st.Paused = in.Mode, in.Pause, in.Paused
		if e.st.Mode == "" {
			e.st.Mode = "review"
		}
	}
	if err := workflow.SetQueryHandler(ctx, QueryState, func() (State, error) {
		cur := -1
		if e.st.Cursor < len(e.stages) {
			cur = e.stages[e.st.Cursor].Number
		}
		return State{Stage: cur, Status: e.status, Mode: e.st.Mode, Paused: e.st.Paused, Stages: e.st.Stages}, nil
	}); err != nil {
		return "", err
	}
	status, err := e.loop(func(next RunInput) error {
		again := in
		again.State, again.Mode, again.Pause, again.Paused = e.st, e.st.Mode, e.st.PauseAfter, e.st.Paused
		return workflow.NewContinueAsNewError(ctx, StoryWorkflow, again)
	})
	if _, ok := err.(*workflow.ContinueAsNewError); ok {
		return "", err // the box carries on in the next run of this workflow
	}
	e.stopBox()
	if err != nil {
		return "", err
	}
	if status == "" {
		status = "completed"
	}
	return status, nil
}

type storyPlan struct {
	Stories []struct {
		ID    string `json:"id"`
		Title string `json:"title"`
	} `json:"stories"`
	Order []string `json:"order"`
}

type discovery struct {
	Repo    string `json:"repo"`
	NewRepo bool   `json:"new_repo"`
	Runtime string `json:"runtime"`
}

// storyPhase runs every story, then finishes the run.
func (e *engine) storyPhase() (string, error) {
	in, err := e.loadInputs(StageDef{Number: 6, Deps: []int{4, 5}})
	if err != nil {
		return "", err
	}
	var plan storyPlan
	var where discovery
	_ = json.Unmarshal(in.Stages[4], &plan)
	_ = json.Unmarshal(in.Stages[5], &where)
	titles := map[string]string{}
	for _, s := range plan.Stories {
		titles[s.ID] = s.Title
	}
	if e.st.Stories == nil {
		order := plan.Order
		if len(order) == 0 {
			for _, s := range plan.Stories {
				order = append(order, s.ID)
			}
		}
		e.st.Stories = order
		e.st.StoryDone = map[string]string{}
	}
	if len(e.st.Stories) == 0 {
		return e.finish("completed")
	}
	for _, id := range e.st.Stories {
		if e.st.StoryDone[id] != "" {
			continue
		}
		status, err := e.runStory(StoryInput{
			Run: e.in, StoryID: id, Title: titles[id], Repo: where.Repo, NewRepo: where.NewRepo, Runtime: where.Runtime,
			Mode: e.st.Mode, Pause: e.st.PauseAfter, Paused: e.st.Paused,
		})
		if err != nil {
			return "", err
		}
		e.st.StoryDone[id] = status
		if status == "rejected" {
			// Later stories build on this one: stop here, and say which story stopped the run.
			return e.finish("rejected")
		}
		if workflow.GetInfo(e.ctx).GetContinueAsNewSuggested() {
			next := e.in
			next.State = e.st
			return "", workflow.NewContinueAsNewError(e.ctx, RunWorkflow, next)
		}
	}
	return e.finish("completed")
}

// runStory starts a story's workflow and passes events to it until it ends.
func (e *engine) runStory(in StoryInput) (string, error) {
	cctx := workflow.WithChildOptions(e.ctx, workflow.ChildWorkflowOptions{
		WorkflowID:          StoryWorkflowID(e.in.RunID, in.StoryID),
		TaskQueue:           TaskQueue,
		WaitForCancellation: true,
		RetryPolicy:         &temporal.RetryPolicy{MaximumAttempts: 1},
	})
	child := workflow.ExecuteChildWorkflow(cctx, StoryWorkflow, in)
	var status string
	var childErr error
	done := false
	for !done {
		sel := workflow.NewSelector(e.ctx)
		sel.AddFuture(child, func(f workflow.Future) { done, childErr = true, f.Get(e.ctx, &status) })
		sel.AddReceive(e.events, func(c workflow.ReceiveChannel, _ bool) {
			var ev Event
			c.Receive(e.ctx, &ev)
			switch {
			case e.global(ev):
				_ = child.SignalChildWorkflow(e.ctx, SignalEvent, ev).Get(e.ctx, nil)
			case ev.StoryID == in.StoryID:
				_ = child.SignalChildWorkflow(e.ctx, SignalEvent, ev).Get(e.ctx, nil)
			case ev.StoryID == "" && ev.Stage <= 5:
				workflow.GetLogger(e.ctx).Warn("ignoring a change to a run-level stage while stories are being built", "stage", ev.Stage, "type", ev.Type)
			default:
				workflow.GetLogger(e.ctx).Warn("ignoring an event for a story that isn't running", "story", ev.StoryID, "type", ev.Type)
			}
		})
		sel.Select(e.ctx)
	}
	if childErr != nil {
		return "", fmt.Errorf("story %s: %w", in.StoryID, childErr)
	}
	return status, nil
}

// prepareBox makes sure the story has a ready box, and gives the agent what it needs of it. At CI and merge (12)
// it first works out the change: a pull request with GitHub, else the files kept with the run.
func (e *engine) prepareBox(def StageDef, ss *StageState) (json.RawMessage, error) {
	in, err := e.loadInputs(StageDef{Number: def.Number, Deps: []int{4, 5}})
	if err != nil {
		return nil, err
	}
	var where discovery
	_ = json.Unmarshal(in.Stages[5], &where)
	var plan storyPlan
	_ = json.Unmarshal(in.Stages[4], &plan)
	title := e.story
	for _, s := range plan.Stories {
		if s.ID == e.story {
			title = s.ID + ": " + s.Title
		}
	}
	// A pull request's title isn't Markdown, but an @ in it still notifies people.
	title = strings.ReplaceAll(strings.Join(strings.Fields(title), " "), "@", "@\u200b")
	prev := e.st.Box
	var box activities.BoxInfo
	if err := workflow.ExecuteActivity(e.boxes, e.code.PrepareBox, activities.PrepareBoxInput{
		RunID: e.in.RunID, StoryID: e.story, Runtime: where.Runtime, Repo: where.Repo, NewRepo: where.NewRepo,
		Title: e.in.Title, Current: e.st.Box,
	}).Get(e.ctx, &box); err != nil {
		return nil, err
	}
	e.st.Box = &box
	if def.Number == 12 && prev != nil && prev.PR != nil && prev.Branch != "" && prev.Attempt == ss.Version+1 {
		// This try's pull request is already open (the stage failed after it): keep it, don't open another.
		box.Branch, box.PR, box.Attempt = prev.Branch, prev.PR, prev.Attempt
		e.st.Box = &box
	} else if def.Number == 12 {
		body := fmt.Sprintf("Proposed by Shipyard for run \"%s\", story %s. Review it before merging: Shipyard never merges.", Plain(e.in.Title), Plain(title))
		if e.in.Flow == Lean {
			// Lean opens the pull request once, at the end, with a description written in code from the results.
			all, err := e.loadInputs(StageDef{Number: 12, Deps: prStageDeps})
			if err != nil {
				return nil, err
			}
			body = PRDescription(e.in.Title, e.in.RunID, e.story, all.Stages, box.SHA)
		}
		if err := workflow.ExecuteActivity(e.boxes, e.code.FinishCode, activities.FinishCodeInput{
			RunID: e.in.RunID, StoryID: e.story, Info: box, Attempt: ss.Version + 1, Title: title, Body: body,
		}).Get(e.ctx, &box); err != nil {
			return nil, err
		}
		e.st.Box = &box
	}
	return mustJSON(box), nil
}

// saveBox keeps the box's files after a stage that changed them.
func (e *engine) saveBox(def StageDef) error {
	if e.st.Box == nil || def.Number < 7 || def.Number > 11 {
		return nil
	}
	return workflow.ExecuteActivity(e.boxes, e.code.SaveBox, activities.SaveBoxInput{
		RunID: e.in.RunID, StoryID: e.story, Info: *e.st.Box,
	}).Get(e.ctx, nil)
}

// stopBox removes the story's box when the story ends, even if the workflow is being cancelled.
func (e *engine) stopBox() {
	if e.st.Box == nil || e.st.Box.ID == "" {
		return
	}
	ctx, _ := workflow.NewDisconnectedContext(e.ctx)
	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{StartToCloseTimeout: time.Minute,
		RetryPolicy: &temporal.RetryPolicy{MaximumAttempts: 3}})
	_ = workflow.ExecuteActivity(ctx, e.code.StopBox, e.st.Box.ID).Get(ctx, nil)
	e.st.Box = nil
}
