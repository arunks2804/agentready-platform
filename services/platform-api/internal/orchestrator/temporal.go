// Package orchestrator starts, signals and asks pipeline workflows. Names follow contracts/temporal.md.
package orchestrator

import (
	"context"
	"encoding/json"
	"time"

	"go.temporal.io/sdk/client"
)

const (
	TaskQueue    = "pipeline"
	Workflow     = "RunWorkflow"
	AskWorkflow  = "AskWorkflow"
	TaskWorkflow = "AgentTaskWorkflow"
	SignalEvent  = "event"
	askTimeout   = 3 * time.Minute
	// TaskTimeout bounds one agent task: a long model call, retried once on invalid output.
	TaskTimeout = 12 * time.Minute
)

type RunInput struct {
	RunID      string `json:"run_id"`
	Title      string `json:"title"`
	StartFrom  string `json:"start_from"`
	Brief      string `json:"brief"`
	PRD        string `json:"prd"`
	Mode       string `json:"mode"`
	PauseAfter []int  `json:"pause_after"`
	Flow       string `json:"flow"` // lean or full
	// A bug run: where the fix belongs (code, design, architecture or spec; empty: the triage agent decides) and
	// the stages platform-api copied from the feature.
	BugKind string `json:"bug_kind,omitempty"`
	Seeded  []int  `json:"seeded,omitempty"`
}

// Event is the run workflow's one signal; see contracts/temporal.md.
type Event struct {
	Type          string          `json:"type"`
	Stage         int             `json:"stage"`
	StoryID       string          `json:"story_id,omitempty"`
	ApprovalID    string          `json:"approval_id,omitempty"`
	Text          string          `json:"text,omitempty"`
	Answers       json.RawMessage `json:"answers,omitempty"`
	AcceptedRisks json.RawMessage `json:"accepted_risks,omitempty"`
	Output        json.RawMessage `json:"output,omitempty"`
	Mode          string          `json:"mode,omitempty"`
	PauseAfter    []int           `json:"pause_after,omitempty"`
	Parts         []string        `json:"parts,omitempty"`
	Deviation     json.RawMessage `json:"deviation,omitempty"`
	User          string          `json:"user"`
}

type AskInput struct {
	RunID    string          `json:"run_id"`
	StoryID  string          `json:"story_id,omitempty"`
	Stage    int             `json:"stage"`
	Agent    string          `json:"agent"`
	Question string          `json:"question"`
	Output   json.RawMessage `json:"output"`
	History  json.RawMessage `json:"history,omitempty"`
}

type AskResult struct {
	Answer  string  `json:"answer"`
	Model   string  `json:"model"`
	CostUSD float64 `json:"cost_usd"`
}

// TaskInput is one agent task outside a run, such as proposing a design system. See contracts/temporal.md.
type TaskInput struct {
	Task  string          `json:"task"`
	Input json.RawMessage `json:"input"`
}

type TaskResult struct {
	Output  json.RawMessage `json:"output"`
	Model   string          `json:"model"`
	CostUSD float64         `json:"cost_usd"`
}

type Orchestrator interface {
	StartRun(ctx context.Context, in RunInput) error
	Signal(ctx context.Context, runID string, ev Event) error
	Ask(ctx context.Context, in AskInput) (AskResult, error)
	Task(ctx context.Context, in TaskInput) (TaskResult, error)
	// Progress is what the agent working on a run is doing now; nil when no agent is working.
	Progress(ctx context.Context, runID string) (*Progress, error)
}

// Progress is a running agent's state, from Temporal: the activity's attempt and what the agent last reported.
type Progress struct {
	Attempt     int    `json:"attempt"`                // the platform's retry of the whole stage, from 1
	MaxAttempts int    `json:"max_attempts"`           // how many times the platform tries the stage
	Try         int    `json:"try,omitempty"`          // the agent's own try within this attempt, from 1
	Tries       int    `json:"tries,omitempty"`        // how many tries the agent makes
	Note        string `json:"note,omitempty"`         // why the last try didn't work, in the agent's words
	LastFailure string `json:"last_failure,omitempty"` // why the previous attempt failed
	Since       string `json:"since,omitempty"`        // when this attempt started
}

type Temporal struct{ Client client.Client }

func WorkflowID(runID string) string { return "run-" + runID }

func (t *Temporal) StartRun(ctx context.Context, in RunInput) error {
	_, err := t.Client.ExecuteWorkflow(ctx, client.StartWorkflowOptions{ID: WorkflowID(in.RunID), TaskQueue: TaskQueue}, Workflow, in)
	return err
}

func (t *Temporal) Signal(ctx context.Context, runID string, ev Event) error {
	return t.Client.SignalWorkflow(ctx, WorkflowID(runID), "", SignalEvent, ev)
}

func (t *Temporal) Ask(ctx context.Context, in AskInput) (AskResult, error) {
	ctx, cancel := context.WithTimeout(ctx, askTimeout)
	defer cancel()
	run, err := t.Client.ExecuteWorkflow(ctx, client.StartWorkflowOptions{TaskQueue: TaskQueue, WorkflowExecutionTimeout: askTimeout}, AskWorkflow, in)
	if err != nil {
		return AskResult{}, err
	}
	var res AskResult
	err = run.Get(ctx, &res)
	return res, err
}

func (t *Temporal) Progress(ctx context.Context, runID string) (*Progress, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	desc, err := t.Client.DescribeWorkflow(ctx, WorkflowID(runID), "")
	if err != nil {
		return nil, err
	}
	d := desc.RawResponse
	for _, a := range d.GetPendingActivities() {
		if a.GetActivityType().GetName() != "run_stage" {
			continue
		}
		p := &Progress{Attempt: int(a.GetAttempt()), MaxAttempts: int(a.GetMaximumAttempts())}
		if f := a.GetLastFailure(); f != nil {
			p.LastFailure = f.GetMessage()
		}
		if ts := a.GetLastStartedTime(); ts != nil {
			p.Since = ts.AsTime().UTC().Format(time.RFC3339)
		}
		if hb := a.GetHeartbeatDetails().GetPayloads(); len(hb) > 0 {
			var beat struct {
				Try   int    `json:"try"`
				Tries int    `json:"tries"`
				Note  string `json:"note"`
			}
			if json.Unmarshal(hb[len(hb)-1].GetData(), &beat) == nil {
				p.Try, p.Tries, p.Note = beat.Try, beat.Tries, beat.Note
			}
		}
		return p, nil
	}
	return nil, nil
}

func (t *Temporal) Task(ctx context.Context, in TaskInput) (TaskResult, error) {
	ctx, cancel := context.WithTimeout(ctx, TaskTimeout)
	defer cancel()
	run, err := t.Client.ExecuteWorkflow(ctx, client.StartWorkflowOptions{TaskQueue: TaskQueue, WorkflowExecutionTimeout: TaskTimeout}, TaskWorkflow, in)
	if err != nil {
		return TaskResult{}, err
	}
	var res TaskResult
	err = run.Get(ctx, &res)
	return res, err
}
