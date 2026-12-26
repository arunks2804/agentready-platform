package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	st "github.com/arunks2804/agentready-platform/services/platform-api/internal/standards"
)

// Saved talks: a design lead's unfinished conversation with the Design System agent, saved as they go, so closing
// the browser or a sign-in timing out doesn't lose it. Each person sees only their own. The web app owns the shape
// of "state"; the server keeps it as given, within a size limit.

const (
	maxTalkState = 200_000
	maxTalks     = 20
)

type talk struct {
	Key         string          `json:"key"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	State       json.RawMessage `json:"state,omitempty"`
	UpdatedAt   string          `json:"updated_at"`
}

type talks struct {
	Talks []talk `json:"talks"`
}

func (s *Server) talkRoutes(r chi.Router) {
	r.Get("/design-system-talks", s.listTalks)
	r.Get("/design-system-talks/{key}", s.getTalk)
	r.Put("/design-system-talks/{key}", s.saveTalk)
	r.Delete("/design-system-talks/{key}", s.deleteTalk)
}

func (s *Server) myTalks(r *http.Request, user string) (talks, error) {
	t, err := load[talks](r.Context(), s.Docs, st.KindTalk, user)
	if errors.Is(err, db.ErrNotFound) {
		return talks{Talks: []talk{}}, nil
	}
	return t, err
}

func (s *Server) listTalks(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "talking with the Design System agent", "design-lead")
	if !ok {
		return
	}
	t, err := s.myTalks(r, u.Name)
	if err != nil {
		s.internal(w, "saved talks", err)
		return
	}
	out := make([]talk, 0, len(t.Talks))
	for _, x := range t.Talks {
		x.State = nil
		out = append(out, x)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) getTalk(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "talking with the Design System agent", "design-lead")
	if !ok {
		return
	}
	t, err := s.myTalks(r, u.Name)
	if err != nil {
		s.internal(w, "saved talks", err)
		return
	}
	key := chi.URLParam(r, "key")
	for _, x := range t.Talks {
		if x.Key == key {
			writeJSON(w, http.StatusOK, x)
			return
		}
	}
	problem(w, http.StatusNotFound, "not found", "there's no saved talk with that name")
}

func (s *Server) saveTalk(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "talking with the Design System agent", "design-lead")
	if !ok {
		return
	}
	var in talk
	if !decode(w, r, &in) {
		return
	}
	in.Key, in.Name, in.Description = chi.URLParam(r, "key"), strings.TrimSpace(in.Name), strings.TrimSpace(in.Description)
	switch {
	case in.Name == "" || len(in.Name) > maxTitle || st.Slug(in.Name) != in.Key:
		problem(w, http.StatusBadRequest, "bad request", "the talk's name must match its key")
		return
	case len(in.Description) > maxText:
		problem(w, http.StatusBadRequest, "bad request", "the description is too long")
		return
	case len(in.State) == 0 || in.State[0] != '{' || len(in.State) > maxTalkState:
		problem(w, http.StatusBadRequest, "bad request", "the talk is missing or too long")
		return
	}
	in.UpdatedAt = now()
	put := func(t *talks) {
		t.Talks = slices.DeleteFunc(t.Talks, func(x talk) bool { return x.Key == in.Key })
		t.Talks = append([]talk{in}, t.Talks...) // newest first
		if len(t.Talks) > maxTalks {
			t.Talks = t.Talks[:maxTalks]
		}
	}
	_, err := update(r.Context(), s.Docs, st.KindTalk, u.Name, func(t *talks) error { put(t); return nil })
	if errors.Is(err, db.ErrNotFound) {
		t := talks{}
		put(&t)
		raw, _ := json.Marshal(t)
		err = s.Docs.CreateDoc(r.Context(), st.KindTalk, u.Name, raw)
		if errors.Is(err, db.ErrConflict) { // saved from another tab at the same moment
			_, err = update(r.Context(), s.Docs, st.KindTalk, u.Name, func(t *talks) error { put(t); return nil })
		}
	}
	if err != nil {
		s.internal(w, "save talk", err)
		return
	}
	in.State = nil
	writeJSON(w, http.StatusOK, in)
}

func (s *Server) deleteTalk(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "talking with the Design System agent", "design-lead")
	if !ok {
		return
	}
	key := chi.URLParam(r, "key")
	_, err := update(r.Context(), s.Docs, st.KindTalk, u.Name, func(t *talks) error {
		t.Talks = slices.DeleteFunc(t.Talks, func(x talk) bool { return x.Key == key })
		return nil
	})
	if err != nil && !errors.Is(err, db.ErrNotFound) {
		s.internal(w, "delete talk", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
