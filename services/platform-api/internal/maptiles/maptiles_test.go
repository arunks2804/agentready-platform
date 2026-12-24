package maptiles

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestProvidersNeverShowKeys(t *testing.T) {
	p := New(func(k string) string {
		if k == "MAPTILER_API_KEY" {
			return "secret-123"
		}
		return ""
	})
	ready := map[string]bool{}
	for _, pr := range p.List() {
		ready[pr.ID] = pr.Ready
		if strings.Contains(pr.Name+pr.Note+pr.Attribution+pr.Keychain, "secret-123") {
			t.Fatalf("a key leaked into %s", pr.ID)
		}
	}
	if !ready["osm"] || !ready["maptiler-streets"] || !ready["maptiler-satellite"] || ready["stadia-light"] || ready["mapbox-streets"] {
		t.Fatalf("ready = %v", ready)
	}
}

func TestGetFetchesOnceAndChecks(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Query().Get("k") != "secret-123" || r.Header.Get("User-Agent") == "" {
			http.Error(w, "no", http.StatusForbidden)
			return
		}
		if strings.Contains(r.URL.Path, "/9/") {
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<html>"))
			return
		}
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write([]byte("\x89PNG tile"))
	}))
	defer srv.Close()
	p := New(func(k string) string { return map[string]string{"MAPTILER_API_KEY": "secret-123"}[k] })
	p.SetUpstream(srv.URL, srv.Client())
	ctx := context.Background()
	for range 3 {
		tile, err := p.Get(ctx, "maptiler-streets", 3, 4, 2)
		if err != nil || tile.Type != "image/png" {
			t.Fatalf("tile %v %v", tile, err)
		}
	}
	if calls.Load() != 1 {
		t.Fatalf("upstream called %d times; want 1 (cached)", calls.Load())
	}
	if _, err := p.Get(ctx, "maptiler-streets", 9, 1, 1); !errors.Is(err, ErrUpstream) {
		t.Fatalf("non-image: %v", err)
	}
	if _, err := p.Get(ctx, "stadia-light", 1, 0, 0); !errors.Is(err, ErrNoKey) {
		t.Fatalf("no key: %v", err)
	}
	if _, err := p.Get(ctx, "maptiler-streets", 2, 4, 0); !errors.Is(err, ErrBadTile) {
		t.Fatalf("out of range: %v", err)
	}
	if _, err := p.Get(ctx, "nope", 1, 0, 0); !errors.Is(err, ErrUnknown) {
		t.Fatalf("unknown: %v", err)
	}
}
