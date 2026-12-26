package workflows

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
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
		keys = append(keys, s.Key)
	}
	require.Equal(t, []string{"problem", "segments", "summary"}, keys)
	require.Len(t, h.sections[2].Done, 2, "each section sees the sections written before it")
	require.Equal(t, "mrd", h.sections[0].Template)

	require.Len(t, h.versions, 2)
	require.InDelta(t, 0.01+0.001*4, h.versions[0].CostUSD, 1e-9, "prepare, sections and finish add up")
	last := h.stepSaves[len(h.stepSaves)-1]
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
	require.Contains(t, string(h.sections[len(h.sections)-1].Requests), "Focus on cafes")
}

func TestOnlyTheMRDRunsAsSteps(t *testing.T) {
	h := newHarness(t)
	h.env.ExecuteWorkflow(RunWorkflow, ideaRun())
	require.Equal(t, "completed", h.result())
	for _, s := range h.sections {
		require.Equal(t, 0, s.Stage)
	}
	require.Len(t, h.agentRuns[1], 1, "the PRD stage is still one call")
}
