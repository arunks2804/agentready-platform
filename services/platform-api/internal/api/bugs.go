package api

import (
	"context"
	"encoding/json"
	"errors"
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

// bugKinds are where a bug's fix can start. code goes straight to the bug story; design, architecture and spec
// change that stage first (and what follows from it), with the lean flow's approvals from there on.
var bugKinds = map[string]int{"code": 6, "design": 2, "architecture": 3, "spec": 1}

// reportBug turns a bug found in a built feature into a lean run (docs/plans/lean-flow.md, Bugs). The run starts
// from the feature run's approved stages: a code bug goes straight to building (reproduce with a failing test, fix,
// review, a pull request a person merges); a design, architecture or spec bug changes that stage first. When the
// person reporting it isn't sure, the worker's triage agent decides, and a person confirms anything but code.
func (s *Server) reportBug(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	if !u.Has("pm") && !u.Has("tech-lead") {
		problem(w, http.StatusForbidden, "forbidden", "reporting a bug needs the pm or tech-lead role")
		return
	}
	var in bugInput
	if !decode(w, r, &in) {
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
	run, err := s.startBug(r.Context(), u, from, in)
	if err != nil {
		s.apiError(w, "start bug run", err)
		return
	}
	writeJSON(w, http.StatusCreated, run)
}

type bugInput struct {
	Title    string `json:"title"`
	Happened string `json:"what_happened"`
	Expected string `json:"expected"`
	Steps    string `json:"steps"`
	Kind     string `json:"kind"`
}

// apiErr is an error with the problem a handler answers with.
type apiErr struct {
	status        int
	title, detail string
}

func (e apiErr) Error() string { return e.detail }

func (s *Server) apiError(w http.ResponseWriter, what string, err error) {
	var ae apiErr
	if errors.As(err, &ae) {
		problem(w, ae.status, ae.title, ae.detail)
		return
	}
	if errors.Is(err, db.ErrNotFound) {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	s.internal(w, what, err)
}

// startBug checks a bug report and starts its run from the feature run. The chat uses it too, for a change to a
// story that's already merged.
func (s *Server) startBug(ctx context.Context, u auth.User, from db.RunDetail, in bugInput) (db.Run, error) {
	if !u.Has("pm") && !u.Has("tech-lead") {
		return db.Run{}, apiErr{http.StatusForbidden, "forbidden", "starting a fix run needs the pm or tech-lead role"}
	}
	if in.Kind == "unsure" {
		in.Kind = ""
	}
	if _, ok := bugKinds[in.Kind]; in.Kind != "" && !ok {
		return db.Run{}, apiErr{http.StatusBadRequest, "invalid kind", "kind is code, design, architecture, spec or unsure"}
	}
	in.Title, in.Happened, in.Expected, in.Steps = strings.TrimSpace(in.Title), strings.TrimSpace(in.Happened), strings.TrimSpace(in.Expected), strings.TrimSpace(in.Steps)
	switch {
	case in.Title == "" || len([]rune(in.Title)) > 120:
		return db.Run{}, apiErr{http.StatusBadRequest, "invalid title", "name the bug in up to 120 characters"}
	case len([]rune(in.Happened)) < 5 || len([]rune(in.Expected)) < 5:
		return db.Run{}, apiErr{http.StatusBadRequest, "say what happened", "say what happened and what you expected"}
	case len([]rune(in.Happened)) > maxBugField || len([]rune(in.Expected)) > maxBugField || len([]rune(in.Steps)) > maxBugField:
		return db.Run{}, apiErr{http.StatusBadRequest, "too long", "each field is up to 2,000 characters"}
	}
	built, err := s.builtStages(ctx, from)
	if err != nil {
		return db.Run{}, err
	}
	if n := bugKinds[in.Kind]; (in.Kind == "spec" || in.Kind == "design") && built[n] == nil {
		return db.Run{}, apiErr{http.StatusConflict, "nothing to change", fmt.Sprintf("%q has no approved lean %s to change: report it as a code or architecture bug", from.Title, in.Kind)}
	}
	report := fmt.Sprintf("What happened: %s\nExpected: %s", in.Happened, in.Expected)
	if in.Steps != "" {
		report += "\nSteps: " + in.Steps
	}
	criterion := "Given the steps in the report, when they are followed, then " + lowerFirst(in.Expected)
	planned := map[string]any{
		"flow": "lean",
		"stories": []map[string]any{{
			"id": BugStory, "title": truncate("Fix: "+in.Title, 120), "user_story": truncate(report, 400),
			"acceptance": []string{truncate(criterion, 400)}, "size": "S", "requirement_refs": []string{}, "depends_on": []string{},
			"kind": "full", "endpoints": []string{}, "tables": []string{}, "criteria": []string{},
		}},
		"order":      []string{BugStory},
		"milestones": []map[string]any{{"id": "M-1", "title": "The fix", "goal": truncate("Fixed: "+in.Title, 200), "stories": []string{BugStory}}},
		"risks":      []string{},
	}
	if in.Kind != "" {
		planned["triage"] = map[string]any{"kind": in.Kind, "why": "Reported as a " + in.Kind + " bug by " + u.Name + ".", "by": "reporter", "confirmed": true}
	}
	plan, _ := json.Marshal(planned)
	snapshot, err := s.productSnapshot(ctx, from.ProductID)
	if err != nil {
		return db.Run{}, err
	}
	scope, _ := json.Marshal(map[string]any{"kind": "bug", "feature": from.ID, "origin": map[string]string{"run_id": from.ID, "note": "Bug reported in " + from.Title}})
	id := uuid.NewString()
	title := truncate("Bug: "+in.Title, maxTitle)
	brief := truncate(report, maxBrief)
	run, err := s.Store.CreateRun(ctx, db.NewRun{ID: id, Title: title, StartFrom: "bug", Brief: brief, Mode: "review",
		User: u.Name, ProductID: from.ProductID, Product: snapshot, Scope: scope, Flow: "lean"})
	if err != nil {
		return db.Run{}, err
	}
	// The feature's approved Idea, Spec and Design come along when it's a lean run, so a design or spec fix can
	// change them; otherwise they're skipped. The architecture and repository always come along.
	seeds := []db.Seed{}
	seeded := []int{}
	for n, name := range []string{"Idea", "Spec", "Design"} {
		seeds = append(seeds, db.Seed{Number: n, Name: name, Output: built[n], Summary: "From " + from.Title})
		if built[n] != nil {
			seeded = append(seeded, n)
		}
	}
	seeds = append(seeds, db.Seed{Number: 3, Name: "Architecture", Output: built[3], Summary: "From " + from.Title},
		db.Seed{Number: 4, Name: "Tech plan", Output: plan, Summary: "The bug, as one story that's reproduced first"},
		db.Seed{Number: 5, Name: "Repository", Output: built[5], Summary: "The feature's repository"})
	seeded = append(seeded, 3, 4, 5)
	if err := s.Store.SeedStages(ctx, id, u.Name, seeds); err != nil {
		_ = s.Store.MarkRunFailed(ctx, id, "could not set up the bug run")
		return db.Run{}, err
	}
	if err := s.Orchestrator.StartRun(ctx, orchestrator.RunInput{RunID: id, Title: title, StartFrom: "bug", Brief: brief,
		Mode: "review", Flow: "lean", BugKind: in.Kind, Seeded: seeded}); err != nil {
		s.Log.Error("start workflow", "run_id", id, "error", err)
		_ = s.Store.MarkRunFailed(ctx, id, "could not start the pipeline")
		return db.Run{}, apiErr{http.StatusServiceUnavailable, "pipeline unavailable", "the bug run was saved but could not start; try again"}
	}
	return run, nil
}

// builtStages are a run's approved stages that a bug run builds on: always the architecture (3) and repository (5),
// and for a lean run its Idea, Spec and Design (0 to 2). The repository exists by now, so the bug run never creates
// one.
func (s *Server) builtStages(ctx context.Context, run db.RunDetail) (map[int]json.RawMessage, error) {
	built := map[int]json.RawMessage{}
	for _, sg := range run.Stages {
		// The chat passes the stories' stages too; only the run's own count.
		if sg.StoryID != "" || sg.ApprovedVersion < 1 || sg.Number == 4 || sg.Number > 5 || (sg.Number < 3 && run.Flow != "lean") {
			continue
		}
		v, err := s.Store.GetVersion(ctx, run.ID, "", sg.Number, sg.ApprovedVersion)
		if err != nil {
			return nil, err
		}
		built[sg.Number] = v.Output
	}
	if built[3] == nil || built[5] == nil {
		return nil, apiErr{http.StatusConflict, "not built yet", fmt.Sprintf("%q has no approved architecture and repository yet, so there's no code to fix", run.Title)}
	}
	var where map[string]any
	if json.Unmarshal(built[5], &where) == nil && where != nil {
		where["new_repo"] = false
		built[5], _ = json.Marshal(where)
	}
	return built, nil
}

func lowerFirst(s string) string {
	if s == "" {
		return s
	}
	r := []rune(s)
	return strings.ToLower(string(r[0])) + string(r[1:])
}
