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
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
)

const approvalID = "11111111-1111-4111-8111-111111111111"

type fakeVerifier map[string]auth.User

func (f fakeVerifier) Verify(_ context.Context, raw string) (auth.User, error) {
	if u, ok := f[raw]; ok {
		return u, nil
	}
	return auth.User{}, errors.New("bad token")
}

type fakeStore struct {
	runs     map[string]db.Run
	approval db.Approval
	decided  string
	undone   bool
	failed   string
}

func (f *fakeStore) CreateRun(_ context.Context, id, title, _, user string) (db.Run, error) {
	r := db.Run{ID: id, Title: title, Status: "running", CurrentStage: 1, CreatedBy: user, CreatedAt: time.Now()}
	f.runs[id] = r
	return r, nil
}
func (f *fakeStore) MarkRunFailed(_ context.Context, id, _ string) error { f.failed = id; return nil }
func (f *fakeStore) ListRuns(context.Context, int) ([]db.Run, error)     { return nil, nil }
func (f *fakeStore) GetRun(_ context.Context, id string) (db.RunDetail, error) {
	r, ok := f.runs[id]
	if !ok {
		return db.RunDetail{}, db.ErrNotFound
	}
	return db.RunDetail{Run: r}, nil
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
func (f *fakeStore) Decide(_ context.Context, id, status, user, _ string) (db.Approval, error) {
	if f.decided != "" {
		return db.Approval{}, db.ErrConflict
	}
	f.decided = status
	a := f.approval
	a.Status, a.DecidedBy = status, &user
	return a, nil
}
func (f *fakeStore) Undecide(context.Context, string) error {
	f.undone = true
	f.decided = ""
	return nil
}

type fakeOrch struct {
	started  []orchestrator.RunInput
	signals  []orchestrator.ApprovalSignal
	startErr error
	sigErr   error
}

func (f *fakeOrch) StartRun(_ context.Context, in orchestrator.RunInput) error {
	f.started = append(f.started, in)
	return f.startErr
}
func (f *fakeOrch) SignalApproval(_ context.Context, _ string, s orchestrator.ApprovalSignal) error {
	f.signals = append(f.signals, s)
	return f.sigErr
}

func setup() (*fakeStore, *fakeOrch, http.Handler) {
	st := &fakeStore{runs: map[string]db.Run{}, approval: db.Approval{ID: approvalID, RunID: "r1", Stage: 1, Status: "waiting"}}
	or := &fakeOrch{}
	v := fakeVerifier{
		"pm":     {Name: "priya", Roles: []string{"pm"}},
		"viewer": {Name: "val", Roles: []string{"viewer"}},
		"admin":  {Name: "ada", Roles: []string{"platform-admin"}},
	}
	s := &Server{Store: st, Orchestrator: or, Verifier: v, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	return st, or, s.Routes()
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
	require.Equal(t, 200, do(h, "GET", "/healthz", "", nil).Code)
}

func TestV1NeedsValidToken(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, 401, do(h, "GET", "/v1/runs", "", nil).Code)
	rec := do(h, "GET", "/v1/runs", "forged", nil)
	require.Equal(t, 401, rec.Code)
	require.Equal(t, "application/problem+json", rec.Header().Get("Content-Type"))
	require.JSONEq(t, "[]", do(h, "GET", "/v1/runs", "viewer", nil).Body.String())
}

func TestCreateRunStartsWorkflow(t *testing.T) {
	st, or, h := setup()
	rec := do(h, "POST", "/v1/runs", "pm", map[string]string{"title": "Payouts", "prd": "# PRD"})
	require.Equal(t, 201, rec.Code, rec.Body.String())
	var r db.Run
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &r))
	require.Equal(t, "priya", r.CreatedBy)
	require.Len(t, or.started, 1)
	require.Equal(t, r.ID, or.started[0].RunID)
	require.Contains(t, st.runs, r.ID)
}

func TestCreateRunNeedsPMRole(t *testing.T) {
	_, or, h := setup()
	require.Equal(t, 403, do(h, "POST", "/v1/runs", "viewer", map[string]string{"title": "x", "prd": "y"}).Code)
	require.Empty(t, or.started)
	require.Equal(t, 201, do(h, "POST", "/v1/runs", "admin", map[string]string{"title": "x", "prd": "y"}).Code)
}

func TestCreateRunValidation(t *testing.T) {
	_, _, h := setup()
	for _, body := range []any{
		map[string]string{"title": "", "prd": "x"},
		map[string]string{"title": "x", "prd": "   "},
		map[string]any{"title": "x", "prd": "y", "extra": 1},
		"not an object",
	} {
		require.Equal(t, 400, do(h, "POST", "/v1/runs", "pm", body).Code, body)
	}
}

func TestCreateRunWorkflowDownMarksFailed(t *testing.T) {
	st, or, h := setup()
	or.startErr = errors.New("temporal down")
	require.Equal(t, 503, do(h, "POST", "/v1/runs", "pm", map[string]string{"title": "x", "prd": "y"}).Code)
	require.NotEmpty(t, st.failed)
}

func TestGetRun(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, 404, do(h, "GET", "/v1/runs/not-a-uuid", "pm", nil).Code)
	require.Equal(t, 404, do(h, "GET", "/v1/runs/"+approvalID, "pm", nil).Code)
}

func TestApproveSignalsWorkflow(t *testing.T) {
	st, or, h := setup()
	rec := do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]string{"decision": "approve"})
	require.Equal(t, 200, rec.Code, rec.Body.String())
	require.Equal(t, "approved", st.decided)
	require.Equal(t, []orchestrator.ApprovalSignal{{ApprovalID: approvalID, Decision: "approve", User: "priya"}}, or.signals)
	require.Equal(t, 409, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]string{"decision": "approve"}).Code)
}

func TestRejectNeedsReason(t *testing.T) {
	_, or, h := setup()
	require.Equal(t, 400, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]string{"decision": "reject"}).Code)
	require.Equal(t, 400, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]string{"decision": "maybe"}).Code)
	require.Empty(t, or.signals)
	require.Equal(t, 200, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]string{"decision": "reject", "reason": "unclear"}).Code)
}

func TestDecisionNeedsStageRole(t *testing.T) {
	st, _, h := setup()
	require.Equal(t, 403, do(h, "POST", "/v1/approvals/"+approvalID, "viewer", map[string]string{"decision": "approve"}).Code)
	require.Empty(t, st.decided)
}

func TestSignalFailureRevertsDecision(t *testing.T) {
	st, or, h := setup()
	or.sigErr = errors.New("down")
	require.Equal(t, 503, do(h, "POST", "/v1/approvals/"+approvalID, "pm", map[string]string{"decision": "approve"}).Code)
	require.True(t, st.undone)
	require.Empty(t, st.decided)
}

func TestUnknownApproval(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, 404, do(h, "POST", "/v1/approvals/22222222-2222-4222-8222-222222222222", "pm", map[string]string{"decision": "approve"}).Code)
}
