// Package workflows holds the Temporal workflows. Workflow code must be deterministic: no I/O, clocks or randomness.
package workflows

import (
	"encoding/json"
	"slices"
	"time"

	"github.com/google/uuid"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/gitbroker"
)

// Names shared with platform-api and agent-runtime; see contracts/temporal.md.
const (
	TaskQueue       = "pipeline"
	AgentsQueue     = "agents"
	SignalEvent     = "event"
	QueryState      = "state"
	ActPreflight    = "preflight"
	ActRunStage     = "run_stage"
	ActAskStage     = "ask_stage"
	ApprovalTimeout = 7 * 24 * time.Hour
	// StartBug starts a lean bug run: platform-api copied the feature's approved stages (RunInput.Seeded). The bug
	// is triaged first (RunInput.BugKind, or the triage agent with a person confirming anything but code), then the
	// run changes the stage where the fix belongs and goes on from there (see triage in bug.go).
	StartBug = "bug"
	// PRPollInterval is how often a lean story waiting at its merge asks GitHub whether the pull request merged.
	// A webhook would be quicker, but local clusters can't receive one.
	PRPollInterval = 3 * time.Minute
	Autopilot      = "autopilot"
	// Lean is the flow people see as 6 stages (Research, Requirements, Design, Tech plan, Build, Ship) with 5 approvals; Full is every
	// stage and document. Runs from before flows existed have no flow and follow Full.
	Lean = "lean"
)

// StageDef describes one stage: who runs it, what it depends on and who approves it.
type StageDef struct {
	Number int    `json:"number"`
	Key    string `json:"key"`
	Name   string `json:"name"`
	Agent  string `json:"agent"`
	Role   string `json:"role"`
	Deps   []int  `json:"deps"`
	// Template, when set, runs the stage as template steps (see steps.go) instead of one agent call.
	Template string `json:"template,omitempty"`
	// PrepareTitle and FinishTitle name a templated stage's first and last steps on the run page ("Research" when
	// PrepareTitle is empty; no finish step shown when FinishTitle is empty).
	PrepareTitle string `json:"prepare_title,omitempty"`
	FinishTitle  string `json:"finish_title,omitempty"`
	// Gate "auto" means the stage moves on by itself in review mode (a person checks it only in custom mode, or
	// when its output says stop); every other stage waits for a person in review mode.
	Gate string `json:"gate,omitempty"`
	// Box stages run in the story's sandbox: the worker starts (or restores) it first and gives the agent its address.
	Box bool `json:"box,omitempty"`
}

// RunStages are the stages that run once per run, in order. Stage 2 designs a working prototype from the approved
// PRD with the product's combined design system; 3 to 5 turn it into an architecture, stories and the repository
// they go to. Then each story runs StoryStages in its own child workflow (see story.go).
var RunStages = []StageDef{
	{Number: 0, Key: "mrd", Name: "MRD", Agent: "research-agent", Role: "pm", Template: "mrd"},
	{Number: 1, Key: "prd", Name: "PRD", Agent: "prd-reviewer", Role: "pm", Deps: []int{0}, Template: "prd",
		PrepareTitle: "Reading the MRD", FinishTitle: "Review and product readiness"},
	{Number: 2, Key: "design", Name: "Design", Agent: "ux-designer", Role: "design-lead", Deps: []int{1}, Template: "design",
		PrepareTitle: "Design readiness", FinishTitle: "Putting it together and writing the design document"},
	{Number: 3, Key: "architecture", Name: "Architecture", Agent: "architect", Role: "tech-lead", Deps: []int{1, 2}},
	{Number: 4, Key: "breakdown", Name: "Breakdown", Agent: "planning-agent", Role: "pm", Deps: []int{1, 2, 3}},
	{Number: 5, Key: "discovery", Name: "Service discovery", Agent: "catalog-agent", Role: "tech-lead", Deps: []int{3, 4}, Gate: "auto"},
}

// LeanRunStages are the lean flow's run-level stages: the same numbers and the same engine, with a one-page brief and
// spec written as checked steps, and stages 3 to 5 (the plan part of Build) moving on by themselves unless a check
// says stop. See docs/plans/lean-flow.md.
var LeanRunStages = []StageDef{
	// Research moves on by itself: the problem, the market and competitors become page 1 of the Requirements doc,
	// which the PM approves at stage 1 (goals, personas, feature areas, journeys and the NFRs).
	{Number: 0, Key: "research", Name: "Research", Agent: "brief-writer", Role: "pm", Template: "brief", Gate: "auto",
		PrepareTitle: "Reading the idea and researching the market", FinishTitle: "Putting the research together"},
	{Number: 1, Key: "requirements", Name: "Requirements", Agent: "spec-writer", Role: "pm", Deps: []int{0}, Template: "spec",
		PrepareTitle: "Requirements readiness", FinishTitle: "Putting the Requirements doc together"},
	{Number: 2, Key: "design", Name: "Design", Agent: "ux-designer", Role: "design-lead", Deps: []int{1}, Template: "design",
		PrepareTitle: "Design readiness", FinishTitle: "Putting it together and writing the design document"},
	// Tech plan: a light architecture and the contracts as files, then the technical stories in milestones, all as
	// checked steps. A person approves the plan once, at stage 4 (the parts, key choices, stack, APIs, milestones and
	// risks); the stories themselves are the agents' to split.
	{Number: 3, Key: "architecture", Name: "Architecture", Agent: "architect", Role: "tech-lead", Deps: []int{1, 2}, Gate: "auto",
		Template: "build-plan", PrepareTitle: "Build readiness", FinishTitle: "Putting the architecture and contract files together"},
	{Number: 4, Key: "breakdown", Name: "Tech plan", Agent: "planning-agent", Role: "tech-lead", Deps: []int{1, 2, 3},
		Template: "tech-stories", PrepareTitle: "Checking the contracts", FinishTitle: "Putting the milestones in build order"},
	{Number: 5, Key: "discovery", Name: "Repository", Agent: "catalog-agent", Role: "tech-lead", Deps: []int{3, 4}, Gate: "auto"},
}

// runStagesFor and storyStagesFor are a flow's stages.
func runStagesFor(flow string) []StageDef {
	if flow == Lean {
		return LeanRunStages
	}
	return RunStages
}

func storyStagesFor(flow string) []StageDef {
	if flow != Lean {
		return StoryStages
	}
	out := slices.Clone(StoryStages)
	for i := range out {
		// Lean asks a person at the merge (12) and production (13) only; the rest moves on unless a check says stop.
		if out[i].Number != 12 && out[i].Number != 13 {
			out[i].Gate = "auto"
		}
		if name, ok := leanStoryNames[out[i].Number]; ok {
			out[i].Name = name
		}
		if out[i].Number == 8 {
			// Code runs as checked steps in the story's box: LLD, code from the contract, logic with the quick checks
			// (and, for a bug, a reproducing test first).
			out[i].Template, out[i].PrepareTitle, out[i].FinishTitle = "code", "Code readiness", "Putting the change together"
		}
	}
	return out
}

var leanStoryNames = map[int]string{7: "Starting point and fixes", 12: "Pull request and merge", 13: "Preview and production", 14: "Verify"}

// StoryStages run once per story, in the story's sandbox. Deps name run-level stages (3 to 5) and the story's own.
var StoryStages = []StageDef{
	{Number: 6, Key: "readiness", Name: "Readiness", Agent: "gap-agent", Role: "service-owner", Deps: []int{3, 4, 5}, Gate: "auto", Box: true},
	{Number: 7, Key: "fix", Name: "Fix gaps", Agent: "fix-agent", Role: "service-owner", Deps: []int{3, 4, 5, 6}, Box: true},
	{Number: 8, Key: "code", Name: "Code", Agent: "coding-agent", Role: "tech-lead", Deps: []int{3, 4, 5, 7}, Gate: "auto", Box: true},
	{Number: 9, Key: "tests", Name: "Unit tests", Agent: "test-agent", Role: "tech-lead", Deps: []int{4, 5, 8}, Gate: "auto", Box: true},
	{Number: 10, Key: "qa", Name: "QA", Agent: "qa-agent", Role: "tech-lead", Deps: []int{4, 5, 9}, Gate: "auto", Box: true},
	{Number: 11, Key: "security", Name: "Security and review", Agent: "security-agent", Role: "tech-lead", Deps: []int{4, 5, 7, 8, 9, 10}, Gate: "auto", Box: true},
	{Number: 12, Key: "ci", Name: "CI build and merge", Agent: "devops-agent", Role: "service-owner", Deps: []int{4, 5, 7, 8, 9, 10, 11}, Box: true},
	{Number: 13, Key: "deploy", Name: "Deploy", Agent: "deployer", Role: "sre", Deps: []int{4, 5, 7, 8, 9, 10, 11, 12}, Box: true},
	{Number: 14, Key: "verify", Name: "Verify and operate", Agent: "ops-agent", Role: "sre", Deps: []int{4, 5, 13}, Gate: "auto", Box: true},
}

// DefaultPauseAfter is what "custom" starts from: the checkpoints the design calls for.
var DefaultPauseAfter = []int{0, 1, 2, 3, 4, 7, 12, 13}

// LeanPauseAfter is the lean flow's five approvals: the Requirements, the design, the tech plan, the merge and
// production. Runs started before keep the list they started with (it's in their RunInput).
var LeanPauseAfter = []int{1, 2, 4, 12, 13}

func defaultPauses(flow string) []int {
	if flow == Lean {
		return LeanPauseAfter
	}
	return DefaultPauseAfter
}

type RunInput struct {
	RunID      string       `json:"run_id"`
	Title      string       `json:"title"`
	StartFrom  string       `json:"start_from"` // idea (MRD first) | brief (straight to the PRD) | prd | bug
	Brief      string       `json:"brief"`
	PRD        string       `json:"prd"`
	Mode       string       `json:"mode"` // review | autopilot | custom
	PauseAfter []int        `json:"pause_after"`
	Flow       string       `json:"flow,omitempty"`  // lean | full ("" is full: runs from before flows existed)
	State      *EngineState `json:"state,omitempty"` // set when the workflow continues as new
	// A bug run: where the fix belongs (code, design, architecture or spec; "" means triage it) and the stages
	// platform-api copied from the feature, already approved.
	BugKind string `json:"bug_kind,omitempty"`
	Seeded  []int  `json:"seeded,omitempty"`
}

// Event is the one signal the run workflow accepts. platform-api checks roles before sending it.
type Event struct {
	Type          string          `json:"type"` // approve reject change answer edit resolve retry pause resume mode
	Stage         int             `json:"stage"`
	StoryID       string          `json:"story_id,omitempty"`
	ApprovalID    string          `json:"approval_id,omitempty"`
	Text          string          `json:"text,omitempty"`
	Answers       json.RawMessage `json:"answers,omitempty"`
	AcceptedRisks json.RawMessage `json:"accepted_risks,omitempty"`
	Output        json.RawMessage `json:"output,omitempty"`
	Mode          string          `json:"mode,omitempty"`
	PauseAfter    []int           `json:"pause_after,omitempty"`
	// Parts, on a change, names the parts to redo (section keys or screen titles); empty means the whole stage.
	Parts []string `json:"parts,omitempty"`
	// Deviation, on a Design change, is a deviation from the design system the person approved for this run.
	Deviation json.RawMessage `json:"deviation,omitempty"`
	User      string          `json:"user"`
}

// Request is a change request, answer or note that the next agent run must take into account.
type Request struct {
	Type      string          `json:"type"`
	Text      string          `json:"text,omitempty"`
	Answers   json.RawMessage `json:"answers,omitempty"`
	Parts     []string        `json:"parts,omitempty"`
	Deviation json.RawMessage `json:"deviation,omitempty"`
	User      string          `json:"user"`
}

type StageState struct {
	Status      string            `json:"status"`
	Version     int               `json:"version"`
	Approved    int               `json:"approved"`
	Inputs      map[int]int       `json:"inputs,omitempty"` // dependency stage → approved version used
	Requests    []Request         `json:"requests,omitempty"`
	Resolutions []json.RawMessage `json:"resolutions,omitempty"` // answers and accepted risks for the readiness check
	PendingEdit json.RawMessage   `json:"pending_edit,omitempty"`
	EditNote    string            `json:"edit_note,omitempty"`
	EditUser    string            `json:"edit_user,omitempty"`
	// Steps and Partial are a templated stage's progress; Partial is dropped once its version is saved.
	Steps   []StepState `json:"steps,omitempty"`
	Partial *Partial    `json:"partial,omitempty"`
	// Stop is set when the latest output says a person must look (tests fail, a security blocker): the stage then
	// waits at its checkpoint even in autopilot.
	Stop string `json:"stop,omitempty"`
}

type EngineState struct {
	Stages     map[int]*StageState `json:"stages"`
	Mode       string              `json:"mode"`
	PauseAfter []int               `json:"pause_after"`
	Paused     bool                `json:"paused"`
	Cursor     int                 `json:"cursor"`
	// The story phase (parent run only): stories in build order, and how each ended.
	Stories   []string          `json:"stories,omitempty"`
	StoryDone map[string]string `json:"story_done,omitempty"`
	// The story's sandbox (story workflows only).
	Box *activities.BoxInfo `json:"box,omitempty"`
	// Held is set while the run's plan changes under a running story: the story waits, then brings its code up to
	// date with the new plan (story workflows only).
	Held bool `json:"held,omitempty"`
	// Sync: a person pushed to the story's branch, so its next stage starts the box from the branch's newest commit.
	// Behind: a person's push changed the same files as Shipyard's change, so the story's next code stage starts
	// from their commit (story workflows only).
	Sync   bool `json:"sync,omitempty"`
	Behind bool `json:"behind,omitempty"`
}

// State is what the `state` query returns.
type State struct {
	Stage  int                 `json:"stage"`
	Status string              `json:"status"`
	Mode   string              `json:"mode"`
	Paused bool                `json:"paused"`
	Stages map[int]*StageState `json:"stages"`
}

type outcome int

const (
	approved outcome = iota
	rejected
	rewound
)

type engine struct {
	ctx    workflow.Context
	in     RunInput
	story  string // "" for the run's own stages
	st     *EngineState
	stages []StageDef
	events workflow.ReceiveChannel
	rewind *int
	// rejected is set when a person rejects the run at a readiness block or after an agent failure.
	rejected bool
	status   string
	a        *activities.Activities
	// While a story runs, the parent passes on the events for it (also while it re-plans, see replan in story.go).
	child      workflow.ChildWorkflowFuture
	childStory string
	// noContinue holds off continuing as new while a story's workflow is running under this one.
	noContinue bool
	db         workflow.Context
	agent      workflow.Context
	long       workflow.Context // box stages: an agent's edit-and-test rounds take longer
	boxes      workflow.Context // starting, saving and stopping sandboxes
	code       *activities.Code
}

// RunWorkflow runs the stages in order: readiness check, agent, checkpoint. Change requests can rewind it.
func RunWorkflow(ctx workflow.Context, in RunInput) (string, error) {
	e := newEngine(ctx, in)
	if err := workflow.SetQueryHandler(ctx, QueryState, func() (State, error) {
		cur := -1
		if e.st.Cursor < len(e.stages) {
			cur = e.stages[e.st.Cursor].Number
		}
		return State{Stage: cur, Status: e.status, Mode: e.st.Mode, Paused: e.st.Paused, Stages: e.st.Stages}, nil
	}); err != nil {
		return "", err
	}
	if in.State == nil && in.StartFrom != "idea" && in.StartFrom != StartBug {
		if err := e.setStatus(0, "skipped", ""); err != nil {
			return "", err
		}
	}
	if in.State == nil && in.StartFrom == StartBug {
		if status, err := e.triage(); err != nil || status != "" {
			return status, err
		}
	}
	status, err := e.loop(func(next RunInput) error { return workflow.NewContinueAsNewError(ctx, RunWorkflow, next) })
	if err != nil || status != "" {
		return status, err
	}
	return e.storyPhase()
}

// loop runs the engine's stages in order. It returns a status ("rejected", or "design-only" for runs started
// before stages 3 to 5 existed) to finish with, or "" when every stage is approved.
func (e *engine) loop(continueAsNew func(RunInput) error) (string, error) {
	ctx, in := e.ctx, e.in
	for e.st.Cursor < len(e.stages) {
		e.drain()
		if e.rewind != nil {
			e.jump(*e.rewind)
			continue
		}
		if !e.noContinue && workflow.GetInfo(ctx).GetContinueAsNewSuggested() {
			next := in
			next.State = e.st
			return "", continueAsNew(next)
		}
		if e.st.Paused || e.st.Held {
			e.waitResume()
			continue
		}
		def := e.stages[e.st.Cursor]
		// Runs that finished Design before stages 3 to 5 existed end there when replayed (a query of an old run).
		if e.story == "" && def.Number == 3 && workflow.GetVersion(ctx, "stages-after-design", workflow.DefaultVersion, 1) == workflow.DefaultVersion {
			return e.finish("completed")
		}
		ss := e.stage(def.Number)
		if ss.Approved > 0 && ss.PendingEdit == nil && len(ss.Requests) == 0 && !e.inputsChanged(def) {
			e.st.Cursor++
			continue
		}
		if ss.Version > 0 && e.inputsChanged(def) && len(ss.Requests) == 0 && ss.PendingEdit == nil {
			// An earlier stage changed after this one produced output: mark it stale and update it.
			if err := e.setStatus(def.Number, "stale", ""); err != nil {
				return "", err
			}
			ss.Requests = append(ss.Requests, Request{Type: "inputs_changed", Text: "An earlier stage was changed. Update this output to match it; keep what is still valid.", User: "system"})
		}
		res, err := e.runStage(def)
		if err != nil {
			return "", err
		}
		switch res {
		case approved:
			e.st.Cursor++
		case rejected:
			if err := e.setStatus(def.Number, "rejected", ""); err != nil {
				return "", err
			}
			return e.finish("rejected")
		case rewound:
			// handled at the top of the loop
		}
	}
	return "", nil
}

func newEngine(ctx workflow.Context, in RunInput) *engine {
	e := &engine{ctx: ctx, in: in, events: workflow.GetSignalChannel(ctx, SignalEvent), status: "running"}
	if in.State != nil {
		e.st = in.State
	} else {
		e.st = &EngineState{Stages: map[int]*StageState{}, Mode: in.Mode, PauseAfter: in.PauseAfter}
		if e.st.Mode == "" {
			e.st.Mode = "review"
		}
		if e.st.Mode == "custom" && len(e.st.PauseAfter) == 0 {
			e.st.PauseAfter = defaultPauses(e.in.Flow)
		}
	}
	for _, d := range runStagesFor(in.Flow) {
		if in.StartFrom == StartBug {
			// A bug run has the feature's stages, already approved: they run again only for the fix. The repository
			// (5) is the feature's and stays as it is; stages the feature didn't have (a full run's 0 to 2) are left out.
			if d.Number != 5 && slices.Contains(in.Seeded, d.Number) {
				e.stages = append(e.stages, d)
			}
			continue
		}
		if d.Number == 0 && in.StartFrom != "idea" {
			continue
		}
		e.stages = append(e.stages, d)
	}
	if in.StartFrom == StartBug && in.State == nil {
		for _, d := range e.stages {
			e.st.Stages[d.Number] = &StageState{Status: "done", Version: 1, Approved: 1, Inputs: e.depVersions(d)}
		}
	}
	e.db = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 30 * time.Second,
		RetryPolicy:         &temporal.RetryPolicy{MaximumAttempts: 5},
	})
	e.agent = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		TaskQueue:           AgentsQueue,
		StartToCloseTimeout: 15 * time.Minute,
		HeartbeatTimeout:    0,
		RetryPolicy: &temporal.RetryPolicy{
			InitialInterval:        10 * time.Second,
			BackoffCoefficient:     2,
			MaximumAttempts:        3,
			NonRetryableErrorTypes: []string{"InvalidInput", "SpecError"},
		},
	})
	e.long = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		TaskQueue:           AgentsQueue,
		StartToCloseTimeout: 60 * time.Minute,
		RetryPolicy: &temporal.RetryPolicy{
			InitialInterval:    10 * time.Second,
			BackoffCoefficient: 2,
			MaximumAttempts:    2,
			// A sandbox that went away is restored by the worker on the person's retry, not retried blind.
			NonRetryableErrorTypes: []string{"InvalidInput", "SpecError", "SandboxError", "BudgetReached"},
		},
	})
	e.boxes = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 10 * time.Minute,
		RetryPolicy:         &temporal.RetryPolicy{InitialInterval: 5 * time.Second, MaximumAttempts: 3},
	})
	return e
}

func (e *engine) stage(n int) *StageState {
	if e.st.Stages[n] == nil {
		e.st.Stages[n] = &StageState{Status: "pending"}
	}
	return e.st.Stages[n]
}

func (e *engine) def(n int) (StageDef, int, bool) {
	for i, d := range e.stages {
		if d.Number == n {
			return d, i, true
		}
	}
	return StageDef{}, 0, false
}

func (e *engine) jump(n int) {
	if _, i, ok := e.def(n); ok {
		e.st.Cursor = i
	}
	e.rewind = nil
}

func (e *engine) inputsChanged(def StageDef) bool {
	ss := e.stage(def.Number)
	for _, d := range def.Deps {
		if _, _, ok := e.def(d); !ok {
			continue
		}
		if ss.Inputs[d] != e.stage(d).Approved {
			return true
		}
	}
	return false
}

func (e *engine) pauses(n int) bool {
	switch e.st.Mode {
	case Autopilot:
		return false
	case "custom":
		return slices.Contains(e.st.PauseAfter, n)
	default:
		// Review: every stage a person checks; automatic stages (gate "auto") move on unless they say stop.
		d, _, _ := e.def(n)
		gate := d.Gate
		if e.in.Flow == Lean && e.story == "" && (n == 0 || n == 4) &&
			workflow.GetVersion(e.ctx, "lean-gates-research-and-tech-plan", workflow.DefaultVersion, 1) == workflow.DefaultVersion {
			// Lean runs started before: the brief (0) was approved and the technical stories (4) moved on by
			// themselves. Their history recorded that, so replay keeps it.
			gate = map[int]string{0: "", 4: "auto"}[n]
		}
		return gate != "auto"
	}
}

func (e *engine) newID() string {
	var id string
	_ = workflow.SideEffect(e.ctx, func(workflow.Context) any { return uuid.NewString() }).Get(&id)
	return id
}

func (e *engine) setStatus(stage int, status, msg string) error {
	e.stage(stage).Status = status
	runStatus := map[string]string{"needs_input": "needs_input", "waiting": "waiting", "failed": "waiting"}[status]
	if runStatus == "" {
		runStatus = "running"
	}
	if status == "skipped" || status == "stale" {
		runStatus = ""
	}
	if runStatus != "" {
		e.status = runStatus
	}
	name := ""
	agent := ""
	for _, d := range append(slices.Clone(runStagesFor(e.in.Flow)), storyStagesFor(e.in.Flow)...) {
		if d.Number == stage {
			name, agent = d.Name, d.Agent
		}
	}
	return workflow.ExecuteActivity(e.db, e.a.SetStageStatus, activities.SetStageStatusInput{
		RunID: e.in.RunID, StoryID: e.story, Stage: stage, Name: name, Agent: agent, Status: status, RunStatus: runStatus, Error: msg,
	}).Get(e.ctx, nil)
}

// runStage takes one stage from readiness check to an approved version, or returns rejected / rewound.
func (e *engine) runStage(def StageDef) (outcome, error) {
	ss := e.stage(def.Number)
	for {
		if e.rejected {
			return rejected, nil
		}
		if e.rewind != nil {
			return rewound, nil
		}
		if ss.PendingEdit != nil {
			// A person edited this stage's output: that becomes the candidate version, no agent run.
			summary := ss.EditNote
			if summary == "" {
				summary = "Edited by " + ss.EditUser
			}
			edited := e.recheck(def, ss.PendingEdit)
			if err := e.saveVersion(def, activities.SaveVersionInput{Source: "human", Output: edited, CreatedBy: ss.EditUser, Summary: summary, Reason: ss.EditNote}); err != nil {
				return 0, err
			}
			// The edit was made against the inputs as they are now, so it doesn't need redoing for them.
			ss.Inputs = e.depVersions(def)
			ss.PendingEdit, ss.EditUser, ss.EditNote = nil, "", ""
		} else {
			inputs, err := e.loadInputs(def)
			if err != nil {
				return 0, err
			}
			ready, err := e.preflight(def, inputs)
			if err != nil {
				return 0, err
			}
			if !ready {
				continue // resolved, rejected or rewound; the loop re-checks
			}
			ok, err := e.runAgent(def, inputs)
			if err != nil {
				return 0, err
			}
			if !ok {
				continue
			}
		}
		res, again, err := e.checkpoint(def)
		if err != nil || !again {
			return res, err
		}
	}
}

func (e *engine) loadInputs(def StageDef) (activities.Inputs, error) {
	var in activities.Inputs
	err := workflow.ExecuteActivity(e.db, e.a.LoadInputs, activities.LoadInputsInput{RunID: e.in.RunID, StoryID: e.story, Stage: def.Number, Deps: def.Deps}).Get(e.ctx, &in)
	in.Flow = e.in.Flow
	return in, err
}

// recheck works out a templated stage's code checks again on a person's edit (the PRD's product readiness), so the
// scores people see match what they wrote. No model runs. If it fails, the edit is saved as it was.
func (e *engine) recheck(def StageDef, edited json.RawMessage) json.RawMessage {
	if def.Template == "" || workflow.GetVersion(e.ctx, "recheck-after-edit", workflow.DefaultVersion, 1) == workflow.DefaultVersion {
		return edited
	}
	inputs, err := e.loadInputs(def)
	if err != nil {
		return edited
	}
	var out json.RawMessage
	err = workflow.ExecuteActivity(e.agent, ActStageRecheck, StepInput{
		RunID: e.in.RunID, Stage: def.Number, Agent: def.Agent, Template: def.Template, Inputs: inputs, Previous: edited,
	}).Get(e.ctx, &out)
	if err != nil || len(out) == 0 || string(out) == "null" {
		workflow.GetLogger(e.ctx).Warn("recheck after edit failed; saving the edit as it is", "stage", def.Number, "error", err)
		return edited
	}
	return out
}

// preflight runs the stage's readiness check. Returns true when the agent may run.
func (e *engine) preflight(def StageDef, inputs activities.Inputs) (bool, error) {
	ss := e.stage(def.Number)
	if err := e.setStatus(def.Number, "checking", ""); err != nil {
		return false, err
	}
	var rep activities.ReadinessReport
	err := workflow.ExecuteActivity(e.agent, ActPreflight, activities.PreflightInput{
		RunID: e.in.RunID, StoryID: e.story, Stage: def.Number, Agent: def.Agent, Inputs: inputs, Resolutions: ss.Resolutions,
	}).Get(e.ctx, &rep)
	if err != nil {
		// A readiness check that cannot run is itself a blocker: say so rather than skipping it.
		rep = activities.ReadinessReport{Ready: false, Items: json.RawMessage(`[{"id":"preflight.error","kind":"access","title":"The readiness check could not run","status":"fail","blocking":true,"evidence":` + jsonString(err.Error()) + `,"owner_role":"platform-admin","resolutions":["retry"]}]`), OwnerRole: "platform-admin", Summary: "Readiness check failed to run"}
	}
	rep.ID = e.newID()
	rep.RunID, rep.StoryID, rep.Stage, rep.Agent = e.in.RunID, e.story, def.Number, def.Agent
	if err := workflow.ExecuteActivity(e.db, e.a.SaveReadiness, rep).Get(e.ctx, nil); err != nil {
		return false, err
	}
	if rep.Ready {
		return true, nil
	}
	role := rep.OwnerRole
	if role == "" {
		role = def.Role
	}
	approvalID := e.newID()
	if err := e.createApproval(def, approvalID, "needs_input", role, "Needs input: "+rep.Summary, 0); err != nil {
		return false, err
	}
	if err := e.setStatus(def.Number, "needs_input", ""); err != nil {
		return false, err
	}
	for {
		ev, ok := e.waitFor(def, approvalID, false)
		if !ok {
			return false, e.closeApproval(approvalID, "superseded")
		}
		switch ev.Type {
		case "resolve", "answer", "change", "retry":
			ss.Resolutions = append(ss.Resolutions, mustJSON(map[string]any{
				"type": ev.Type, "text": ev.Text, "answers": ev.Answers, "accepted_risks": ev.AcceptedRisks, "user": ev.User,
			}))
			return false, e.closeApproval(approvalID, "resolved")
		case "edit":
			// Editing at a readiness block means editing an input; treat as a resolution note.
			ss.Resolutions = append(ss.Resolutions, mustJSON(map[string]any{"type": "edit", "text": ev.Text, "user": ev.User}))
			return false, e.closeApproval(approvalID, "resolved")
		case "reject":
			_ = e.closeApproval(approvalID, "rejected")
			e.rejected = true
			return false, nil
		}
	}
}

func (e *engine) runAgent(def StageDef, inputs activities.Inputs) (bool, error) {
	ss := e.stage(def.Number)
	if err := e.setStatus(def.Number, "running", ""); err != nil {
		return false, err
	}
	var prev json.RawMessage
	if ss.Version > 0 {
		_ = workflow.ExecuteActivity(e.db, e.a.LoadVersion, activities.LoadVersionInput{RunID: e.in.RunID, StoryID: e.story, Stage: def.Number, Version: ss.Version}).Get(e.ctx, &prev)
	}
	var res activities.AgentResult
	var err error
	if def.Template != "" {
		if def.Box {
			box, berr := e.prepareBox(def, ss)
			if berr != nil {
				return false, e.agentFailed(def, berr)
			}
			inputs.Box = box
		}
		res, err = e.runSteps(def, StepInput{
			RunID: e.in.RunID, StoryID: e.story, Stage: def.Number, Agent: def.Agent, Template: def.Template, Inputs: inputs,
			Previous: prev, Requests: mustJSON(ss.Requests), Resolutions: ss.Resolutions,
		})
	} else {
		actx := e.agent
		if def.Box {
			box, berr := e.prepareBox(def, ss)
			if berr != nil {
				return false, e.agentFailed(def, berr)
			}
			inputs.Box = box
			actx = e.long
		}
		err = workflow.ExecuteActivity(actx, ActRunStage, activities.RunStageInput{
			RunID: e.in.RunID, StoryID: e.story, Stage: def.Number, Agent: def.Agent, Inputs: inputs,
			Previous: prev, Requests: mustJSON(ss.Requests), Resolutions: ss.Resolutions,
		}).Get(e.ctx, &res)
	}
	if err != nil {
		return false, e.agentFailed(def, err)
	}
	if def.Box {
		if err := e.saveBox(def); err != nil {
			return false, e.agentFailed(def, err)
		}
	}
	ss.Stop = stopReason(res.Output)
	input := map[int]int{}
	for _, d := range def.Deps {
		input[d] = e.stage(d).Approved
	}
	ss.Inputs = input
	reason := ""
	if len(ss.Requests) > 0 {
		reason = ss.Requests[len(ss.Requests)-1].Text
	}
	if err := e.saveVersion(def, activities.SaveVersionInput{
		Source: "agent", Output: res.Output, Summary: res.Summary, Agent: res.Agent, Model: res.Model,
		ModelVersion: res.Version, SpecHash: res.SpecHash, CostUSD: res.CostUSD, LatencyMS: res.LatencyMS,
		InputVersions: input, Reason: reason, CreatedBy: res.Agent,
	}); err != nil {
		return false, err
	}
	ss.Requests = nil
	ss.Partial = nil
	return true, nil
}

// agentFailed records the failure and waits for a person to retry, change the request, or reject.
func (e *engine) agentFailed(def StageDef, cause error) error {
	msg := cause.Error()
	if err := e.setStatus(def.Number, "failed", msg); err != nil {
		return err
	}
	approvalID := e.newID()
	if err := e.createApproval(def, approvalID, "failed", def.Role, "Agent failed: "+truncate(msg, 300), 0); err != nil {
		return err
	}
	ev, ok := e.waitFor(def, approvalID, false)
	if !ok {
		return e.closeApproval(approvalID, "superseded")
	}
	switch ev.Type {
	case "reject":
		e.rejected = true
		return e.closeApproval(approvalID, "rejected")
	case "change", "answer":
		e.stage(def.Number).Requests = append(e.stage(def.Number).Requests, Request{Type: ev.Type, Text: ev.Text, Answers: ev.Answers, Parts: ev.Parts, Deviation: ev.Deviation, User: ev.User})
		// A new request changes what every section should say: write them again. A plain retry keeps them.
		e.stage(def.Number).Partial = nil
	}
	return e.closeApproval(approvalID, "resolved")
}

func (e *engine) saveVersion(def StageDef, in activities.SaveVersionInput) error {
	ss := e.stage(def.Number)
	in.RunID, in.StoryID, in.Stage, in.Version = e.in.RunID, e.story, def.Number, ss.Version+1
	if err := workflow.ExecuteActivity(e.db, e.a.SaveVersion, in).Get(e.ctx, nil); err != nil {
		return err
	}
	ss.Version = in.Version
	return nil
}

// checkpoint approves the latest version, automatically or by a person. again=true means run the stage again.
func (e *engine) checkpoint(def StageDef) (res outcome, again bool, err error) {
	ss := e.stage(def.Number)
	// A lean story's open pull request always waits for its merge on GitHub, autopilot or not: a person merges.
	if !e.pauses(def.Number) && ss.Stop == "" && e.mergeToWatch(def, true) == nil {
		return approved, false, e.approve(def, "", Autopilot)
	}
	approvalID := e.newID()
	if err := e.createApproval(def, approvalID, "approval", def.Role, truncate(ss.Stop, 300), ss.Version); err != nil {
		return 0, false, err
	}
	if err := e.setStatus(def.Number, "waiting", ""); err != nil {
		return 0, false, err
	}
	for {
		ev, ok := e.waitFor(def, approvalID, true)
		if !ok {
			return rewound, false, e.closeApproval(approvalID, "superseded")
		}
		switch ev.Type {
		case "approve":
			return approved, false, e.approve(def, approvalID, ev.User)
		case "reject":
			return rejected, false, e.closeApproval(approvalID, "rejected")
		case "change", "answer":
			ss.Requests = append(ss.Requests, Request{Type: ev.Type, Text: ev.Text, Answers: ev.Answers, Parts: ev.Parts, Deviation: ev.Deviation, User: ev.User})
			return 0, true, e.closeApproval(approvalID, "superseded")
		case "edit":
			output := ev.Output
			if e.in.Flow == Lean && def.Number == 1 && e.story == "" && workflow.GetVersion(e.ctx, "recheck-waiting-requirements", workflow.DefaultVersion, 1) == 1 {
				output = e.recheck(def, output) // the Requirements' code checks run again on a hand edit
			}
			if err := e.saveVersion(def, activities.SaveVersionInput{Source: "human", Output: output, CreatedBy: ev.User, Summary: "Edited by " + ev.User, Reason: ev.Text}); err != nil {
				return 0, false, err
			}
			if err := workflow.ExecuteActivity(e.db, e.a.SetApprovalVersion, activities.SetApprovalVersionInput{ApprovalID: approvalID, Version: ss.Version}).Get(e.ctx, nil); err != nil {
				return 0, false, err
			}
		}
	}
}

func (e *engine) approve(def StageDef, approvalID, user string) error {
	ss := e.stage(def.Number)
	if err := workflow.ExecuteActivity(e.db, e.a.ApproveVersion, activities.ApproveVersionInput{
		RunID: e.in.RunID, StoryID: e.story, Stage: def.Number, Version: ss.Version, ApprovalID: approvalID, User: user,
	}).Get(e.ctx, nil); err != nil {
		return err
	}
	ss.Approved = ss.Version
	ss.Status = "done"
	ss.Resolutions = nil
	ss.Stop = ""
	return nil
}

func (e *engine) createApproval(def StageDef, id, kind, role, summary string, version int) error {
	return workflow.ExecuteActivity(e.db, e.a.CreateApproval, activities.CreateApprovalInput{
		ApprovalID: id, RunID: e.in.RunID, StoryID: e.story, Stage: def.Number, Kind: kind, Role: role, Summary: summary, Version: version,
	}).Get(e.ctx, nil)
}

func (e *engine) closeApproval(id, status string) error {
	return workflow.ExecuteActivity(e.db, e.a.CloseApproval, activities.CloseApprovalInput{ApprovalID: id, Status: status}).Get(e.ctx, nil)
}

// waitFor blocks until an event for this stage arrives. ok=false means the run rewound to an earlier stage.
// atCheckpoint enables auto-approval when the mode changes so that this stage no longer pauses.
func (e *engine) waitFor(def StageDef, approvalID string, atCheckpoint bool) (Event, bool) {
	timerCtx, cancel := workflow.WithCancel(e.ctx)
	defer cancel()
	timer := workflow.NewTimer(timerCtx, ApprovalTimeout)
	pr := e.mergeToWatch(def, atCheckpoint)
	for {
		var ev Event
		timedOut, poll := false, false
		sel := workflow.NewSelector(e.ctx)
		sel.AddReceive(e.events, func(c workflow.ReceiveChannel, _ bool) { c.Receive(e.ctx, &ev) })
		sel.AddFuture(timer, func(workflow.Future) { timedOut = true })
		var pollCancel workflow.CancelFunc
		if pr != nil {
			var pctx workflow.Context
			pctx, pollCancel = workflow.WithCancel(e.ctx)
			sel.AddFuture(workflow.NewTimer(pctx, PRPollInterval), func(workflow.Future) { poll = true })
		}
		sel.Select(e.ctx)
		if pollCancel != nil {
			pollCancel()
		}
		if poll {
			var st gitbroker.PRState
			if err := workflow.ExecuteActivity(e.boxes, e.code.PRState, *pr).Get(e.ctx, &st); err != nil {
				workflow.GetLogger(e.ctx).Warn("couldn't ask GitHub about the pull request; asking again later", "error", err)
				continue
			}
			if b := e.st.Box; b != nil && b.Branch != "" && st.Branch != b.Branch {
				workflow.GetLogger(e.ctx).Warn("the pull request GitHub answered for isn't the story's; ignoring it", "branch", st.Branch)
				continue
			}
			switch st.State {
			case "merged":
				return Event{Type: "approve", ApprovalID: approvalID, User: "github", Text: "Merged on GitHub"}, true
			case "closed":
				return Event{Type: "reject", ApprovalID: approvalID, User: "github", Text: "The pull request was closed without merging"}, true
			}
			if b := e.st.Box; st.Head != "" && b != nil && b.Head != "" && st.Head != b.Head {
				// A person pushed to the story's branch: sync the box to their commits, run the tests and checks
				// again, and keep the same pull request.
				e.st.Sync = true
				push := Event{Type: "change", Stage: 9, StoryID: e.story, User: "github",
					Text: "New commits were pushed to " + b.Branch + " (now at " + st.Head[:7] + "). The box now has them: " +
						"check the tests still cover the story and pass, keeping the person's changes."}
				if e.routeEarlier(push) {
					return Event{}, false
				}
			}
			continue
		}
		if timedOut {
			// Nobody answered in 7 days: treat as a rejection so the run doesn't hang forever.
			return Event{Type: "reject", User: "system", Text: "timed out"}, true
		}
		if e.global(ev) {
			if e.rewind != nil {
				return Event{}, false // the plan changed under this story: go back to its code
			}
			if atCheckpoint && !e.pauses(def.Number) && e.stage(def.Number).Stop == "" {
				return Event{Type: "approve", ApprovalID: approvalID, User: Autopilot}, true
			}
			continue
		}
		if e.forward(ev) {
			continue
		}
		if ev.Stage < def.Number && e.routeEarlier(ev) {
			return Event{}, false
		}
		if ev.Stage > def.Number && e.queueLater(ev) {
			continue
		}
		if ev.Stage != def.Number {
			workflow.GetLogger(e.ctx).Warn("ignoring event for another stage", "stage", ev.Stage, "type", ev.Type)
			continue
		}
		if (ev.Type == "approve" || ev.Type == "reject") && ev.ApprovalID != approvalID {
			workflow.GetLogger(e.ctx).Warn("ignoring decision for another approval", "approval_id", ev.ApprovalID)
			continue
		}
		return ev, true
	}
}

// mergeToWatch is the pull request a lean story's merge checkpoint watches on GitHub, or nil: Shipyard moves on
// when a person merges it there (through the merge queue too), without anyone approving it again here.
func (e *engine) mergeToWatch(def StageDef, atCheckpoint bool) *activities.PRStateInput {
	b := e.st.Box
	if !atCheckpoint || def.Number != 12 || e.story == "" || e.in.Flow != Lean || b == nil || b.PR == nil || b.PR.Number < 1 || !b.GitHub {
		return nil
	}
	return &activities.PRStateInput{Owner: b.Owner, Name: b.Name, Number: b.PR.Number}
}

// global handles pause, resume and mode changes. Returns true if the event was one of them.
func (e *engine) global(ev Event) bool {
	switch ev.Type {
	case "pause":
		e.st.Paused = true
	case "resume":
		e.st.Paused = false
	case "mode":
		if ev.Mode != "" {
			e.st.Mode = ev.Mode
		}
		e.st.PauseAfter = ev.PauseAfter
		if e.st.Mode == "custom" && len(e.st.PauseAfter) == 0 {
			e.st.PauseAfter = defaultPauses(e.in.Flow)
		}
	case "hold", "release", "replanned":
		if e.story == "" {
			return false
		}
		e.planChanged(ev)
		return true // the story's own, not the run's controls
	default:
		return false
	}
	_ = workflow.ExecuteActivity(e.db, e.a.SetRunControl, activities.SetRunControlInput{
		RunID: e.in.RunID, Mode: e.st.Mode, PauseAfter: e.st.PauseAfter, Paused: e.st.Paused,
	}).Get(e.ctx, nil)
	return true
}

// routeEarlier records a change or edit for an earlier, already-run stage and rewinds to it.
func (e *engine) routeEarlier(ev Event) bool {
	if _, _, ok := e.def(ev.Stage); !ok {
		return false
	}
	ss := e.stage(ev.Stage)
	switch ev.Type {
	case "change", "answer":
		ss.Requests = append(ss.Requests, Request{Type: ev.Type, Text: ev.Text, Answers: ev.Answers, Parts: ev.Parts, Deviation: ev.Deviation, User: ev.User})
	case "edit":
		ss.PendingEdit, ss.EditUser, ss.EditNote = ev.Output, ev.User, ev.Text
	default:
		return false
	}
	n := ev.Stage
	e.rewind = &n
	return true
}

// queueLater keeps a change or edit for a stage after the current one, so a change plan (the PRD, then Design) can
// be sent at once: the later stage applies it when its turn comes, instead of the request being dropped.
func (e *engine) queueLater(ev Event) bool {
	if _, _, ok := e.def(ev.Stage); !ok {
		return false
	}
	ss := e.stage(ev.Stage)
	switch ev.Type {
	case "change", "answer":
		ss.Requests = append(ss.Requests, Request{Type: ev.Type, Text: ev.Text, Answers: ev.Answers, Parts: ev.Parts, Deviation: ev.Deviation, User: ev.User})
	case "edit":
		ss.PendingEdit, ss.EditUser, ss.EditNote = ev.Output, ev.User, ev.Text
	default:
		return false
	}
	return true
}

// depVersions are the approved versions of a stage's inputs right now.
func (e *engine) depVersions(def StageDef) map[int]int {
	input := map[int]int{}
	for _, d := range def.Deps {
		input[d] = e.stage(d).Approved
	}
	return input
}

// drain applies events that arrived while an activity was running.
func (e *engine) drain() {
	for {
		var ev Event
		if !e.events.ReceiveAsync(&ev) {
			return
		}
		if e.global(ev) || e.forward(ev) {
			continue
		}
		cur := -1
		if e.st.Cursor < len(e.stages) {
			cur = e.stages[e.st.Cursor].Number
		}
		// While moving back to an earlier stage, every stage from there on runs again, so events for them are kept.
		if e.rewind != nil && ev.Stage >= *e.rewind && e.queueLater(ev) {
			continue
		}
		if ev.Stage < cur && e.routeEarlier(ev) {
			continue
		}
		if ev.Stage > cur && e.queueLater(ev) {
			continue
		}
		if ev.Stage == cur && (ev.Type == "change" || ev.Type == "answer") {
			e.stage(cur).Requests = append(e.stage(cur).Requests, Request{Type: ev.Type, Text: ev.Text, Answers: ev.Answers, Parts: ev.Parts, Deviation: ev.Deviation, User: ev.User})
		}
	}
}

func (e *engine) waitResume() {
	for e.st.Paused || e.st.Held {
		var ev Event
		e.events.Receive(e.ctx, &ev)
		if e.global(ev) || e.forward(ev) {
			continue
		}
		if ev.Type == "change" || ev.Type == "answer" || ev.Type == "edit" {
			e.routeEarlier(ev)
		}
	}
}

func (e *engine) finish(status string) (string, error) {
	e.status = status
	if e.story != "" {
		return status, nil // the run finishes in the parent, after every story
	}
	err := workflow.ExecuteActivity(e.db, e.a.FinishRun, activities.FinishRunInput{RunID: e.in.RunID, RunStatus: status}).Get(e.ctx, nil)
	return status, err
}

// stopReason is the output's "stop" text: why a person must look before the stage moves on.
func stopReason(out json.RawMessage) string {
	var o struct {
		Stop string `json:"stop"`
	}
	if json.Unmarshal(out, &o) != nil {
		return ""
	}
	return o.Stop
}

func mustJSON(v any) json.RawMessage {
	b, _ := json.Marshal(v)
	return b
}

func jsonString(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}

func truncate(s string, n int) string {
	if len([]rune(s)) <= n {
		return s
	}
	return string([]rune(s)[:n]) + "…"
}
