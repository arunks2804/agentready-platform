package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"slices"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
)

// Spending limits live in model-gateway, which every model call goes through and which enforces them. platform-api
// checks who may change them and passes the request on; it never stores them itself.

const (
	maxRunCap   = 1000.0
	maxMonthly  = 100000.0
	maxExtraUSD = 100.0
)

func (s *Server) budgetRoutes(r chi.Router) {
	r.Get("/budget", s.getBudget)
	r.Put("/budget", s.putBudget)
	r.Get("/runs/{runId}/budget", s.getRunBudget)
	r.Post("/runs/{runId}/budget", s.addRunBudget)
}

func (s *Server) getBudget(w http.ResponseWriter, r *http.Request) {
	s.gateway(w, r, http.MethodGet, "/v1/budget", nil)
}

func (s *Server) putBudget(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	if !u.Has("platform-admin") {
		problem(w, http.StatusForbidden, "forbidden", "changing the budget needs the platform-admin role")
		return
	}
	var in struct {
		RunCapUSD  *float64 `json:"run_cap_usd"`
		MonthlyUSD *float64 `json:"monthly_usd"`
		AtLimit    string   `json:"at_limit"`
	}
	if !decode(w, r, &in) {
		return
	}
	switch {
	case !money(in.RunCapUSD, 0, maxRunCap):
		problem(w, http.StatusBadRequest, "invalid run_cap_usd", fmt.Sprintf("the cap per run is $0 to $%.0f", maxRunCap))
		return
	case !money(in.MonthlyUSD, 0, maxMonthly):
		problem(w, http.StatusBadRequest, "invalid monthly_usd", fmt.Sprintf("the monthly budget is $0 to $%.0f", maxMonthly))
		return
	case !slices.Contains([]string{"free_only", "pause"}, in.AtLimit):
		problem(w, http.StatusBadRequest, "invalid at_limit", "at_limit must be free_only or pause")
		return
	}
	s.gateway(w, r, http.MethodPut, "/v1/budget", map[string]any{
		"run_cap_usd": *in.RunCapUSD, "monthly_usd": *in.MonthlyUSD, "at_limit": in.AtLimit, "updated_by": u.Name,
	})
}

func (s *Server) getRunBudget(w http.ResponseWriter, r *http.Request) {
	run, ok := s.loadRun(w, r)
	if !ok {
		return
	}
	s.gateway(w, r, http.MethodGet, "/v1/runs/"+run.ID+"/spend", nil)
}

// addRunBudget lets a run that reached its cap spend a little more; the person then retries the stage.
func (s *Server) addRunBudget(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	if !u.Has("pm") && !u.Has("platform-admin") {
		problem(w, http.StatusForbidden, "forbidden", "adding money to a run needs the pm or platform-admin role")
		return
	}
	run, ok := s.loadRun(w, r)
	if !ok {
		return
	}
	if finished[run.Status] {
		problem(w, http.StatusConflict, "run finished", "this run is "+run.Status)
		return
	}
	var in struct {
		ExtraUSD *float64 `json:"extra_usd"`
	}
	if !decode(w, r, &in) {
		return
	}
	if !money(in.ExtraUSD, 0.01, maxExtraUSD) {
		problem(w, http.StatusBadRequest, "invalid extra_usd", fmt.Sprintf("add $0.01 to $%.0f at a time", maxExtraUSD))
		return
	}
	s.gateway(w, r, http.MethodPost, "/v1/runs/"+run.ID+"/allowance", map[string]any{"extra_usd": *in.ExtraUSD, "updated_by": u.Name})
}

func money(v *float64, lo, hi float64) bool {
	return v != nil && !math.IsNaN(*v) && *v >= lo && *v <= hi
}

// gateway passes one request to model-gateway and its answer back. Its error details are short and contain no keys.
func (s *Server) gateway(w http.ResponseWriter, r *http.Request, method, path string, body any) {
	if s.GatewayURL == "" {
		problem(w, http.StatusServiceUnavailable, "budget unavailable", "the model gateway isn't configured")
		return
	}
	var b io.Reader
	if body != nil {
		raw, _ := json.Marshal(body)
		b = bytes.NewReader(raw)
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, s.GatewayURL+path, b)
	if err != nil {
		s.internal(w, "gateway request", err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if s.GatewayKey != "" {
		req.Header.Set("X-Admin-Token", s.GatewayKey)
	}
	c := s.GatewayHTTP
	if c == nil {
		c = http.DefaultClient
	}
	res, err := c.Do(req)
	if err != nil {
		s.Log.Error("model gateway", "path", path, "error", err)
		problem(w, http.StatusServiceUnavailable, "budget unavailable", "the model gateway can't be reached; try again")
		return
	}
	defer func() { _ = res.Body.Close() }()
	out, err := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if err != nil {
		s.internal(w, "gateway read", err)
		return
	}
	if res.StatusCode != http.StatusOK {
		var e struct {
			Detail any `json:"detail"`
		}
		_ = json.Unmarshal(out, &e)
		s.Log.Warn("model gateway refused", "path", path, "status", res.StatusCode)
		status := http.StatusBadGateway
		if res.StatusCode == http.StatusBadRequest || res.StatusCode == http.StatusUnprocessableEntity {
			status = http.StatusBadRequest
		}
		detail, _ := e.Detail.(string)
		problem(w, status, "budget not changed", truncate(detail, 300))
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(out)
}
