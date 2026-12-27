package workflows

import (
	"encoding/json"
	"fmt"
	"strings"

	"go.temporal.io/sdk/workflow"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

// A stage with a template runs as separate Temporal steps instead of one agent call: prepare (plan and research), one
// step per template section (written, checked in code, and redone with the problems found), then finish (assemble,
// check nothing is missing, follow-on drafts). Small models skip parts of a big answer; one section at a time, each
// checked before the next, they can't. Finished sections are kept in the stage state, so a retry continues from them.
const (
	ActStagePrepare = "stage_prepare"
	ActStageSection = "stage_section"
	ActStageFinish  = "stage_finish"
	ActStageRecheck = "stage_recheck" // a person's edit: work out the code checks again, no model call
	// MaxSectionAttempts is the first try plus two redos with the problems found.
	MaxSectionAttempts = 3
)

// StepInput is what agent-runtime's stage_prepare, stage_section and stage_finish receive.
type StepInput struct {
	RunID       string                     `json:"run_id"`
	Stage       int                        `json:"stage"`
	Agent       string                     `json:"agent"`
	Template    string                     `json:"template"`
	Inputs      activities.Inputs          `json:"inputs"`
	Previous    json.RawMessage            `json:"previous,omitempty"`
	Requests    json.RawMessage            `json:"requests"`
	Resolutions []json.RawMessage          `json:"resolutions"`
	Key         string                     `json:"key,omitempty"`
	Context     json.RawMessage            `json:"context,omitempty"`
	Done        map[string]json.RawMessage `json:"done,omitempty"`
	Problems    []string                   `json:"problems,omitempty"`
}

// StepCall is what one step reports about its model calls.
type StepCall struct {
	Model     string  `json:"model"`
	CostUSD   float64 `json:"cost_usd"`
	LatencyMS int     `json:"latency_ms"`
}

type StepSection struct {
	Key   string `json:"key"`
	Title string `json:"title"`
}

type PrepareResult struct {
	Context  json.RawMessage `json:"context"`
	Sections []StepSection   `json:"sections"`
	// Keep is sections a revision doesn't touch, carried over from the previous version unchanged.
	Keep map[string]json.RawMessage `json:"keep,omitempty"`
	Call *StepCall                  `json:"call"`
}

type SectionResult struct {
	Key      string          `json:"key"`
	OK       bool            `json:"ok"`
	Output   json.RawMessage `json:"output"`
	Problems []string        `json:"problems"`
	Call     *StepCall       `json:"call"`
}

// StepState is one step as people see it on the run page.
type StepState struct {
	Key      string   `json:"key"`
	Title    string   `json:"title"`
	Status   string   `json:"status"` // pending | writing | redoing | done | kept | failed
	Attempts int      `json:"attempts,omitempty"`
	Problems []string `json:"problems,omitempty"`
}

// Partial is a templated stage's work so far, kept until the stage's version is saved.
type Partial struct {
	Context   json.RawMessage            `json:"context"`
	Sections  []StepSection              `json:"sections"`
	Done      map[string]json.RawMessage `json:"done"`
	CostUSD   float64                    `json:"cost_usd"`
	LatencyMS int                        `json:"latency_ms"`
	Model     string                     `json:"model,omitempty"`
}

const (
	researchStep = "research"
	finishStep   = "finish"
)

func (p *Partial) add(c *StepCall) {
	if c != nil {
		p.CostUSD += c.CostUSD
		p.LatencyMS += c.LatencyMS
		if c.Model != "" {
			p.Model = c.Model
		}
	}
}

func (e *engine) saveSteps(def StageDef) error {
	return workflow.ExecuteActivity(e.db, e.a.SetStageSteps, activities.SetStageStepsInput{
		RunID: e.in.RunID, Stage: def.Number, Steps: mustJSON(e.stage(def.Number).Steps),
	}).Get(e.ctx, nil)
}

func (e *engine) step(def StageDef, key string) *StepState {
	ss := e.stage(def.Number)
	for i := range ss.Steps {
		if ss.Steps[i].Key == key {
			return &ss.Steps[i]
		}
	}
	ss.Steps = append(ss.Steps, StepState{Key: key, Status: "pending"})
	return &ss.Steps[len(ss.Steps)-1]
}

// runSteps runs a templated stage step by step and returns the finished output like a one-call stage would.
func (e *engine) runSteps(def StageDef, base StepInput) (activities.AgentResult, error) {
	ss := e.stage(def.Number)
	if ss.Partial == nil {
		ss.Partial = &Partial{Done: map[string]json.RawMessage{}}
		title := prepareTitle(def, e.in.StartFrom)
		ss.Steps = []StepState{{Key: researchStep, Title: title, Status: "pending"}}
	}
	p := ss.Partial

	if p.Context == nil {
		st := e.step(def, researchStep)
		st.Status, st.Attempts = "writing", st.Attempts+1
		if err := e.saveSteps(def); err != nil {
			return activities.AgentResult{}, err
		}
		var prep PrepareResult
		if err := workflow.ExecuteActivity(e.agent, ActStagePrepare, base).Get(e.ctx, &prep); err != nil {
			st.Status = "failed"
			_ = e.saveSteps(def)
			return activities.AgentResult{}, err
		}
		p.Context, p.Sections = prep.Context, prep.Sections
		p.add(prep.Call)
		st.Status = "done"
		for _, s := range p.Sections {
			x := e.step(def, s.Key)
			x.Title = s.Title
			if kept, ok := prep.Keep[s.Key]; ok {
				p.Done[s.Key] = kept
				x.Status = "kept"
			}
		}
		if def.FinishTitle != "" {
			e.step(def, finishStep).Title = def.FinishTitle
		}
		if err := e.saveSteps(def); err != nil {
			return activities.AgentResult{}, err
		}
	}

	for _, sec := range p.Sections {
		if _, ok := p.Done[sec.Key]; ok {
			continue
		}
		st := e.step(def, sec.Key)
		st.Attempts, st.Problems = 0, nil
		var problems []string
		for attempt := 1; ; attempt++ {
			st.Attempts, st.Status = attempt, "writing"
			if attempt > 1 {
				st.Status = "redoing"
			}
			if err := e.saveSteps(def); err != nil {
				return activities.AgentResult{}, err
			}
			in := base
			in.Key, in.Context, in.Done, in.Problems = sec.Key, p.Context, p.Done, problems
			var r SectionResult
			if err := workflow.ExecuteActivity(e.agent, ActStageSection, in).Get(e.ctx, &r); err != nil {
				st.Status = "failed"
				_ = e.saveSteps(def)
				return activities.AgentResult{}, err
			}
			p.add(r.Call)
			if r.OK {
				p.Done[sec.Key] = r.Output
				st.Status, st.Problems = "done", nil
				if err := e.saveSteps(def); err != nil {
					return activities.AgentResult{}, err
				}
				break
			}
			problems, st.Problems = r.Problems, r.Problems
			if attempt >= MaxSectionAttempts {
				st.Status = "failed"
				_ = e.saveSteps(def)
				return activities.AgentResult{}, fmt.Errorf("%s section %q still fails its checks after %d attempts: %s",
					def.Name, sec.Title, attempt, truncate(strings.Join(problems, "; "), 400))
			}
		}
	}

	var fin *StepState
	if def.FinishTitle != "" {
		fin = e.step(def, finishStep)
		fin.Status, fin.Attempts = "writing", fin.Attempts+1
		if err := e.saveSteps(def); err != nil {
			return activities.AgentResult{}, err
		}
	}
	in := base
	in.Context, in.Done = p.Context, p.Done
	var res activities.AgentResult
	if err := workflow.ExecuteActivity(e.agent, ActStageFinish, in).Get(e.ctx, &res); err != nil {
		if fin != nil {
			fin.Status = "failed"
			_ = e.saveSteps(def)
		}
		return activities.AgentResult{}, err
	}
	if fin != nil {
		fin.Status = "done"
		if err := e.saveSteps(def); err != nil {
			return activities.AgentResult{}, err
		}
	}
	res.CostUSD += p.CostUSD
	res.LatencyMS += p.LatencyMS
	if res.Model == "" {
		res.Model = p.Model
	}
	return res, nil
}

// prepareTitle names a templated stage's first step. The PRD reads whatever it's written from: the MRD, the idea
// (straight to the PRD) or the PRD a person supplied.
func prepareTitle(def StageDef, startFrom string) string {
	if def.Number == 1 {
		switch startFrom {
		case "brief":
			return "Reading the idea"
		case "prd":
			return "Reading your PRD"
		}
	}
	if def.PrepareTitle == "" {
		return "Research"
	}
	return def.PrepareTitle
}
