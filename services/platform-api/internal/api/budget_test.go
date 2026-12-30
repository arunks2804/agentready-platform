package api

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
)

type gwCall struct {
	Method, Path, Key string
	Body              map[string]any
}

func budgetSetup(t *testing.T, status int) (http.Handler, *fakeStore, *[]gwCall) {
	var mu sync.Mutex
	calls := &[]gwCall{}
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c := gwCall{Method: r.Method, Path: r.URL.Path, Key: r.Header.Get("X-Admin-Token")}
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &c.Body)
		mu.Lock()
		*calls = append(*calls, c)
		mu.Unlock()
		w.WriteHeader(status)
		if status != http.StatusOK {
			_, _ = w.Write([]byte(`{"detail":"a run can get at most $1,000 extra"}`))
			return
		}
		_, _ = w.Write([]byte(`{"run_cap_usd":2,"monthly_usd":30,"at_limit":"free_only","month_spent_usd":0}`))
	}))
	t.Cleanup(gw.Close)
	st, _, s := setupServer()
	s.GatewayURL = gw.URL
	s.GatewayKey = "gw-key"
	return s.Routes(), st, calls
}

func TestAnyoneCanReadTheBudget(t *testing.T) {
	h, _, calls := budgetSetup(t, http.StatusOK)
	rec := do(h, "GET", "/v1/budget", "viewer", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.JSONEq(t, `{"run_cap_usd":2,"monthly_usd":30,"at_limit":"free_only","month_spent_usd":0}`, rec.Body.String())
	require.Equal(t, []gwCall{{Method: "GET", Path: "/v1/budget", Key: "gw-key"}}, *calls)
	require.Equal(t, http.StatusUnauthorized, do(h, "GET", "/v1/budget", "", nil).Code)
}

func TestOnlyAdminsChangeTheBudget(t *testing.T) {
	h, _, calls := budgetSetup(t, http.StatusOK)
	body := map[string]any{"run_cap_usd": 5, "monthly_usd": 50, "at_limit": "pause"}
	for _, who := range []string{"pm", "tl", "viewer", "dl"} {
		require.Equal(t, http.StatusForbidden, do(h, "PUT", "/v1/budget", who, body).Code, who)
	}
	require.Empty(t, *calls)

	rec := do(h, "PUT", "/v1/budget", "admin", body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, *calls, 1)
	require.Equal(t, "PUT", (*calls)[0].Method)
	require.Equal(t, "gw-key", (*calls)[0].Key, "the gateway gets the platform's key")
	require.Equal(t, map[string]any{"run_cap_usd": 5.0, "monthly_usd": 50.0, "at_limit": "pause", "updated_by": "ada"}, (*calls)[0].Body,
		"who changed it comes from the token, not the request")
}

func TestBadBudgetIsRejectedBeforeTheGateway(t *testing.T) {
	h, _, calls := budgetSetup(t, http.StatusOK)
	for _, b := range []map[string]any{
		{"monthly_usd": 50, "at_limit": "pause"},
		{"run_cap_usd": -1, "monthly_usd": 50, "at_limit": "pause"},
		{"run_cap_usd": 5, "monthly_usd": 1e9, "at_limit": "pause"},
		{"run_cap_usd": 5, "monthly_usd": 50, "at_limit": "spend"},
		{"run_cap_usd": 5, "monthly_usd": 50, "at_limit": "pause", "updated_by": "mallory"},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "PUT", "/v1/budget", "admin", b).Code, b)
	}
	require.Empty(t, *calls)
}

func TestAddingMoneyToARun(t *testing.T) {
	h, st, calls := budgetSetup(t, http.StatusOK)
	path := "/v1/runs/" + runID + "/budget"
	require.Equal(t, http.StatusForbidden, do(h, "POST", path, "tl", map[string]any{"extra_usd": 1}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", path, "pm", map[string]any{"extra_usd": 0}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", path, "pm", map[string]any{"extra_usd": 500}).Code)
	require.Equal(t, http.StatusNotFound, do(h, "POST", "/v1/runs/00000000-0000-0000-0000-000000000000/budget", "pm", map[string]any{"extra_usd": 1}).Code)
	require.Equal(t, http.StatusNotFound, do(h, "POST", "/v1/runs/not-a-run/budget", "pm", map[string]any{"extra_usd": 1}).Code)
	require.Empty(t, *calls)

	require.Equal(t, http.StatusOK, do(h, "POST", path, "pm", map[string]any{"extra_usd": 1}).Code)
	require.Equal(t, gwCall{Method: "POST", Path: "/v1/runs/" + runID + "/allowance", Key: "gw-key", Body: map[string]any{"extra_usd": 1.0, "updated_by": "priya"}}, (*calls)[0])
	require.Equal(t, http.StatusOK, do(h, "GET", path, "viewer", nil).Code)
	require.Equal(t, "/v1/runs/"+runID+"/spend", (*calls)[1].Path)

	st.runs[runID] = db.RunDetail{Run: db.Run{ID: runID, Status: "completed"}}
	require.Equal(t, http.StatusConflict, do(h, "POST", path, "pm", map[string]any{"extra_usd": 1}).Code)
}

func TestGatewayRefusalIsPassedOnPlainly(t *testing.T) {
	h, _, _ := budgetSetup(t, http.StatusBadRequest)
	rec := do(h, "POST", "/v1/runs/"+runID+"/budget", "pm", map[string]any{"extra_usd": 1})
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "at most $1,000 extra")
}

func TestBudgetWithoutAGateway(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusServiceUnavailable, do(h, "GET", "/v1/budget", "pm", nil).Code)
}
