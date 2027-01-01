package api

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
)

func builtRun(st *fakeStore) {
	r := st.runs[runID]
	r.Title = "Workout streaks"
	r.Stages = []db.Stage{{Number: 3, ApprovedVersion: 1}, {Number: 5, ApprovedVersion: 1}}
	st.runs[runID] = r
}

var bug = map[string]any{"title": "Streak resets at midnight", "what_happened": "My 5-day streak went to 0 at midnight",
	"expected": "The streak counts the day I worked out", "steps": "Work out at 23:50, look again at 00:05"}

func TestABugReportStartsALeanRunAtItsBugStory(t *testing.T) {
	st, or, h := setup()
	builtRun(st)
	rec := do(h, "POST", "/v1/runs/"+runID+"/bugs", "tl", bug)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Len(t, or.started, 1)
	in := or.started[0]
	require.Equal(t, "bug", in.StartFrom)
	require.Equal(t, "lean", in.Flow)
	require.Equal(t, "Bug: Streak resets at midnight", in.Title)
	require.Contains(t, in.Brief, "went to 0 at midnight")

	seeds := st.seeded[in.RunID]
	require.Len(t, seeds, 6, "stages 0 to 5 are done before the run starts")
	require.Nil(t, seeds[0].Output, "a full-flow feature has no lean idea, spec or design to copy")
	require.Equal(t, []int{3, 4, 5}, in.Seeded)
	require.Empty(t, in.BugKind, "nobody said where the fix is: the worker triages it")
	var plan struct {
		Stories []struct {
			ID         string   `json:"id"`
			Acceptance []string `json:"acceptance"`
		} `json:"stories"`
	}
	require.NoError(t, json.Unmarshal(seeds[4].Output, &plan))
	require.Equal(t, "B-1", plan.Stories[0].ID, "a B- story: its code stage reproduces the bug first")
	require.Contains(t, plan.Stories[0].Acceptance[0], "the streak counts the day")
	var where map[string]any
	require.NoError(t, json.Unmarshal(seeds[5].Output, &where))
	require.Equal(t, false, where["new_repo"], "the fix goes into the feature's repository, never a new one")
	var scope map[string]any
	require.NoError(t, json.Unmarshal(st.created[0].Scope, &scope))
	require.Equal(t, "bug", scope["kind"])
}

func TestALeanFeaturesBugCarriesItsSpecAndDesignAndWhereTheFixIs(t *testing.T) {
	st, or, h := setup()
	builtRun(st)
	r := st.runs[runID]
	r.Flow = "lean"
	r.Stages = append(r.Stages, db.Stage{Number: 0, ApprovedVersion: 1}, db.Stage{Number: 1, ApprovedVersion: 1}, db.Stage{Number: 2, ApprovedVersion: 1})
	st.runs[runID] = r
	rec := do(h, "POST", "/v1/runs/"+runID+"/bugs", "pm", map[string]any{"kind": "design", "title": "Save hidden", "what_happened": "Save is under the keyboard", "expected": "Save is always visible"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	in := or.started[0]
	require.Equal(t, "design", in.BugKind)
	require.Equal(t, []int{0, 1, 2, 3, 4, 5}, in.Seeded)
	seeds := st.seeded[in.RunID]
	require.NotNil(t, seeds[2].Output, "the design comes along so the fix can change it")
	var plan struct {
		Triage map[string]any `json:"triage"`
	}
	require.NoError(t, json.Unmarshal(seeds[4].Output, &plan))
	require.Equal(t, "design", plan.Triage["kind"])
	require.Equal(t, "reporter", plan.Triage["by"])
}

func TestADesignBugNeedsALeanFeature(t *testing.T) {
	st, or, h := setup()
	builtRun(st)
	rec := do(h, "POST", "/v1/runs/"+runID+"/bugs", "pm", map[string]any{"kind": "spec", "title": "x", "what_happened": "a new rule", "expected": "managers approve"})
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "report it as a code or architecture bug")
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/runs/"+runID+"/bugs", "pm", map[string]any{"kind": "vibes", "title": "x", "what_happened": "hello", "expected": "world"}).Code)
	require.Empty(t, or.started)
}

func TestABugNeedsAFeatureThatsBuilt(t *testing.T) {
	_, or, h := setup()
	require.Equal(t, http.StatusConflict, do(h, "POST", "/v1/runs/"+runID+"/bugs", "pm", bug).Code)
	require.Empty(t, or.started)
}

func TestBugReportChecks(t *testing.T) {
	st, or, h := setup()
	builtRun(st)
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/runs/"+runID+"/bugs", "viewer", bug).Code)
	require.Equal(t, http.StatusNotFound, do(h, "POST", "/v1/runs/not-a-run/bugs", "pm", bug).Code)
	for name, body := range map[string]any{
		"no title":      map[string]any{"what_happened": "it broke badly", "expected": "it works fine"},
		"no expected":   map[string]any{"title": "t", "what_happened": "it broke badly"},
		"too long":      map[string]any{"title": "t", "what_happened": strings.Repeat("x", 2001), "expected": "it works fine"},
		"unknown field": map[string]any{"title": "t", "what_happened": "it broke badly", "expected": "it works fine", "evil": 1},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/runs/"+runID+"/bugs", "pm", body).Code, name)
	}
	require.Empty(t, or.started)
}
