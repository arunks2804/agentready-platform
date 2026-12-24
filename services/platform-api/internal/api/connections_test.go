package api

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/maptiles"
)

const secretKey = "sk-test-0123456789abcdef"

type fakeSecrets struct {
	data     map[string]map[string]string
	keychain map[string]bool
	restarts []string
}

func (f *fakeSecrets) SetKey(_ context.Context, secret, env, value string) error {
	if f.data[secret] == nil {
		f.data[secret] = map[string]string{}
	}
	if value == "" {
		delete(f.data[secret], env)
	} else {
		f.data[secret][env] = value
	}
	return nil
}
func (f *fakeSecrets) Keychain(context.Context) (map[string]bool, error) { return f.keychain, nil }
func (f *fakeSecrets) Restart(_ context.Context, d string) error {
	f.restarts = append(f.restarts, d)
	return nil
}

// redirect sends every request to the test server, keeping the path and query.
type redirect struct{ to *url.URL }

func (r redirect) RoundTrip(req *http.Request) (*http.Response, error) {
	req = req.Clone(req.Context())
	req.URL.Scheme, req.URL.Host = r.to.Scheme, r.to.Host
	return http.DefaultTransport.RoundTrip(req)
}

func connSetup(t *testing.T, sec *fakeSecrets) (http.Handler, *maptiles.Proxy, *strings.Builder) {
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.RawQuery+r.Header.Get("Authorization"), "bad") {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(provider.Close)
	u, _ := url.Parse(provider.URL)
	logs := &strings.Builder{}
	_, or, _ := setup()
	tiles := maptiles.New(func(string) string { return "" })
	s := &Server{Store: &fakeStore{}, Orchestrator: or, Docs: seededDocs(), Log: slog.New(slog.NewTextHandler(io.MultiWriter(io.Discard, logs), nil)),
		Verifier: fakeVerifier{"admin": {Name: "ada", Roles: []string{"platform-admin"}}, "dl": {Name: "dana", Roles: []string{"design-lead"}}},
		Tiles:    tiles, KeyCheck: &http.Client{Transport: redirect{u}}}
	if sec != nil {
		s.Secrets = sec
	}
	return s.Routes(), tiles, logs
}

func TestConnectionsAreWriteOnly(t *testing.T) {
	sec := &fakeSecrets{data: map[string]map[string]string{}, keychain: map[string]bool{"GROQ_API_KEY": true}}
	h, tiles, logs := connSetup(t, sec)

	rec := do(h, "GET", "/v1/connections", "dl", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"id":"groq"`)
	require.Contains(t, rec.Body.String(), `"source":"keychain"`)
	require.Contains(t, rec.Body.String(), `"can_change":false`)

	require.Equal(t, http.StatusForbidden, do(h, "PUT", "/v1/connections/nvidia", "dl", map[string]string{"key": secretKey}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "PUT", "/v1/connections/nvidia", "admin", map[string]string{"key": "has space in it"}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "PUT", "/v1/connections/nvidia", "admin", map[string]string{"key": "bad-key-123456"}).Code, "the provider refused it")
	require.Empty(t, sec.data["provider-keys-app"], "a refused key isn't saved")

	rec = do(h, "PUT", "/v1/connections/nvidia", "admin", map[string]string{"key": secretKey})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, secretKey, sec.data["provider-keys-app"]["NVIDIA_NIM_API_KEY"])
	require.Equal(t, []string{"model-gateway"}, sec.restarts)
	require.Contains(t, rec.Body.String(), `"set_by":"ada"`)
	require.Contains(t, rec.Body.String(), `"action":"added"`)

	// A map key goes to platform-api's own secret and works at once.
	rec = do(h, "PUT", "/v1/connections/maptiler", "admin", map[string]string{"key": secretKey})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, secretKey, sec.data["map-keys-app"]["MAPTILER_API_KEY"])
	ready := map[string]bool{}
	for _, p := range tiles.List() {
		ready[p.ID] = p.Ready
	}
	require.True(t, ready["maptiler-streets"])
	require.Len(t, sec.restarts, 1, "map keys reload without a restart")

	rec = do(h, "DELETE", "/v1/connections/nvidia", "admin", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Empty(t, sec.data["provider-keys-app"]["NVIDIA_NIM_API_KEY"])
	require.Contains(t, rec.Body.String(), `"action":"removed"`)

	for _, path := range []string{"/v1/connections"} {
		require.NotContains(t, do(h, "GET", path, "admin", nil).Body.String(), secretKey)
	}
	require.NotContains(t, logs.String(), secretKey, "keys never reach the logs")
}

func TestConnectionsOutsideTheCluster(t *testing.T) {
	h, _, _ := connSetup(t, nil)
	rec := do(h, "GET", "/v1/connections", "admin", nil)
	require.Contains(t, rec.Body.String(), `"managed":false`)
	require.Equal(t, http.StatusServiceUnavailable, do(h, "PUT", "/v1/connections/groq", "admin", map[string]string{"key": secretKey}).Code)
}
