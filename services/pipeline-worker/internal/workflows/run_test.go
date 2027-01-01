package workflows

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/testsuite"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

type harness struct {
	t   *testing.T
	env *testsuite.TestWorkflowEnvironment
	mu  sync.Mutex

	ready     map[int][]bool // per stage: readiness answers in order; default ready
	failAgent map[int]int    // per stage: fail this many agent runs first
	withPR    bool           // the fake FinishCode opens a pull request
	agentRuns map[int][]activities.RunStageInput
	versions  []activities.SaveVersionInput
	approvals []activities.CreateApprovalInput
	closed    map[string]string
	approved  []activities.ApproveVersionInput
	statuses  []activities.SetStageStatusInput
	finished  []string
	steps     map[int]*stepHarness // per stage: what the templated steps do
	sections  []StepInput          // every stage_section call, in order
	stepSaves [][]StepState
	inputs    activities.Inputs                              // what LoadInputs returns
	output    func(activities.RunStageInput) json.RawMessage // an agent's output; nil: {"ok":true}
}

// stepHarness scripts a templated stage: its sections, and per section the problems each attempt returns.
type stepHarness struct {
	sections  []StepSection
	problems  map[string][][]string // section → problems per attempt; nil or empty attempt = ok
	attempts  map[string]int
	prepares  int
	finishErr int                              // fail the finish step this many times
	keep      map[string]json.RawMessage       // sections prepare carries over unchanged
	more      map[string][]StepSection         // steps a section adds after itself
	redo      map[string][]map[string][]string // per section, per answer: steps it sends back
}

// newHarness runs the engine over the MRD and PRD stages: the engine's behaviour doesn't depend on which stage it is.
// fullHarness runs every stage the pipeline has.
func newHarness(t *testing.T) *harness {
	orig := RunStages
	RunStages = RunStages[:2]
	t.Cleanup(func() { RunStages = orig })
	return harnessFor(t)
}

func fullHarness(t *testing.T) *harness { return harnessFor(t) }

func harnessFor(t *testing.T) *harness {
	var s testsuite.WorkflowTestSuite
	h := &harness{t: t, env: s.NewTestWorkflowEnvironment(), ready: map[int][]bool{}, failAgent: map[int]int{},
		agentRuns: map[int][]activities.RunStageInput{}, closed: map[string]string{}, steps: map[int]*stepHarness{}}
	var a *activities.Activities
	h.env.RegisterActivity(a)
	h.env.RegisterActivityWithOptions(func(context.Context, activities.PreflightInput) (activities.ReadinessReport, error) {
		return activities.ReadinessReport{}, nil
	}, activity.RegisterOptions{Name: ActPreflight})
	h.env.RegisterActivityWithOptions(func(context.Context, activities.RunStageInput) (activities.AgentResult, error) {
		return activities.AgentResult{}, nil
	}, activity.RegisterOptions{Name: ActRunStage})
	h.env.RegisterActivityWithOptions(func(context.Context, StepInput) (PrepareResult, error) { return PrepareResult{}, nil },
		activity.RegisterOptions{Name: ActStagePrepare})
	h.env.RegisterActivityWithOptions(func(context.Context, StepInput) (SectionResult, error) { return SectionResult{}, nil },
		activity.RegisterOptions{Name: ActStageSection})
	h.env.RegisterActivityWithOptions(func(context.Context, StepInput) (activities.AgentResult, error) {
		return activities.AgentResult{}, nil
	}, activity.RegisterOptions{Name: ActStageFinish})
	h.env.RegisterActivityWithOptions(func(_ context.Context, in StepInput) (json.RawMessage, error) {
		return in.Previous, nil
	}, activity.RegisterOptions{Name: ActStageRecheck})
	h.env.RegisterActivityWithOptions(func(context.Context, TaskInput) (TaskResult, error) { return TaskResult{}, nil },
		activity.RegisterOptions{Name: ActAgentTask})

	h.env.OnActivity(a.SetStageStatus, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.SetStageStatusInput) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		h.statuses = append(h.statuses, in)
		return nil
	})
	h.inputs = activities.Inputs{Title: "t"}
	h.env.OnActivity(a.LoadInputs, mock.Anything, mock.Anything).Return(func(context.Context, activities.LoadInputsInput) (activities.Inputs, error) {
		return h.inputs, nil
	})
	h.env.OnActivity(a.LoadVersion, mock.Anything, mock.Anything).Return(json.RawMessage(`{"prev":true}`), nil)
	h.env.OnActivity(a.SaveReadiness, mock.Anything, mock.Anything).Return(nil)
	h.env.OnActivity(a.SaveVersion, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.SaveVersionInput) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		h.versions = append(h.versions, in)
		return nil
	})
	h.env.OnActivity(a.ApproveVersion, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.ApproveVersionInput) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		h.approved = append(h.approved, in)
		return nil
	})
	h.env.OnActivity(a.CreateApproval, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.CreateApprovalInput) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		h.approvals = append(h.approvals, in)
		return nil
	})
	h.env.OnActivity(a.CloseApproval, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.CloseApprovalInput) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		h.closed[in.ApprovalID] = in.Status
		return nil
	})
	h.env.OnActivity(a.SetApprovalVersion, mock.Anything, mock.Anything).Return(nil)
	h.env.OnActivity(a.SetRunControl, mock.Anything, mock.Anything).Return(nil)
	h.env.OnActivity(a.FinishRun, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.FinishRunInput) error {
		h.finished = append(h.finished, in.RunStatus)
		return nil
	})
	h.env.OnActivity(ActPreflight, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.PreflightInput) (activities.ReadinessReport, error) {
		h.mu.Lock()
		defer h.mu.Unlock()
		ready := true
		if q := h.ready[in.Stage]; len(q) > 0 {
			ready, h.ready[in.Stage] = q[0], q[1:]
		}
		if ready {
			return activities.ReadinessReport{Ready: true, Items: json.RawMessage(`[]`)}, nil
		}
		return activities.ReadinessReport{Ready: false, Summary: "missing goals", OwnerRole: "pm",
			Items: json.RawMessage(`[{"id":"prd.goals","blocking":true}]`)}, nil
	})
	h.env.OnActivity(a.SetStageSteps, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.SetStageStepsInput) error {
		h.mu.Lock()
		defer h.mu.Unlock()
		var st []StepState
		_ = json.Unmarshal(in.Steps, &st)
		h.stepSaves = append(h.stepSaves, st)
		return nil
	})
	h.env.OnActivity(ActStagePrepare, mock.Anything, mock.Anything).Return(func(_ context.Context, in StepInput) (PrepareResult, error) {
		h.mu.Lock()
		defer h.mu.Unlock()
		sh := h.stepsFor(in.Stage)
		sh.prepares++
		return PrepareResult{Context: json.RawMessage(`{"sources":[]}`), Sections: sh.sections, Keep: sh.keep, Call: &StepCall{CostUSD: 0.001}}, nil
	})
	h.env.OnActivity(ActStageSection, mock.Anything, mock.Anything).Return(func(_ context.Context, in StepInput) (SectionResult, error) {
		h.mu.Lock()
		defer h.mu.Unlock()
		sh := h.stepsFor(in.Stage)
		h.sections = append(h.sections, in)
		n := sh.attempts[in.Key]
		sh.attempts[in.Key] = n + 1
		if q := sh.problems[in.Key]; n < len(q) && len(q[n]) > 0 {
			return SectionResult{Key: in.Key, Problems: q[n], Call: &StepCall{CostUSD: 0.001}}, nil
		}
		r := SectionResult{Key: in.Key, OK: true, Output: json.RawMessage(`{"text":"` + in.Key + `"}`), Call: &StepCall{CostUSD: 0.001}}
		r.More = sh.more[in.Key]
		if q := sh.redo[in.Key]; len(q) > 0 {
			r.Redo, sh.redo[in.Key] = q[0], q[1:]
		}
		return r, nil
	})
	h.env.OnActivity(ActStageFinish, mock.Anything, mock.Anything).Return(func(_ context.Context, in StepInput) (activities.AgentResult, error) {
		return h.finishStage(activities.RunStageInput{RunID: in.RunID, Stage: in.Stage, Agent: in.Agent, Inputs: in.Inputs,
			Previous: in.Previous, Requests: in.Requests, Resolutions: in.Resolutions}, h.stepsFor(in.Stage))
	})
	h.env.OnActivity(ActRunStage, mock.Anything, mock.Anything).Return(func(_ context.Context, in activities.RunStageInput) (activities.AgentResult, error) {
		return h.finishStage(in, nil)
	})
	return h
}

// stepsFor returns a stage's step script; by default two sections that pass first time. Call with h.mu held.
func (h *harness) stepsFor(stage int) *stepHarness {
	sh := h.steps[stage]
	if sh == nil {
		sh = &stepHarness{sections: []StepSection{{Key: "problem", Title: "Problem"}, {Key: "summary", Title: "Summary"}},
			problems: map[string][][]string{}}
		h.steps[stage] = sh
	}
	if sh.attempts == nil {
		sh.attempts = map[string]int{}
	}
	return sh
}

// finishStage is the agent's last step: a templated stage's finish, or a one-call stage's run.
func (h *harness) finishStage(in activities.RunStageInput, sh *stepHarness) (activities.AgentResult, error) {
	{
		h.mu.Lock()
		defer h.mu.Unlock()
		h.agentRuns[in.Stage] = append(h.agentRuns[in.Stage], in)
		if sh != nil && sh.finishErr > 0 {
			sh.finishErr--
			return activities.AgentResult{}, temporal.NewNonRetryableApplicationError("model down", "GatewayError", nil)
		}
		if h.failAgent[in.Stage] > 0 {
			h.failAgent[in.Stage]--
			return activities.AgentResult{}, temporal.NewNonRetryableApplicationError("model down", "GatewayError", nil)
		}
		out := json.RawMessage(`{"ok":true}`)
		if h.output != nil {
			out = h.output(in)
		}
		return activities.AgentResult{Agent: "a", Output: out, Summary: "sum", Model: "m", CostUSD: 0.01}, nil
	}
}

// lastApproval returns the latest inbox item of a kind.
func (h *harness) lastApproval(kind string) activities.CreateApprovalInput {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i := len(h.approvals) - 1; i >= 0; i-- {
		if h.approvals[i].Kind == kind {
			return h.approvals[i]
		}
	}
	h.t.Fatalf("no %s approval yet", kind)
	return activities.CreateApprovalInput{}
}

func (h *harness) at(d time.Duration, fn func()) { h.env.RegisterDelayedCallback(fn, d) }

func (h *harness) send(ev Event) { h.env.SignalWorkflow(SignalEvent, ev) }

func (h *harness) approve(stage int) {
	h.send(Event{Type: "approve", Stage: stage, ApprovalID: h.lastApproval("approval").ApprovalID, User: "priya"})
}

func (h *harness) result() string {
	require.True(h.t, h.env.IsWorkflowCompleted())
	require.NoError(h.t, h.env.GetWorkflowError())
	var out string
	require.NoError(h.t, h.env.GetWorkflowResult(&out))
	return out
}

func prdRun(mode string) RunInput {
	return RunInput{RunID: "r1", Title: "t", StartFrom: "prd", PRD: "# PRD", Mode: mode}
}

func TestReviewModeApprovesEachStage(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	require.Equal(t, "skipped", h.statuses[0].Status, "stage 0 is skipped when the run starts from a PRD")
	require.Len(t, h.agentRuns[1], 1)
	require.Len(t, h.approvals, 1)
	require.Equal(t, "pm", h.approvals[0].Role)
	require.Equal(t, 1, h.approvals[0].Version)
	require.Equal(t, []string{"completed"}, h.finished)
}

func TestAutopilotRunsEndToEndWithoutApprovals(t *testing.T) {
	h := newHarness(t)
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", StartFrom: "idea", Brief: "receipts", Mode: Autopilot})
	require.Equal(t, "completed", h.result())
	require.Empty(t, h.approvals)
	require.Len(t, h.approved, 2)
	require.Equal(t, Autopilot, h.approved[0].User)
}

func TestCustomModePausesOnlyWhereAsked(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", StartFrom: "idea", Brief: "b", Mode: "custom", PauseAfter: []int{1}})
	require.Equal(t, "completed", h.result())
	require.Len(t, h.approvals, 1)
	require.Equal(t, 1, h.approvals[0].Stage)
}

func TestReadinessBlocksUntilResolved(t *testing.T) {
	h := newHarness(t)
	h.ready[1] = []bool{false, true}
	h.at(time.Minute, func() {
		require.Empty(t, h.agentRuns[1], "the agent must not run while its readiness check is blocked")
		ni := h.lastApproval("needs_input")
		require.Equal(t, "pm", ni.Role)
		h.send(Event{Type: "resolve", Stage: 1, Text: "Goal: cut tickets by 30%", User: "priya"})
	})
	h.at(time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	require.Equal(t, "resolved", h.closed[h.lastApproval("needs_input").ApprovalID])
	require.Len(t, h.agentRuns[1], 1)
	require.Len(t, h.agentRuns[1][0].Resolutions, 1, "the resolution is passed to the agent")
}

func TestReadinessBlocksInAutopilotToo(t *testing.T) {
	h := newHarness(t)
	h.ready[1] = []bool{false, true}
	h.at(time.Minute, func() { h.send(Event{Type: "resolve", Stage: 1, Text: "answer", User: "priya"}) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun(Autopilot))
	require.Equal(t, "completed", h.result())
	require.Len(t, h.approvals, 1)
	require.Equal(t, "needs_input", h.approvals[0].Kind)
}

func TestChangeRequestCreatesNewVersion(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.send(Event{Type: "change", Stage: 1, Text: "Add a non-goal about refunds", User: "priya"}) })
	h.at(2*time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[1], 2)
	var reqs []Request
	require.NoError(t, json.Unmarshal(h.agentRuns[1][1].Requests, &reqs))
	require.Equal(t, "Add a non-goal about refunds", reqs[0].Text)
	require.JSONEq(t, `{"prev":true}`, string(h.agentRuns[1][1].Previous), "the agent sees its previous output")
	require.Equal(t, 2, h.versions[1].Version)
	require.Equal(t, "Add a non-goal about refunds", h.versions[1].Reason)
	require.Equal(t, 2, h.approved[0].Version)
}

func TestChangeToEarlierStageRewindsAndMarksLaterStale(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.approve(0) })
	// At stage 1's checkpoint, ask for a change to the MRD.
	h.at(2*time.Hour, func() { h.send(Event{Type: "change", Stage: 0, Text: "Add competitor X", User: "priya"}) })
	h.at(3*time.Hour, func() { h.approve(0) })
	h.at(4*time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", StartFrom: "idea", Brief: "b", Mode: "review"})
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[0], 2)
	require.Len(t, h.agentRuns[1], 2, "stage 1 re-runs because its input changed")
	var reqs []Request
	require.NoError(t, json.Unmarshal(h.agentRuns[1][1].Requests, &reqs))
	require.Equal(t, "inputs_changed", reqs[0].Type)
	stale := false
	for _, s := range h.statuses {
		if s.Stage == 1 && s.Status == "stale" {
			stale = true
		}
	}
	require.True(t, stale)
	require.Equal(t, map[int]int{0: 2}, h.versions[len(h.versions)-1].InputVersions)
	superseded := 0
	for _, st := range h.closed {
		if st == "superseded" {
			superseded++
		}
	}
	require.Equal(t, 1, superseded, "stage 1's open approval is superseded by the rewind")
}

func TestEditAtCheckpointSavesHumanVersion(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() {
		h.send(Event{Type: "edit", Stage: 1, Output: json.RawMessage(`{"prd":"edited"}`), User: "priya", Text: "tightened goals"})
	})
	h.at(2*time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[1], 1, "an edit doesn't re-run the agent")
	require.Equal(t, "human", h.versions[1].Source)
	require.Equal(t, "priya", h.versions[1].CreatedBy)
	require.Equal(t, 2, h.approved[0].Version)
}

func TestAgentFailureWaitsForRetry(t *testing.T) {
	h := newHarness(t)
	h.failAgent[1] = 1
	h.at(time.Hour, func() {
		f := h.lastApproval("failed")
		require.Contains(t, f.Summary, "model down")
		h.send(Event{Type: "retry", Stage: 1, User: "priya"})
	})
	h.at(2*time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[1], 2)
}

func TestSwitchingToAutopilotApprovesTheOpenCheckpoint(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.send(Event{Type: "mode", Mode: Autopilot, User: "priya"}) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	require.Equal(t, Autopilot, h.approved[0].User)
}

func TestRejectEndsRun(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() {
		h.send(Event{Type: "reject", Stage: 1, ApprovalID: h.lastApproval("approval").ApprovalID, Text: "wrong product", User: "priya"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "rejected", h.result())
}

func TestDecisionForAnotherApprovalIsIgnored(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.send(Event{Type: "approve", Stage: 1, ApprovalID: "other", User: "priya"}) })
	h.at(2*time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "completed", h.result())
	require.Len(t, h.approved, 1)
}

func TestPauseHoldsTheNextStage(t *testing.T) {
	h := newHarness(t)
	h.ready[0] = []bool{true}
	h.at(time.Minute, func() { h.send(Event{Type: "pause", User: "priya"}) })
	h.at(time.Hour, func() {
		require.Empty(t, h.agentRuns[1], "a paused run doesn't start the next stage")
		h.send(Event{Type: "resume", User: "priya"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", StartFrom: "idea", Brief: "b", Mode: Autopilot})
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[1], 1)
}

func TestApprovalTimeoutRejects(t *testing.T) {
	h := newHarness(t)
	h.env.ExecuteWorkflow(RunWorkflow, prdRun("review"))
	require.Equal(t, "rejected", h.result())
}

func TestStateQuery(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() {
		v, err := h.env.QueryWorkflow(QueryState)
		require.NoError(t, err)
		var s State
		require.NoError(t, v.Get(&s))
		require.Equal(t, 1, s.Stage)
		require.Equal(t, "waiting", s.Status)
		require.Equal(t, "review", s.Mode)
		h.approve(1)
	})
	h.env.ExecuteWorkflow(RunWorkflow, prdRun(""))
	require.Equal(t, "completed", h.result())
}

var _ = errors.New

func TestDesignArchitectureAndStoriesRunAfterThePRD(t *testing.T) {
	h := fullHarness(t)
	for i := 0; i <= 4; i++ {
		h.at(time.Duration(i+1)*time.Hour, func() { h.approve(i) })
	}
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", Title: "t", StartFrom: "idea", Brief: "depot heatmap", Mode: "review"})
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[2], 1)
	require.Equal(t, "ux-designer", h.agentRuns[2][0].Agent)
	require.Equal(t, "architect", h.agentRuns[3][0].Agent)
	require.Equal(t, "planning-agent", h.agentRuns[4][0].Agent)
	require.Equal(t, "catalog-agent", h.agentRuns[5][0].Agent)
	require.Len(t, h.approvals, 5, "service discovery is automatic: no approval in review mode")
	require.Equal(t, "design-lead", h.approvals[2].Role, "the design lead approves the design")
	require.Equal(t, "tech-lead", h.approvals[3].Role)
	require.Equal(t, "pm", h.approvals[4].Role)
}

func TestAChangePlanAppliesToEachStageInOrder(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.approve(0) })
	// At stage 1's checkpoint, a chat change plan: the MRD first, then the PRD's goals only.
	h.at(2*time.Hour, func() {
		h.send(Event{Type: "change", Stage: 0, Text: "Add the over-60s segment", User: "priya"})
		h.send(Event{Type: "change", Stage: 1, Text: "Add a goal for over-60s adoption", Parts: []string{"goals"}, User: "priya"})
	})
	h.at(3*time.Hour, func() { h.approve(0) })
	h.at(4*time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", StartFrom: "idea", Brief: "b", Mode: "review"})
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[0], 2)
	require.Len(t, h.agentRuns[1], 2, "the PRD runs once more, not twice")
	var reqs []Request
	require.NoError(t, json.Unmarshal(h.agentRuns[1][1].Requests, &reqs))
	require.Len(t, reqs, 1)
	require.Equal(t, "Add a goal for over-60s adoption", reqs[0].Text, "the later stage's part of the plan was kept, not dropped")
	require.Equal(t, []string{"goals"}, reqs[0].Parts)
}

func TestUndoAllRestoresLaterStagesWithoutRerunningThem(t *testing.T) {
	h := newHarness(t)
	h.at(time.Hour, func() { h.approve(0) })
	h.at(2*time.Hour, func() {
		h.send(Event{Type: "edit", Stage: 0, Output: json.RawMessage(`{"mrd":"v1"}`), Text: "Restored v1 (undo)", User: "priya"})
		h.send(Event{Type: "edit", Stage: 1, Output: json.RawMessage(`{"prd":"v1"}`), Text: "Restored v1 (undo)", User: "priya"})
	})
	h.at(3*time.Hour, func() { h.approve(0) })
	h.at(4*time.Hour, func() { h.approve(1) })
	h.env.ExecuteWorkflow(RunWorkflow, RunInput{RunID: "r1", StartFrom: "idea", Brief: "b", Mode: "review"})
	require.Equal(t, "completed", h.result())
	require.Len(t, h.agentRuns[0], 1, "a restore doesn't run the agent")
	require.Len(t, h.agentRuns[1], 1, "the PRD is restored, not redone for the restored MRD")
	last := h.versions[len(h.versions)-1]
	require.Equal(t, "human", last.Source)
	require.Equal(t, "Restored v1 (undo)", last.Summary)
	require.JSONEq(t, `{"prd":"v1"}`, string(last.Output))
}

// Every stage's agent has a spec file: the readiness check loads it before the stage runs, so a missing one stops a
// real run at that stage (the fakes in these tests never load it).
func TestEveryStageAgentHasASpecFile(t *testing.T) {
	for _, stages := range [][]StageDef{RunStages, LeanRunStages, StoryStages} {
		for _, d := range stages {
			_, err := os.Stat(filepath.Join("..", "..", "..", "..", "agents", d.Agent+".md"))
			require.NoError(t, err, "stage %d (%s) names agent %q, which has no agents/%s.md", d.Number, d.Name, d.Agent, d.Agent)
		}
	}
}
