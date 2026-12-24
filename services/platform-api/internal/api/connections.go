package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/connections"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
)

// Connections: keys a platform admin adds in the app. Keys are write-only; this file never returns, logs or stores
// one outside the cluster secret. Only who changed what, and when, is saved (kind "connections", id "keys").

const (
	kindConnections = "connections"
	keysDoc         = "keys"
	maxLog          = 100
)

type connEntry struct {
	SetBy string              `json:"set_by"`
	SetAt time.Time           `json:"set_at"`
	Check *connections.Result `json:"check,omitempty"`
}

type connLog struct {
	At     time.Time `json:"at"`
	By     string    `json:"by"`
	Action string    `json:"action"` // added, replaced, removed
	ID     string    `json:"connection"`
	Note   string    `json:"note,omitempty"`
}

type connDoc struct {
	Entries map[string]connEntry `json:"entries"`
	Log     []connLog            `json:"log"`
}

type connView struct {
	connections.Connection
	Source string              `json:"source"` // app, keychain, none
	SetBy  string              `json:"set_by,omitempty"`
	SetAt  *time.Time          `json:"set_at,omitempty"`
	Check  *connections.Result `json:"check,omitempty"`
}

func (s *Server) connectionRoutes(r chi.Router) {
	r.Get("/connections", s.listConnections)
	r.Put("/connections/{id}", s.setConnection)
	r.Delete("/connections/{id}", s.removeConnection)
}

func (s *Server) connDoc(ctx context.Context) (connDoc, error) {
	d, err := load[connDoc](ctx, s.Docs, kindConnections, keysDoc)
	if errors.Is(err, db.ErrNotFound) {
		return connDoc{Entries: map[string]connEntry{}}, nil
	}
	if d.Entries == nil {
		d.Entries = map[string]connEntry{}
	}
	return d, err
}

func (s *Server) listConnections(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	d, err := s.connDoc(r.Context())
	if err != nil {
		s.internal(w, "connections", err)
		return
	}
	keychain := map[string]bool{}
	if s.Secrets != nil {
		if kc, err := s.Secrets.Keychain(r.Context()); err == nil {
			keychain = kc
		} else {
			s.Log.Warn("key sources", "error", err)
		}
	}
	out := []connView{}
	for _, c := range connections.All() {
		v := connView{Connection: c, Source: "none"}
		if e, ok := d.Entries[c.ID]; ok {
			at := e.SetAt
			v.Source, v.SetBy, v.SetAt, v.Check = "app", e.SetBy, &at, e.Check
		} else if keychain[c.Env()] {
			v.Source = "keychain"
		}
		out = append(out, v)
	}
	log := d.Log
	if !u.Has("platform-admin") {
		log = nil
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"connections": out, "log": nonNil(log),
		"can_change": u.Has("platform-admin") && s.Secrets != nil, "managed": s.Secrets != nil,
	})
}

func (s *Server) setConnection(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "changing keys", "platform-admin")
	if !ok {
		return
	}
	c, found := connections.Find(chi.URLParam(r, "id"))
	if !found {
		problem(w, http.StatusNotFound, "not found", "unknown connection")
		return
	}
	if s.Secrets == nil {
		problem(w, http.StatusServiceUnavailable, "not available", "keys can be added in the app only when the platform runs in its cluster; use the Keychain and make secrets")
		return
	}
	var in struct {
		Key string `json:"key"`
	}
	if !decode(w, r, &in) {
		return
	}
	if err := connections.CheckShape(in.Key); err != nil {
		problem(w, http.StatusBadRequest, "bad key", err.Error())
		return
	}
	client := s.KeyCheck
	if client == nil {
		client = &http.Client{Timeout: 8 * time.Second}
	}
	res, err := connections.Test(r.Context(), client, c, in.Key)
	if err != nil {
		problem(w, http.StatusBadRequest, "key refused", err.Error())
		return
	}
	if err := s.Secrets.SetKey(r.Context(), c.Secret(), c.Env(), in.Key); err != nil {
		s.Log.Error("save key", "connection", c.ID, "error", err)
		problem(w, http.StatusBadGateway, "couldn't save", "the cluster didn't take the key; try again")
		return
	}
	s.afterKeyChange(r.Context(), c, in.Key)
	in.Key = ""
	var action string
	_, err = s.updateConnDoc(r.Context(), func(d *connDoc) {
		action = "added"
		if _, had := d.Entries[c.ID]; had {
			action = "replaced"
		}
		d.Entries[c.ID] = connEntry{SetBy: u.Name, SetAt: res.At, Check: &res}
		d.Log = appendLog(d.Log, connLog{At: res.At, By: u.Name, Action: action, ID: c.ID, Note: res.Note})
	})
	if err != nil {
		s.internal(w, "connections", err)
		return
	}
	s.Log.Info("key changed", "connection", c.ID, "action", action, "by", u.Name)
	s.listConnections(w, r)
}

func (s *Server) removeConnection(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "changing keys", "platform-admin")
	if !ok {
		return
	}
	c, found := connections.Find(chi.URLParam(r, "id"))
	if !found {
		problem(w, http.StatusNotFound, "not found", "unknown connection")
		return
	}
	if s.Secrets == nil {
		problem(w, http.StatusServiceUnavailable, "not available", "keys can be changed in the app only when the platform runs in its cluster")
		return
	}
	if err := s.Secrets.SetKey(r.Context(), c.Secret(), c.Env(), ""); err != nil {
		s.Log.Error("remove key", "connection", c.ID, "error", err)
		problem(w, http.StatusBadGateway, "couldn't remove", "the cluster didn't remove the key; try again")
		return
	}
	s.afterKeyChange(r.Context(), c, "")
	_, err := s.updateConnDoc(r.Context(), func(d *connDoc) {
		delete(d.Entries, c.ID)
		d.Log = appendLog(d.Log, connLog{At: time.Now().UTC(), By: u.Name, Action: "removed", ID: c.ID})
	})
	if err != nil {
		s.internal(w, "connections", err)
		return
	}
	s.Log.Info("key changed", "connection", c.ID, "action", "removed", "by", u.Name)
	s.listConnections(w, r)
}

// afterKeyChange makes the service that uses the key read it: map keys reload here, the gateway restarts. Removing a
// map key restarts platform-api if the Keychain has one, so it falls back to it.
func (s *Server) afterKeyChange(ctx context.Context, c connections.Connection, key string) {
	dep := c.Restart()
	if c.Group == "maps" && s.Tiles != nil {
		s.Tiles.SetKey(c.Env(), key)
		if key == "" {
			if kc, err := s.Secrets.Keychain(ctx); err == nil && kc[c.Env()] {
				dep = "platform-api"
			}
		}
	}
	if dep != "" {
		if err := s.Secrets.Restart(ctx, dep); err != nil {
			s.Log.Warn("restart after key change", "deployment", dep, "error", err)
		}
	}
}

func (s *Server) updateConnDoc(ctx context.Context, fn func(*connDoc)) (connDoc, error) {
	if err := s.Docs.CreateDoc(ctx, kindConnections, keysDoc, json.RawMessage(`{"entries":{},"log":[]}`)); err != nil && !errors.Is(err, db.ErrConflict) {
		return connDoc{}, err
	}
	return update(ctx, s.Docs, kindConnections, keysDoc, func(d *connDoc) error {
		if d.Entries == nil {
			d.Entries = map[string]connEntry{}
		}
		fn(d)
		return nil
	})
}

func appendLog(l []connLog, e connLog) []connLog {
	l = append(l, e)
	if len(l) > maxLog {
		l = l[len(l)-maxLog:]
	}
	return l
}
