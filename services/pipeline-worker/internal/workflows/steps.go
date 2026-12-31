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
	StoryID     string                     `json:"story_id,omitempty"` // a story's stage (6 to 14)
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
	// More is steps this one adds right after itself (the Design plan adds one step per screen).
	More []StepSection `json:"more,omitempty"`
	// Redo sends earlier, finished steps back with these problems (a review sending screens back). It's honoured
	// once per step: the step that asked runs again afterwards, and its second answer stands.
	Redo map[string][]string `json:"redo,omitempty"`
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
	// Seeds are problems a step starts with when it's sent back; Rounds counts how often each step sent others back.
	Seeds  map[string][]string `json:"seeds,omitempty"`
	Rounds map[string]int      `json:"rounds,omitempty"`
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
		if err := workflow.ExecuteActivity(e.stepCtx(def), ActStagePrepare, base).Get(e.ctx, &prep); err != nil {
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

	for i := 0; i < len(p.Sections); i++ {
		sec := p.Sections[i]
		if _, ok := p.Done[sec.Key]; ok {
			continue
		}
		st := e.step(def, sec.Key)
		st.Attempts, st.Problems = 0, nil
		problems := p.Seeds[sec.Key]
		jump := -1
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
			if err := workflow.ExecuteActivity(e.stepCtx(def), ActStageSection, in).Get(e.ctx, &r); err != nil {
				st.Status = "failed"
				_ = e.saveSteps(def)
				return activities.AgentResult{}, err
			}
			p.add(r.Call)
			if r.OK {
				p.Done[sec.Key] = r.Output
				delete(p.Seeds, sec.Key)
				st.Status, st.Problems = "done", nil
				e.addSteps(def, p, i, r.More)
				jump = e.sendBack(def, p, i, r.Redo)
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
		if jump >= 0 {
			i = jump - 1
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
	if err := workflow.ExecuteActivity(e.stepCtx(def), ActStageFinish, in).Get(e.ctx, &res); err != nil {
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

// stepCtx is where a stage's steps run: a box stage's steps build and test code, so they get the long timeout.
func (e *engine) stepCtx(def StageDef) workflow.Context {
	if def.Box {
		return e.long
	}
	return e.agent
}

// addSteps puts the steps a section added right after it, in the run page's list too (before the finish step).
func (e *engine) addSteps(def StageDef, p *Partial, at int, more []StepSection) {
	if len(more) == 0 {
		return
	}
	known := map[string]bool{}
	for _, s := range p.Sections {
		known[s.Key] = true
	}
	var add []StepSection
	for _, m := range more {
		if m.Key != "" && !known[m.Key] {
			known[m.Key] = true
			add = append(add, m)
		}
	}
	if len(add) == 0 {
		return
	}
	p.Sections = append(p.Sections[:at+1], append(add, p.Sections[at+1:]...)...)
	ss := e.stage(def.Number)
	after := len(ss.Steps)
	for j, st := range ss.Steps {
		if st.Key == p.Sections[at].Key {
			after = j + 1
		}
	}
	var states []StepState
	for _, a := range add {
		states = append(states, StepState{Key: a.Key, Title: a.Title, Status: "pending"})
	}
	ss.Steps = append(ss.Steps[:after], append(states, ss.Steps[after:]...)...)
}

// sendBack reopens the finished earlier steps a section named, with their problems, and reopens the section itself
// so it checks again after them. It returns where to continue, or -1. Each section may send steps back once.
func (e *engine) sendBack(def StageDef, p *Partial, at int, redo map[string][]string) int {
	if len(redo) == 0 {
		return -1
	}
	if p.Rounds == nil {
		p.Rounds = map[string]int{}
	}
	key := p.Sections[at].Key
	if p.Rounds[key] >= 1 {
		return -1
	}
	first := -1
	for j := 0; j < at; j++ { // in section order: map order isn't deterministic
		k := p.Sections[j].Key
		probs, ok := redo[k]
		if _, done := p.Done[k]; !ok || !done || len(probs) == 0 {
			continue
		}
		if p.Seeds == nil {
			p.Seeds = map[string][]string{}
		}
		delete(p.Done, k)
		p.Seeds[k] = probs
		st := e.step(def, k)
		st.Status, st.Problems = "pending", probs
		if first < 0 {
			first = j
		}
	}
	if first < 0 {
		return -1
	}
	p.Rounds[key]++
	delete(p.Done, key)
	e.step(def, key).Status = "pending"
	return first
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
