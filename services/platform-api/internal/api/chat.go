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
	// Every stage has a chat: the run's own stages (0 to 5) and each story's (6 to 14, with the story's id).
	lastChatStage = 14
	firstStory    = 6
)

var storyID = regexp.MustCompile(`^[SB]-\d{1,3}$`)

type chatEntry struct {
	ID        string          `json:"id"`
	User      string          `json:"user"`
	Text      string          `json:"text"`
	Mode      string          `json:"mode"`
	PointedAt []string        `json:"pointed_at"`
	Stage     *int            `json:"stage,omitempty"` // in a run's chat, the stage the person was looking at
	Story     string          `json:"story,omitempty"` // and the story, for stages 6 to 14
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
	Before map[int]int `json:"before"` // each run stage's version before the change, for undo
	// Stories changed (their code is changed again by asking, not undone), and the fix runs started for stories
	// that were already merged.
	Stories []string `json:"stories,omitempty"`
	FixRuns []string `json:"fix_runs,omitempty"`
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
	Story   string   `json:"story"` // stages 6 to 14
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
	Story string `json:"story,omitempty"`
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
	viewer := u.ReadOnly()
	var in struct {
		Mode      string   `json:"mode"`
		Message   string   `json:"message"`
		PointedAt []string `json:"pointed_at"`
		Stage     *int     `json:"stage"`
		Story     string   `json:"story"`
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
	case p.Kind == "stage" && (in.Stage == nil || *in.Stage < 0 || *in.Stage > lastChatStage):
		problem(w, http.StatusBadRequest, "invalid stage", "say which stage (0 to 14) you're looking at")
		return
	case p.Kind == "stage" && (*in.Stage >= firstStory) != (in.Story != ""), in.Story != "" && !storyID.MatchString(in.Story):
		problem(w, http.StatusBadRequest, "invalid story", "stages 6 to 14 belong to a story: say which one (S-1, B-1, …)")
		return
	case len(in.PointedAt) > 20:
		problem(w, http.StatusBadRequest, "too many parts", "point at 20 parts or fewer")
		return
	}
	for i, x := range in.PointedAt {
		in.PointedAt[i] = truncate(strings.TrimSpace(x), 100)
	}
	if p.Kind == "stage" {
		p.Stage, p.Story = *in.Stage, in.Story
	} else {
		in.Stage, in.Story = nil, ""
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
		Stage: in.Stage, Story: in.Story, Reply: res.Output, Model: res.Model, At: now()}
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
		run, err := s.runWithStories(ctx, p.RunID)
		if err != nil {
			return nil, err
		}
		in["run"] = map[string]any{"title": run.Title, "brief": truncate(run.Brief, 3000), "status": run.Status,
			"start_from": run.StartFrom, "scope": run.Scope, "flow": run.Flow}
		stages := map[string]json.RawMessage{}
		story := map[string]json.RawMessage{}
		for _, sg := range run.Stages {
			switch {
			case len(sg.Output) == 0:
			case sg.StoryID == "" && sg.Number < firstStory:
				stages[strconv.Itoa(sg.Number)] = sg.Output
			case p.Story != "" && sg.StoryID == p.Story:
				story[strconv.Itoa(sg.Number)] = sg.Output
			}
		}
		in["stages"] = stages
		in["stories"] = storyStates(run)
		if p.Story != "" {
			in["story"] = map[string]any{"id": p.Story, "stages": story}
		}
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
				p.Stage, p.Story = *m.Stage, m.Story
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
	changes := slices.Clone(rep.Changes)
	for i := range changes {
		if changes[i].Stage >= firstStory && changes[i].Story == "" {
			changes[i].Story = p.Story // a change to "this code" is for the story the person is on
		}
	}
	if in.Choice == "here" {
		changes = slices.DeleteFunc(changes, func(c chatChange) bool { return c.Stage != p.Stage || c.Story != p.Story })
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
			missing = append(missing, db.StageNames[c.Stage]+" needs "+changeRoles(c.Stage))
		}
	}
	if len(missing) > 0 {
		problem(w, http.StatusForbidden, "forbidden", strings.Join(missing, "; ")+". Ask them to make the change from this chat.")
		return
	}
	run, err := s.runWithStories(r.Context(), p.RunID)
	if err != nil {
		s.docError(w, "that run", err)
		return
	}
	// A story's change goes to that story while it's being built. A story already merged keeps its pull request:
	// the change becomes a fix run of its own, like a reported bug. A story that hasn't started can't be changed
	// yet: its code is written from the tech plan when its turn comes.
	states := map[string]string{}
	for _, st := range storyStates(run) {
		states[st["id"]] = st["state"]
	}
	fixes := 0
	for _, c := range changes {
		switch {
		case c.Stage < firstStory:
		case !storyID.MatchString(c.Story) || states[c.Story] == "":
			problem(w, http.StatusConflict, "no such story", "that change is for a story this run doesn't have")
			return
		case states[c.Story] == "not_started":
			problem(w, http.StatusConflict, "not started", c.Story+" hasn't started yet: change the Tech plan, or ask again once it's being built")
			return
		case states[c.Story] == "merged" || states[c.Story] == "done":
			fixes++
		}
	}
	if finished[run.Status] && fixes < len(changes) {
		problem(w, http.StatusConflict, "run finished", "this run is "+run.Status+"; start a new run to change it")
		return
	}
	before := map[int]int{}
	for _, sg := range run.Stages {
		if sg.StoryID == "" {
			before[sg.Number] = sg.CurrentVersion
		}
	}
	applied := chatApply{By: u.Name, At: now(), Before: map[int]int{}}
	slices.SortFunc(changes, func(a, b chatChange) int { return a.Stage - b.Stage })
	save := func() (chatEntry, error) {
		var out chatEntry
		err := s.setEntry(context.WithoutCancel(r.Context()), key, e.ID, func(m *chatEntry) {
			m.Status, m.Applied, m.Choice, m.Reason = "applied", &applied, in.Choice, in.Reason
			out = *m
		})
		return out, err
	}
	// Each part is sent as it's made. If one fails after others went out, the entry keeps what was made, so a retry
	// can't send those again; the person asks again for the rest.
	stopped := func(status int, title, detail string) {
		if len(applied.Stages)+len(applied.Stories)+len(applied.FixRuns) == 0 {
			problem(w, status, title, detail)
			return
		}
		if _, err := save(); err != nil {
			s.Log.Error("save partly applied chat change", "error", err)
		}
		problem(w, status, title, "Part of the change was made; the rest wasn't ("+detail+"). Ask again for the rest.")
	}
	for _, c := range changes {
		if c.Stage >= firstStory && (states[c.Story] == "merged" || states[c.Story] == "done") {
			fix, err := s.startBug(r.Context(), u, run, bugInput{Kind: "code", Title: truncate(c.Story+": "+c.Summary, 120),
				Happened: "Asked in the chat for " + c.Story + ", which is already merged: " + truncate(c.Request, 1500),
				Expected: truncate(c.Request, 2000)})
			if err != nil {
				var ae apiErr
				if errors.As(err, &ae) {
					stopped(ae.status, ae.title, ae.detail)
				} else {
					s.Log.Error("start fix run", "error", err)
					stopped(http.StatusInternalServerError, "internal error", "the fix run couldn't start")
				}
				return
			}
			applied.FixRuns = append(applied.FixRuns, fix.ID)
			continue
		}
		ev := orchestrator.Event{Type: "change", Stage: c.Stage, StoryID: c.Story, Text: c.Request, Parts: c.Parts, User: u.Name}
		if c.Stage == 2 {
			ev.Deviation = deviation
		}
		payload, _ := json.Marshal(map[string]any{"parts": c.Parts, "deviation": ev.Deviation, "chat": e.ID, "summary": c.Summary})
		saved, err := s.Store.AddEvent(r.Context(), run.ID, c.Story, c.Stage, "change", c.Request, payload, u.Name)
		if err != nil {
			s.Log.Error("add event", "error", err)
			stopped(http.StatusInternalServerError, "internal error", "the change couldn't be saved")
			return
		}
		if err := s.Orchestrator.Signal(r.Context(), run.ID, ev); err != nil {
			s.Log.Error("signal workflow", "run_id", run.ID, "error", err)
			_ = s.Store.DeleteEvent(context.WithoutCancel(r.Context()), saved.ID)
			stopped(http.StatusServiceUnavailable, "pipeline unavailable", "not applied; try again")
			return
		}
		if c.Story != "" {
			applied.Stories = append(applied.Stories, c.Story)
			continue
		}
		applied.Stages = append(applied.Stages, c.Stage)
		applied.Before[c.Stage] = before[c.Stage]
	}
	out, err := save()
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
	if len(e.Applied.Stages) == 0 {
		problem(w, http.StatusConflict, "nothing to undo", "a change to a story's code isn't undone: ask for another change instead")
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
		return restoreErr{http.StatusForbidden, "forbidden", "changes to " + db.StageNames[n] + " need " + changeRoles(n)}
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

// storyStates says where each of a run's stories is: not_started (in the plan, no stage yet), building, merged
// (its pull request merged at stage 12) or done (finished another way, such as without GitHub).
func storyStates(run db.RunDetail) []map[string]string {
	var plan struct {
		Stories []struct {
			ID    string `json:"id"`
			Title string `json:"title"`
		} `json:"stories"`
	}
	state := map[string]string{}
	for _, sg := range run.Stages {
		switch {
		case sg.StoryID == "" && sg.Number == 4:
			_ = json.Unmarshal(sg.Output, &plan)
		case sg.StoryID == "":
		case sg.Number == 12 && sg.ApprovedVersion > 0:
			state[sg.StoryID] = "merged"
		case state[sg.StoryID] == "":
			state[sg.StoryID] = "building"
		}
	}
	out := []map[string]string{}
	seen := map[string]bool{}
	for _, st := range plan.Stories {
		s := state[st.ID]
		if s == "" {
			s = "not_started"
		}
		if s == "building" && finished[run.Status] {
			s = "done"
		}
		out = append(out, map[string]string{"id": st.ID, "title": st.Title, "state": s})
		seen[st.ID] = true
	}
	for id, s := range state {
		if !seen[id] {
			out = append(out, map[string]string{"id": id, "title": "", "state": s})
		}
	}
	slices.SortStableFunc(out[len(plan.Stories):], func(a, b map[string]string) int { return strings.Compare(a["id"], b["id"]) })
	return out
}

// runWithStories is the run with its stories' stages too, which GetRun leaves out.
func (s *Server) runWithStories(ctx context.Context, id string) (db.RunDetail, error) {
	run, err := s.Store.GetRun(ctx, id)
	if err != nil {
		return run, err
	}
	stories, err := s.Store.StoryStages(ctx, id)
	if err != nil {
		return run, err
	}
	run.Stages = append(run.Stages, stories...)
	return run, nil
}
