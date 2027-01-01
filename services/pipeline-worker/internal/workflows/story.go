package workflows

import (
	"encoding/json"
	"errors"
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
	// By index: a new plan while a story runs can change the stories after it.
	for i := 0; i < len(e.st.Stories); i++ {
		id := e.st.Stories[i]
		if e.st.StoryDone[id] != "" {
			continue
		}
		if _, ok := titles[id]; !ok {
			// A story the new plan added: read its title (and where the code goes) from the plan as it is now.
			if in, err = e.loadInputs(StageDef{Number: 6, Deps: []int{4, 5}}); err != nil {
				return "", err
			}
			plan = storyPlan{}
			_ = json.Unmarshal(in.Stages[4], &plan)
			_ = json.Unmarshal(in.Stages[5], &where)
			for _, s := range plan.Stories {
				titles[s.ID] = s.Title
			}
		}
		status, err := e.runStory(StoryInput{
			Run: e.in, StoryID: id, Title: titles[id], Repo: where.Repo, NewRepo: where.NewRepo, Runtime: where.Runtime,
			Mode: e.st.Mode, Pause: e.st.PauseAfter, Paused: e.st.Paused,
		})
		if err != nil {
			return "", err
		}
		if status == runRejected {
			return "rejected", nil // finished when the run was rejected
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

// runStory starts a story's workflow and passes events to it until it ends. A change to the run's plan (stages 0
// to 5) while it runs holds the story, changes the plan with the usual approvals, then has the story bring its code
// up to date with the new plan. A story that's already merged keeps its code: the next stories build on the new plan.
func (e *engine) runStory(in StoryInput) (string, error) {
	cctx, cancel := workflow.WithCancel(e.ctx)
	defer cancel()
	cctx = workflow.WithChildOptions(cctx, workflow.ChildWorkflowOptions{
		WorkflowID:          StoryWorkflowID(e.in.RunID, in.StoryID),
		TaskQueue:           TaskQueue,
		WaitForCancellation: true,
		RetryPolicy:         &temporal.RetryPolicy{MaximumAttempts: 1},
	})
	child := workflow.ExecuteChildWorkflow(cctx, StoryWorkflow, in)
	e.child, e.childStory = child, in.StoryID
	defer func() { e.child, e.childStory = nil, "" }()
	var status string
	var childErr error
	done := false
	for !done {
		var replan *Event
		sel := workflow.NewSelector(e.ctx)
		sel.AddFuture(child, func(f workflow.Future) { done, childErr = true, f.Get(e.ctx, &status) })
		sel.AddReceive(e.events, func(c workflow.ReceiveChannel, _ bool) {
			var ev Event
			c.Receive(e.ctx, &ev)
			switch {
			case e.global(ev):
				_ = child.SignalChildWorkflow(e.ctx, SignalEvent, ev).Get(e.ctx, nil)
			case e.forward(ev):
			case ev.StoryID == "" && ev.Stage <= 5 && slices.Contains([]string{"change", "answer", "edit"}, ev.Type):
				replan = &ev
			default:
				workflow.GetLogger(e.ctx).Warn("ignoring an event for a story that isn't running", "story", ev.StoryID, "type", ev.Type)
			}
		})
		sel.Select(e.ctx)
		if replan == nil || done {
			continue
		}
		rejected, err := e.replan(*replan)
		if err != nil {
			return "", err
		}
		if rejected {
			cancel() // the run was rejected while its plan changed: stop the story too
			_ = child.Get(e.ctx, nil)
			return runRejected, nil
		}
	}
	if childErr != nil {
		return "", fmt.Errorf("story %s: %w", in.StoryID, childErr)
	}
	return status, nil
}

// runRejected is runStory's status when the whole run was rejected (already finished) while a story ran.
const runRejected = "run-rejected"

// forward passes an event for the running story on to it. It returns true if it did.
func (e *engine) forward(ev Event) bool {
	if e.story != "" || e.child == nil || ev.StoryID == "" {
		return false
	}
	if ev.StoryID != e.childStory {
		workflow.GetLogger(e.ctx).Warn("ignoring an event for a story that isn't running", "story", ev.StoryID, "type", ev.Type)
		return true
	}
	_ = e.child.SignalChildWorkflow(e.ctx, SignalEvent, ev).Get(e.ctx, nil)
	return true
}

// replan changes the run's plan while a story runs: the story waits, the plan's stages run again from the one that
// changed (a person approves the new tech plan as usual), then the story updates its code to match. It returns true
// if the run was rejected meanwhile.
func (e *engine) replan(ev Event) (bool, error) {
	if !e.routeEarlier(ev) {
		return false, nil
	}
	e.jump(*e.rewind) // every run stage is done, so the loop starts where the change is
	hold := Event{Type: "hold", User: ev.User}
	_ = e.child.SignalChildWorkflow(e.ctx, SignalEvent, hold).Get(e.ctx, nil)
	e.noContinue = true
	status, err := e.loop(func(RunInput) error { return nil })
	e.noContinue = false
	if err != nil {
		return false, err
	}
	if status == "rejected" {
		return true, nil
	}
	// The later stories follow the new plan; stories already built keep what they built.
	in, err := e.loadInputs(StageDef{Number: 6, Deps: []int{4}})
	if err != nil {
		return false, err
	}
	var plan storyPlan
	_ = json.Unmarshal(in.Stages[4], &plan)
	order := plan.Order
	if len(order) == 0 {
		for _, s := range plan.Stories {
			order = append(order, s.ID)
		}
	}
	next := []string{}
	for _, id := range e.st.Stories {
		if e.st.StoryDone[id] != "" || id == e.childStory {
			next = append(next, id)
		}
	}
	for _, id := range order {
		if !slices.Contains(next, id) {
			next = append(next, id)
		}
	}
	e.st.Stories = next
	why := "The run's plan changed (" + truncate(ev.Text, 300) + "). Update this story's code to match the new tech plan; keep what still fits."
	_ = e.child.SignalChildWorkflow(e.ctx, SignalEvent, Event{Type: "replanned", Text: why, User: ev.User}).Get(e.ctx, nil)
	_ = e.child.SignalChildWorkflow(e.ctx, SignalEvent, Event{Type: "release", User: ev.User}).Get(e.ctx, nil)
	return false, nil
}

// planChanged handles the parent's hold, release and replanned events in a story's workflow. After a new plan, a
// story whose code is written but not yet merged goes back to its code stage with the reason; a merged story keeps
// its code, and one that hasn't reached its code yet reads the new plan when it gets there.
func (e *engine) planChanged(ev Event) {
	switch ev.Type {
	case "hold":
		e.st.Held = true
	case "release":
		e.st.Held = false
	case "replanned":
		// Merged code is kept. Code not written yet reads the new plan when its turn comes. Events wait in the
		// channel while a stage runs, so a re-plan that lands during the first code run is handled once it ends,
		// when the code has a version, and the code is redone.
		if e.stage(12).Approved > 0 || e.stage(8).Version == 0 {
			return
		}
		e.routeEarlier(Event{Type: "change", Stage: 8, StoryID: e.story, Text: ev.Text, User: ev.User})
	}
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
	sync := e.st.Sync || (e.st.Behind && def.Number <= 8)
	var box activities.BoxInfo
	if err := workflow.ExecuteActivity(e.boxes, e.code.PrepareBox, activities.PrepareBoxInput{
		RunID: e.in.RunID, StoryID: e.story, Runtime: where.Runtime, Repo: where.Repo, NewRepo: where.NewRepo,
		Title: e.in.Title, Current: e.st.Box, Sync: sync,
	}).Get(e.ctx, &box); err != nil {
		return nil, err
	}
	e.st.Box = &box
	if sync {
		e.st.Sync, e.st.Behind = false, false
	}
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
			var ae *temporal.ApplicationError
			if errors.As(err, &ae) && ae.Type() == "SameFiles" {
				e.st.Behind = true // the next code change starts from the person's commit
			}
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
