package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
	st "github.com/arunks2804/agentready-platform/services/platform-api/internal/standards"
)

// The chat: one conversation per page (a run stage, a product, a design system, New Run), stored as a document.
// The chat agent only answers or proposes; a change is applied when a person clicks "Make the change", and then it
// goes to the run's workflow like any other change, so versions, checks and approvals all work as they always do.

const (
	maxChatMessages = 200
	chatStages      = 3 // the MRD, the PRD and Design have a chat
)

type chatEntry struct {
	ID        string          `json:"id"`
	User      string          `json:"user"`
	Text      string          `json:"text"`
	Mode      string          `json:"mode"`
	PointedAt []string        `json:"pointed_at"`
	Stage     *int            `json:"stage,omitempty"` // in a run's chat, the stage the person was looking at
	Reply     json.RawMessage `json:"reply"`
	Model     string          `json:"model,omitempty"`
	// Status of a proposed change: proposed, applied, declined, undone or partly_undone. Empty for an answer.
	Status  string     `json:"status,omitempty"`
	Applied *chatApply `json:"applied,omitempty"`
	Undone  []chatUndo `json:"undone,omitempty"`
	At      string     `json:"at"`
	Choice  string     `json:"choice,omitempty"`
	Reason  string     `json:"reason,omitempty"`
}

type chatApply struct {
	By     string      `json:"by"`
	At     string      `json:"at"`
	Stages []int       `json:"stages"`
	Before map[int]int `json:"before"` // each stage's version before the change, for undo
}

type chatUndo struct {
	Stage int    `json:"stage"`
	Part  string `json:"part,omitempty"`
	By    string `json:"by"`
	At    string `json:"at"`
}

type chatThread struct {
	ID       string      `json:"id"`
	Messages []chatEntry `json:"messages"`
}

// chatReply is the part of the agent's reply the server acts on (see agent-runtime chat.tidy).
type chatReply struct {
	Kind    string       `json:"kind"`
	Answer  string       `json:"answer"`
	Changes []chatChange `json:"changes"`
	Design  *struct {
		Route  string                       `json:"route"`
		What   string                       `json:"what"`
		Styles map[string]map[string]string `json:"styles"`
		Brand  map[string]string            `json:"brand"`
	} `json:"design"`
}

type chatChange struct {
	Stage   int      `json:"stage"`
	Parts   []string `json:"parts"`
	Summary string   `json:"summary"`
	Request string   `json:"request"`
}

// page is what a thread is about, from its id: run.<id>, product.<id>, design-system.<id>, new-run or general (every
// other page: Home, Inbox and the lists). A run has one
// chat for all its stages; each message says which stage the person was on.
type page struct {
	Kind  string `json:"kind"`
	RunID string `json:"run_id,omitempty"`
	Stage int    `json:"stage"`
	ID    string `json:"id,omitempty"`
}

var threadID = regexp.MustCompile(`^(run\.[0-9a-f-]{36}|product\.[a-z0-9-]{1,64}|design-system\.[a-z0-9-]{1,64}|new-run|general)$`)

func parseThread(id string) (page, bool) {
	if !threadID.MatchString(id) {
		return page{}, false
	}
	parts := strings.Split(id, ".")
	switch parts[0] {
	case "run":
		if uuid.Validate(parts[1]) != nil {
			return page{}, false
		}
		return page{Kind: "stage", RunID: parts[1]}, true
	case "product":
		return page{Kind: "product", ID: parts[1]}, true
	case "design-system":
		return page{Kind: "design_system", ID: parts[1]}, true
	}
	if id == "general" {
		return page{Kind: "general"}, true
	}
	return page{Kind: "new_run"}, true
}

func (s *Server) chatRoutes(r chi.Router) {
	r.Get("/chat/{thread}", s.getChat)
	r.Post("/chat/{thread}/{msg}/apply", s.applyChat)
	r.Post("/chat/{thread}/{msg}/decline", s.declineChat)
	r.Post("/chat/{thread}/{msg}/undo", s.undoChat)
	r.Post("/runs/{runId}/stages/{stage}/restore", s.restoreVersion)
}

func (s *Server) chatAgentRoutes(r chi.Router) {
	r.Post("/chat/{thread}", s.sendChat)
}

// threadKey is the stored id: New Run's chat and the general chat are each person's own.
func threadKey(id string, u auth.User) string {
	if id == "new-run" || id == "general" {
		return id + "." + st.Slug(u.Name)
	}
	return id
}

func (s *Server) thread(ctx context.Context, key string) (chatThread, error) {
	t, err := load[chatThread](ctx, s.Docs, st.KindChat, key)
	if errors.Is(err, db.ErrNotFound) {
		return chatThread{ID: key, Messages: []chatEntry{}}, nil
	}
	return t, err
}

func (s *Server) chatPage(w http.ResponseWriter, r *http.Request) (page, string, auth.User, bool) {
	u, _ := auth.FromContext(r.Context())
	id := chi.URLParam(r, "thread")
	p, ok := parseThread(id)
	if !ok {
		problem(w, http.StatusNotFound, "not found", "there's no chat here")
		return p, "", u, false
	}
	if s.Docs == nil {
		problem(w, http.StatusServiceUnavailable, "chat unavailable", "the chat needs the document store")
		return p, "", u, false
	}
	return p, threadKey(id, u), u, true
}

func (s *Server) getChat(w http.ResponseWriter, r *http.Request) {
	_, key, _, ok := s.chatPage(w, r)
	if !ok {
		return
	}
	t, err := s.thread(r.Context(), key)
	if err != nil {
		s.internal(w, "chat", err)
		return
	}
	writeJSON(w, http.StatusOK, t)
}

func (s *Server) sendChat(w http.ResponseWriter, r *http.Request) {
	p, key, u, ok := s.chatPage(w, r)
	if !ok {
		return
	}
	viewer := u.Has("viewer") && len(u.Roles) == 1
	var in struct {
		Mode      string   `json:"mode"`
		Message   string   `json:"message"`
		PointedAt []string `json:"pointed_at"`
		Stage     *int     `json:"stage"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Message = strings.TrimSpace(in.Message)
	if in.Mode == "" {
		in.Mode = "auto"
	}
	if viewer {
		in.Mode = "ask" // viewers can ask, never change
	}
	switch {
	case in.Message == "" || len([]rune(in.Message)) > maxText:
		problem(w, http.StatusBadRequest, "invalid message", "a message must be 1 to 5,000 characters")
		return
	case !slices.Contains([]string{"auto", "ask", "plan"}, in.Mode):
		problem(w, http.StatusBadRequest, "invalid mode", "mode must be auto, ask or plan")
		return
	case p.Kind == "stage" && (in.Stage == nil || *in.Stage < 0 || *in.Stage >= chatStages):
		problem(w, http.StatusBadRequest, "invalid stage", "say which stage (0 to 2) you're looking at")
		return
	case len(in.PointedAt) > 20:
		problem(w, http.StatusBadRequest, "too many parts", "point at 20 parts or fewer")
		return
	}
	for i, x := range in.PointedAt {
		in.PointedAt[i] = truncate(strings.TrimSpace(x), 100)
	}
	if p.Kind == "stage" {
		p.Stage = *in.Stage
	} else {
		in.Stage = nil
	}
	t, err := s.thread(r.Context(), key)
	if err != nil {
		s.internal(w, "chat", err)
		return
	}
	input, err := s.chatContext(r.Context(), p, t, in.Mode, in.Message, in.PointedAt)
	if err != nil {
		s.docError(w, "this page", err)
		return
	}
	res, err := s.Orchestrator.Task(r.Context(), orchestrator.TaskInput{Task: "chat.reply", Input: input})
	if err != nil {
		s.Log.Error("chat", "thread", key, "error", err)
		problem(w, http.StatusBadGateway, "agent unavailable", "the chat agent couldn't reply; try again")
		return
	}
	e := chatEntry{ID: uuid.NewString(), User: u.Name, Text: in.Message, Mode: in.Mode, PointedAt: nonNil(in.PointedAt),
		Stage: in.Stage, Reply: res.Output, Model: res.Model, At: now()}
	var rep chatReply
	_ = json.Unmarshal(res.Output, &rep)
	if rep.Kind == "change" && len(rep.Changes) > 0 {
		e.Status = "proposed"
	}
	if err := s.saveEntry(r.Context(), key, func(t *chatThread) { t.Messages = append(t.Messages, e) }); err != nil {
		s.internal(w, "save chat", err)
		return
	}
	writeJSON(w, http.StatusOK, e)
}

func (s *Server) saveEntry(ctx context.Context, key string, fn func(*chatThread)) error {
	put := func(t *chatThread) error {
		t.ID = key
		fn(t)
		if len(t.Messages) > maxChatMessages {
			t.Messages = t.Messages[len(t.Messages)-maxChatMessages:]
		}
		return nil
	}
	_, err := update(ctx, s.Docs, st.KindChat, key, put)
	if errors.Is(err, db.ErrNotFound) {
		t := chatThread{Messages: []chatEntry{}}
		_ = put(&t)
		raw, _ := json.Marshal(t)
		err = s.Docs.CreateDoc(ctx, st.KindChat, key, raw)
		if errors.Is(err, db.ErrConflict) { // created by another request at the same moment
			_, err = update(ctx, s.Docs, st.KindChat, key, put)
		}
	}
	return err
}

// chatContext is what the chat agent reads for a page. Everything in it is data for the model.
func (s *Server) chatContext(ctx context.Context, p page, t chatThread, mode, msg string, pointed []string) (json.RawMessage, error) {
	in := map[string]any{"page": p, "mode": mode, "message": msg, "pointed_at": pointed}
	hist := []map[string]any{}
	start := max(0, len(t.Messages)-8)
	for _, m := range t.Messages[start:] {
		var rep chatReply
		_ = json.Unmarshal(m.Reply, &rep)
		hist = append(hist, map[string]any{"user": m.Text, "agent": truncate(rep.Answer, 600), "status": m.Status})
	}
	in["history"] = hist
	goals, err := s.companyGoals(ctx)
	if err != nil {
		return nil, err
	}
	in["company_goals"] = goals
	switch p.Kind {
	case "stage":
		run, err := s.Store.GetRun(ctx, p.RunID)
		if err != nil {
			return nil, err
		}
		in["run"] = map[string]any{"title": run.Title, "brief": truncate(run.Brief, 3000), "status": run.Status,
			"start_from": run.StartFrom, "scope": run.Scope}
		stages := map[string]json.RawMessage{}
		for _, sg := range run.Stages {
			if sg.Number < chatStages && len(sg.Output) > 0 {
				stages[strconv.Itoa(sg.Number)] = sg.Output
			}
		}
		in["stages"] = stages
		if len(run.Product) > 0 {
			var snap map[string]json.RawMessage
			_ = json.Unmarshal(run.Product, &snap)
			in["look"] = snap["look"]
			delete(snap, "look")
			in["product"] = snap
		}
	case "product":
		prod, err := load[st.Product](ctx, s.Docs, st.KindProduct, p.ID)
		if err != nil {
			return nil, err
		}
		in["product"] = map[string]any{"id": prod.ID, "name": prod.Name, "description": prod.Description, "kind": prod.Kind}
		in["features"] = s.productRuns(ctx, prod.ID)
	case "design_system":
		ds, err := load[st.DesignSystem](ctx, s.Docs, st.KindDesignSystem, p.ID)
		if err != nil {
			return nil, err
		}
		in["design_system"] = map[string]any{"id": ds.ID, "name": ds.Name, "description": ds.Description, "current": ds.Current}
	case "new_run", "general":
		prods, err := s.Docs.ListDocs(ctx, st.KindProduct)
		if err != nil {
			return nil, err
		}
		list := []map[string]any{}
		for _, raw := range prods {
			var x st.Product
			if json.Unmarshal(raw, &x) == nil {
				list = append(list, map[string]any{"id": x.ID, "name": x.Name, "kind": x.Kind})
			}
		}
		in["products"] = list
		if p.Kind == "general" {
			in["runs"] = s.recentRuns(ctx)
			systems, err := s.Docs.ListDocs(ctx, st.KindDesignSystem)
			if err != nil {
				return nil, err
			}
			ds := []map[string]any{}
			for _, raw := range systems {
				var x st.DesignSystem
				if json.Unmarshal(raw, &x) == nil {
					ds = append(ds, map[string]any{"id": x.ID, "name": x.Name, "description": truncate(x.Description, 200)})
				}
			}
			in["design_systems"] = ds
		}
	}
	return json.Marshal(in)
}

// recentRuns are the 20 newest runs, for questions like "what's waiting for me?" on the general chat.
func (s *Server) recentRuns(ctx context.Context) []map[string]any {
	runs, err := s.Store.ListRuns(ctx, 20)
	out := []map[string]any{}
	if err != nil {
		return out
	}
	for _, r := range runs {
		out = append(out, map[string]any{"id": r.ID, "title": r.Title, "status": r.Status, "current_stage": r.CurrentStage})
	}
	return out
}

// productRuns are the product's runs, newest first: what's been built or is being built.
func (s *Server) productRuns(ctx context.Context, id string) []map[string]any {
	runs, err := s.Store.ListRuns(ctx, 200)
	out := []map[string]any{}
	if err != nil {
		return out
	}
	for _, r := range runs {
		if r.ProductID == id {
			out = append(out, map[string]any{"id": r.ID, "title": r.Title, "status": r.Status, "scope": r.Scope})
		}
	}
	return out
}

func (s *Server) findEntry(w http.ResponseWriter, r *http.Request) (page, string, auth.User, chatEntry, chatReply, bool) {
	p, key, u, ok := s.chatPage(w, r)
	if !ok {
		return p, key, u, chatEntry{}, chatReply{}, false
	}
	t, err := s.thread(r.Context(), key)
	if err != nil {
		s.internal(w, "chat", err)
		return p, key, u, chatEntry{}, chatReply{}, false
	}
	id := chi.URLParam(r, "msg")
	for _, m := range t.Messages {
		if m.ID == id {
			var rep chatReply
			_ = json.Unmarshal(m.Reply, &rep)
			if m.Stage != nil {
				p.Stage = *m.Stage
			}
			return p, key, u, m, rep, true
		}
	}
	problem(w, http.StatusNotFound, "not found", "there's no such message in this chat")
	return p, key, u, chatEntry{}, chatReply{}, false
}

func (s *Server) setEntry(ctx context.Context, key, id string, fn func(*chatEntry)) error {
	return s.saveEntry(ctx, key, func(t *chatThread) {
		for i := range t.Messages {
			if t.Messages[i].ID == id {
				fn(&t.Messages[i])
			}
		}
	})
}

// applyChat makes a proposed change: each stage's part goes to the run's workflow as a change request, earliest
// stage first. choice is "all" (the plan), "here" (only this page's stage) or, for Design, "just_this_run" to
// accept a deviation from the design system for this run.
func (s *Server) applyChat(w http.ResponseWriter, r *http.Request) {
	p, key, u, e, rep, ok := s.findEntry(w, r)
	if !ok {
		return
	}
	var in struct {
		Choice string `json:"choice"`
		Reason string `json:"reason"`
	}
	if !decode(w, r, &in) {
		return
	}
	if in.Choice == "" {
		in.Choice = "all"
	}
	in.Reason = truncate(strings.TrimSpace(in.Reason), 400)
	switch {
	case p.Kind != "stage":
		problem(w, http.StatusConflict, "nothing to change", "changes are made in a run")
		return
	case e.Status != "proposed":
		problem(w, http.StatusConflict, "already decided", "this change is "+e.Status)
		return
	case !slices.Contains([]string{"all", "here", "just_this_run"}, in.Choice):
		problem(w, http.StatusBadRequest, "invalid choice", "choice must be all, here or just_this_run")
		return
	}
	changes := rep.Changes
	if in.Choice == "here" {
		changes = slices.DeleteFunc(slices.Clone(changes), func(c chatChange) bool { return c.Stage != p.Stage })
	}
	if len(changes) == 0 {
		problem(w, http.StatusConflict, "nothing to change", "this reply has no change for this stage")
		return
	}
	var deviation json.RawMessage
	if d := rep.Design; d != nil && slices.ContainsFunc(changes, func(c chatChange) bool { return c.Stage == 2 }) {
		if d.Route == "design_system" && in.Choice != "just_this_run" {
			problem(w, http.StatusConflict, "design system change", "this changes the design system's look: choose "+
				"just this run, or change the design system")
			return
		}
		if d.Route == "deviation" || d.Route == "design_system" {
			deviation, _ = json.Marshal(map[string]any{"what": d.What, "reason": in.Reason, "styles": d.Styles, "brand": d.Brand})
		}
	}
	var missing []string
	for _, c := range changes {
		if !canChange(u, c.Stage) {
			missing = append(missing, db.StageNames[c.Stage]+" needs the pm or "+StageRole[c.Stage]+" role")
		}
	}
	if len(missing) > 0 {
		problem(w, http.StatusForbidden, "forbidden", strings.Join(missing, "; ")+". Ask them to make the change from this chat.")
		return
	}
	run, err := s.Store.GetRun(r.Context(), p.RunID)
	if err != nil {
		s.docError(w, "that run", err)
		return
	}
	if finished[run.Status] {
		problem(w, http.StatusConflict, "run finished", "this run is "+run.Status+"; start a new run to change it")
		return
	}
	before := map[int]int{}
	for _, sg := range run.Stages {
		before[sg.Number] = sg.CurrentVersion
	}
	applied := chatApply{By: u.Name, At: now(), Before: map[int]int{}}
	slices.SortFunc(changes, func(a, b chatChange) int { return a.Stage - b.Stage })
	for _, c := range changes {
		ev := orchestrator.Event{Type: "change", Stage: c.Stage, Text: c.Request, Parts: c.Parts, User: u.Name}
		if c.Stage == 2 {
			ev.Deviation = deviation
		}
		payload, _ := json.Marshal(map[string]any{"parts": c.Parts, "deviation": ev.Deviation, "chat": e.ID, "summary": c.Summary})
		saved, err := s.Store.AddEvent(r.Context(), run.ID, "", c.Stage, "change", c.Request, payload, u.Name)
		if err != nil {
			s.internal(w, "add event", err)
			return
		}
		if err := s.Orchestrator.Signal(r.Context(), run.ID, ev); err != nil {
			s.Log.Error("signal workflow", "run_id", run.ID, "error", err)
			_ = s.Store.DeleteEvent(context.WithoutCancel(r.Context()), saved.ID)
			problem(w, http.StatusServiceUnavailable, "pipeline unavailable", "not applied; try again")
			return
		}
		applied.Stages = append(applied.Stages, c.Stage)
		applied.Before[c.Stage] = before[c.Stage]
	}
	var out chatEntry
	err = s.setEntry(context.WithoutCancel(r.Context()), key, e.ID, func(m *chatEntry) {
		m.Status, m.Applied, m.Choice, m.Reason = "applied", &applied, in.Choice, in.Reason
		out = *m
	})
	if err != nil {
		s.internal(w, "save chat", err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) declineChat(w http.ResponseWriter, r *http.Request) {
	_, key, _, e, _, ok := s.findEntry(w, r)
	if !ok {
		return
	}
	if e.Status != "proposed" {
		problem(w, http.StatusConflict, "already decided", "this change is "+e.Status)
		return
	}
	var out chatEntry
	if err := s.setEntry(r.Context(), key, e.ID, func(m *chatEntry) { m.Status = "declined"; out = *m }); err != nil {
		s.internal(w, "save chat", err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// undoChat puts back what an applied change replaced: one stage, one part of a stage, or (with neither) everything.
// It writes the earlier content as a new version through the workflow, so history is never lost.
func (s *Server) undoChat(w http.ResponseWriter, r *http.Request) {
	p, key, u, e, _, ok := s.findEntry(w, r)
	if !ok {
		return
	}
	var in struct {
		Stage *int   `json:"stage"`
		Part  string `json:"part"`
	}
	if !decode(w, r, &in) {
		return
	}
	if e.Applied == nil || (e.Status != "applied" && e.Status != "partly_undone") {
		problem(w, http.StatusConflict, "nothing to undo", "this change wasn't applied")
		return
	}
	stages := e.Applied.Stages
	if in.Stage != nil {
		if !slices.Contains(stages, *in.Stage) {
			problem(w, http.StatusBadRequest, "not in this change", "this change didn't touch that stage")
			return
		}
		stages = []int{*in.Stage}
	}
	note := "Undo: " + truncate(e.Text, 150)
	if in.Part != "" {
		note = "Undo " + in.Part + ": " + truncate(e.Text, 150)
	}
	for _, n := range stages {
		if err := s.restore(r.Context(), u, p.RunID, n, e.Applied.Before[n], in.Part, note); err != nil {
			s.restoreError(w, err)
			return
		}
	}
	var out chatEntry
	err := s.setEntry(context.WithoutCancel(r.Context()), key, e.ID, func(m *chatEntry) {
		for _, n := range stages {
			m.Undone = append(m.Undone, chatUndo{Stage: n, Part: in.Part, By: u.Name, At: now()})
		}
		m.Status = "partly_undone"
		if in.Stage == nil && in.Part == "" {
			m.Status = "undone"
		}
		out = *m
	})
	if err != nil {
		s.internal(w, "save chat", err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// restoreVersion makes a new version that copies an earlier one, or only some parts of it.
func (s *Server) restoreVersion(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.FromContext(r.Context())
	id := chi.URLParam(r, "runId")
	n, ok := stageParam(w, r)
	if !ok {
		return
	}
	var in struct {
		Version int    `json:"version"`
		Part    string `json:"part"`
	}
	if !decode(w, r, &in) {
		return
	}
	if uuid.Validate(id) != nil {
		problem(w, http.StatusNotFound, "not found", "")
		return
	}
	note := fmt.Sprintf("Restored v%d", in.Version)
	if in.Part != "" {
		note = fmt.Sprintf("Restored %s from v%d", in.Part, in.Version)
	}
	if err := s.restore(r.Context(), u, id, n, in.Version, in.Part, note); err != nil {
		s.restoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

type restoreErr struct {
	status        int
	title, detail string
}

func (e restoreErr) Error() string { return e.detail }

func (s *Server) restoreError(w http.ResponseWriter, err error) {
	var re restoreErr
	if errors.As(err, &re) {
		problem(w, re.status, re.title, re.detail)
		return
	}
	s.internal(w, "restore", err)
}

func (s *Server) restore(ctx context.Context, u auth.User, runID string, n, version int, part, note string) error {
	if !canChange(u, n) {
		return restoreErr{http.StatusForbidden, "forbidden", "changes to " + db.StageNames[n] + " need the pm or " + StageRole[n] + " role"}
	}
	run, err := s.Store.GetRun(ctx, runID)
	if errors.Is(err, db.ErrNotFound) {
		return restoreErr{http.StatusNotFound, "not found", ""}
	} else if err != nil {
		return err
	}
	if finished[run.Status] {
		return restoreErr{http.StatusConflict, "run finished", "this run is " + run.Status + "; start a new run to change it"}
	}
	if version < 1 {
		return restoreErr{http.StatusConflict, "nothing to restore", "there's no earlier version to go back to"}
	}
	old, err := s.Store.GetVersion(ctx, runID, "", n, version)
	if errors.Is(err, db.ErrNotFound) {
		return restoreErr{http.StatusNotFound, "not found", "there's no such version"}
	} else if err != nil {
		return err
	}
	output := old.Output
	if part != "" {
		cur, err := s.Store.GetStage(ctx, runID, "", n)
		if err != nil {
			return err
		}
		output, err = mergePart(n, cur.Output, old.Output, part)
		if err != nil {
			return restoreErr{http.StatusBadRequest, "can't undo that part", err.Error()}
		}
	}
	saved, err := s.Store.AddEvent(ctx, runID, "", n, "edit", note, mustMarshal(map[string]any{"restored_from": version, "part": part}), u.Name)
	if err != nil {
		return err
	}
	ev := orchestrator.Event{Type: "edit", Stage: n, Text: note, Output: output, User: u.Name}
	if err := s.Orchestrator.Signal(ctx, runID, ev); err != nil {
		_ = s.Store.DeleteEvent(context.WithoutCancel(ctx), saved.ID)
		return restoreErr{http.StatusServiceUnavailable, "pipeline unavailable", "not restored; try again"}
	}
	return nil
}

var (
	reqID = regexp.MustCompile(`(?i)^FR-?\d+$`)
	nfrID = regexp.MustCompile(`(?i)^NFR-?\d+$`)
	capID = regexp.MustCompile(`(?i)^C\d+$`)
)

// mergePart puts one part of an older version back into the current output: an MRD or PRD section (a requirement
// id names its section). Design screens are built together, so Design is undone as a whole.
func mergePart(n int, cur, old json.RawMessage, part string) (json.RawMessage, error) {
	field := map[int]string{0: "mrd", 1: "sections"}[n]
	if field == "" {
		return nil, errors.New("design is undone as a whole")
	}
	key := part
	switch {
	case n == 1 && nfrID.MatchString(part):
		key = "nfr"
	case n == 1 && reqID.MatchString(part):
		key = "requirements"
	case n == 1 && capID.MatchString(part):
		key = "solution"
	}
	var c, o map[string]json.RawMessage
	if json.Unmarshal(cur, &c) != nil || json.Unmarshal(old, &o) != nil {
		return nil, errors.New("the versions can't be read")
	}
	var cs, os map[string]json.RawMessage
	if json.Unmarshal(c[field], &cs) != nil || json.Unmarshal(o[field], &os) != nil || cs == nil {
		return nil, errors.New("these versions have no sections")
	}
	if v, ok := os[key]; ok {
		cs[key] = v
	} else {
		delete(cs, key)
	}
	c[field] = mustMarshal(cs)
	return json.Marshal(c)
}

func mustMarshal(v any) json.RawMessage {
	b, _ := json.Marshal(v)
	return b
}

// truncate cuts s to at most n runes.
func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}
