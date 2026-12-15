// Package api implements contracts/openapi/platform-api.yaml.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
)

const (
	maxBody   = 1 << 20 // 1 MiB; a PRD is limited to 200,000 characters
	maxPRD    = 200_000
	maxTitle  = 200
	maxReason = 2000
)

// RoleForStage is who may decide each checkpoint.
var RoleForStage = map[int]string{1: "pm", 2: "tech-lead", 3: "tech-lead", 6: "service-owner", 11: "service-owner", 12: "sre"}

type Store interface {
	CreateRun(ctx context.Context, id, title, prd, user string) (db.Run, error)
	MarkRunFailed(ctx context.Context, id, msg string) error
	ListRuns(ctx context.Context, limit int) ([]db.Run, error)
	GetRun(ctx context.Context, id string) (db.RunDetail, error)
	Inbox(ctx context.Context) ([]db.Approval, error)
	GetApproval(ctx context.Context, id string) (db.Approval, error)
	Decide(ctx context.Context, id, status, user, reason string) (db.Approval, error)
	Undecide(ctx context.Context, id string) error
}

type Server struct {
	Store        Store
	Orchestrator orchestrator.Orchestrator
	Verifier     auth.Verifier
	Log          *slog.Logger
	Ready        func(context.Context) error
}

func (s *Server) Routes() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID, middleware.RealIP, middleware.Recoverer, middleware.Timeout(30*time.Second))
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
		r.Get("/runs", s.listRuns)
		r.Post("/runs", s.createRun)
		r.Get("/runs/{runId}", s.getRun)
		r.Get("/inbox", s.inbox)
		r.Post("/approvals/{approvalId}", s.decide)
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
		Title string `json:"title"`
		PRD   string `json:"prd"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Title = strings.TrimSpace(in.Title)
	switch {
	case in.Title == "" || len([]rune(in.Title)) > maxTitle:
		problem(w, http.StatusBadRequest, "invalid title", "title must be 1 to 200 characters")
		return
	case strings.TrimSpace(in.PRD) == "" || len([]rune(in.PRD)) > maxPRD:
		problem(w, http.StatusBadRequest, "invalid PRD", "PRD must be 1 to 200,000 characters")
		return
	}
	id := uuid.NewString()
	run, err := s.Store.CreateRun(r.Context(), id, in.Title, in.PRD, u.Name)
	if err != nil {
		s.internal(w, "create run", err)
		return
	}
	if err := s.Orchestrator.StartRun(r.Context(), orchestrator.RunInput{RunID: id, PRD: in.PRD}); err != nil {
		s.Log.Error("start workflow", "run_id", id, "error", err)
		_ = s.Store.MarkRunFailed(context.WithoutCancel(r.Context()), id, "could not start the pipeline")
		problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "the run was saved but could not start; try again")
		return
	}
	writeJSON(w, http.StatusCreated, run)
}

func (s *Server) getRun(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "runId")
	if uuid.Validate(id) != nil {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	d, err := s.Store.GetRun(r.Context(), id)
	if errors.Is(err, db.ErrNotFound) {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	if err != nil {
		s.internal(w, "get run", err)
		return
	}
	writeJSON(w, http.StatusOK, d)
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
	case len([]rune(in.Reason)) > maxReason:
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
	if role := RoleForStage[a.Stage]; role == "" || !u.Has(role) {
		problem(w, http.StatusForbidden, "forbidden", "this checkpoint needs the "+RoleForStage[a.Stage]+" role")
		return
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
	sig := orchestrator.ApprovalSignal{ApprovalID: id, Decision: in.Decision, Reason: in.Reason, User: u.Name}
	if err := s.Orchestrator.SignalApproval(r.Context(), a.RunID, sig); err != nil {
		s.Log.Error("signal workflow", "run_id", a.RunID, "error", err)
		_ = s.Store.Undecide(context.WithoutCancel(r.Context()), id)
		problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "decision not recorded; try again")
		return
	}
	writeJSON(w, http.StatusOK, decided)
}

func (s *Server) internal(w http.ResponseWriter, what string, err error) {
	s.Log.Error(what, "error", err)
	problem(w, http.StatusInternalServerError, "internal error", "")
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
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
