package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
)

const (
	approvalID = "11111111-1111-4111-8111-111111111111"
	runID      = "22222222-2222-4222-8222-222222222222"
)

type fakeVerifier map[string]auth.User

func (f fakeVerifier) Verify(_ context.Context, raw string) (auth.User, error) {
	if u, ok := f[raw]; ok {
		return u, nil
	}
	return auth.User{}, errors.New("bad token")
}

type fakeStore struct {
	runs     map[string]db.RunDetail
	created  []db.NewRun
	approval db.Approval
	stage    db.StageDetail
	events   []db.Event
	deleted  []int64
	decided  string
	undone   bool
	failed   string
	seeded   map[string][]db.Seed
	// versionOut, when set, is every saved version's output.
	versionOut json.RawMessage
}

func (f *fakeStore) CreateRun(_ context.Context, n db.NewRun) (db.Run, error) {
	f.created = append(f.created, n)
	r := db.Run{ID: n.ID, Title: n.Title, Status: "running", CreatedBy: n.User, CreatedAt: time.Now(), Mode: n.Mode, StartFrom: n.StartFrom}
	f.runs[n.ID] = db.RunDetail{Run: r}
	return r, nil
}
func (f *fakeStore) MarkRunFailed(_ context.Context, id, _ string) error { f.failed = id; return nil }
func (f *fakeStore) ListRuns(context.Context, int) ([]db.Run, error) {
	out := []db.Run{}
	for _, r := range f.runs {
		out = append(out, r.Run)
	}
	return out, nil
}

// GetRun has only the run's own stages, as the real store does; StoryStages has its stories'.
func (f *fakeStore) GetRun(_ context.Context, id string) (db.RunDetail, error) {
	r, ok := f.runs[id]
	if !ok {
		return db.RunDetail{}, db.ErrNotFound
	}
	r.Stages = slices.DeleteFunc(slices.Clone(r.Stages), func(s db.Stage) bool { return s.StoryID != "" })
	return r, nil
}
func (f *fakeStore) StoryStages(_ context.Context, id string) ([]db.Stage, error) {
	var out []db.Stage
	for _, s := range f.runs[id].Stages {
		if s.StoryID != "" {
			out = append(out, s)
		}
	}
	return out, nil
}
func (f *fakeStore) GetStage(_ context.Context, runID, _ string, n int) (db.StageDetail, error) {
	if _, ok := f.runs[runID]; !ok {
		return db.StageDetail{}, db.ErrNotFound
	}
	d := f.stage
	d.Number = n
	return d, nil
}
func (f *fakeStore) GetVersion(_ context.Context, _, _ string, _, v int) (db.Version, error) {
	if f.versionOut != nil {
		return db.Version{VersionMeta: db.VersionMeta{Version: v}, Output: f.versionOut}, nil
	}
	if v != 1 {
		return db.Version{}, db.ErrNotFound
	}
	return db.Version{VersionMeta: db.VersionMeta{Version: 1}, Output: json.RawMessage(`{"a":1}`)}, nil
}
func (f *fakeStore) AddEvent(_ context.Context, _, _ string, stage int, kind, text string, payload json.RawMessage, actor string) (db.Event, error) {
	e := db.Event{ID: int64(len(f.events) + 1), Kind: kind, Text: &text, Payload: payload, Actor: actor}
	f.events = append(f.events, e)
	return e, nil
}
func (f *fakeStore) DeleteEvent(_ context.Context, id int64) error {
	f.deleted = append(f.deleted, id)
	return nil
}
func (f *fakeStore) Inbox(context.Context) ([]db.Approval, error) {
	return []db.Approval{f.approval}, nil
}
func (f *fakeStore) GetApproval(_ context.Context, id string) (db.Approval, error) {
	if id != f.approval.ID {
		return db.Approval{}, db.ErrNotFound
	}
	return f.approval, nil
}
func (f *fakeStore) Decide(_ context.Context, _, status, user, _ string) (db.Approval, error) {
	if f.decided != "" {
		return db.Approval{}, db.ErrConflict
	}
	f.decided = status
	a := f.approval
	a.Status, a.DecidedBy = status, &user
	return a, nil
}
func (f *fakeStore) SeedStages(_ context.Context, runID, _ string, seeds []db.Seed) error {
	if f.seeded == nil {
		f.seeded = map[string][]db.Seed{}
	}
	f.seeded[runID] = seeds
	return nil
}
func (f *fakeStore) Undecide(context.Context, string) error {
	f.undone = true
	f.decided = ""
	return nil
}

type fakeOrch struct {
	started  []orchestrator.RunInput
	signals  []orchestrator.Event
	asked    []orchestrator.AskInput
	startErr error
	sigErr   error
	askErr   error
	tasks    []orchestrator.TaskInput
	taskOut  json.RawMessage
	taskErr  error
	progress *orchestrator.Progress
}

func (f *fakeOrch) Progress(_ context.Context, _ string) (*orchestrator.Progress, error) {
	return f.progress, nil
}

func (f *fakeOrch) Task(_ context.Context, in orchestrator.TaskInput) (orchestrator.TaskResult, error) {
	f.tasks = append(f.tasks, in)
	return orchestrator.TaskResult{Output: f.taskOut, Model: "gpt-oss-120b"}, f.taskErr
}

func (f *fakeOrch) StartRun(_ context.Context, in orchestrator.RunInput) error {
	f.started = append(f.started, in)
	return f.startErr
}
func (f *fakeOrch) Signal(_ context.Context, _ string, ev orchestrator.Event) error {
	f.signals = append(f.signals, ev)
	return f.sigErr
}
func (f *fakeOrch) Ask(_ context.Context, in orchestrator.AskInput) (orchestrator.AskResult, error) {
	f.asked = append(f.asked, in)
	return orchestrator.AskResult{Answer: "Because the PRD names three currencies.", Model: "m"}, f.askErr
}

func setup() (*fakeStore, *fakeOrch, http.Handler) {
	st, or, s := setupServer()
	return st, or, s.Routes()
}

// setupServer is setup with the Server itself; background agent jobs run before the request returns.
func setupServer() (*fakeStore, *fakeOrch, *Server) {
	st := &fakeStore{
		runs:     map[string]db.RunDetail{runID: {Run: db.Run{ID: runID, Status: "waiting", CurrentStage: 1}}},
		approval: db.Approval{ID: approvalID, RunID: runID, Stage: 1, Kind: "approval", Role: "pm", Status: "waiting", Version: 2},
		stage:    db.StageDetail{Stage: db.Stage{Output: json.RawMessage(`{"prd":"x"}`)}},
	}
	or := &fakeOrch{}
	v := fakeVerifier{
		"pm":     {Name: "priya", Roles: []string{"pm"}},
		"tl":     {Name: "tom", Roles: []string{"tech-lead"}},
		"viewer": {Name: "val", Roles: []string{"viewer"}},
		"admin":  {Name: "ada", Roles: []string{"platform-admin"}},
		"dl":     {Name: "dana", Roles: []string{"design-lead"}},
		"sre":    {Name: "sara", Roles: []string{"sre"}},
	}
	s := &Server{Store: st, Orchestrator: or, Docs: seededDocs(), Verifier: v, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	s.RunJob = s.runCreate
	return st, or, s
}

func do(h http.Handler, method, path, token string, body any) *httptest.ResponseRecorder {
	var b io.Reader
	if body != nil {
		raw, _ := json.Marshal(body)
		b = bytes.NewReader(raw)
	}
	req := httptest.NewRequest(method, path, b)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestHealthNeedsNoToken(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusOK, do(h, "GET", "/healthz", "", nil).Code)
}

func TestV1NeedsValidToken(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusUnauthorized, do(h, "GET", "/v1/runs", "", nil).Code)
	require.Equal(t, http.StatusUnauthorized, do(h, "GET", "/v1/runs", "forged", nil).Code)
	require.Equal(t, http.StatusOK, do(h, "GET", "/v1/runs", "viewer", nil).Code)
}

func TestCreateRunFromPRD(t *testing.T) {
	st, or, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Payouts", "prd": "# PRD", "mode": "custom", "pause_after": []int{1, 2}})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Len(t, or.started, 1)
	require.Equal(t, "prd", or.started[0].StartFrom)
	require.Equal(t, []int{1, 2}, or.started[0].PauseAfter)
	require.Equal(t, "priya", st.created[0].User)
}

func TestCreateRunFromIdea(t *testing.T) {
	_, or, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Receipts", "start_from": "idea", "brief": "Merchants want receipts for payments", "mode": "autopilot"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Equal(t, "idea", or.started[0].StartFrom)
	require.Equal(t, "autopilot", or.started[0].Mode)
}

func TestCreateRunStraightToThePRDKeepsItsScope(t *testing.T) {
	st, or, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "WhatsApp receipts", "start_from": "brief",
		"brief": "Merchants want to send receipts by WhatsApp", "product_id": "merchant-dashboard", "goal_id": "trust",
		"markets": []string{"India", " india ", "UK"}, "origin": map[string]any{"run_id": runID, "note": "Suggested in a chat"}})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Equal(t, "brief", or.started[0].StartFrom)
	var scope struct {
		Kind string `json:"kind"`
		Goal struct {
			ID, Title string
		} `json:"goal"`
		Markets []string `json:"markets"`
		Origin  struct {
			RunID string `json:"run_id"`
		} `json:"origin"`
	}
	require.NoError(t, json.Unmarshal(st.created[0].Scope, &scope))
	require.Equal(t, "feature", scope.Kind, "an existing product's run defaults to a feature")
	require.Equal(t, "Merchants trust us with their money", scope.Goal.Title, "the goal is copied in")
	require.Equal(t, []string{"India", "UK"}, scope.Markets, "markets are trimmed and de-duplicated")
	require.Equal(t, runID, scope.Origin.RunID)
}

func TestARunForANewProductIsAProductByDefault(t *testing.T) {
	st, _, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Bloomwell", "start_from": "idea", "brief": "A wellness app for busy parents", "product_id": "bloomwell-app"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var sc struct {
		Kind        string `json:"kind"`
		GoalOptions []struct {
			ID string `json:"id"`
		} `json:"goal_options"`
		Principles []companyGoal `json:"principles"`
	}
	require.NoError(t, json.Unmarshal(st.created[0].Scope, &sc))
	require.Equal(t, "product", sc.Kind)
	require.Len(t, sc.GoalOptions, 5, "with no goal chosen, the agents get the company's goals to pick from")
	require.Len(t, sc.Principles, 3, "engineering goals are the bar every run meets, not options")

	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Push", "start_from": "idea", "brief": "Cut support costs by a third", "kind": "initiative"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(st.created[1].Scope, &sc))
	require.Equal(t, "initiative", sc.Kind)
}

func TestCreateRunNeedsPMRole(t *testing.T) {
	_, or, h := setup()
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/runs", "viewer", map[string]any{"title": "x", "prd": "y"}).Code)
	require.Empty(t, or.started)
}

func TestCreateRunValidation(t *testing.T) {
	_, or, h := setup()
	for name, body := range map[string]any{
		"title too long":   map[string]any{"title": strings.Repeat("x", 201), "prd": "x"},
		"no prd":           map[string]any{"title": "t", "prd": "  "},
		"short brief":      map[string]any{"title": "t", "start_from": "idea", "brief": "short"},
		"bad start":        map[string]any{"title": "t", "start_from": "dream", "prd": "x"},
		"brief, no idea":   map[string]any{"title": "t", "start_from": "brief", "brief": " "},
		"bad kind":         map[string]any{"title": "t", "prd": "x", "kind": "epic"},
		"unknown goal":     map[string]any{"title": "t", "prd": "x", "goal_id": "world-peace"},
		"too many markets": map[string]any{"title": "t", "prd": "x", "markets": []string{"a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"}},
		"bad mode":         map[string]any{"title": "t", "prd": "x", "mode": "yolo"},
		"bad stage":        map[string]any{"title": "t", "prd": "x", "mode": "custom", "pause_after": []int{99}},
		"duplicate stage":  map[string]any{"title": "t", "prd": "x", "mode": "custom", "pause_after": []int{1, 1}},
		"unknown field":    map[string]any{"title": "t", "prd": "x", "evil": true},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/runs", "pm", body).Code, name)
	}
	require.Empty(t, or.started)
}

func TestCreateRunWorkflowDownMarksFailed(t *testing.T) {
	st, or, h := setup()
	or.startErr = errors.New("down")
	require.Equal(t, http.StatusServiceUnavailable, do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "t", "prd": "x"}).Code)
	require.NotEmpty(t, st.failed)
}

func TestGetRunAndStage(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusOK, do(h, "GET", "/v1/runs/"+runID, "viewer", nil).Code)
	require.Equal(t, http.StatusNotFound, do(h, "GET", "/v1/runs/not-a-uuid", "viewer", nil).Code)
	rec := do(h, "GET", "/v1/runs/"+runID+"/stages/1", "viewer", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"versions":[]`)
	require.Equal(t, http.StatusNotFound, do(h, "GET", "/v1/runs/"+runID+"/stages/15", "viewer", nil).Code)
	require.Equal(t, http.StatusOK, do(h, "GET", "/v1/runs/"+runID+"/stages/1/versions/1", "viewer", nil).Code)
	require.Equal(t, http.StatusNotFound, do(h, "GET", "/v1/runs/"+runID+"/stages/1/versions/7", "viewer", nil).Code)
}

func TestChangeRequestSignalsWorkflow(t *testing.T) {
	st, or, h := setup()
	rec := do(h, "POST", "/v1/runs/"+runID+"/stages/1/events", "pm", map[string]any{"kind": "change", "text": "Add a non-goal about refunds"})
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	require.Equal(t, orchestrator.Event{Type: "change", Stage: 1, Text: "Add a non-goal about refunds", User: "priya"}, or.signals[0])
	require.Equal(t, "change", st.events[0].Kind)
}

func TestStageEventPermissionsAndValidation(t *testing.T) {
	st, or, h := setup()
	path := "/v1/runs/" + runID + "/stages/2/events"
	require.Equal(t, http.StatusForbidden, do(h, "POST", path, "viewer", map[string]any{"kind": "change", "text": "x"}).Code)
	require.Equal(t, http.StatusAccepted, do(h, "POST", path, "dl", map[string]any{"kind": "change", "text": "x"}).Code, "the design lead owns design")
	require.Equal(t, http.StatusForbidden, do(h, "POST", path, "tl", map[string]any{"kind": "change", "text": "x"}).Code, "design isn't the tech lead's")
	require.Equal(t, http.StatusAccepted, do(h, "POST", "/v1/runs/"+runID+"/stages/3/events", "tl", map[string]any{"kind": "change", "text": "x"}).Code, "the tech lead owns architecture")
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/runs/"+runID+"/stages/13/events", "tl", map[string]any{"kind": "change", "text": "x"}).Code, "deploy belongs to sre")
	for name, body := range map[string]any{
		"empty change": map[string]any{"kind": "change"},
		"bad kind":     map[string]any{"kind": "delete", "text": "x"},
		"bad answers":  map[string]any{"kind": "answer", "answers": "yes"},
		"edit no obj":  map[string]any{"kind": "edit", "output": []int{1}},
		"empty fix":    map[string]any{"kind": "resolve"},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "POST", path, "pm", body).Code, name)
	}
	st.runs[runID] = db.RunDetail{Run: db.Run{ID: runID, Status: "completed"}}
	require.Equal(t, http.StatusConflict, do(h, "POST", path, "pm", map[string]any{"kind": "change", "text": "x"}).Code)
	require.Len(t, or.signals, 2)
}

func TestEditAndAnswerAndResolve(t *testing.T) {
	_, or, h := setup()
	path := "/v1/runs/" + runID + "/stages/1/events"
	require.Equal(t, http.StatusAccepted, do(h, "POST", path, "pm", map[string]any{"kind": "edit", "output": map[string]any{"prd": "new"}}).Code)
	require.Equal(t, http.StatusAccepted, do(h, "POST", path, "pm", map[string]any{"kind": "answer", "answers": []map[string]string{{"question": "q", "answer": "a"}}}).Code)
	require.Equal(t, http.StatusAccepted, do(h, "POST", path, "pm", map[string]any{"kind": "resolve", "accepted_risks": []map[string]string{{"item_id": "x", "reason": "known"}}}).Code)
	require.JSONEq(t, `{"prd":"new"}`, string(or.signals[0].Output))
	require.Len(t, or.signals, 3)
}

func TestSignalFailureRemovesEvent(t *testing.T) {
	st, or, h := setup()
	or.sigErr = errors.New("down")
	require.Equal(t, http.StatusServiceUnavailable, do(h, "POST", "/v1/runs/"+runID+"/stages/1/events", "pm", map[string]any{"kind": "change", "text": "x"}).Code)
	require.Equal(t, []int64{1}, st.deleted)
}

func TestAsk(t *testing.T) {
	st, or, h := setup()
	rec := do(h, "POST", "/v1/runs/"+runID+"/stages/1/ask", "tl", map[string]any{"question": "Why is currency blocking?"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "prd-reviewer", or.asked[0].Agent)
	require.Equal(t, "ask", st.events[0].Kind)
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/runs/"+runID+"/stages/1/ask", "viewer", map[string]any{"question": "q"}).Code)
	st.stage.Output = nil
	require.Equal(t, http.StatusConflict, do(h, "POST", "/v1/runs/"+runID+"/stages/1/ask", "pm", map[string]any{"question": "q"}).Code)
}

func TestControl(t *testing.T) {
	_, or, h := setup()
	path := "/v1/runs/" + runID + "/control"
	require.Equal(t, http.StatusAccepted, do(h, "POST", path, "pm", map[string]any{"action": "pause"}).Code)
	require.Equal(t, http.StatusAccepted, do(h, "POST", path, "pm", map[string]any{"action": "mode", "mode": "autopilot"}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", path, "pm", map[string]any{"action": "mode", "mode": "fast"}).Code)
	require.Equal(t, http.StatusForbidden, do(h, "POST", path, "tl", map[string]any{"action": "pause"}).Code)
	require.Equal(t, "pause", or.signals[0].Type)
	require.Equal(t, "autopilot", or.signals[1].Mode)
}

func TestApproveSignalsWorkflow(t *testing.T) {
	st, or, h := setup()
	rec := do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "approve"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "approved", st.decided)
	require.Equal(t, orchestrator.Event{Type: "approve", Stage: 1, ApprovalID: approvalID, User: "priya"}, or.signals[0])
	require.Equal(t, "approve", st.events[0].Kind)
	require.Equal(t, http.StatusConflict, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "approve"}).Code)
}

func TestTheRequirementsWaitForTheGuessedNFRsToBeConfirmed(t *testing.T) {
	st, or, h := setup()
	st.versionOut = json.RawMessage(`{"kind":"requirements","nfr_sources":{"uptime_percent":"default","response_ms_p95":"product","users_at_launch":"default"}}`)
	rec := do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "approve"})
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "confirm the 2 NFR number(s) the agent guessed first: uptime_percent, users_at_launch")
	require.Empty(t, or.signals)

	st.versionOut = json.RawMessage(`{"kind":"requirements","nfr_sources":{},"problems":{"blocking":["Add at least one goal."]}}`)
	rec = do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "approve"})
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "Add at least one goal.")

	// Rejecting is always possible; confirmed numbers let it through.
	st.versionOut = json.RawMessage(`{"kind":"requirements","nfr_sources":{"uptime_percent":"run"}}`)
	require.Equal(t, http.StatusOK, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "approve"}).Code)
}

func TestRejectNeedsReason(t *testing.T) {
	_, or, h := setup()
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "reject"}).Code)
	require.Empty(t, or.signals)
}

func TestDecisionNeedsApprovalRole(t *testing.T) {
	_, or, h := setup()
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/approvals/"+approvalID, "tl", map[string]any{"decision": "approve"}).Code)
	require.Equal(t, http.StatusOK, do(h, "POST", "/v1/approvals/"+approvalID, "admin", map[string]any{"decision": "approve"}).Code, "platform-admin has every role")
	require.Len(t, or.signals, 1)
}

func TestNeedsInputCannotBeApproved(t *testing.T) {
	st, _, h := setup()
	st.approval.Kind = "needs_input"
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "approve"}).Code)
	require.Equal(t, http.StatusOK, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "reject", "reason": "drop it"}).Code)
}

func TestSignalFailureRevertsDecision(t *testing.T) {
	st, or, h := setup()
	or.sigErr = errors.New("down")
	require.Equal(t, http.StatusServiceUnavailable, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]any{"decision": "approve"}).Code)
	require.True(t, st.undone)
}

func TestUnknownApproval(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusNotFound, do(h, "POST", "/v1/approvals/33333333-3333-4333-8333-333333333333", "pm", map[string]any{"decision": "approve"}).Code)
}

func TestCreateRunKeepsAProductSnapshot(t *testing.T) {
	st, _, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Depot heatmap", "start_from": "idea", "brief": "Show where vehicles wait at the depot", "product_id": "ops-console"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	n := st.created[len(st.created)-1]
	require.Equal(t, "ops-console", n.ProductID)
	var snap struct {
		Name string `json:"name"`
		Look struct {
			DesignSystem struct {
				DesignSystem string `json:"design_system"`
				Version      int    `json:"version"`
			} `json:"design_system"`
		} `json:"look"`
	}
	require.NoError(t, json.Unmarshal(n.Product, &snap))
	require.Equal(t, "Ops Console", snap.Name)
	require.Equal(t, "nova-internal", snap.Look.DesignSystem.DesignSystem)

	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "x", "prd": "# PRD", "product_id": "nope"})
	require.Equal(t, http.StatusNotFound, rec.Code)
	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "No product", "prd": "# PRD"})
	require.Equal(t, http.StatusCreated, rec.Code, "a run without a product still works")
	require.Nil(t, st.created[len(st.created)-1].Product)
}

func TestTheSnapshotCarriesTheDesignBriefAndDecisions(t *testing.T) {
	st, _, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Streaks", "prd": "# PRD", "product_id": "bloomwell-app"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var snap struct {
		Brief map[string]string `json:"design_brief"`
	}
	require.NoError(t, json.Unmarshal(st.created[len(st.created)-1].Product, &snap))
	require.Equal(t, "Gentle, warm, encouraging", snap.Brief["feel"])
	require.Contains(t, snap.Brief["avoid"], "diet-culture")

	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Points", "prd": "# PRD", "product_id": "loyalty"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var snap2 struct {
		Decisions []productDecision `json:"decisions"`
		Brief     map[string]string `json:"design_brief"`
	}
	require.NoError(t, json.Unmarshal(st.created[len(st.created)-1].Product, &snap2))
	require.Len(t, snap2.Decisions, 1)
	d := snap2.Decisions[0]
	require.Equal(t, "proposed", d.Status, "nobody chose yet, so it's the recommendation, marked open")
	require.Equal(t, "Use Nova Merchant v2", d.Choice)
	require.Nil(t, snap2.Brief, "no design system, no brief")

	require.Equal(t, http.StatusOK, do(h, "POST", "/v1/products/loyalty/decisions/d-loyalty-ds", "pm", map[string]any{"option": "new"}).Code)
	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "Points 2", "prd": "# PRD", "product_id": "loyalty"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.NoError(t, json.Unmarshal(st.created[len(st.created)-1].Product, &snap2))
	require.Equal(t, productDecision{Question: d.Question, Status: "decided", Choice: "A new consumer design system", Why: d.Why, By: "priya", Option: "new"}, snap2.Decisions[0])
}

func TestRunningStageShowsWhatTheAgentIsDoing(t *testing.T) {
	st, or, h := setup()
	path := "/v1/runs/" + runID + "/stages/1"
	or.progress = &orchestrator.Progress{Attempt: 2, MaxAttempts: 3, Try: 2, Tries: 2, Note: "answer cut off"}
	require.NotContains(t, do(h, "GET", path, "viewer", nil).Body.String(), "progress", "only while it runs")
	st.stage.Status = "running"
	rec := do(h, "GET", path, "viewer", nil)
	require.Contains(t, rec.Body.String(), `"progress":{"attempt":2,"max_attempts":3,"try":2,"tries":2,"note":"answer cut off"}`)
}

func TestTheTitleIsOptional(t *testing.T) {
	st, _, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"start_from": "idea", "brief": "let merchants send a branded receipt by email. Support re-sends them today."})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Equal(t, "Let merchants send a branded receipt by email", st.created[len(st.created)-1].Title)
	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"prd": "# PRD: Depot heatmap\n\nBody"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Equal(t, "Depot heatmap", st.created[len(st.created)-1].Title)
}

func TestTypedGoalsByCategory(t *testing.T) {
	st, _, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "t", "prd": "x", "goals": []map[string]any{
		{"category": "customers", "text": "Fewer receipt tickets", "main": true},
		{"category": "business", "text": "More repeat buyers"},
		{"category": "trust", "text": "  "},
	}})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var sc struct {
		Goals []runGoal   `json:"goals"`
		Goal  companyGoal `json:"goal"`
	}
	require.NoError(t, json.Unmarshal(st.created[len(st.created)-1].Scope, &sc))
	require.Len(t, sc.Goals, 2, "blank goals are dropped")
	require.Equal(t, "Fewer receipt tickets", sc.Goal.Title)
	for name, goals := range map[string]any{
		"bad category": []map[string]any{{"category": "vibes", "text": "x"}},
		"two mains":    []map[string]any{{"category": "business", "text": "a", "main": true}, {"category": "customers", "text": "b", "main": true}},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "t", "prd": "x", "goals": goals}).Code, name)
	}
}

func TestAChangeRevisesTheFeaturesApprovedPRD(t *testing.T) {
	st, _, h := setup()
	st.runs[runID] = db.RunDetail{Run: db.Run{ID: runID, Title: "Branded receipts", Status: "completed"}, Stages: []db.Stage{{Number: 1, ApprovedVersion: 1}}}
	rec := do(h, "POST", "/v1/runs", "pm", map[string]any{"kind": "change", "feature": runID, "brief": "Add the receipt number"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	n := st.created[len(st.created)-1]
	require.Equal(t, "Change to Branded receipts", n.Title)
	require.Equal(t, "prd", n.StartFrom)
	require.Equal(t, `{"a":1}`, n.PRD, "the approved PRD version is the starting PRD")
	require.Contains(t, string(n.Scope), `"feature":"`+runID+`"`)

	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/runs", "pm", map[string]any{"kind": "change", "feature": runID, "brief": " "}).Code, "say what changes")
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/runs", "pm", map[string]any{"kind": "change", "feature": "nope", "brief": "x"}).Code)
	st.runs[runID] = db.RunDetail{Run: db.Run{ID: runID, Title: "Draft"}, Stages: []db.Stage{{Number: 1}}}
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/runs", "pm", map[string]any{"kind": "change", "feature": runID, "brief": "x"}).Code, "no approved PRD yet")
}
