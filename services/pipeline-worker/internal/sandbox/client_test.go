package sandbox

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestStartWaitsUntilReady(t *testing.T) {
	var polls atomic.Int32
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == "POST" && r.URL.Path == "/v1/sandboxes":
			var in map[string]any
			_ = json.NewDecoder(r.Body).Decode(&in)
			if in["task"] != "story-1" || in["runtime"] != "node" {
				w.WriteHeader(400)
				return
			}
			w.WriteHeader(201)
			_, _ = io.WriteString(w, `{"id":"sbx-0123456789ab","status":"starting"}`)
		case r.Method == "GET" && r.URL.Path == "/v1/sandboxes/sbx-0123456789ab":
			if polls.Add(1) < 3 {
				_, _ = io.WriteString(w, `{"id":"sbx-0123456789ab","status":"starting"}`)
				return
			}
			_, _ = io.WriteString(w, `{"id":"sbx-0123456789ab","status":"ready","address":"http://10.42.0.9:7070"}`)
		default:
			w.WriteHeader(404)
		}
	}))
	defer ts.Close()
	c := &Client{Controller: ts.URL, HTTP: ts.Client(), Poll: time.Millisecond}
	sb, err := c.Start(t.Context(), "story-1", "node", 30)
	if err != nil || sb.Address != "http://10.42.0.9:7070" || polls.Load() != 3 {
		t.Fatalf("sb %+v err %v polls %d", sb, err, polls.Load())
	}
}

func TestStartFailsWhenTheSandboxEnds(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "POST" {
			w.WriteHeader(201)
		}
		_, _ = io.WriteString(w, `{"id":"sbx-0123456789ab","status":"ended"}`)
	}))
	defer ts.Close()
	c := &Client{Controller: ts.URL, HTTP: ts.Client(), Poll: time.Millisecond}
	if _, err := c.Start(t.Context(), "story-1", "node", 0); err == nil {
		t.Fatal("no error for a sandbox that ended")
	}
}

func TestStopOnlyTakesSandboxIDs(t *testing.T) {
	c := New("http://unused")
	if err := c.Stop(t.Context(), "package-proxy-abc"); err == nil {
		t.Fatal("stopped something that isn't a sandbox")
	}
}

func TestTheKeyGoesToTheControllerOnly(t *testing.T) {
	var controllerKey, boxKey atomic.Value
	box := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		boxKey.Store(r.Header.Get("Authorization"))
	}))
	defer box.Close()
	ctl := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		controllerKey.Store(r.Header.Get("Authorization"))
		w.WriteHeader(204)
	}))
	defer ctl.Close()
	c := &Client{Controller: ctl.URL, Key: "k1", HTTP: http.DefaultClient, Poll: time.Millisecond}
	if err := c.Stop(t.Context(), "sbx-0123456789ab"); err != nil {
		t.Fatal(err)
	}
	_, _ = c.Collect(t.Context(), box.URL)
	if controllerKey.Load() != "Bearer k1" {
		t.Errorf("controller got %v", controllerKey.Load())
	}
	if boxKey.Load() != "" {
		t.Errorf("a sandbox got the key: %v", boxKey.Load())
	}
}
