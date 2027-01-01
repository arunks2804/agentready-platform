package workflows

import (
	"encoding/json"
	"slices"

	"go.temporal.io/sdk/workflow"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
)

// Bug runs (docs/plans/lean-flow.md, Bugs). platform-api copies the feature's approved stages into the run. The
// triage says where the fix belongs: a code fix goes straight to the bug story; a design, architecture or spec fix
// changes that stage first, then every later stage is brought up to date with the lean flow's approvals.

// BugStages is where each kind of bug's fix starts (a code fix starts at the story, after every run stage).
var BugStages = map[string]int{"spec": 1, "design": 2, "architecture": 3}

const bugTask = "bug.triage"

// Triage is where a bug is fixed, and who said so: the reporter, the triage agent, or the person who confirmed it.
type Triage struct {
	Kind      string `json:"kind"`
	Why       string `json:"why"`
	By        string `json:"by"` // reporter | agent | person
	Confirmed bool   `json:"confirmed"`
}

// triage decides where the bug is fixed and asks for that stage's change. It returns a status to finish with
// ("rejected") or "".
func (e *engine) triage() (string, error) {
	def, _, ok := e.def(4)
	if !ok {
		return "", nil
	}
	kind := e.in.BugKind
	if kind == "" {
		t, err := e.askTriage()
		if err != nil {
			return "", err
		}
		if t.Kind != "code" {
			// Only a code fix goes ahead by itself: changing the design, architecture or spec is a person's call.
			if t, err = e.confirmTriage(def, t); err != nil || t.Kind == "" {
				if err == nil {
					return e.finish("rejected")
				}
				return "", err
			}
		}
		kind = t.Kind
	}
	start, ok := BugStages[kind]
	if !ok {
		return "", nil // code: every run stage is done; the bug story comes next
	}
	if _, _, have := e.def(start); !have {
		start = 3 // the feature had no lean spec or design: the closest stage this run can change
	}
	e.stage(start).Requests = append(e.stage(start).Requests, Request{Type: "change", User: "bug-triage",
		Text: "Fix this bug, changing only what the fix needs and keeping everything else:\n" + e.in.Brief})
	return "", nil
}

// askTriage runs the triage agent and saves its answer with the plan. If the agent can't run, the bug is treated as
// a code bug (the most common kind) and the plan says so; a person can still ask for a change.
func (e *engine) askTriage() (Triage, error) {
	in, err := e.loadInputs(StageDef{Number: 4, Deps: []int{0, 1, 2, 3}})
	if err != nil {
		return Triage{}, err
	}
	t := Triage{Kind: "code", By: "agent"}
	var res TaskResult
	err = workflow.ExecuteActivity(e.agent, ActAgentTask, TaskInput{Task: bugTask, Input: mustJSON(map[string]any{
		"run_id": e.in.RunID, "report": e.in.Brief, "stages": in.Stages,
	})}).Get(e.ctx, &res)
	if err == nil {
		_ = json.Unmarshal(res.Output, &t)
	}
	if err != nil || !slices.Contains([]string{"code", "design", "architecture", "spec"}, t.Kind) {
		t = Triage{Kind: "code", By: "agent", Why: "The triage couldn't run, so it's treated as a code bug. Ask for a change on the Tech plan if the fix belongs elsewhere."}
	}
	t.By, t.Confirmed = "agent", t.Kind == "code"
	if err := e.saveTriage(t, "Triage: a "+t.Kind+" fix", res); err != nil {
		return t, err
	}
	if !t.Confirmed {
		return t, nil
	}
	return t, e.approve(StageDef{Number: 4}, "", "bug-triage")
}

// confirmTriage asks a person to confirm a design, architecture or spec fix, or to pick another. It returns the
// kind they settled on, or an empty kind if they rejected the run.
func (e *engine) confirmTriage(def StageDef, t Triage) (Triage, error) {
	id := e.newID()
	if err := e.createApproval(def, id, "approval", def.Role, truncate("Bug triage: fix it in the "+t.Kind+" first? "+t.Why, 300), e.stage(4).Version); err != nil {
		return t, err
	}
	if err := e.setStatus(4, "waiting", ""); err != nil {
		return t, err
	}
	for {
		ev, ok := e.waitFor(def, id, false)
		if !ok {
			continue // nothing earlier runs yet, so there's nothing to go back to
		}
		switch ev.Type {
		case "approve":
			t.Confirmed = true
			if err := e.saveTriage(t, "Triage confirmed by "+ev.User, TaskResult{}); err != nil {
				return t, err
			}
			return t, e.approve(StageDef{Number: 4}, id, ev.User)
		case "reject":
			return Triage{}, e.closeApproval(id, "rejected")
		case "answer", "change":
			kind := pickedKind(ev.Answers)
			if kind != "code" && BugStages[kind] == 0 {
				continue // not a kind: keep waiting for one
			}
			t = Triage{Kind: kind, By: "person", Confirmed: true, Why: "Changed to a " + kind + " fix by " + ev.User + "."}
			if ev.Text != "" {
				t.Why = truncate(ev.Text, 400)
			}
			if err := e.saveTriage(t, "Triage: a "+t.Kind+" fix, chosen by "+ev.User, TaskResult{}); err != nil {
				return t, err
			}
			return t, e.approve(StageDef{Number: 4}, id, ev.User)
		}
	}
}

// saveTriage saves the plan again with the triage in it (the plan itself doesn't change).
func (e *engine) saveTriage(t Triage, summary string, res TaskResult) error {
	var plan map[string]any
	var prev json.RawMessage
	ss := e.stage(4)
	if err := workflow.ExecuteActivity(e.db, e.a.LoadVersion, activities.LoadVersionInput{RunID: e.in.RunID, Stage: 4, Version: ss.Version}).Get(e.ctx, &prev); err != nil {
		return err
	}
	if json.Unmarshal(prev, &plan) != nil || plan == nil {
		plan = map[string]any{}
	}
	plan["triage"] = t
	return e.saveVersion(StageDef{Number: 4}, activities.SaveVersionInput{Source: "agent", Output: mustJSON(plan), Summary: summary,
		Agent: "bug-triage", Model: res.Model, CostUSD: res.CostUSD, CreatedBy: "bug-triage", InputVersions: ss.Inputs})
}

// pickedKind is the kind a person chose: the answer to the item "triage.kind" (as the web app sends answers).
func pickedKind(raw json.RawMessage) string {
	var answers []struct {
		ItemID string `json:"item_id"`
		Answer string `json:"answer"`
	}
	if json.Unmarshal(raw, &answers) != nil {
		return ""
	}
	for _, a := range answers {
		if a.ItemID == "triage.kind" {
			return a.Answer
		}
	}
	return ""
}
