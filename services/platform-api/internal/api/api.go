// Package api implements contracts/openapi/platform-api.yaml.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/connections"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/maptiles"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
	st "github.com/arunks2804/agentready-platform/services/platform-api/internal/standards"
)

const (
	maxBody   = 2 << 20 // 2 MiB; an edited output can be large
	maxPRD    = 200_000
	maxBrief  = 5_000
	maxTitle  = 200
	maxText   = 5_000
	maxOutput = 1 << 20
)

// StageRole is who approves each stage. A change request on a stage is open to that role and the PM.
var StageRole = map[int]string{0: "pm", 1: "pm", 2: "design-lead", 3: "tech-lead", 4: "pm", 5: "tech-lead", 6: "service-owner",
	7: "service-owner", 8: "tech-lead", 9: "tech-lead", 10: "tech-lead", 11: "tech-lead", 12: "service-owner", 13: "sre", 14: "sre"}

// StageAgent is the agent that answers questions about a stage.
var StageAgent = map[int]string{0: "research-agent", 1: "prd-reviewer"}

var finished = map[string]bool{"completed": true, "rejected": true, "failed": true}

type Store interface {
	CreateRun(ctx context.Context, n db.NewRun) (db.Run, error)
	MarkRunFailed(ctx context.Context, id, msg string) error
	ListRuns(ctx context.Context, limit int) ([]db.Run, error)
	GetRun(ctx context.Context, id string) (db.RunDetail, error)
	StoryStages(ctx context.Context, runID string) ([]db.Stage, error)
	GetStage(ctx context.Context, runID, storyID string, number int) (db.StageDetail, error)
	GetVersion(ctx context.Context, runID, storyID string, number, version int) (db.Version, error)
	AddEvent(ctx context.Context, runID, storyID string, stage int, kind, text string, payload json.RawMessage, actor string) (db.Event, error)
	DeleteEvent(ctx context.Context, id int64) error
	Inbox(ctx context.Context) ([]db.Approval, error)
	GetApproval(ctx context.Context, id string) (db.Approval, error)
	Decide(ctx context.Context, id, status, user, reason string) (db.Approval, error)
	Undecide(ctx context.Context, id string) error
	SeedStages(ctx context.Context, runID, user string, seeds []db.Seed) error
}

type Server struct {
	Store        Store
	Orchestrator orchestrator.Orchestrator
	Docs         DocStore
	Verifier     auth.Verifier
	Log          *slog.Logger
	Ready        func(context.Context) error
	Tiles        *maptiles.Proxy     // map tiles for previews; nil turns them off
	Secrets      connections.Secrets // where keys added in the app go; nil outside the cluster
	KeyCheck     *http.Client        // checks a key with its provider; nil uses a default client
	GatewayURL   string              // model-gateway, which keeps and enforces the spending limits; "" turns them off
	GatewayHTTP  *http.Client        // nil uses a default client
	GatewayKey   string              // the key model-gateway asks for before spending can change; never logged
	// RunJob runs a background agent job; nil runs it in a goroutine (tests set it to run synchronously).
	RunJob func(id, started string, in createJob)
}

func (s *Server) Routes() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID, middleware.Recoverer)
	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
		if s.Ready != nil {
			if err := s.Ready(r.Context()); err != nil {
				problem(w, http.StatusServiceUnavailable, "not ready", "")
				return
			}
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	r.Route("/v1", func(r chi.Router) {
		r.Use(auth.Middleware(s.Verifier, func(w http.ResponseWriter, msg string) { problem(w, http.StatusUnauthorized, "unauthorized", msg) }))
		r.Group(func(r chi.Router) {
			r.Use(middleware.Timeout(30 * time.Second))
			r.Get("/runs", s.listRuns)
			r.Post("/runs", s.createRun)
			r.Get("/runs/{runId}", s.getRun)
			r.Post("/runs/{runId}/control", s.control)
			r.Post("/runs/{runId}/bugs", s.reportBug)
			r.Get("/runs/{runId}/stages/{stage}", s.getStage)
			r.Get("/runs/{runId}/stages/{stage}/versions/{version}", s.getVersion)
			r.Post("/runs/{runId}/stages/{stage}/events", s.stageEvent)
			r.Get("/inbox", s.inbox)
			r.Post("/approvals/{approvalId}", s.decide)
			s.standardsRoutes(r)
			s.connectionRoutes(r)
			s.budgetRoutes(r)
			s.chatRoutes(r)
		})
		// Agent tasks wait for a model; see orchestrator.TaskTimeout.
		r.Group(func(r chi.Router) {
			r.Use(middleware.Timeout(orchestrator.TaskTimeout + time.Minute))
			s.agentRoutes(r)
		})
		// Asking a model can take a couple of minutes.
		r.With(middleware.Timeout(4*time.Minute)).Post("/runs/{runId}/stages/{stage}/ask", s.ask)
	})
	return r
}

func (s *Server) listRuns(w http.ResponseWriter, r *http.Request) {
	runs, err := s.Store.ListRuns(r.Context(), 100)
	if err != nil {
		s.internal(w, "list runs", err)
		return
	}
	writeJSON(w, http.StatusOK, nonNil(runs))
}

func (s *Server) createRun(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	if !u.Has("pm") {
		problem(w, http.StatusForbidden, "forbidden", "starting a run needs the pm role")
		return
	}
	var in struct {
		Title      string `json:"title"`
		StartFrom  string `json:"start_from"`
		Brief      string `json:"brief"`
		PRD        string `json:"prd"`
		Mode       string `json:"mode"`
		PauseAfter []int  `json:"pause_after"`
		ProductID  string `json:"product_id"`
		// Flow is lean (the default: 5 stages, 5 approvals) or full (every stage and document).
		Flow string `json:"flow"`
		// What the run is and what it serves; all optional.
		Kind    string     `json:"kind"`
		GoalID  string     `json:"goal_id"`
		Goals   []runGoal  `json:"goals"`
		Markets []string   `json:"markets"`
		Origin  *runOrigin `json:"origin"`
		// Feature, for kind "change": the run whose approved PRD the change revises.
		Feature string `json:"feature"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Title = strings.TrimSpace(in.Title)
	if in.Kind == "change" {
		// A change to a feature that's built revises its approved PRD instead of writing a new one.
		prd, title, err := s.featurePRD(r.Context(), in.Feature)
		if err != nil {
			s.docError(w, "that feature", err)
			return
		}
		in.StartFrom, in.PRD = "prd", prd
		if in.Title == "" {
			in.Title = truncate("Change to "+title, maxTitle)
		}
	}
	if in.StartFrom == "" {
		in.StartFrom = "prd"
	}
	if in.Title == "" {
		in.Title = titleFrom(in.Brief, in.PRD) // the title is optional: named from the idea
	}
	if in.Mode == "" {
		in.Mode = "review"
	}
	if in.Flow == "" {
		in.Flow = "lean"
	}
	switch {
	case in.Flow != "lean" && in.Flow != "full":
		problem(w, http.StatusBadRequest, "invalid flow", "flow must be lean (5 stages, 5 approvals) or full (every stage and document)")
		return
	case in.Title == "" || len([]rune(in.Title)) > maxTitle:
		problem(w, http.StatusBadRequest, "invalid title", "give a title of up to 200 characters, or an idea to name the run from")
		return
	case in.Kind == "change" && strings.TrimSpace(in.Brief) == "":
		problem(w, http.StatusBadRequest, "change required", "say what should change in the feature")
		return
	case in.StartFrom != "idea" && in.StartFrom != "brief" && in.StartFrom != "prd":
		problem(w, http.StatusBadRequest, "invalid start", "start_from must be idea (research the market first), brief (straight to the PRD) or prd")
		return
	case in.StartFrom != "prd" && in.Kind != "change" && (len(strings.TrimSpace(in.Brief)) < 10 || len([]rune(in.Brief)) > maxBrief):
		problem(w, http.StatusBadRequest, "invalid brief", "an idea needs a brief of 10 to 5,000 characters")
		return
	case in.StartFrom == "prd" && (strings.TrimSpace(in.PRD) == "" || len([]rune(in.PRD)) > maxPRD):
		problem(w, http.StatusBadRequest, "invalid PRD", "PRD must be 1 to 200,000 characters")
		return
	case len([]rune(in.PRD)) > maxPRD || len([]rune(in.Brief)) > maxBrief:
		problem(w, http.StatusBadRequest, "too long", "")
		return
	case !validMode(in.Mode, in.PauseAfter):
		problem(w, http.StatusBadRequest, "invalid mode", "mode must be review, autopilot or custom; pause_after holds stage numbers 0 to 14")
		return
	}
	snapshot, err := s.productSnapshot(r.Context(), in.ProductID)
	if err != nil {
		s.docError(w, "that product", err)
		return
	}
	scope, err := s.runScope(r.Context(), scopeIn{Kind: in.Kind, GoalID: in.GoalID, Goals: in.Goals, Markets: in.Markets,
		Origin: in.Origin, Feature: in.Feature}, snapshot)
	if err != nil {
		s.docError(w, "the run's scope", err)
		return
	}
	id := uuid.NewString()
	run, err := s.Store.CreateRun(r.Context(), db.NewRun{ID: id, Title: in.Title, StartFrom: in.StartFrom, Brief: in.Brief,
		PRD: in.PRD, Mode: in.Mode, PauseAfter: in.PauseAfter, User: u.Name, ProductID: in.ProductID, Product: snapshot, Scope: scope,
		Flow: in.Flow})
	if err != nil {
		s.internal(w, "create run", err)
		return
	}
	if err := s.Orchestrator.StartRun(r.Context(), orchestrator.RunInput{RunID: id, Title: in.Title, StartFrom: in.StartFrom,
		Brief: in.Brief, PRD: in.PRD, Mode: in.Mode, PauseAfter: in.PauseAfter, Flow: in.Flow}); err != nil {
		s.Log.Error("start workflow", "run_id", id, "error", err)
		_ = s.Store.MarkRunFailed(context.WithoutCancel(r.Context()), id, "could not start the pipeline")
		problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "the run was saved but could not start; try again")
		return
	}
	writeJSON(w, http.StatusCreated, run)
}

// runOrigin is where a run came from, such as a chat in another run that suggested starting it.
type runOrigin struct {
	RunID string `json:"run_id,omitempty"`
	Note  string `json:"note,omitempty"`
}

// runScope is what a run is and what it serves. The kind defaults to "product" for a product with no code yet and to
// "feature" otherwise. A chosen company goal is copied in (id, title and why) so later edits to the goals don't change
// a run in flight; with none chosen, the agents pick one from the company's goals and say which.
// runGoal is a goal people typed on New Run, in one of the goal categories; at most one is the main goal.
type runGoal struct {
	Category string `json:"category"`
	Text     string `json:"text"`
	Main     bool   `json:"main,omitempty"`
}

// GoalCategories are the kinds of goal a run can serve. "engineering" goals are the bar every run meets (the
// engineering principles), so New Run doesn't offer them as something to pick.
var GoalCategories = []string{"business", "customers", "operations", "trust", "engineering"}

type scopeIn struct {
	Kind, GoalID, Feature string
	Goals                 []runGoal
	Markets               []string
	Origin                *runOrigin
}

func (s *Server) runScope(ctx context.Context, in scopeIn, product json.RawMessage) (json.RawMessage, error) {
	kind, goalID, markets, origin := in.Kind, in.GoalID, in.Markets, in.Origin
	if kind == "" {
		var p struct {
			Kind string `json:"kind"`
		}
		_ = json.Unmarshal(product, &p)
		kind = "feature"
		if p.Kind == "new" {
			kind = "product"
		}
	}
	if kind != "product" && kind != "initiative" && kind != "feature" && kind != "change" {
		return nil, st.ErrBadRequest("kind must be product, initiative, feature or change")
	}
	out := map[string]any{"kind": kind}
	if kind == "change" {
		out["feature"] = in.Feature
	}
	var clean []string
	seen := map[string]bool{}
	for _, m := range markets {
		m = strings.TrimSpace(m)
		if m == "" || seen[strings.ToLower(m)] {
			continue
		}
		if len([]rune(m)) > 60 {
			return nil, st.ErrBadRequest("a market name is at most 60 characters")
		}
		seen[strings.ToLower(m)] = true
		clean = append(clean, m)
	}
	if len(clean) > 10 {
		return nil, st.ErrBadRequest("at most 10 markets")
	}
	if len(clean) > 0 {
		out["markets"] = clean
	}
	if origin != nil && (origin.RunID != "" || origin.Note != "") {
		if len(origin.RunID) > 64 || len([]rune(origin.Note)) > 200 {
			return nil, st.ErrBadRequest("origin is too long")
		}
		out["origin"] = origin
	}
	goals, err := s.companyGoals(ctx)
	if err != nil {
		return nil, err
	}
	var principles, pickable []companyGoal
	for _, g := range goals {
		if g.Category == "engineering" {
			principles = append(principles, g)
		} else {
			pickable = append(pickable, g)
		}
	}
	if len(principles) > 0 {
		out["principles"] = principles // the bar: NFRs and tech decisions meet these
	}
	typed, main, err := cleanGoals(in.Goals)
	if err != nil {
		return nil, err
	}
	if len(typed) > 0 {
		out["goals"] = typed
		if main != nil {
			out["goal"] = companyGoal{Title: main.Text, Category: main.Category}
		}
		return json.Marshal(out)
	}
	goals = pickable
	if goalID != "" {
		for _, g := range goals {
			if g.ID == goalID {
				out["goal"] = g
			}
		}
		if out["goal"] == nil {
			return nil, st.ErrBadRequest("that company goal doesn't exist")
		}
	} else if len(goals) > 0 {
		out["goal_options"] = goals // the agents pick the one it serves and say which
	}
	return json.Marshal(out)
}

type companyGoal struct {
	ID       string `json:"id,omitempty"`
	Title    string `json:"title"`
	Why      string `json:"why,omitempty"`
	Category string `json:"category,omitempty"`
	Measure  string `json:"measure,omitempty"`
	Target   string `json:"target,omitempty"`
}

func cleanGoals(in []runGoal) ([]runGoal, *runGoal, error) {
	if len(in) > 10 {
		return nil, nil, st.ErrBadRequest("at most 10 goals")
	}
	var out []runGoal
	var main *runGoal
	for _, g := range in {
		g.Text = strings.TrimSpace(g.Text)
		if g.Text == "" {
			continue
		}
		if len([]rune(g.Text)) > 200 {
			return nil, nil, st.ErrBadRequest("a goal is at most 200 characters")
		}
		if !slices.Contains(GoalCategories, g.Category) {
			return nil, nil, st.ErrBadRequest("a goal's category must be one of " + strings.Join(GoalCategories, ", "))
		}
		if g.Main {
			if main != nil {
				return nil, nil, st.ErrBadRequest("only one goal can be the main goal")
			}
			c := g
			main = &c
		}
		out = append(out, g)
	}
	return out, main, nil
}

// titleFrom names a run from its idea, or from its PRD's first heading: the first sentence, cut at a word.
func titleFrom(brief, prd string) string {
	text := strings.TrimSpace(brief)
	if text == "" {
		for _, line := range strings.Split(prd, "\n") {
			if t := strings.TrimSpace(strings.TrimLeft(line, "# ")); t != "" {
				text = strings.TrimPrefix(t, "PRD: ")
				break
			}
		}
	}
	if i := strings.IndexAny(text, ".!?\n"); i > 0 {
		text = text[:i]
	}
	words := strings.Fields(text)
	out := ""
	for _, w := range words {
		if len([]rune(out))+len([]rune(w))+1 > 60 {
			break
		}
		out = strings.TrimSpace(out + " " + w)
	}
	if out == "" && len(words) > 0 {
		out = truncate(words[0], 60)
	}
	if out != "" {
		r := []rune(out)
		out = strings.ToUpper(string(r[0])) + string(r[1:])
	}
	return out
}

// featurePRD is the approved PRD of a feature's run, as Markdown, for a run that changes it.
func (s *Server) featurePRD(ctx context.Context, runID string) (string, string, error) {
	if uuid.Validate(runID) != nil {
		return "", "", st.ErrBadRequest("pick the feature to change")
	}
	run, err := s.Store.GetRun(ctx, runID)
	if err != nil {
		return "", "", err
	}
	for _, sg := range run.Stages {
		if sg.Number == 1 && sg.ApprovedVersion > 0 {
			v, err := s.Store.GetVersion(ctx, runID, "", 1, sg.ApprovedVersion)
			if err != nil {
				return "", "", err
			}
			var o struct {
				PRD string `json:"prd"`
			}
			_ = json.Unmarshal(v.Output, &o)
			if strings.TrimSpace(o.PRD) == "" {
				o.PRD = string(v.Output) // a templated PRD: the agent reads its sections
			}
			return o.PRD, run.Title, nil
		}
	}
	if strings.TrimSpace(run.PRD) != "" {
		return run.PRD, run.Title, nil
	}
	return "", "", st.ErrBadRequest("that feature has no approved PRD to change")
}

// companyGoals are the company's goals, most important first; empty when it has none or there's no document store.
func (s *Server) companyGoals(ctx context.Context) ([]companyGoal, error) {
	if s.Docs == nil {
		return nil, nil
	}
	raw, err := s.Docs.GetDoc(ctx, st.KindCompany, companyID)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			return nil, nil
		}
		return nil, err
	}
	var c struct {
		Goals []companyGoal `json:"goals"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, err
	}
	return c.Goals, nil
}

// productSnapshot is what a run keeps of its product: who it's for and its combined design system at the start.
// Stages read it, so a later change to the product or its design systems doesn't change a run in flight.
func (s *Server) productSnapshot(ctx context.Context, id string) (json.RawMessage, error) {
	if id == "" {
		return nil, nil
	}
	if s.Docs == nil {
		return nil, st.ErrBadRequest("products aren't available")
	}
	p, err := load[st.Product](ctx, s.Docs, st.KindProduct, id)
	if err != nil {
		return nil, err
	}
	snap := map[string]any{"id": p.ID, "name": p.Name, "description": p.Description, "kind": p.Kind, "repos": nonNil(p.Repos)}
	if len(p.Markets) > 0 {
		snap["markets"] = p.Markets
	}
	if len(p.Personas) > 0 {
		snap["personas"] = p.Personas
	}
	if p.NFRs != nil {
		snap["nfrs"] = p.NFRs
	}
	if decs := productDecisions(p.Decisions); len(decs) > 0 {
		snap["decisions"] = decs
	}
	if p.DesignSystem != nil {
		get, err := s.getter(ctx)
		if err != nil {
			return nil, err
		}
		look, err := st.Resolve(p, get)
		if err != nil {
			return nil, err
		}
		snap["look"] = look
		ds, err := load[st.DesignSystem](ctx, s.Docs, st.KindDesignSystem, p.DesignSystem.ID)
		if err != nil {
			return nil, err
		}
		if b := designBrief(ds); len(b) > 0 {
			snap["design_brief"] = b
		}
	}
	return json.Marshal(snap)
}

// designBrief is what the design team agreed the screens should be: who they're for, how they should feel, the
// must-haves and what to avoid, plus the agent's understanding when the design system was made. Empty lines left out.
func designBrief(ds st.DesignSystem) map[string]string {
	out := map[string]string{}
	if b := ds.ProductBrief; b != nil {
		for k, v := range map[string]string{"who": b.Who, "feel": b.Feel, "apps": b.Apps, "must": b.Must, "avoid": b.Avoid, "promise": b.Promise, "focus": b.Focus} {
			if v != "" {
				out[k] = v
			}
		}
	}
	var talk struct {
		Understanding string `json:"understanding"`
	}
	if len(ds.Brief) > 0 && json.Unmarshal(ds.Brief, &talk) == nil && talk.Understanding != "" {
		out["understanding"] = clip(talk.Understanding, 800)
	}
	return out
}

// productDecision is one of the product's decisions as a run's stages need it: what was asked and what was chosen.
type productDecision struct {
	Question string `json:"question"`
	Status   string `json:"status"`           // decided, or proposed when nobody has chosen yet
	Choice   string `json:"choice"`           // the chosen option's title, or the recommended one while proposed
	Why      string `json:"why,omitempty"`    // the agent's reason for its recommendation
	By       string `json:"by,omitempty"`     // who decided
	Option   string `json:"option,omitempty"` // the option's id
}

// productDecisions keeps the product's decisions short: no option tables, just the question and the answer.
func productDecisions(decs []st.Decision) []productDecision {
	out := []productDecision{}
	for _, d := range decs {
		q, _ := d["question"].(string)
		if q == "" {
			continue
		}
		status, _ := d["status"].(string)
		id, _ := d["chosen"].(string)
		if status != "decided" || id == "" {
			status = "proposed"
			id, _ = d["recommended"].(string)
		}
		title := id
		for _, k := range []string{"options", "others"} {
			list, _ := d[k].([]any)
			for _, o := range list {
				if m, ok := o.(map[string]any); ok && m["id"] == id {
					if t, _ := m["title"].(string); t != "" {
						title = t
					}
				}
			}
		}
		why, _ := d["why"].(string)
		by, _ := d["decided_by"].(string)
		out = append(out, productDecision{Question: clip(q, 200), Status: status, Choice: title, Why: clip(why, 300), By: by, Option: id})
		if len(out) == 12 {
			break
		}
	}
	return out
}

func validMode(mode string, pauseAfter []int) bool {
	if mode != "review" && mode != "autopilot" && mode != "custom" {
		return false
	}
	seen := map[int]bool{}
	for _, n := range pauseAfter {
		if n < 0 || n >= len(db.StageNames) || seen[n] {
			return false
		}
		seen[n] = true
	}
	return true
}

func (s *Server) getRun(w http.ResponseWriter, r *http.Request) {
	d, ok := s.loadRun(w, r)
	if !ok {
		return
	}
	// The run page shows each story's stages too (its story board, and the chat on a story).
	stories, err := s.Store.StoryStages(r.Context(), d.ID)
	if err != nil {
		s.internal(w, "get story stages", err)
		return
	}
	d.Stages = append(d.Stages, stories...)
	writeJSON(w, http.StatusOK, d)
}

func (s *Server) loadRun(w http.ResponseWriter, r *http.Request) (db.RunDetail, bool) {
	id := chi.URLParam(r, "runId")
	if uuid.Validate(id) != nil {
		problem(w, http.StatusNotFound, "not found", "")
		return db.RunDetail{}, false
	}
	d, err := s.Store.GetRun(r.Context(), id)
	if errors.Is(err, db.ErrNotFound) {
		problem(w, http.StatusNotFound, "not found", "")
		return d, false
	}
	if err != nil {
		s.internal(w, "get run", err)
		return d, false
	}
	return d, true
}

func stageParam(w http.ResponseWriter, r *http.Request) (int, bool) {
	n, err := strconv.Atoi(chi.URLParam(r, "stage"))
	if err != nil || n < 0 || n >= len(db.StageNames) {
		problem(w, http.StatusNotFound, "not found", "")
		return 0, false
	}
	return n, true
}

func storyParam(r *http.Request) string {
	return strings.TrimSpace(r.URL.Query().Get("story_id"))
}

func (s *Server) getStage(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "runId")
	n, ok := stageParam(w, r)
	if !ok || uuid.Validate(id) != nil {
		if ok {
			problem(w, http.StatusNotFound, "not found", "")
		}
		return
	}
	d, err := s.Store.GetStage(r.Context(), id, storyParam(r), n)
	if errors.Is(err, db.ErrNotFound) {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	if err != nil {
		s.internal(w, "get stage", err)
		return
	}
	d.Versions, d.Readiness, d.Events, d.Approvals = nonNil(d.Versions), nonNil(d.Readiness), nonNil(d.Events), nonNil(d.Approvals)
	if d.Status == "running" {
		// Best effort: the page still works without it, it just shows less.
		if p, err := s.Orchestrator.Progress(r.Context(), id); err == nil && p != nil {
			d.Progress = p
		}
	}
	writeJSON(w, http.StatusOK, d)
}

func (s *Server) getVersion(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "runId")
	n, ok := stageParam(w, r)
	if !ok {
		return
	}
	v, err := strconv.Atoi(chi.URLParam(r, "version"))
	if err != nil || v < 1 || uuid.Validate(id) != nil {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	ver, err := s.Store.GetVersion(r.Context(), id, storyParam(r), n, v)
	if errors.Is(err, db.ErrNotFound) {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	if err != nil {
		s.internal(w, "get version", err)
		return
	}
	writeJSON(w, http.StatusOK, ver)
}

// canChange is who may request changes, answer, edit or resolve on a stage: its approver role and the PM. The tech
// lead approves the lean flow's Tech plan (stage 4), so they may change it too.
func canChange(u auth.User, stage int) bool {
	return u.Has("pm") || u.Has(StageRole[stage]) || (stage == 4 && u.Has("tech-lead"))
}

// changeRoles names the roles canChange accepts for a stage, for messages.
func changeRoles(stage int) string {
	if stage == 4 {
		return "the pm or tech-lead role"
	}
	return "the pm or " + StageRole[stage] + " role"
}

func (s *Server) stageEvent(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	run, ok := s.loadRun(w, r)
	if !ok {
		return
	}
	n, ok := stageParam(w, r)
	if !ok {
		return
	}
	var in struct {
		StoryID       string          `json:"story_id"`
		Kind          string          `json:"kind"`
		Text          string          `json:"text"`
		Answers       json.RawMessage `json:"answers"`
		AcceptedRisks json.RawMessage `json:"accepted_risks"`
		Output        json.RawMessage `json:"output"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Text = strings.TrimSpace(in.Text)
	switch {
	case !slices.Contains([]string{"change", "answer", "edit", "resolve", "retry"}, in.Kind):
		problem(w, http.StatusBadRequest, "invalid kind", "kind must be change, answer, edit, resolve or retry")
		return
	case !canChange(u, n):
		problem(w, http.StatusForbidden, "forbidden", "changes to this stage need "+changeRoles(n))
		return
	case finished[run.Status]:
		problem(w, http.StatusConflict, "run finished", "this run is "+run.Status+"; start a new run to change it")
		return
	case len([]rune(in.Text)) > maxText:
		problem(w, http.StatusBadRequest, "text too long", "")
		return
	case in.Kind == "change" && in.Text == "":
		problem(w, http.StatusBadRequest, "text required", "describe the change you want")
		return
	case in.Kind == "answer" && !isJSONArray(in.Answers):
		problem(w, http.StatusBadRequest, "answers required", "answers must be a JSON array")
		return
	case in.Kind == "edit" && (!isJSONObject(in.Output) || len(in.Output) > maxOutput):
		problem(w, http.StatusBadRequest, "output required", "an edit needs the new output as a JSON object")
		return
	case in.Kind == "resolve" && in.Text == "" && !isJSONArray(in.Answers) && !isJSONArray(in.AcceptedRisks):
		problem(w, http.StatusBadRequest, "resolution required", "give an answer, a note or accepted risks")
		return
	case len(in.AcceptedRisks) > 0 && !isJSONArray(in.AcceptedRisks):
		problem(w, http.StatusBadRequest, "invalid accepted_risks", "")
		return
	}
	payload, _ := json.Marshal(map[string]json.RawMessage{"answers": in.Answers, "accepted_risks": in.AcceptedRisks, "output": in.Output})
	ev, err := s.Store.AddEvent(r.Context(), run.ID, in.StoryID, n, in.Kind, in.Text, payload, u.Name)
	if err != nil {
		s.internal(w, "add event", err)
		return
	}
	sig := orchestrator.Event{Type: in.Kind, Stage: n, StoryID: in.StoryID, Text: in.Text, Answers: in.Answers,
		AcceptedRisks: in.AcceptedRisks, Output: in.Output, User: u.Name}
	if err := s.Orchestrator.Signal(r.Context(), run.ID, sig); err != nil {
		s.Log.Error("signal workflow", "run_id", run.ID, "error", err)
		_ = s.Store.DeleteEvent(context.WithoutCancel(r.Context()), ev.ID)
		problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "not recorded; try again")
		return
	}
	writeJSON(w, http.StatusAccepted, ev)
}

func (s *Server) ask(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	if u.ReadOnly() {
		problem(w, http.StatusForbidden, "forbidden", "viewers can read but not ask agents")
		return
	}
	id := chi.URLParam(r, "runId")
	n, ok := stageParam(w, r)
	if !ok {
		return
	}
	var in struct {
		StoryID  string `json:"story_id"`
		Question string `json:"question"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Question = strings.TrimSpace(in.Question)
	if in.Question == "" || len([]rune(in.Question)) > maxText {
		problem(w, http.StatusBadRequest, "invalid question", "a question must be 1 to 5,000 characters")
		return
	}
	if uuid.Validate(id) != nil {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	st, err := s.Store.GetStage(r.Context(), id, in.StoryID, n)
	if errors.Is(err, db.ErrNotFound) {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	if err != nil {
		s.internal(w, "get stage", err)
		return
	}
	if len(st.Output) == 0 {
		problem(w, http.StatusConflict, "nothing to ask about", "this stage has no output yet")
		return
	}
	agent := StageAgent[n]
	if st.Agent != nil && *st.Agent != "" {
		agent = *st.Agent
	}
	var history []map[string]any
	for _, e := range st.Events {
		if e.Kind == "ask" && e.Text != nil {
			history = append(history, map[string]any{"question": *e.Text, "answer": json.RawMessage(e.Payload)})
		}
	}
	if len(history) > 5 {
		history = history[len(history)-5:]
	}
	hist, _ := json.Marshal(history)
	res, err := s.Orchestrator.Ask(r.Context(), orchestrator.AskInput{RunID: id, StoryID: in.StoryID, Stage: n, Agent: agent,
		Question: in.Question, Output: st.Output, History: hist})
	if err != nil {
		s.Log.Error("ask", "run_id", id, "error", err)
		problem(w, http.StatusBadGateway, "agent unavailable", "the agent could not answer; try again")
		return
	}
	payload, _ := json.Marshal(res)
	ev, err := s.Store.AddEvent(context.WithoutCancel(r.Context()), id, in.StoryID, n, "ask", in.Question, payload, u.Name)
	if err != nil {
		s.internal(w, "add event", err)
		return
	}
	writeJSON(w, http.StatusOK, ev)
}

func (s *Server) control(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	if !u.Has("pm") {
		problem(w, http.StatusForbidden, "forbidden", "controlling a run needs the pm role")
		return
	}
	run, ok := s.loadRun(w, r)
	if !ok {
		return
	}
	var in struct {
		Action     string `json:"action"`
		Mode       string `json:"mode"`
		PauseAfter []int  `json:"pause_after"`
	}
	if !decode(w, r, &in) {
		return
	}
	switch {
	case in.Action != "pause" && in.Action != "resume" && in.Action != "mode":
		problem(w, http.StatusBadRequest, "invalid action", "action must be pause, resume or mode")
		return
	case in.Action == "mode" && !validMode(in.Mode, in.PauseAfter):
		problem(w, http.StatusBadRequest, "invalid mode", "")
		return
	case finished[run.Status]:
		problem(w, http.StatusConflict, "run finished", "")
		return
	}
	payload, _ := json.Marshal(map[string]any{"mode": in.Mode, "pause_after": in.PauseAfter})
	ev, err := s.Store.AddEvent(r.Context(), run.ID, "", run.CurrentStage, in.Action, "", payload, u.Name)
	if err != nil {
		s.internal(w, "add event", err)
		return
	}
	if err := s.Orchestrator.Signal(r.Context(), run.ID, orchestrator.Event{Type: in.Action, Stage: run.CurrentStage, Mode: in.Mode, PauseAfter: in.PauseAfter, User: u.Name}); err != nil {
		s.Log.Error("signal workflow", "run_id", run.ID, "error", err)
		_ = s.Store.DeleteEvent(context.WithoutCancel(r.Context()), ev.ID)
		problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "not recorded; try again")
		return
	}
	writeJSON(w, http.StatusAccepted, ev)
}

func (s *Server) inbox(w http.ResponseWriter, r *http.Request) {
	items, err := s.Store.Inbox(r.Context())
	if err != nil {
		s.internal(w, "inbox", err)
		return
	}
	writeJSON(w, http.StatusOK, nonNil(items))
}

func (s *Server) decide(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	id := chi.URLParam(r, "approvalId")
	if uuid.Validate(id) != nil {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	var in struct {
		Decision string `json:"decision"`
		Reason   string `json:"reason"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	status := map[string]string{"approve": "approved", "reject": "rejected"}[in.Decision]
	switch {
	case status == "":
		problem(w, http.StatusBadRequest, "invalid decision", "decision must be approve or reject")
		return
	case in.Decision == "reject" && in.Reason == "":
		problem(w, http.StatusBadRequest, "reason required", "a rejection needs a reason")
		return
	case len([]rune(in.Reason)) > maxText:
		problem(w, http.StatusBadRequest, "reason too long", "")
		return
	}
	a, err := s.Store.GetApproval(r.Context(), id)
	if errors.Is(err, db.ErrNotFound) {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	if err != nil {
		s.internal(w, "get approval", err)
		return
	}
	if a.Role == "" || !u.Has(a.Role) {
		problem(w, http.StatusForbidden, "forbidden", "this checkpoint needs the "+a.Role+" role")
		return
	}
	if in.Decision == "approve" && (a.Kind == "needs_input" || a.Kind == "failed") {
		problem(w, http.StatusBadRequest, "cannot approve", "resolve the missing input or retry the stage instead")
		return
	}
	if in.Decision == "approve" && a.Stage == 1 && a.StoryID == "" {
		v, err := s.Store.GetVersion(r.Context(), a.RunID, "", 1, a.Version)
		if err != nil && !errors.Is(err, db.ErrNotFound) {
			s.internal(w, "get version", err)
			return
		}
		if err == nil {
			if why := notReadyToApprove(v.Output); why != "" {
				problem(w, http.StatusConflict, "not ready to approve", why)
				return
			}
		}
	}
	decided, err := s.Store.Decide(r.Context(), id, status, u.Name, in.Reason)
	switch {
	case errors.Is(err, db.ErrConflict):
		problem(w, http.StatusConflict, "already decided", "")
		return
	case errors.Is(err, db.ErrNotFound):
		problem(w, http.StatusNotFound, "not found", "")
		return
	case err != nil:
		s.internal(w, "decide", err)
		return
	}
	sig := orchestrator.Event{Type: in.Decision, Stage: a.Stage, StoryID: a.StoryID, ApprovalID: id, Text: in.Reason, User: u.Name}
	if err := s.Orchestrator.Signal(r.Context(), a.RunID, sig); err != nil {
		s.Log.Error("signal workflow", "run_id", a.RunID, "error", err)
		_ = s.Store.Undecide(context.WithoutCancel(r.Context()), id)
		problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "decision not recorded; try again")
		return
	}
	payload, _ := json.Marshal(map[string]any{"approval_id": id, "version": a.Version})
	if _, err := s.Store.AddEvent(context.WithoutCancel(r.Context()), a.RunID, a.StoryID, a.Stage, in.Decision, in.Reason, payload, u.Name); err != nil {
		s.Log.Error("record decision event", "error", err)
	}
	writeJSON(w, http.StatusOK, decided)
}

// notReadyToApprove says why a lean Requirements doc can't be approved yet: NFR numbers the agent guessed that
// nobody confirmed, or a hand edit with must-fix problems. Empty when it's ready (or isn't a Requirements doc).
func notReadyToApprove(out json.RawMessage) string {
	var doc struct {
		Kind     string            `json:"kind"`
		Sources  map[string]string `json:"nfr_sources"`
		Problems struct {
			Blocking []string `json:"blocking"`
		} `json:"problems"`
	}
	if json.Unmarshal(out, &doc) != nil || doc.Kind != "requirements" {
		return ""
	}
	if len(doc.Problems.Blocking) > 0 {
		return "fix this first: " + doc.Problems.Blocking[0]
	}
	var guessed []string
	for k, src := range doc.Sources {
		if src == "default" {
			guessed = append(guessed, k)
		}
	}
	if len(guessed) == 0 {
		return ""
	}
	slices.Sort(guessed)
	return fmt.Sprintf("confirm the %d NFR number(s) the agent guessed first: %s", len(guessed), strings.Join(guessed, ", "))
}

func (s *Server) internal(w http.ResponseWriter, what string, err error) {
	s.Log.Error(what, "error", err)
	problem(w, http.StatusInternalServerError, "internal error", "")
}

func isJSONArray(b json.RawMessage) bool {
	var v []json.RawMessage
	return len(b) > 0 && json.Unmarshal(b, &v) == nil
}

func isJSONObject(b json.RawMessage) bool {
	var v map[string]json.RawMessage
	return len(b) > 0 && json.Unmarshal(b, &v) == nil && v != nil
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	return decodeMax(w, r, v, maxBody)
}

// maxDraftBody fits a design system draft with its uploaded maps, logo files and font files.
const maxDraftBody = 6 << 20

func decodeMax(w http.ResponseWriter, r *http.Request, v any, limit int64) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		problem(w, http.StatusBadRequest, "invalid JSON", "")
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func problem(w http.ResponseWriter, status int, title, detail string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(status)
	body := map[string]any{"title": title, "status": status}
	if detail != "" {
		body["detail"] = detail
	}
	_ = json.NewEncoder(w).Encode(body)
}

func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}
