// Package controller creates and removes sandboxes: one short-lived pod per task in the sandboxes namespace. It is
// the only part of Shipyard allowed to create pods (see contracts/openapi/sandbox-controller.yaml and ADR 0005).
package controller

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"regexp"
	"strconv"
	"sync"
	"time"
)

const (
	DefaultTTL = 60 * time.Minute
	MaxTTL     = 120 * time.Minute
	// MaxSandboxes keeps sandboxes within the machine's memory budget (docs/PRD.md §8.2: about 3 GB for them).
	MaxSandboxes = 2
)

var (
	taskRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9.-]{0,61}[a-z0-9])?$`)
	// Only names this controller made: nothing else in the namespace (the package proxy) can be read or deleted here.
	idRe = regexp.MustCompile(`^sbx-[0-9a-f]{12}$`)
)

// Pod is what the controller needs to know about a sandbox pod.
type Pod struct {
	Name     string
	Task     string
	Runtime  string
	Phase    string // Pending, Running, Succeeded, Failed
	Ready    bool
	IP       string
	Expires  time.Time
	Deleting bool
}

// Cluster is the Kubernetes API, limited to sandbox pods in one namespace.
type Cluster interface {
	Create(ctx context.Context, pod map[string]any) error
	Get(ctx context.Context, name string) (Pod, error)
	List(ctx context.Context) ([]Pod, error)
	Delete(ctx context.Context, name string) error
}

var ErrNotFound = errors.New("not found")

type Server struct {
	Cluster Cluster
	Pods    PodConfig
	Log     *slog.Logger
	Now     func() time.Time
	// Key is what callers must send (Authorization: Bearer <key>) to use the sandbox API. Only pipeline-worker has
	// it, so being able to reach this service on the network isn't enough. Empty refuses every call.
	Key string

	creating sync.Mutex // one create at a time, so two can't both slip under MaxSandboxes
}

func (s *Server) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Server) Routes() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, 200, map[string]string{"status": "ok"}) })
	m.HandleFunc("POST /v1/sandboxes", s.keyed(s.create))
	m.HandleFunc("GET /v1/sandboxes", s.keyed(s.list))
	m.HandleFunc("GET /v1/sandboxes/{id}", s.keyed(s.get))
	m.HandleFunc("DELETE /v1/sandboxes/{id}", s.keyed(s.delete))
	return m
}

func (s *Server) keyed(h http.HandlerFunc) http.HandlerFunc {
	want := []byte("Bearer " + s.Key)
	return func(w http.ResponseWriter, r *http.Request) {
		if s.Key == "" || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), want) != 1 {
			problem(w, http.StatusUnauthorized, "the sandbox service needs the platform's key")
			return
		}
		h(w, r)
	}
}

type sandbox struct {
	ID        string    `json:"id"`
	Task      string    `json:"task"`
	Runtime   string    `json:"runtime"`
	Status    string    `json:"status"` // starting, ready, ended
	Address   string    `json:"address,omitempty"`
	ExpiresAt time.Time `json:"expires_at"`
}

func view(p Pod) sandbox {
	sb := sandbox{ID: p.Name, Task: p.Task, Runtime: p.Runtime, ExpiresAt: p.Expires, Status: "starting"}
	switch {
	case p.Deleting || p.Phase == "Succeeded" || p.Phase == "Failed":
		sb.Status = "ended"
	case p.Phase == "Running" && p.Ready && p.IP != "":
		sb.Status = "ready"
		sb.Address = "http://" + net.JoinHostPort(p.IP, strconv.Itoa(ToolsPort))
	}
	return sb
}

func (s *Server) create(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Task       string `json:"task"`
		Runtime    string `json:"runtime"`
		TTLMinutes int    `json:"ttl_minutes"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 8<<10)).Decode(&in); err != nil {
		problem(w, 400, "invalid JSON")
		return
	}
	image, ok := Runtimes[in.Runtime]
	switch {
	case !taskRe.MatchString(in.Task):
		problem(w, 400, "task must be a short lowercase id (letters, digits, dots and dashes)")
		return
	case !ok:
		problem(w, 400, "unknown runtime: use node, python or go")
		return
	case in.TTLMinutes < 0:
		problem(w, 400, "ttl_minutes can't be negative")
		return
	}
	ttl := DefaultTTL
	if in.TTLMinutes > 0 {
		ttl = min(time.Duration(in.TTLMinutes)*time.Minute, MaxTTL)
	}
	s.creating.Lock()
	defer s.creating.Unlock()
	pods, err := s.Cluster.List(r.Context())
	if err != nil {
		s.internal(w, "list sandboxes", err)
		return
	}
	live := 0
	for _, p := range pods {
		if view(p).Status != "ended" {
			live++
		}
	}
	if live >= MaxSandboxes {
		problem(w, http.StatusTooManyRequests, "the most sandboxes that can run at once are already running; try again when one ends")
		return
	}
	name := "sbx-" + randomID()
	expires := s.now().Add(ttl)
	if err := s.Cluster.Create(r.Context(), podSpec(name, in.Task, in.Runtime, image, ttl, expires, s.Pods)); err != nil {
		s.internal(w, "create sandbox", err)
		return
	}
	s.log("sandbox created", "id", name, "task", in.Task, "runtime", in.Runtime, "ttl", ttl.String())
	writeJSON(w, http.StatusCreated, sandbox{ID: name, Task: in.Task, Runtime: in.Runtime, Status: "starting", ExpiresAt: expires.UTC()})
}

func (s *Server) list(w http.ResponseWriter, r *http.Request) {
	pods, err := s.Cluster.List(r.Context())
	if err != nil {
		s.internal(w, "list sandboxes", err)
		return
	}
	out := make([]sandbox, 0, len(pods))
	for _, p := range pods {
		out = append(out, view(p))
	}
	writeJSON(w, 200, out)
}

func (s *Server) get(w http.ResponseWriter, r *http.Request) {
	if !idRe.MatchString(r.PathValue("id")) {
		problem(w, 404, "no such sandbox")
		return
	}
	p, err := s.Cluster.Get(r.Context(), r.PathValue("id"))
	if errors.Is(err, ErrNotFound) {
		problem(w, 404, "no such sandbox")
		return
	} else if err != nil {
		s.internal(w, "get sandbox", err)
		return
	}
	writeJSON(w, 200, view(p))
}

func (s *Server) delete(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idRe.MatchString(id) {
		problem(w, 404, "no such sandbox")
		return
	}
	if err := s.Cluster.Delete(r.Context(), id); err != nil && !errors.Is(err, ErrNotFound) {
		s.internal(w, "delete sandbox", err)
		return
	}
	s.log("sandbox deleted", "id", id)
	w.WriteHeader(http.StatusNoContent)
}

// Reap deletes sandboxes past their time and ones that have ended. The pod's own deadline stops it anyway; this
// removes what's left.
func (s *Server) Reap(ctx context.Context) {
	pods, err := s.Cluster.List(ctx)
	if err != nil {
		s.log("reap: can't list sandboxes", "error", err.Error())
		return
	}
	for _, p := range pods {
		if p.Deleting || !idRe.MatchString(p.Name) {
			continue
		}
		if s.now().After(p.Expires) || p.Phase == "Succeeded" || p.Phase == "Failed" {
			if err := s.Cluster.Delete(ctx, p.Name); err != nil && !errors.Is(err, ErrNotFound) {
				s.log("reap: can't delete", "id", p.Name, "error", err.Error())
				continue
			}
			s.log("sandbox removed", "id", p.Name, "task", p.Task)
		}
	}
}

func (s *Server) internal(w http.ResponseWriter, what string, err error) {
	s.log(what+" failed", "error", err.Error())
	problem(w, http.StatusBadGateway, "the cluster didn't answer; try again")
}

func (s *Server) log(msg string, args ...any) {
	if s.Log != nil {
		s.Log.Info(msg, args...)
	}
}

func randomID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func problem(w http.ResponseWriter, code int, detail string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]any{"status": code, "title": http.StatusText(code), "detail": detail})
}
