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
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/maptiles"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
	st "github.com/arunks2804/agentready-platform/services/platform-api/internal/standards"
)

// Company standards: the company context, design systems, tech profiles and products (contracts/openapi).
// Each is a JSON document; versions live inside it. Agent work (proposing, importing, asking about a component) runs
// as an agent task through Temporal on the configured models.

const (
	maxGuidelines = 20_000
	maxQuestion   = 1_000
	maxDSBrief    = 64_000
	companyID     = "nova"
)

// DocStore is the storage the standards endpoints need.
type DocStore interface {
	ListDocs(ctx context.Context, kind string) ([]json.RawMessage, error)
	GetDoc(ctx context.Context, kind, id string) (json.RawMessage, error)
	CreateDoc(ctx context.Context, kind, id string, doc json.RawMessage) error
	UpdateDoc(ctx context.Context, kind, id string, fn func(json.RawMessage) (json.RawMessage, error)) (json.RawMessage, error)
}

func (s *Server) standardsRoutes(r chi.Router) {
	r.Get("/company", s.getCompany)
	r.Patch("/company", s.updateCompany)
	r.Get("/libraries", func(w http.ResponseWriter, _ *http.Request) { writeRaw(w, st.LibrariesJSON) })
	r.Get("/domain-packs", func(w http.ResponseWriter, _ *http.Request) { writeRaw(w, st.DomainsJSON) })
	r.Get("/component-options", func(w http.ResponseWriter, _ *http.Request) { writeRaw(w, st.OptionsJSON) })
	r.Get("/map-providers", s.mapProviders)
	r.Get("/map-tiles/{provider}/{z}/{x}/{y}", s.mapTile)
	r.Get("/design-systems", s.listDesignSystems)
	r.Get("/design-systems/{id}", s.getDesignSystem)
	r.Patch("/design-systems/{id}/draft", s.saveDraft)
	r.Delete("/design-systems/{id}/draft", s.discardDraft)
	r.Post("/design-systems/{id}/publish", s.publishDesignSystem)
	r.Post("/design-systems/{id}/retry", s.retryDesignSystem)
	r.Post("/design-systems/{id}/decisions/{decision}", s.decideDesignSystem)
	r.Get("/tech-profiles", s.listTechProfiles)
	r.Get("/tech-profiles/{id}", s.getTechProfile)
	r.Patch("/tech-profiles/{id}/draft", s.saveTechProfileDraft)
	r.Post("/tech-profiles/{id}/publish", s.publishTechProfile)
	r.Get("/products", s.listProducts)
	r.Post("/products", s.createProduct)
	r.Get("/products/{id}", s.getProduct)
	r.Patch("/products/{id}", s.setProductStandards)
	r.Get("/products/{id}/look", s.productLook)
	r.Post("/products/{id}/adjustments/{component}/approve", s.approveAdjustment)
	r.Post("/products/{id}/requests", s.addRequest)
	r.Delete("/products/{id}/requests/{request}", s.removeRequest)
	r.Post("/products/{id}/decisions/{decision}", s.decideProduct)
}

// agentRoutes run an agent and wait for it, so they get a longer timeout.
func (s *Server) agentRoutes(r chi.Router) {
	r.Post("/design-systems", s.createDesignSystem)
	r.Post("/design-systems/brief", s.designBrief)
	r.Post("/design-systems/product-brief", s.draftProductBrief)
	s.talkRoutes(r)
	s.chatAgentRoutes(r)
	r.Post("/design-systems/{id}/components/spec", s.componentSpec)
	r.Post("/design-systems/{id}/gap-check", s.gapCheck)
	r.Post("/design-systems/{id}/components/{component}/ask", s.askComponent)
}

// ---------- helpers ----------

func writeRaw(w http.ResponseWriter, b json.RawMessage) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(b)
}

func (s *Server) can(w http.ResponseWriter, r *http.Request, what string, roles ...string) (auth.User, bool) {
	u, _ := auth.FromContext(r.Context())
	for _, role := range roles {
		if u.Has(role) {
			return u, true
		}
	}
	problem(w, http.StatusForbidden, "forbidden", what+" needs the "+strings.Join(roles, " or ")+" role")
	return u, false
}

// docError writes the problem for a store or rule error.
func (s *Server) docError(w http.ResponseWriter, what string, err error) {
	var bad st.ErrBadRequest
	switch {
	case errors.As(err, &bad):
		problem(w, http.StatusBadRequest, "bad request", bad.Error())
	case errors.Is(err, st.ErrCreating):
		problem(w, http.StatusConflict, "conflict", st.ErrCreating.Error())
	case errors.Is(err, db.ErrNotFound):
		problem(w, http.StatusNotFound, "not found", what+" doesn't exist")
	case errors.Is(err, db.ErrConflict):
		problem(w, http.StatusConflict, "conflict", what+" already exists")
	default:
		s.internal(w, what, err)
	}
}

func load[T any](ctx context.Context, s DocStore, kind, id string) (T, error) {
	var v T
	raw, err := s.GetDoc(ctx, kind, id)
	if err != nil {
		return v, err
	}
	return v, json.Unmarshal(raw, &v)
}

func list[T any](ctx context.Context, s DocStore, kind string) ([]T, error) {
	raws, err := s.ListDocs(ctx, kind)
	if err != nil {
		return nil, err
	}
	out := make([]T, 0, len(raws))
	for _, raw := range raws {
		var v T
		if err := json.Unmarshal(raw, &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, nil
}

// update loads a document under a lock, applies fn and saves it.
func update[T any](ctx context.Context, s DocStore, kind, id string, fn func(*T) error) (T, error) {
	var out T
	_, err := s.UpdateDoc(ctx, kind, id, func(raw json.RawMessage) (json.RawMessage, error) {
		if err := json.Unmarshal(raw, &out); err != nil {
			return nil, err
		}
		if err := fn(&out); err != nil {
			return nil, err
		}
		return json.Marshal(out)
	})
	return out, err
}

func now() string { return time.Now().UTC().Format(time.RFC3339) }

// usedBy fills in which products pin each design system or tech profile.
func (s *Server) usedBy(ctx context.Context, designSystem bool) (map[string][]st.UsedBy, error) {
	products, err := list[st.Product](ctx, s.Docs, st.KindProduct)
	if err != nil {
		return nil, err
	}
	m := map[string][]st.UsedBy{}
	for _, p := range products {
		pin := p.TechProfile
		if designSystem {
			pin = p.DesignSystem
		}
		if pin != nil {
			m[pin.ID] = append(m[pin.ID], st.UsedBy{Product: p.ID, Name: p.Name, Version: pin.Version})
		}
	}
	return m, nil
}

func (s *Server) writeDS(w http.ResponseWriter, r *http.Request, d st.DesignSystem) {
	used, err := s.usedBy(r.Context(), true)
	if err != nil {
		s.internal(w, "products", err)
		return
	}
	d.UsedBy = nonNil(used[d.ID])
	d.Decisions = nonNil(d.Decisions)
	d.Job = jobView(d.Job)
	reqs, err := s.requestsFor(r.Context(), d.ID)
	if err != nil {
		s.internal(w, "products", err)
		return
	}
	d.Requests = reqs
	writeJSON(w, http.StatusOK, d)
}

// requestsFor collects what products using a design system (as their main one) asked its design team for.
func (s *Server) requestsFor(ctx context.Context, id string) ([]st.ProductRequest, error) {
	products, err := list[st.Product](ctx, s.Docs, st.KindProduct)
	if err != nil {
		return nil, err
	}
	out := []st.ProductRequest{}
	for _, p := range products {
		if p.DesignSystem == nil || p.DesignSystem.ID != id {
			continue
		}
		for _, q := range p.Requests {
			out = append(out, st.ProductRequest{Request: q, Product: p.ID, ProductName: p.Name})
		}
	}
	return out, nil
}

// getter loads every design system up front for the product rules. Loading them inside a product update would
// read the store while the product is locked.
func (s *Server) getter(ctx context.Context) (st.Getter, error) {
	all, err := list[st.DesignSystem](ctx, s.Docs, st.KindDesignSystem)
	if err != nil {
		return nil, err
	}
	byID := map[string]st.DesignSystem{}
	for _, d := range all {
		byID[d.ID] = d
	}
	return func(id string) (st.DesignSystem, error) {
		if d, ok := byID[id]; ok {
			return d, nil
		}
		return st.DesignSystem{}, db.ErrNotFound
	}, nil
}

// productJSON fills in empty lists, so clients never see null.
func productJSON(p st.Product) st.Product {
	p.Addons, p.Adjustments, p.Requests = nonNil(p.Addons), nonNil(p.Adjustments), nonNil(p.Requests)
	p.Decisions = nonNil(p.Decisions)
	return p
}

func (s *Server) writeTP(w http.ResponseWriter, r *http.Request, t st.TechProfile) {
	used, err := s.usedBy(r.Context(), false)
	if err != nil {
		s.internal(w, "products", err)
		return
	}
	t.UsedBy = nonNil(used[t.ID])
	t.Decisions = nonNil(t.Decisions)
	writeJSON(w, http.StatusOK, t)
}

// ---------- company ----------

func (s *Server) getCompany(w http.ResponseWriter, r *http.Request) {
	raw, err := s.Docs.GetDoc(r.Context(), st.KindCompany, companyID)
	if err != nil {
		s.docError(w, "the company", err)
		return
	}
	writeRaw(w, raw)
}

func (s *Server) updateCompany(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "changing company goals", "pm", "tech-lead")
	if !ok {
		return
	}
	var patch map[string]json.RawMessage
	if !decode(w, r, &patch) {
		return
	}
	delete(patch, "updated_by") // set by the server; clients may send back what they read
	delete(patch, "updated_at")
	for k := range patch {
		if k != "name" && k != "north_star" && k != "goals" && k != "constraints" && k != "team" && k != "scale" {
			problem(w, http.StatusBadRequest, "bad request", "unknown field "+k)
			return
		}
	}
	out, err := update(r.Context(), s.Docs, st.KindCompany, companyID, func(c *map[string]json.RawMessage) error {
		for k, v := range patch {
			(*c)[k] = v
		}
		(*c)["updated_by"], _ = json.Marshal(u.Name)
		(*c)["updated_at"], _ = json.Marshal(now())
		return nil
	})
	if err != nil {
		s.docError(w, "the company", err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// ---------- design systems ----------

func (s *Server) listDesignSystems(w http.ResponseWriter, r *http.Request) {
	ds, err := list[st.DesignSystem](r.Context(), s.Docs, st.KindDesignSystem)
	if err != nil {
		s.internal(w, "list design systems", err)
		return
	}
	used, err := s.usedBy(r.Context(), true)
	if err != nil {
		s.internal(w, "products", err)
		return
	}
	for i := range ds {
		ds[i].UsedBy = nonNil(used[ds[i].ID])
		ds[i].Decisions = nonNil(ds[i].Decisions)
		ds[i].Job = jobView(ds[i].Job)
	}
	writeJSON(w, http.StatusOK, ds)
}

func (s *Server) getDesignSystem(w http.ResponseWriter, r *http.Request) {
	d, err := load[st.DesignSystem](r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"))
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	s.writeDS(w, r, d)
}

func (s *Server) saveDraft(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "editing a design system", "design-lead"); !ok {
		return
	}
	var p st.DraftPatch
	if !decodeMax(w, r, &p, maxDraftBody) {
		return
	}
	if err := p.Check(); err != nil {
		s.docError(w, "the draft", err)
		return
	}
	d, err := update(r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"), func(d *st.DesignSystem) error {
		if creating(d.Job) {
			return st.ErrCreating
		}
		p.Apply(d.Draft())
		return nil
	})
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	s.writeDS(w, r, d)
}

func (s *Server) discardDraft(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "editing a design system", "design-lead"); !ok {
		return
	}
	d, err := update(r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"), func(d *st.DesignSystem) error {
		if creating(d.Job) {
			return st.ErrCreating
		}
		return d.DiscardDraft()
	})
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	s.writeDS(w, r, d)
}

func (s *Server) publishDesignSystem(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "publishing a design system", "design-lead")
	if !ok {
		return
	}
	var in struct {
		Changelog []string `json:"changelog"`
	}
	if !decode(w, r, &in) {
		return
	}
	d, err := update(r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"), func(d *st.DesignSystem) error {
		if creating(d.Job) {
			return st.ErrCreating
		}
		if err := d.Publish(in.Changelog, u.Name, now()); err != nil {
			return err
		}
		d.Job = nil // publishing after a failed agent run keeps what the design lead made by hand
		return nil
	})
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	s.writeDS(w, r, d)
}

func (s *Server) decideDesignSystem(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "deciding for a design system", "design-lead")
	if !ok {
		return
	}
	var in struct {
		Option string `json:"option"`
	}
	if !decode(w, r, &in) {
		return
	}
	decision := chi.URLParam(r, "decision")
	d, err := update(r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"), func(d *st.DesignSystem) error {
		if creating(d.Job) {
			return st.ErrCreating
		}
		for _, dec := range d.Decisions {
			if dec["id"] == decision {
				if err := st.Decide(dec, in.Option, u.Name); err != nil {
					return err
				}
				d.ChooseLibrary(dec, in.Option, u.Name)
				return nil
			}
		}
		return db.ErrNotFound
	})
	if err != nil {
		s.docError(w, "that decision", err)
		return
	}
	s.writeDS(w, r, d)
}

// createDesignSystem starts a design system from the platform defaults, or asks the Design System agent to propose
// one from the company context ("agent") or from the company's own guidelines ("import").
func (s *Server) createDesignSystem(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "creating a design system", "design-lead")
	if !ok {
		return
	}
	var in struct {
		Name        string            `json:"name"`
		Description string            `json:"description"`
		Start       string            `json:"start"`
		Guidelines  string            `json:"guidelines"`
		Preferences map[string]string `json:"preferences"`
		Domains     []string          `json:"domains"`
		Brief       json.RawMessage   `json:"brief"`
		From        string            `json:"from"` // for start "copy": the design system to copy
		Product     *st.ProductBrief  `json:"product_brief"`
	}
	if !decode(w, r, &in) {
		return
	}
	pb, err := in.Product.Clean()
	if err != nil {
		s.docError(w, "the design system brief", err)
		return
	}
	if len(in.Brief) > maxDSBrief {
		problem(w, http.StatusBadRequest, "bad request", "the brief is too long")
		return
	}
	if len(in.Brief) > 0 && (in.Brief[0] != '{' || in.Start != "agent") {
		in.Brief = nil // only an agent start uses a brief, and only as an object
	}
	in.Name, in.Description, in.Guidelines = strings.TrimSpace(in.Name), strings.TrimSpace(in.Description), strings.TrimSpace(in.Guidelines)
	switch {
	case in.Name == "" || len(in.Name) > maxTitle:
		problem(w, http.StatusBadRequest, "bad request", "give the design system a name (up to 200 characters)")
		return
	case in.Start != "agent" && in.Start != "import" && in.Start != "manual" && in.Start != "copy":
		problem(w, http.StatusBadRequest, "bad request", "start must be agent, import, manual or copy")
		return
	case in.Start == "copy" && in.From == "":
		problem(w, http.StatusBadRequest, "bad request", "pick the design system to copy")
		return
	case in.Start == "import" && in.Guidelines == "":
		problem(w, http.StatusBadRequest, "bad request", "paste your brand guidelines to import them")
		return
	case len(in.Guidelines) > maxGuidelines || len(in.Description) > maxText:
		problem(w, http.StatusBadRequest, "bad request", "the description or guidelines are too long")
		return
	}
	id := st.Slug(in.Name)
	if _, err := s.Docs.GetDoc(r.Context(), st.KindDesignSystem, id); err == nil {
		problem(w, http.StatusConflict, "conflict", "a design system with that name already exists")
		return
	}
	var chosen []string // packs the person picked; empty or "agent" lets the agent choose
	for _, p := range in.Domains {
		if st.IsPack(p) {
			chosen = append(chosen, p)
		}
	}

	d := st.DesignSystem{ID: id, Name: in.Name, Description: in.Description, Owner: u.Name, Source: "manual", Decisions: []st.Decision{}, ProductBrief: pb}
	switch in.Start {
	case "copy":
		from, err := load[st.DesignSystem](r.Context(), s.Docs, st.KindDesignSystem, in.From)
		if err != nil {
			s.docError(w, "that design system", err)
			return
		}
		v, ok := from.VersionOf(from.Current)
		if !ok {
			problem(w, http.StatusBadRequest, "bad request", "that design system has no published version to copy")
			return
		}
		d.Versions, d.Source = []st.DSVersion{st.CopyVersion(v, from.Name)}, "copy:"+from.ID
	case "manual":
		v := st.Defaults()
		v.Version, v.State, v.Changelog = 1, "draft", []string{"Started from the platform defaults."}
		v.Brand["logo_text"] = strings.ToUpper(in.Name[:1])
		v.Domains = st.ChosenDomains(chosen)
		d.Versions = []st.DSVersion{v}
	default:
		// The agent works on the server: the design system exists at once (the platform defaults, which nobody can
		// edit yet), and the agent's draft replaces them when it finishes. Closing the browser doesn't stop it.
		job := createJob{Name: in.Name, Description: in.Description, Start: in.Start, Guidelines: in.Guidelines,
			Preferences: in.Preferences, Chosen: chosen, Brief: in.Brief, Product: pb}
		input, _ := json.Marshal(job)
		v := st.Defaults()
		v.Version, v.State, v.Changelog = 1, "draft", []string{"The agent is creating this from your brief."}
		v.Brand["logo_text"] = strings.ToUpper(in.Name[:1])
		v.Domains = st.ChosenDomains(chosen)
		d.Source = map[string]string{"agent": "agent", "import": "imported"}[in.Start]
		d.Versions, d.Brief = []st.DSVersion{v}, in.Brief
		d.Job = &st.Job{State: "creating", StartedAt: now(), Input: input}
	}
	raw, _ := json.Marshal(d)
	if err := s.Docs.CreateDoc(r.Context(), st.KindDesignSystem, id, raw); err != nil {
		s.docError(w, "a design system with that name", err)
		return
	}
	if d.Job != nil {
		s.startCreate(id, d.Job.StartedAt, d.Job.Input)
	}
	// The talk that led here is done: it lives on as the design system's brief.
	if _, err := update(r.Context(), s.Docs, st.KindTalk, u.Name, func(t *talks) error {
		t.Talks = slices.DeleteFunc(t.Talks, func(x talk) bool { return x.Key == id })
		return nil
	}); err != nil && !errors.Is(err, db.ErrNotFound) {
		s.Log.Warn("forget saved talk", "error", err)
	}
	s.writeDS(w, r, d)
}

// createJob is what the Design System agent needs to create a design system; saved on the job for Retry.
type createJob struct {
	Name        string            `json:"name"`
	Description string            `json:"description"`
	Start       string            `json:"start"`
	Guidelines  string            `json:"guidelines,omitempty"`
	Preferences map[string]string `json:"preferences,omitempty"`
	Chosen      []string          `json:"chosen,omitempty"`
	Brief       json.RawMessage   `json:"brief,omitempty"`
	Product     *st.ProductBrief  `json:"product_brief,omitempty"`
}

// jobStale is how long a "creating" job can run before it must have stopped (the agent's time limit, plus a margin):
// the server restarted while it ran, so it's shown as failed and can be retried.
const jobStale = orchestrator.TaskTimeout + 2*time.Minute

func creating(j *st.Job) bool { return jobView(j) != nil && jobView(j).State == "creating" }

// jobView is the job as people see it: without its saved input, and failed if it was left running by a restart.
func jobView(j *st.Job) *st.Job {
	if j == nil {
		return nil
	}
	out := *j
	out.Input = nil
	if t, err := time.Parse(time.RFC3339, j.StartedAt); out.State == "creating" && err == nil && time.Since(t) > jobStale {
		out.State, out.Error = "failed", "It stopped before finishing (the server restarted). Retry, or edit the defaults by hand."
	}
	return &out
}

// startCreate runs the Design System agent in the background and saves its draft, or why it failed.
func (s *Server) startCreate(id, started string, input json.RawMessage) {
	var in createJob
	if err := json.Unmarshal(input, &in); err != nil {
		s.Log.Error("design system job input", "error", err)
		return
	}
	if s.RunJob != nil {
		s.RunJob(id, started, in) // tests decide when and how it runs
		return
	}
	go s.runCreate(id, started, in)
}

func (s *Server) runCreate(id, started string, in createJob) {
	ctx, cancel := context.WithTimeout(context.Background(), orchestrator.TaskTimeout+time.Minute)
	defer cancel()
	v, decisions, err := s.propose(ctx, in.Name, in.Description, in.Start, in.Guidelines, in.Preferences, in.Chosen, in.Brief, in.Product)
	s.finishCreate(id, started, v, decisions, err)
}

func (s *Server) finishCreate(id, started string, v st.DSVersion, decisions []st.Decision, runErr error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if runErr != nil {
		s.Log.Error("design system agent", "design_system", id, "error", runErr)
	}
	_, err := update(ctx, s.Docs, st.KindDesignSystem, id, func(d *st.DesignSystem) error {
		if d.Job == nil || d.Job.StartedAt != started {
			return errSuperseded // retried, published or finished meanwhile: this run's result isn't wanted
		}
		if runErr != nil {
			d.Job.State, d.Job.Error = "failed", agentFailure(runErr)
			return nil
		}
		agent := v
		d.Versions, d.Decisions, d.Job, d.AgentDraft = []st.DSVersion{v}, decisions, nil, &agent
		return nil
	})
	if err != nil && !errors.Is(err, errSuperseded) {
		s.Log.Error("save design system job", "design_system", id, "error", err)
	}
}

var errSuperseded = errors.New("superseded")

// agentFailure says why the agent couldn't finish, in words people can act on (never provider account details).
func agentFailure(err error) string {
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "rate limit") || strings.Contains(msg, "429"):
		return "The model providers are busy (free-tier limits). Retry in a minute."
	case strings.Contains(msg, "timeout") || strings.Contains(msg, "deadline"):
		return "The models took too long to answer. Retry; it often works the second time."
	case strings.Contains(msg, "too large"):
		return "The request was too big for the available models. Retry, or shorten the guidelines."
	case strings.Contains(msg, "no provider") || strings.Contains(msg, "503"):
		return "No model provider is connected. Add a key in Settings → Connections, then retry."
	default:
		return "The Design System agent couldn't finish. Retry, or edit the defaults by hand."
	}
}

// retryDesignSystem runs the agent again for a design system whose creation failed.
func (s *Server) retryDesignSystem(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "retrying a design system", "design-lead"); !ok {
		return
	}
	var started string
	var input json.RawMessage
	d, err := update(r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"), func(d *st.DesignSystem) error {
		view := jobView(d.Job)
		if view == nil || view.State != "failed" || len(d.Job.Input) == 0 {
			return st.ErrBadRequest("there's no failed agent run to retry")
		}
		started = now()
		d.Job.State, d.Job.Error, d.Job.StartedAt = "creating", "", started
		input = d.Job.Input
		return nil
	})
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	s.startCreate(d.ID, started, input)
	s.writeDS(w, r, d)
}

// propose runs the Design System agent with the company context and returns its proposal as a first draft.
func (s *Server) propose(ctx context.Context, name, description, start, guidelines string, prefs map[string]string, chosen []string, brief json.RawMessage, pb *st.ProductBrief) (st.DSVersion, []st.Decision, error) {
	in := map[string]any{
		"name": name, "description": description, "start": start, "guidelines": guidelines, "preferences": prefs,
		"chosen_domains": chosen, "catalog": st.LibrariesJSON, "domains": st.DomainsJSON, "brief": brief,
	}
	if err := s.addContext(ctx, in, pb); err != nil {
		return st.DSVersion{}, nil, err
	}
	input, _ := json.Marshal(in)
	res, err := s.Orchestrator.Task(ctx, orchestrator.TaskInput{Task: "design_system.propose", Input: input})
	if err != nil {
		return st.DSVersion{}, nil, err
	}
	var p st.Proposal
	if err := json.Unmarshal(res.Output, &p); err != nil {
		return st.DSVersion{}, nil, err
	}
	by := "Proposed by the Design System agent from what you said you're building"
	if len(brief) > 0 {
		by = "Created by the Design System agent from the brief you agreed with it"
	}
	if start == "import" {
		by = "Imported from your guidelines by the Design System agent; check each item"
	}
	v, decisions := st.FromProposal(p, res.Model, by, chosen)
	return v, decisions, nil
}

// addContext gives an agent the design system brief, plus the company's goals and products only when the brief says the
// design system serves the whole company (or just the products, for a division or group of products). Without that,
// agents assumed every design system served the seeded company's business.
func (s *Server) addContext(ctx context.Context, in map[string]any, pb *st.ProductBrief) error {
	if pb != nil {
		in["product_brief"] = pb
	}
	if pb == nil || (pb.Scope != "company" && pb.Scope != "group" && !pb.UseCompany) {
		return nil
	}
	products, err := s.Docs.ListDocs(ctx, st.KindProduct)
	if err != nil {
		return err
	}
	in["products"] = products
	if pb.Scope == "group" {
		return nil
	}
	company, err := s.Docs.GetDoc(ctx, st.KindCompany, companyID)
	if err != nil {
		return err
	}
	in["company"] = company
	return nil
}

// draftProductBrief asks the agent to fill the lines of a design system brief from a name and one sentence, for the
// person to correct. Nothing is saved.
func (s *Server) draftProductBrief(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "creating a design system", "design-lead"); !ok {
		return
	}
	var in struct {
		Name        string           `json:"name"`
		Description string           `json:"description"`
		Product     *st.ProductBrief `json:"product_brief"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Name, in.Description = strings.TrimSpace(in.Name), strings.TrimSpace(in.Description)
	if in.Name == "" || len(in.Name) > maxTitle || in.Description == "" || len(in.Description) > maxText {
		problem(w, http.StatusBadRequest, "bad request", "give a name and a sentence about what you're building")
		return
	}
	pb, err := in.Product.Clean()
	if err != nil {
		s.docError(w, "the design system brief", err)
		return
	}
	task := map[string]any{"name": in.Name, "description": in.Description}
	if err := s.addContext(r.Context(), task, pb); err != nil {
		s.internal(w, "company context", err)
		return
	}
	input, _ := json.Marshal(task)
	res, err := s.Orchestrator.Task(r.Context(), orchestrator.TaskInput{Task: "design_system.draft_product_brief", Input: input})
	if err != nil {
		s.Log.Error("draft product brief", "error", err)
		problem(w, http.StatusBadGateway, "agent unavailable", "the agent couldn't draft it; fill the lines yourself or try again")
		return
	}
	writeRaw(w, res.Output)
}

// designBrief is one turn of the conversation before a design system is created: the agent says what it understood
// against the north star and goals, asks a designer's questions, and once answered suggests each area with reasons.
// Nothing is saved; the page keeps the conversation and sends it back each turn.
func (s *Server) designBrief(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "creating a design system", "design-lead"); !ok {
		return
	}
	var in struct {
		Name        string           `json:"name"`
		Description string           `json:"description"`
		Answers     json.RawMessage  `json:"answers"`
		Choices     json.RawMessage  `json:"choices"`
		Chat        json.RawMessage  `json:"chat"`
		Product     *st.ProductBrief `json:"product_brief"`
	}
	if !decode(w, r, &in) {
		return
	}
	pb, err := in.Product.Clean()
	if err != nil {
		s.docError(w, "the design system brief", err)
		return
	}
	in.Name, in.Description = strings.TrimSpace(in.Name), strings.TrimSpace(in.Description)
	switch {
	case in.Name == "" || len(in.Name) > maxTitle:
		problem(w, http.StatusBadRequest, "bad request", "give the design system a name (up to 200 characters)")
		return
	case len(in.Description) > maxText || len(in.Answers)+len(in.Choices)+len(in.Chat) > maxDSBrief:
		problem(w, http.StatusBadRequest, "bad request", "the conversation is too long; create the design system and keep refining it there")
		return
	}
	task := map[string]any{
		"name": in.Name, "description": in.Description, "answers": in.Answers, "choices": in.Choices, "chat": in.Chat,
		"catalog": st.LibrariesJSON, "domains": st.DomainsJSON,
	}
	if err := s.addContext(r.Context(), task, pb); err != nil {
		s.internal(w, "company context", err)
		return
	}
	input, _ := json.Marshal(task)
	res, err := s.Orchestrator.Task(r.Context(), orchestrator.TaskInput{Task: "design_system.brief", Input: input})
	if err != nil {
		s.Log.Error("design brief", "error", err)
		problem(w, http.StatusBadGateway, "agent unavailable", "the Design System agent couldn't answer; try again")
		return
	}
	var brief map[string]json.RawMessage
	if err := json.Unmarshal(res.Output, &brief); err != nil {
		s.internal(w, "design brief output", err)
		return
	}
	brief["model"], _ = json.Marshal(res.Model)
	writeJSON(w, http.StatusOK, brief)
}

// askComponent asks the Design System agent to change one component's options from a designer's words. Nothing is
// saved: the designer previews the change and accepts or undoes it.
func (s *Server) askComponent(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "editing a design system", "design-lead"); !ok {
		return
	}
	comp := chi.URLParam(r, "component")
	if !st.HasComponent(comp) {
		problem(w, http.StatusNotFound, "not found", "that component doesn't exist")
		return
	}
	var in struct {
		Question string            `json:"question"`
		Settings map[string]string `json:"settings"`
		History  []componentTurn   `json:"history"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Question = strings.TrimSpace(in.Question)
	if in.Question == "" || len(in.Question) > maxQuestion {
		problem(w, http.StatusBadRequest, "bad request", "ask in up to 1,000 characters")
		return
	}
	d, err := load[st.DesignSystem](r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"))
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	input, _ := json.Marshal(map[string]any{
		"design_system": d.Name, "component": comp, "settings": st.CleanSettings(comp, in.Settings), "question": in.Question,
		"history": cleanTurns(in.History),
	})
	res, err := s.Orchestrator.Task(r.Context(), orchestrator.TaskInput{Task: "design_system.ask_component", Input: input})
	if err != nil {
		s.Log.Error("ask component", "error", err)
		problem(w, http.StatusBadGateway, "agent unavailable", "the Design System agent couldn't answer; try again")
		return
	}
	var out struct {
		Settings map[string]string `json:"settings"`
		Reply    string            `json:"reply"`
		Beyond   bool              `json:"beyond"`
	}
	if err := json.Unmarshal(res.Output, &out); err != nil {
		s.internal(w, "ask component output", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"settings": st.CleanSettings(comp, out.Settings), "reply": out.Reply, "beyond": out.Beyond, "model": res.Model})
}

// componentTurn is one earlier question and answer about the same component, so "a bit smaller" makes sense.
type componentTurn struct {
	Question string `json:"question"`
	Reply    string `json:"reply"`
}

// cleanTurns keeps the last 6 turns, each cut to a sensible length.
func cleanTurns(ts []componentTurn) []componentTurn {
	if len(ts) > 6 {
		ts = ts[len(ts)-6:]
	}
	out := make([]componentTurn, 0, len(ts))
	for _, t := range ts {
		q, a := strings.TrimSpace(t.Question), strings.TrimSpace(t.Reply)
		if q == "" {
			continue
		}
		out = append(out, componentTurn{Question: clip(q, maxQuestion), Reply: clip(a, 400)})
	}
	return out
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// ---------- tech profiles ----------

func (s *Server) listTechProfiles(w http.ResponseWriter, r *http.Request) {
	tps, err := list[st.TechProfile](r.Context(), s.Docs, st.KindTechProfile)
	if err != nil {
		s.internal(w, "list tech profiles", err)
		return
	}
	used, err := s.usedBy(r.Context(), false)
	if err != nil {
		s.internal(w, "products", err)
		return
	}
	for i := range tps {
		tps[i].UsedBy = nonNil(used[tps[i].ID])
		tps[i].Decisions = nonNil(tps[i].Decisions)
	}
	writeJSON(w, http.StatusOK, tps)
}

func (s *Server) getTechProfile(w http.ResponseWriter, r *http.Request) {
	t, err := load[st.TechProfile](r.Context(), s.Docs, st.KindTechProfile, chi.URLParam(r, "id"))
	if err != nil {
		s.docError(w, "that tech profile", err)
		return
	}
	s.writeTP(w, r, t)
}

func (s *Server) saveTechProfileDraft(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "editing a tech profile", "tech-lead"); !ok {
		return
	}
	var in struct {
		Choices json.RawMessage `json:"choices"`
	}
	if !decode(w, r, &in) {
		return
	}
	if !isJSONArray(in.Choices) {
		problem(w, http.StatusBadRequest, "bad request", "choices must be a list")
		return
	}
	t, err := update(r.Context(), s.Docs, st.KindTechProfile, chi.URLParam(r, "id"), func(t *st.TechProfile) error {
		for i := range t.Versions {
			if t.Versions[i].State == "draft" {
				t.Versions[i].Choices = in.Choices
				return nil
			}
		}
		t.Versions = append(t.Versions, st.TPVersion{Version: t.Current + 1, State: "draft", Changelog: []string{}, Choices: in.Choices})
		return nil
	})
	if err != nil {
		s.docError(w, "that tech profile", err)
		return
	}
	s.writeTP(w, r, t)
}

func (s *Server) publishTechProfile(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "publishing a tech profile", "tech-lead"); !ok {
		return
	}
	var in struct {
		Changelog []string `json:"changelog"`
	}
	if !decode(w, r, &in) {
		return
	}
	t, err := update(r.Context(), s.Docs, st.KindTechProfile, chi.URLParam(r, "id"), func(t *st.TechProfile) error {
		for i := range t.Versions {
			if t.Versions[i].State == "draft" {
				t.Versions[i].State, t.Versions[i].PublishedAt, t.Versions[i].Changelog = "published", now(), nonNil(in.Changelog)
				t.Current = t.Versions[i].Version
				return nil
			}
		}
		return st.ErrBadRequest("there are no unpublished changes")
	})
	if err != nil {
		s.docError(w, "that tech profile", err)
		return
	}
	s.writeTP(w, r, t)
}

// ---------- products ----------

func (s *Server) listProducts(w http.ResponseWriter, r *http.Request) {
	ps, err := list[st.Product](r.Context(), s.Docs, st.KindProduct)
	if err != nil {
		s.internal(w, "list products", err)
		return
	}
	for i := range ps {
		ps[i] = productJSON(ps[i])
	}
	writeJSON(w, http.StatusOK, ps)
}

var repoName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,99}(/[A-Za-z0-9][A-Za-z0-9._-]{0,99})?$`)

// createProduct adds a product: a new idea with no code yet, or an existing product with its repositories.
// Its design system and tech profile are pinned afterwards on the product page.
func (s *Server) createProduct(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "creating a product", "pm", "platform-admin"); !ok {
		return
	}
	var in struct {
		Name        string   `json:"name"`
		Description string   `json:"description"`
		Kind        string   `json:"kind"`
		Repos       []string `json:"repos"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Name, in.Description = strings.TrimSpace(in.Name), strings.TrimSpace(in.Description)
	repos := []string{}
	for _, rp := range in.Repos {
		if rp = strings.TrimSpace(rp); rp != "" {
			repos = append(repos, rp)
		}
	}
	switch {
	case in.Name == "" || len(in.Name) > 80:
		problem(w, http.StatusBadRequest, "bad request", "give the product a name (up to 80 characters)")
		return
	case len(in.Description) < 10 || len(in.Description) > 500:
		problem(w, http.StatusBadRequest, "bad request", "say what the product is in a sentence (10 to 500 characters)")
		return
	case in.Kind != "new" && in.Kind != "existing":
		problem(w, http.StatusBadRequest, "bad request", "kind must be new or existing")
		return
	case in.Kind == "existing" && len(repos) == 0:
		problem(w, http.StatusBadRequest, "bad request", "an existing product needs at least one repository")
		return
	case in.Kind == "new" && len(repos) > 0:
		problem(w, http.StatusBadRequest, "bad request", "a new product has no repositories yet")
		return
	case len(repos) > 10:
		problem(w, http.StatusBadRequest, "bad request", "up to 10 repositories")
		return
	}
	for _, rp := range repos {
		if !repoName.MatchString(rp) {
			problem(w, http.StatusBadRequest, "bad request", fmt.Sprintf("%q isn't a repository name (like payments-service or owner/payments-service)", rp))
			return
		}
	}
	id := st.Slug(in.Name)
	if id == "" {
		problem(w, http.StatusBadRequest, "bad request", "give the product a name with letters or numbers")
		return
	}
	stack := map[string]any{"source": "company", "items": []string{}, "note": "No code yet. The Architect proposes the stack at the Design stage."}
	if in.Kind == "existing" {
		stack = map[string]any{"source": "repos", "items": []string{}, "note": "Read from " + strings.Join(repos, ", ") + " when a run needs it."}
	}
	rawStack, _ := json.Marshal(stack)
	p := productJSON(st.Product{ID: id, Name: in.Name, Description: in.Description, Kind: in.Kind, Repos: repos, Stack: rawStack})
	raw, _ := json.Marshal(p)
	if err := s.Docs.CreateDoc(r.Context(), st.KindProduct, id, raw); err != nil {
		s.docError(w, "a product with that name", err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (s *Server) getProduct(w http.ResponseWriter, r *http.Request) {
	p, err := load[st.Product](r.Context(), s.Docs, st.KindProduct, chi.URLParam(r, "id"))
	if err != nil {
		s.docError(w, "that product", err)
		return
	}
	writeJSON(w, http.StatusOK, productJSON(p))
}

func (s *Server) setProductStandards(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "changing a product's standards", "pm", "tech-lead", "design-lead")
	if !ok {
		return
	}
	var in struct {
		DesignSystem json.RawMessage  `json:"design_system"`
		TechProfile  json.RawMessage  `json:"tech_profile"`
		Addons       *[]st.Addon      `json:"addons"`
		Adjustments  *[]st.Adjustment `json:"adjustments"`
		Markets      *[]string        `json:"markets"`
		Personas     *[]st.Persona    `json:"personas"`
		NFRs         json.RawMessage  `json:"nfrs"`
	}
	if !decode(w, r, &in) {
		return
	}
	if (in.Markets != nil || in.Personas != nil) && !u.Has("pm") {
		problem(w, http.StatusForbidden, "forbidden", "changing a product's markets or personas needs the pm role")
		return
	}
	if in.NFRs != nil && !u.Has("pm") && !u.Has("tech-lead") {
		problem(w, http.StatusForbidden, "forbidden", "changing a product's NFRs needs the pm or tech-lead role")
		return
	}
	var nfrs *st.NFRs // nil with in.NFRs "null" clears them
	if in.NFRs != nil && string(in.NFRs) != "null" {
		nfrs = &st.NFRs{}
		if err := json.Unmarshal(in.NFRs, nfrs); err != nil {
			problem(w, http.StatusBadRequest, "bad request", "nfrs must be an object of numbers and lists")
			return
		}
	}
	if (in.DesignSystem != nil || in.TechProfile != nil) && !u.Has("pm") && !u.Has("tech-lead") {
		problem(w, http.StatusForbidden, "forbidden", "changing a product's design system or tech profile needs the pm or tech-lead role")
		return
	}
	pin := func(raw json.RawMessage) (*st.Pin, bool, error) { // pin, set?, error
		if raw == nil {
			return nil, false, nil
		}
		if string(raw) == "null" {
			return nil, true, nil
		}
		var p st.Pin
		if err := json.Unmarshal(raw, &p); err != nil || p.ID == "" {
			return nil, false, st.ErrBadRequest("a pin is {id, version}")
		}
		return &p, true, nil
	}
	dsPin, dsSet, err := pin(in.DesignSystem)
	if err != nil {
		s.docError(w, "that pin", err)
		return
	}
	tpPin, tpSet, err := pin(in.TechProfile)
	if err != nil {
		s.docError(w, "that pin", err)
		return
	}
	get, err := s.getter(r.Context())
	if err != nil {
		s.internal(w, "design systems", err)
		return
	}
	if dsPin != nil {
		d, err := get(dsPin.ID)
		if err != nil {
			s.docError(w, "that design system", err)
			return
		}
		if !d.HasPublished(dsPin.Version) {
			problem(w, http.StatusBadRequest, "bad request", "pick a published version")
			return
		}
	}
	p, err := update(r.Context(), s.Docs, st.KindProduct, chi.URLParam(r, "id"), func(p *st.Product) error {
		if dsSet {
			p.DesignSystem = dsPin
			if dsPin == nil {
				p.Addons = nil // add-ons only make sense on top of a main design system
			}
		}
		if tpSet {
			p.TechProfile = tpPin
		}
		if in.Addons != nil {
			p.Addons = *in.Addons
		}
		if in.Adjustments != nil {
			p.Adjustments = st.MergeAdjustments(p.Adjustments, *in.Adjustments, u.Name, u.Has("design-lead"), now())
		}
		if in.Markets != nil {
			p.Markets = *in.Markets
		}
		if in.Personas != nil {
			p.Personas = *in.Personas
		}
		if in.NFRs != nil {
			p.NFRs = nfrs
		}
		return st.CheckProduct(*p, get)
	})
	if err != nil {
		s.docError(w, "that product", err)
		return
	}
	writeJSON(w, http.StatusOK, productJSON(p))
}

// productLook serves a product's combined design system: what its prototypes are designed with.
func (s *Server) productLook(w http.ResponseWriter, r *http.Request) {
	p, err := load[st.Product](r.Context(), s.Docs, st.KindProduct, chi.URLParam(r, "id"))
	if err != nil {
		s.docError(w, "that product", err)
		return
	}
	get, err := s.getter(r.Context())
	if err != nil {
		s.internal(w, "design systems", err)
		return
	}
	look, err := st.Resolve(p, get)
	if err != nil {
		s.docError(w, "that product's design system", err)
		return
	}
	writeJSON(w, http.StatusOK, look)
}

func (s *Server) approveAdjustment(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "approving a product's adjustment", "design-lead")
	if !ok {
		return
	}
	comp := chi.URLParam(r, "component")
	p, err := update(r.Context(), s.Docs, st.KindProduct, chi.URLParam(r, "id"), func(p *st.Product) error {
		for i := range p.Adjustments {
			if p.Adjustments[i].Component == comp {
				p.Adjustments[i].ApprovedBy = u.Name
				return nil
			}
		}
		return db.ErrNotFound
	})
	if err != nil {
		s.docError(w, "that adjustment", err)
		return
	}
	writeJSON(w, http.StatusOK, productJSON(p))
}

func (s *Server) addRequest(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "asking the design team for a component", "pm", "tech-lead", "design-lead")
	if !ok {
		return
	}
	var in struct {
		Component string `json:"component"`
		Name      string `json:"name"`
		About     string `json:"about"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Name, in.About = strings.TrimSpace(in.Name), strings.TrimSpace(in.About)
	switch {
	case in.Component != "" && !st.HasComponent(in.Component):
		problem(w, http.StatusBadRequest, "bad request", "unknown component")
		return
	case in.Name == "" || len(in.Name) > 80:
		problem(w, http.StatusBadRequest, "bad request", "name the component (up to 80 characters)")
		return
	case len(in.About) > 1500:
		problem(w, http.StatusBadRequest, "bad request", "keep the description under 1500 characters")
		return
	}
	p, err := update(r.Context(), s.Docs, st.KindProduct, chi.URLParam(r, "id"), func(p *st.Product) error {
		if p.DesignSystem == nil {
			return st.ErrBadRequest("pick the product's design system first: requests go to its design team")
		}
		if len(p.Requests) >= st.MaxRequests {
			return st.ErrBadRequest("this product has too many open requests")
		}
		if in.Component != "" && slices.ContainsFunc(p.Requests, func(q st.Request) bool { return q.Component == in.Component }) {
			return st.ErrBadRequest("this product already asked for that component")
		}
		p.Requests = append(p.Requests, st.Request{ID: uuid.NewString(), Component: in.Component, Name: in.Name, About: in.About, By: u.Name, At: now()})
		return nil
	})
	if err != nil {
		s.docError(w, "that product", err)
		return
	}
	writeJSON(w, http.StatusOK, productJSON(p))
}

func (s *Server) removeRequest(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "removing a component request", "pm", "tech-lead", "design-lead"); !ok {
		return
	}
	id := chi.URLParam(r, "request")
	p, err := update(r.Context(), s.Docs, st.KindProduct, chi.URLParam(r, "id"), func(p *st.Product) error {
		n := len(p.Requests)
		p.Requests = slices.DeleteFunc(p.Requests, func(q st.Request) bool { return q.ID == id })
		if len(p.Requests) == n {
			return db.ErrNotFound
		}
		return nil
	})
	if err != nil {
		s.docError(w, "that request", err)
		return
	}
	writeJSON(w, http.StatusOK, productJSON(p))
}

func (s *Server) decideProduct(w http.ResponseWriter, r *http.Request) {
	u, ok := s.can(w, r, "deciding for a product", "pm", "tech-lead")
	if !ok {
		return
	}
	var in struct {
		Option string `json:"option"`
	}
	if !decode(w, r, &in) {
		return
	}
	decision := chi.URLParam(r, "decision")
	p, err := update(r.Context(), s.Docs, st.KindProduct, chi.URLParam(r, "id"), func(p *st.Product) error {
		for _, dec := range p.Decisions {
			if dec["id"] == decision {
				return st.Decide(dec, in.Option, u.Name)
			}
		}
		return db.ErrNotFound
	})
	if err != nil {
		s.docError(w, "that decision", err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// ---------- maps ----------

func (s *Server) mapProviders(w http.ResponseWriter, _ *http.Request) {
	if s.Tiles == nil {
		writeJSON(w, http.StatusOK, []maptiles.Provider{})
		return
	}
	writeJSON(w, http.StatusOK, s.Tiles.List())
}

// mapTile fetches one map tile from a provider for a preview. The browser hands it to the sandboxed preview.
func (s *Server) mapTile(w http.ResponseWriter, r *http.Request) {
	if s.Tiles == nil {
		problem(w, http.StatusServiceUnavailable, "maps off", "map tiles aren't set up on this platform")
		return
	}
	n := func(k string) int {
		v, err := strconv.Atoi(chi.URLParam(r, k))
		if err != nil {
			return -1
		}
		return v
	}
	t, err := s.Tiles.Get(r.Context(), chi.URLParam(r, "provider"), n("z"), n("x"), n("y"))
	switch {
	case errors.Is(err, maptiles.ErrUnknown), errors.Is(err, maptiles.ErrBadTile):
		problem(w, http.StatusNotFound, "not found", err.Error())
	case errors.Is(err, maptiles.ErrNoKey):
		problem(w, http.StatusServiceUnavailable, "no key", "store the provider's key in the Keychain and run make secrets")
	case err != nil:
		problem(w, http.StatusBadGateway, "map provider unavailable", maptiles.ErrUpstream.Error())
	default:
		w.Header().Set("Content-Type", t.Type)
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		_, _ = w.Write(t.Data)
	}
}

// ---------- components: specs for new ones, and gaps against the products ----------

const maxSpecText = 1_500

var families = []string{"core", "charts", "maps", "live", "media", "content", "navigation", "input", "booking", "account", "commerce", "social", "ai", "other"}

// componentSpec asks the Design System agent to draft a spec for a component the team described. Nothing is saved:
// the designer reviews it and adds it to the draft.
func (s *Server) componentSpec(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "editing a design system", "design-lead"); !ok {
		return
	}
	var in struct {
		Name     string   `json:"name"`
		Family   string   `json:"family"`
		About    string   `json:"about"`
		Products []string `json:"products"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Name, in.About = strings.TrimSpace(in.Name), strings.TrimSpace(in.About)
	switch {
	case in.Name == "" || len(in.Name) > 80:
		problem(w, http.StatusBadRequest, "bad request", "give the component a name of up to 80 characters")
		return
	case in.About == "" || len(in.About) > maxSpecText:
		problem(w, http.StatusBadRequest, "bad request", "say what it does in up to 1,500 characters")
		return
	case !slices.Contains(families, in.Family):
		problem(w, http.StatusBadRequest, "bad request", "unknown family")
		return
	case len(in.Products) > 50:
		problem(w, http.StatusBadRequest, "bad request", "too many products")
		return
	}
	d, err := load[st.DesignSystem](r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"))
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	products, err := s.productsByID(r.Context(), in.Products)
	if err != nil {
		s.internal(w, "list products", err)
		return
	}
	input, _ := json.Marshal(map[string]any{
		"design_system": map[string]any{"name": d.Name, "description": d.Description},
		"component":     map[string]any{"name": in.Name, "family": in.Family, "about": in.About},
		"products":      products, "catalog": st.OptionsJSON,
	})
	res, err := s.Orchestrator.Task(r.Context(), orchestrator.TaskInput{Task: "design_system.component_spec", Input: input})
	if err != nil {
		s.Log.Error("component spec", "error", err)
		problem(w, http.StatusBadGateway, "agent unavailable", "the Design System agent couldn't draft it; try again")
		return
	}
	var out map[string]json.RawMessage
	if err := json.Unmarshal(res.Output, &out); err != nil {
		s.internal(w, "component spec output", err)
		return
	}
	out["model"], _ = json.Marshal(res.Model)
	writeJSON(w, http.StatusOK, out)
}

// gapCheck asks the Design System agent which components the company's products need that this design system lacks.
// It reads the list the designer is looking at (saved or not), so the answer matches the screen.
func (s *Server) gapCheck(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.can(w, r, "editing a design system", "design-lead"); !ok {
		return
	}
	var in struct {
		Components []struct {
			ID     string `json:"id"`
			Name   string `json:"name"`
			Stage  string `json:"stage"`
			Custom bool   `json:"custom"`
			Family string `json:"family"`
			About  string `json:"about"`
		} `json:"components"`
	}
	if !decode(w, r, &in) {
		return
	}
	if len(in.Components) > st.MaxComponents {
		problem(w, http.StatusBadRequest, "bad request", "too many components")
		return
	}
	d, err := load[st.DesignSystem](r.Context(), s.Docs, st.KindDesignSystem, chi.URLParam(r, "id"))
	if err != nil {
		s.docError(w, "that design system", err)
		return
	}
	task := map[string]any{
		"design_system": map[string]any{"name": d.Name, "description": d.Description},
		"components":    in.Components, "catalog": st.OptionsJSON,
	}
	pb := d.ProductBrief
	if pb == nil { // made before product briefs: it serves the company
		pb = &st.ProductBrief{Scope: "company", UseCompany: true}
	}
	if err := s.addContext(r.Context(), task, pb); err != nil {
		s.internal(w, "company context", err)
		return
	}
	input, _ := json.Marshal(task)
	res, err := s.Orchestrator.Task(r.Context(), orchestrator.TaskInput{Task: "design_system.gap_check", Input: input})
	if err != nil {
		s.Log.Error("gap check", "error", err)
		problem(w, http.StatusBadGateway, "agent unavailable", "the Design System agent couldn't check; try again")
		return
	}
	var out map[string]json.RawMessage
	if err := json.Unmarshal(res.Output, &out); err != nil {
		s.internal(w, "gap check output", err)
		return
	}
	out["model"], _ = json.Marshal(res.Model)
	writeJSON(w, http.StatusOK, out)
}

// productsByID returns the named products (name and description), skipping unknown ids.
func (s *Server) productsByID(ctx context.Context, ids []string) ([]map[string]string, error) {
	if len(ids) == 0 {
		return []map[string]string{}, nil
	}
	all, err := list[st.Product](ctx, s.Docs, st.KindProduct)
	if err != nil {
		return nil, err
	}
	out := []map[string]string{}
	for _, p := range all {
		if slices.Contains(ids, p.ID) {
			out = append(out, map[string]string{"id": p.ID, "name": p.Name, "description": p.Description})
		}
	}
	return out, nil
}
