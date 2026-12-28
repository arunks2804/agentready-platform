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
	Autopilot       = "autopilot"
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
}

// RunStages are the stages that run once per run, in order. Stage 2 designs a working prototype from the approved
// PRD with the product's combined design system. Architecture (3) and the stages after it aren't connected yet, so a
// run completes after Design.
var RunStages = []StageDef{
	{Number: 0, Key: "mrd", Name: "MRD", Agent: "research-agent", Role: "pm", Template: "mrd"},
	{Number: 1, Key: "prd", Name: "PRD", Agent: "prd-reviewer", Role: "pm", Deps: []int{0}, Template: "prd",
		PrepareTitle: "Reading the MRD", FinishTitle: "Review and product readiness"},
	{Number: 2, Key: "design", Name: "Design", Agent: "ux-designer", Role: "design-lead", Deps: []int{1}, Template: "design",
		PrepareTitle: "Planning the screens", FinishTitle: "Putting it together and checking"},
}

// DefaultPauseAfter is what "custom" starts from: the checkpoints the design calls for.
var DefaultPauseAfter = []int{0, 1, 2, 3, 4, 7, 12, 13}

type RunInput struct {
	RunID      string       `json:"run_id"`
	Title      string       `json:"title"`
	StartFrom  string       `json:"start_from"` // idea (MRD first) | brief (straight to the PRD) | prd
	Brief      string       `json:"brief"`
	PRD        string       `json:"prd"`
	Mode       string       `json:"mode"` // review | autopilot | custom
	PauseAfter []int        `json:"pause_after"`
	State      *EngineState `json:"state,omitempty"` // set when the workflow continues as new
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
}

type EngineState struct {
	Stages     map[int]*StageState `json:"stages"`
	Mode       string              `json:"mode"`
	PauseAfter []int               `json:"pause_after"`
	Paused     bool                `json:"paused"`
	Cursor     int                 `json:"cursor"`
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
	st     *EngineState
	stages []StageDef
	events workflow.ReceiveChannel
	rewind *int
	// rejected is set when a person rejects the run at a readiness block or after an agent failure.
	rejected bool
	status   string
	a        *activities.Activities
	db       workflow.Context
	agent    workflow.Context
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
	if in.State == nil && in.StartFrom != "idea" {
		if err := e.setStatus(0, "skipped", ""); err != nil {
			return "", err
		}
	}
	for e.st.Cursor < len(e.stages) {
		e.drain()
		if e.rewind != nil {
			e.jump(*e.rewind)
			continue
		}
		if workflow.GetInfo(ctx).GetContinueAsNewSuggested() {
			next := in
			next.State = e.st
			return "", workflow.NewContinueAsNewError(ctx, RunWorkflow, next)
		}
		if e.st.Paused {
			e.waitResume()
			continue
		}
		def := e.stages[e.st.Cursor]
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
	return e.finish("completed")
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
			e.st.PauseAfter = DefaultPauseAfter
		}
	}
	for _, d := range RunStages {
		if d.Number == 0 && in.StartFrom != "idea" {
			continue
		}
		e.stages = append(e.stages, d)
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
		return true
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
	for _, d := range RunStages {
		if d.Number == stage {
			name, agent = d.Name, d.Agent
		}
	}
	return workflow.ExecuteActivity(e.db, e.a.SetStageStatus, activities.SetStageStatusInput{
		RunID: e.in.RunID, Stage: stage, Name: name, Agent: agent, Status: status, RunStatus: runStatus, Error: msg,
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
	err := workflow.ExecuteActivity(e.db, e.a.LoadInputs, activities.LoadInputsInput{RunID: e.in.RunID, Stage: def.Number, Deps: def.Deps}).Get(e.ctx, &in)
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
		RunID: e.in.RunID, Stage: def.Number, Agent: def.Agent, Inputs: inputs, Resolutions: ss.Resolutions,
	}).Get(e.ctx, &rep)
	if err != nil {
		// A readiness check that cannot run is itself a blocker: say so rather than skipping it.
		rep = activities.ReadinessReport{Ready: false, Items: json.RawMessage(`[{"id":"preflight.error","kind":"access","title":"The readiness check could not run","status":"fail","blocking":true,"evidence":` + jsonString(err.Error()) + `,"owner_role":"platform-admin","resolutions":["retry"]}]`), OwnerRole: "platform-admin", Summary: "Readiness check failed to run"}
	}
	rep.ID = e.newID()
	rep.RunID, rep.Stage, rep.Agent = e.in.RunID, def.Number, def.Agent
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
		_ = workflow.ExecuteActivity(e.db, e.a.LoadVersion, activities.LoadVersionInput{RunID: e.in.RunID, Stage: def.Number, Version: ss.Version}).Get(e.ctx, &prev)
	}
	var res activities.AgentResult
	var err error
	if def.Template != "" {
		res, err = e.runSteps(def, StepInput{
			RunID: e.in.RunID, Stage: def.Number, Agent: def.Agent, Template: def.Template, Inputs: inputs,
			Previous: prev, Requests: mustJSON(ss.Requests), Resolutions: ss.Resolutions,
		})
	} else {
		err = workflow.ExecuteActivity(e.agent, ActRunStage, activities.RunStageInput{
			RunID: e.in.RunID, Stage: def.Number, Agent: def.Agent, Inputs: inputs,
			Previous: prev, Requests: mustJSON(ss.Requests), Resolutions: ss.Resolutions,
		}).Get(e.ctx, &res)
	}
	if err != nil {
		return false, e.agentFailed(def, err)
	}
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
	in.RunID, in.Stage, in.Version = e.in.RunID, def.Number, ss.Version+1
	if err := workflow.ExecuteActivity(e.db, e.a.SaveVersion, in).Get(e.ctx, nil); err != nil {
		return err
	}
	ss.Version = in.Version
	return nil
}

// checkpoint approves the latest version, automatically or by a person. again=true means run the stage again.
func (e *engine) checkpoint(def StageDef) (res outcome, again bool, err error) {
	ss := e.stage(def.Number)
	if !e.pauses(def.Number) {
		return approved, false, e.approve(def, "", Autopilot)
	}
	approvalID := e.newID()
	if err := e.createApproval(def, approvalID, "approval", def.Role, "", ss.Version); err != nil {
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
			if err := e.saveVersion(def, activities.SaveVersionInput{Source: "human", Output: ev.Output, CreatedBy: ev.User, Summary: "Edited by " + ev.User, Reason: ev.Text}); err != nil {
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
		RunID: e.in.RunID, Stage: def.Number, Version: ss.Version, ApprovalID: approvalID, User: user,
	}).Get(e.ctx, nil); err != nil {
		return err
	}
	ss.Approved = ss.Version
	ss.Status = "done"
	ss.Resolutions = nil
	return nil
}

func (e *engine) createApproval(def StageDef, id, kind, role, summary string, version int) error {
	return workflow.ExecuteActivity(e.db, e.a.CreateApproval, activities.CreateApprovalInput{
		ApprovalID: id, RunID: e.in.RunID, Stage: def.Number, Kind: kind, Role: role, Summary: summary, Version: version,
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
	for {
		var ev Event
		timedOut := false
		sel := workflow.NewSelector(e.ctx)
		sel.AddReceive(e.events, func(c workflow.ReceiveChannel, _ bool) { c.Receive(e.ctx, &ev) })
		sel.AddFuture(timer, func(workflow.Future) { timedOut = true })
		sel.Select(e.ctx)
		if timedOut {
			// Nobody answered in 7 days: treat as a rejection so the run doesn't hang forever.
			return Event{Type: "reject", User: "system", Text: "timed out"}, true
		}
		if e.global(ev) {
			if atCheckpoint && !e.pauses(def.Number) {
				return Event{Type: "approve", ApprovalID: approvalID, User: Autopilot}, true
			}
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
			e.st.PauseAfter = DefaultPauseAfter
		}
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
		if e.global(ev) {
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
	for e.st.Paused {
		var ev Event
		e.events.Receive(e.ctx, &ev)
		if e.global(ev) {
			continue
		}
		if ev.Type == "change" || ev.Type == "answer" || ev.Type == "edit" {
			e.routeEarlier(ev)
		}
	}
}

func (e *engine) finish(status string) (string, error) {
	e.status = status
	err := workflow.ExecuteActivity(e.db, e.a.FinishRun, activities.FinishRunInput{RunID: e.in.RunID, RunStatus: status}).Get(e.ctx, nil)
	return status, err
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
