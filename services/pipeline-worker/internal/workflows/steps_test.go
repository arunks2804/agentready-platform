package workflows

import (
	"encoding/json"
	"slices"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/workflow"
)

func ideaRun() RunInput {
	return RunInput{RunID: "r1", StartFrom: "idea", Brief: "receipts", Mode: Autopilot}
}

func TestMRDRunsOneStepPerSectionInOrder(t *testing.T) {
	h := newHarness(t)
	h.steps[0] = &stepHarness{sections: []StepSection{{"problem", "Problem"}, {"segments", "Customer segments"}, {"summary", "Summary"}}}
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())

	var keys []string
	for _, s := range h.sections {
		if s.Stage == 0 {
			keys = append(keys, s.Key)
		}
	}
	require.Equal(t, []string{"problem", "segments", "summary"}, keys)
	require.Len(t, h.sections[2].Done, 2, "each section sees the sections written before it")
	require.Equal(t, "mrd", h.sections[0].Template)

	require.Len(t, h.versions, 2)
	require.InDelta(t, 0.01+0.001*4, h.versions[0].CostUSD, 1e-9, "prepare, sections and finish add up")
	var last []StepState
	for _, save := range h.stepSaves {
		if len(save) > 0 && save[0].Title == "Research" {
			last = save
		}
	}
	require.Equal(t, "research", last[0].Key)
	for _, st := range last {
		require.Equal(t, "done", st.Status, st.Key)
	}
	require.Equal(t, "Customer segments", last[2].Title)
}

func TestASectionIsRedoneWithItsProblems(t *testing.T) {
	h := newHarness(t)
	sh := h.stepsFor(0)
	sh.problems["problem"] = [][]string{{"pains: at least 2 items"}}
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	require.Equal(t, 2, sh.attempts["problem"])
	require.Equal(t, []string{"pains: at least 2 items"}, h.sections[1].Problems, "the redo is told what was wrong")

	var sawRedo bool
	for _, save := range h.stepSaves {
		for _, st := range save {
			if st.Key == "problem" && st.Status == "redoing" {
				sawRedo = true
				require.Equal(t, 2, st.Attempts)
				require.Equal(t, []string{"pains: at least 2 items"}, st.Problems)
			}
		}
	}
	require.True(t, sawRedo, "people can see the redo")
}

func TestASectionThatKeepsFailingPausesAndRetryKeepsFinishedSections(t *testing.T) {
	h := newHarness(t)
	sh := h.stepsFor(0)
	bad := []string{"cite the web sources"}
	sh.problems["summary"] = [][]string{bad, bad, bad}
	h.at(time.Hour, func() {
		f := h.lastApproval("failed")
		require.Contains(t, f.Summary, `MRD section "Summary" still fails its checks after 3 attempts`)
		require.Contains(t, f.Summary, "cite the web sources")
		h.send(Event{Type: "retry", Stage: 0, User: "priya"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	require.Equal(t, 1, sh.prepares, "the retry doesn't research again")
	require.Equal(t, 1, sh.attempts["problem"], "the retry keeps the sections that passed")
	require.Equal(t, 4, sh.attempts["summary"])
}

func TestAChangeRequestAfterAFailureWritesEverySectionAgain(t *testing.T) {
	h := newHarness(t)
	sh := h.stepsFor(0)
	bad := []string{"too thin"}
	sh.problems["summary"] = [][]string{bad, bad, bad}
	h.at(time.Hour, func() {
		h.send(Event{Type: "change", Stage: 0, Text: "Focus on cafes", User: "priya"})
	})
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	require.Equal(t, 2, sh.prepares)
	require.Equal(t, 2, sh.attempts["problem"])
	var mrd []StepInput
	for _, s := range h.sections {
		if s.Stage == 0 {
			mrd = append(mrd, s)
		}
	}
	require.Contains(t, string(mrd[len(mrd)-1].Requests), "Focus on cafes")
}

func TestThePRDRunsAsStepsWithAReviewStepLast(t *testing.T) {
	h := newHarness(t)
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	var stages []int
	for _, s := range h.sections {
		stages = append(stages, s.Stage)
	}
	require.Equal(t, []int{0, 0, 1, 1}, stages, "both the MRD and the PRD write section by section")
	require.Equal(t, "prd", h.sections[2].Template)

	var prd []StepState
	for _, save := range h.stepSaves {
		if len(save) > 0 && save[0].Title == "Reading the MRD" {
			prd = save
		}
	}
	require.NotEmpty(t, prd, "the PRD's first step reads the MRD")
	last := prd[len(prd)-1]
	require.Equal(t, "finish", last.Key)
	require.Equal(t, "Review and product readiness", last.Title)
	require.Equal(t, "done", last.Status)
}

func TestARevisionKeepsTheSectionsItDoesNotTouch(t *testing.T) {
	h := newHarness(t)
	sh := h.stepsFor(1)
	sh.keep = map[string]json.RawMessage{"problem": json.RawMessage(`{"text":"kept"}`)}
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	require.Equal(t, 0, sh.attempts["problem"], "a kept section isn't written again")
	require.Equal(t, 1, sh.attempts["summary"])
	var sawKept bool
	for _, save := range h.stepSaves {
		for _, st := range save {
			sawKept = sawKept || (st.Key == "problem" && st.Status == "kept")
		}
	}
	require.True(t, sawKept, "people see which sections were kept")
}

func TestThePRDsFirstStepSaysWhatItReads(t *testing.T) {
	prd := RunStages[1]
	require.Equal(t, "Reading the MRD", prepareTitle(prd, "idea"))
	require.Equal(t, "Reading the idea", prepareTitle(prd, "brief"))
	require.Equal(t, "Reading your PRD", prepareTitle(prd, "prd"))
	require.Equal(t, "Research", prepareTitle(RunStages[0], "idea"))
}

func TestAStepCanAddStepsAfterItself(t *testing.T) {
	h := newHarness(t)
	sh := h.stepsFor(0)
	sh.sections = []StepSection{{"plan", "Plan"}, {"review", "Review"}}
	sh.more = map[string][]StepSection{"plan": {{"screen.a", "Screen: A"}, {"screen.b", "Screen: B"}, {"review", "dup"}}}
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	var keys []string
	for _, s := range h.sections {
		if s.Stage == 0 {
			keys = append(keys, s.Key)
		}
	}
	require.Equal(t, []string{"plan", "screen.a", "screen.b", "review"}, keys, "added steps run right after, without duplicates")
	var order []string
	for _, save := range h.stepSaves {
		if len(save) > 1 && save[1].Key == "plan" {
			order = order[:0]
			for _, st := range save {
				order = append(order, st.Key)
			}
		}
	}
	require.Equal(t, []string{"research", "plan", "screen.a", "screen.b", "review"}, order, "the run page lists them in place")
}

func TestAReviewSendsOnlyTheNamedStepsBackOnce(t *testing.T) {
	h := newHarness(t)
	sh := h.stepsFor(0)
	sh.sections = []StepSection{{"screen.a", "A"}, {"screen.b", "B"}, {"screen.c", "C"}, {"review", "Review"}}
	sh.redo = map[string][]map[string][]string{"review": {
		{"screen.c": {"no back link"}, "screen.a": {"two primary buttons"}, "ghost": {"x"}},
		{"screen.b": {"would loop forever"}},
	}}
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	var keys []string
	for _, s := range h.sections {
		if s.Stage == 0 {
			keys = append(keys, s.Key)
		}
	}
	require.Equal(t, []string{"screen.a", "screen.b", "screen.c", "review", "screen.a", "screen.c", "review"}, keys)
	require.Equal(t, []string{"two primary buttons"}, h.sections[4].Problems, "a step sent back is told why")
	require.Equal(t, []string{"no back link"}, h.sections[5].Problems)
	require.Len(t, h.sections[6].Done, 3, "the review sees every screen again")
}

func TestTheLeanFlowHasFiveApprovalsAndItsOwnFirstStages(t *testing.T) {
	lean := runStagesFor(Lean)
	require.Equal(t, "brief", lean[0].Template)
	require.Equal(t, "spec", lean[1].Template)
	require.Equal(t, "design", lean[2].Template)
	require.Equal(t, "build-plan", lean[3].Template, "Build (plan) runs as checked steps too")
	require.Equal(t, "tech-stories", lean[4].Template)
	require.Empty(t, RunStages[3].Template, "the full flow keeps its one-call architecture")
	asks := []int{}
	for _, d := range append(slices.Clone(lean), storyStagesFor(Lean)...) {
		if d.Gate != "auto" {
			asks = append(asks, d.Number)
		}
	}
	require.Equal(t, LeanPauseAfter, asks, "review mode asks a person exactly where the lean flow's approvals are")
	require.Equal(t, "Pull request and merge", storyStagesFor(Lean)[6].Name)
	code := storyStagesFor(Lean)[2]
	require.True(t, code.Number == 8 && code.Box && code.Template == "code", "lean Code runs as steps in the story's box")
	require.Empty(t, StoryStages[2].Template, "the full flow's Code is one call")

	// Runs from before flows existed have no flow and keep the full stages.
	require.Equal(t, RunStages, runStagesFor(""))
	require.Equal(t, StoryStages, storyStagesFor(""))
	require.NotEqual(t, "auto", StoryStages[1].Gate, "the full flow still asks at Fix gaps")
	require.Equal(t, DefaultPauseAfter, defaultPauses("full"))
	require.Equal(t, LeanPauseAfter, defaultPauses(Lean))
}

func TestALeanRunWritesTheBriefAndSpecAsSteps(t *testing.T) {
	orig := LeanRunStages
	LeanRunStages = LeanRunStages[:2]
	t.Cleanup(func() { LeanRunStages = orig })
	h := newHarness(t)
	h.steps[0] = &stepHarness{sections: []StepSection{{"brief", "One-page brief"}}}
	h.steps[1] = &stepHarness{sections: []StepSection{{"goals", "Users and goals"}, {"stories", "User stories"}}}
	in := ideaRun()
	in.Flow = Lean
	h.env.ExecuteWorkflow(RunWorkflow, in)
	require.Equal(t, "completed", h.result())
	var got []string
	for _, s := range h.sections {
		got = append(got, s.Template+"."+s.Key)
	}
	require.Equal(t, []string{"brief.brief", "spec.goals", "spec.stories"}, got)
}

// Research moves on by itself in a new lean run; a run started before still asks at the brief, as its history says.
func TestResearchMovesOnByItselfButOlderLeanRunsStillAskAtTheBrief(t *testing.T) {
	orig := LeanRunStages
	LeanRunStages = LeanRunStages[:2]
	t.Cleanup(func() { LeanRunStages = orig })
	for _, old := range []bool{false, true} {
		h := newHarness(t)
		h.steps[0] = &stepHarness{sections: []StepSection{{"brief", "Problem"}}}
		h.steps[1] = &stepHarness{sections: []StepSection{{"goals", "Goals and personas"}}}
		if old {
			h.env.OnGetVersion("lean-gates-research-and-tech-plan", workflow.DefaultVersion, 1).Return(workflow.DefaultVersion)
		}
		want := []int{1}
		if old {
			want = []int{0, 1}
		}
		for i, n := range want {
			h.at(time.Duration(i+1)*time.Hour, func() { h.approve(n) })
		}
		in := ideaRun()
		in.Flow, in.Mode = Lean, "review"
		h.env.ExecuteWorkflow(RunWorkflow, in)
		require.Equal(t, "completed", h.result())
		var asked []int
		for _, ap := range h.approvals {
			asked = append(asked, ap.Stage)
		}
		require.Equal(t, want, asked, "old run: %v", old)
	}
}
