package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
)

const maxBugField = 2000

// BugStory is the one story of a bug run. Its Code stage writes a test that reproduces the bug first.
const BugStory = "B-1"

// reportBug turns a bug found in a built feature into a lean run with one bug story (docs/plans/lean-flow.md, Bugs).
// The run starts from the feature run's approved architecture and repository, so it goes straight to building:
// reproduce (a failing test), fix, review, and a pull request a person merges.
func (s *Server) reportBug(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	if !u.Has("pm") && !u.Has("tech-lead") {
		problem(w, http.StatusForbidden, "forbidden", "reporting a bug needs the pm or tech-lead role")
		return
	}
	var in struct {
		Title    string `json:"title"`
		Happened string `json:"what_happened"`
		Expected string `json:"expected"`
		Steps    string `json:"steps"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Title, in.Happened, in.Expected, in.Steps = strings.TrimSpace(in.Title), strings.TrimSpace(in.Happened), strings.TrimSpace(in.Expected), strings.TrimSpace(in.Steps)
	switch {
	case in.Title == "" || len([]rune(in.Title)) > 120:
		problem(w, http.StatusBadRequest, "invalid title", "name the bug in up to 120 characters")
		return
	case len([]rune(in.Happened)) < 5 || len([]rune(in.Expected)) < 5:
		problem(w, http.StatusBadRequest, "say what happened", "say what happened and what you expected")
		return
	case len([]rune(in.Happened)) > maxBugField || len([]rune(in.Expected)) > maxBugField || len([]rune(in.Steps)) > maxBugField:
		problem(w, http.StatusBadRequest, "too long", "each field is up to 2,000 characters")
		return
	}
	fromID := chi.URLParam(r, "runId")
	if uuid.Validate(fromID) != nil {
		problem(w, http.StatusNotFound, "not found", "no such run")
		return
	}
	from, err := s.Store.GetRun(r.Context(), fromID)
	if err != nil {
		s.docError(w, "that run", err)
		return
	}
	arch, repo, err := s.builtStages(r, from)
	if err != nil {
		problem(w, http.StatusConflict, "not built yet", err.Error())
		return
	}
	report := fmt.Sprintf("What happened: %s\nExpected: %s", in.Happened, in.Expected)
	if in.Steps != "" {
		report += "\nSteps: " + in.Steps
	}
	criterion := "Given the steps in the report, when they are followed, then " + lowerFirst(in.Expected)
	plan, _ := json.Marshal(map[string]any{
		"flow": "lean",
		"stories": []map[string]any{{
			"id": BugStory, "title": truncate("Fix: "+in.Title, 120), "user_story": truncate(report, 400),
			"acceptance": []string{truncate(criterion, 400)}, "size": "S", "requirement_refs": []string{}, "depends_on": []string{},
			"kind": "full", "endpoints": []string{}, "tables": []string{}, "criteria": []string{},
		}},
		"order": []string{BugStory},
	})
	snapshot, err := s.productSnapshot(r.Context(), from.ProductID)
	if err != nil {
		s.docError(w, "that run's product", err)
		return
	}
	scope, _ := json.Marshal(map[string]any{"kind": "bug", "feature": from.ID, "origin": map[string]string{"run_id": from.ID, "note": "Bug reported in " + from.Title}})
	id := uuid.NewString()
	title := truncate("Bug: "+in.Title, maxTitle)
	brief := truncate(report, maxBrief)
	run, err := s.Store.CreateRun(r.Context(), db.NewRun{ID: id, Title: title, StartFrom: "bug", Brief: brief, Mode: "review",
		User: u.Name, ProductID: from.ProductID, Product: snapshot, Scope: scope, Flow: "lean"})
	if err != nil {
		s.internal(w, "create bug run", err)
		return
	}
	seeds := []db.Seed{{Number: 0, Name: "Idea"}, {Number: 1, Name: "Spec"}, {Number: 2, Name: "Design"},
		{Number: 3, Name: "Architecture", Output: arch, Summary: "From " + from.Title},
		{Number: 4, Name: "Technical stories", Output: plan, Summary: "The bug, as one story that's reproduced first"},
		{Number: 5, Name: "Repository", Output: repo, Summary: "The feature's repository"}}
	if err := s.Store.SeedStages(r.Context(), id, u.Name, seeds); err != nil {
		_ = s.Store.MarkRunFailed(r.Context(), id, "could not set up the bug run")
		s.internal(w, "seed bug run", err)
		return
	}
	if err := s.Orchestrator.StartRun(r.Context(), orchestrator.RunInput{RunID: id, Title: title, StartFrom: "bug", Brief: brief,
		Mode: "review", Flow: "lean"}); err != nil {
		s.Log.Error("start workflow", "run_id", id, "error", err)
		_ = s.Store.MarkRunFailed(r.Context(), id, "could not start the pipeline")
		problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "the bug run was saved but could not start; try again")
		return
	}
	writeJSON(w, http.StatusCreated, run)
}

// builtStages are a run's approved architecture (3) and repository (5), which a bug run builds on. The repository
// exists by now, so the bug run never creates one.
func (s *Server) builtStages(r *http.Request, run db.RunDetail) (json.RawMessage, json.RawMessage, error) {
	var arch, repo json.RawMessage
	for _, sg := range run.Stages {
		if sg.StoryID != "" || sg.ApprovedVersion < 1 || (sg.Number != 3 && sg.Number != 5) {
			continue
		}
		v, err := s.Store.GetVersion(r.Context(), run.ID, "", sg.Number, sg.ApprovedVersion)
		if err != nil {
			return nil, nil, err
		}
		if sg.Number == 3 {
			arch = v.Output
		} else {
			repo = v.Output
		}
	}
	if arch == nil || repo == nil {
		return nil, nil, fmt.Errorf("%q has no approved architecture and repository yet, so there's no code to fix", run.Title)
	}
	var where map[string]any
	if json.Unmarshal(repo, &where) == nil && where != nil {
		where["new_repo"] = false
		repo, _ = json.Marshal(where)
	}
	return arch, repo, nil
}

func lowerFirst(s string) string {
	if s == "" {
		return s
	}
	r := []rune(s)
	return strings.ToLower(string(r[0])) + string(r[1:])
}
