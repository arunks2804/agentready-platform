package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/standards"
)

// memDocs is an in-memory DocStore, seeded with the demo company like the real server.
type memDocs struct {
	mu    sync.Mutex
	order map[string][]string
	docs  map[string]json.RawMessage
}

func seededDocs() *memDocs {
	m := &memDocs{order: map[string][]string{}, docs: map[string]json.RawMessage{}}
	seed, err := standards.LoadSeed()
	if err != nil {
		panic(err)
	}
	m.put(standards.KindCompany, "nova", seed.Company)
	for kind, items := range map[string][]json.RawMessage{standards.KindDesignSystem: seed.DesignSystems, standards.KindTechProfile: seed.TechProfiles, standards.KindProduct: seed.Products} {
		for _, raw := range items {
			var v struct{ ID string }
			_ = json.Unmarshal(raw, &v)
			m.put(kind, v.ID, raw)
		}
	}
	return m
}

func (m *memDocs) put(kind, id string, raw json.RawMessage) {
	m.order[kind] = append(m.order[kind], id)
	m.docs[kind+"/"+id] = raw
}

func (m *memDocs) ListDocs(_ context.Context, kind string) ([]json.RawMessage, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []json.RawMessage
	for _, id := range m.order[kind] {
		out = append(out, m.docs[kind+"/"+id])
	}
	return out, nil
}
func (m *memDocs) GetDoc(_ context.Context, kind, id string) (json.RawMessage, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if d, ok := m.docs[kind+"/"+id]; ok {
		return d, nil
	}
	return nil, db.ErrNotFound
}
func (m *memDocs) CreateDoc(_ context.Context, kind, id string, doc json.RawMessage) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.docs[kind+"/"+id]; ok {
		return db.ErrConflict
	}
	m.order[kind] = append([]string{id}, m.order[kind]...)
	m.docs[kind+"/"+id] = doc
	return nil
}
func (m *memDocs) UpdateDoc(_ context.Context, kind, id string, fn func(json.RawMessage) (json.RawMessage, error)) (json.RawMessage, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	cur, ok := m.docs[kind+"/"+id]
	if !ok {
		return nil, db.ErrNotFound
	}
	next, err := fn(cur)
	if err != nil {
		return nil, err
	}
	m.docs[kind+"/"+id] = next
	return next, nil
}

func decodeDS(t *testing.T, body []byte) standards.DesignSystem {
	t.Helper()
	var d standards.DesignSystem
	require.NoError(t, json.Unmarshal(body, &d))
	return d
}

func TestReferenceData(t *testing.T) {
	_, _, h := setup()
	for _, p := range []string{"/v1/libraries", "/v1/domain-packs", "/v1/component-options", "/v1/company", "/v1/products", "/v1/tech-profiles"} {
		rec := do(h, "GET", p, "viewer", nil)
		require.Equal(t, http.StatusOK, rec.Code, p)
		require.Contains(t, []byte{'[', '{'}, rec.Body.Bytes()[0], p)
	}
}

func TestDesignSystemsListComputesUsedBy(t *testing.T) {
	_, _, h := setup()
	rec := do(h, "GET", "/v1/design-systems", "viewer", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	var ds []standards.DesignSystem
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &ds))
	require.Equal(t, "nova-merchant", ds[0].ID)
	require.NotEmpty(t, ds[0].UsedBy)
}

func TestDraftSavePublishAndDiscard(t *testing.T) {
	_, _, h := setup()
	path := "/v1/design-systems/nova-merchant"
	require.Equal(t, http.StatusForbidden, do(h, "PATCH", path+"/draft", "pm", map[string]any{"styles": map[string]any{}}).Code)

	bad := do(h, "PATCH", path+"/draft", "dl", map[string]any{"styles": map[string]any{"table": map[string]string{"density": "huge"}}})
	require.Equal(t, http.StatusBadRequest, bad.Code)
	require.Contains(t, bad.Body.String(), "density")

	rec := do(h, "PATCH", path+"/draft", "dl", map[string]any{"styles": map[string]any{"table": map[string]string{"density": "compact"}}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	d := decodeDS(t, rec.Body.Bytes())
	draft := d.Versions[len(d.Versions)-1]
	require.Equal(t, "draft", draft.State)
	require.Equal(t, d.Current+1, draft.Version)
	require.Equal(t, "compact", draft.Styles["table"]["density"])

	require.Equal(t, http.StatusBadRequest, do(h, "POST", path+"/publish", "dl", map[string]any{"changelog": []string{" "}}).Code)
	rec = do(h, "POST", path+"/publish", "dl", map[string]any{"changelog": []string{"Compact tables."}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	d = decodeDS(t, rec.Body.Bytes())
	require.Equal(t, draft.Version, d.Current)
	require.Equal(t, "dana", d.Versions[len(d.Versions)-1].PublishedBy)

	require.Equal(t, http.StatusBadRequest, do(h, "POST", path+"/publish", "dl", map[string]any{"changelog": []string{"x"}}).Code, "nothing to publish")
	do(h, "PATCH", path+"/draft", "dl", map[string]any{"brand": map[string]any{"primary": "#123456", "logo_text": "N"}})
	rec = do(h, "DELETE", path+"/draft", "dl", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	for _, v := range decodeDS(t, rec.Body.Bytes()).Versions {
		require.NotEqual(t, "draft", v.State)
	}
}

func TestCreateDesignSystemFromDefaults(t *testing.T) {
	_, or, h := setup()
	rec := do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Shop Kit", "description": "", "start": "manual", "domains": []string{"retail", "nope"}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	d := decodeDS(t, rec.Body.Bytes())
	require.Equal(t, "shop-kit", d.ID)
	require.Equal(t, "S", d.Versions[0].Brand["logo_text"])
	require.Len(t, d.Versions[0].Domains, 1)
	require.Empty(t, or.tasks, "no agent for defaults")
	require.Equal(t, http.StatusConflict, do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "shop kit", "start": "manual"}).Code)
}

const proposal = `{"brand":{"primary":"#0f766e","neutral":"slate","font_heading":"humanist","font_body":"system","radius":"soft","density":"comfortable","logo_text":"L"},
 "tone":["Clear","Warm"],"words":[{"say":"payout","avoid":"disbursement","why":"Merchants say payout."}],
 "libraries":[{"kind":"primary","library":"mantine","reason":"Fits the team."},{"kind":"tables","library":"tanstack-table","reason":"Headless."}],
 "rules":["Money always shows its currency."],
 "domains":[{"pack":"payments","areas":["tables","statuses"],"reason":"Merchants see payments."},{"pack":"made-up","areas":["tables"],"reason":"x"}],
 "styles":{"table":{"density":"compact","bogus":"x"},"nope":{"a":"b"}},
 "decisions":[{"id":"primary","question":"Which primary library?","recommended":"mantine","why":"Because it fits the team well.",
   "options":[{"id":"mantine","title":"Mantine","summary":"Full kit","fits":[{"against":"speed","fit":"good","why":"Ready-made."}],"problems":["CSS-in-JS"],"lock_in":"medium","effort":"low","cost":"€0 (estimate)","team_fit":"good","better_if":""},
              {"id":"shadcn","title":"shadcn/ui","summary":"Own the code","fits":[{"against":"speed","fit":"medium","why":"More setup."}],"problems":["More work"],"lock_in":"low","effort":"medium","cost":"€0 (estimate)","team_fit":"good","better_if":"You want full control."}],
   "others":[],"assumptions":[]}],
 "notes":["Confirm the licence."]}`

func TestCreateDesignSystemByAgent(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(proposal)
	rec := do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Loyalty", "description": "For shoppers", "start": "agent", "domains": []string{"agent"},
		"product_brief": map[string]any{"who": " Shoppers ", "must": "AA contrast", "use_company": true}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, or.tasks, 1)
	require.Equal(t, "design_system.propose", or.tasks[0].Task)
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	for _, k := range []string{"company", "products", "catalog", "domains", "product_brief"} {
		require.NotEmpty(t, in[k], k)
	}
	require.Contains(t, string(in["product_brief"]), `"who":"Shoppers"`, "lines are trimmed")
	require.Contains(t, string(in["product_brief"]), `"scope":"company"`, "older briefs with use_company serve the company")
	require.Equal(t, "creating", decodeDS(t, rec.Body.Bytes()).Job.State, "it answers at once; the agent works in the background")

	rec = do(h, "GET", "/v1/design-systems/loyalty", "dl", nil)
	d := decodeDS(t, rec.Body.Bytes())
	require.Nil(t, d.Job, "the agent finished")
	v := d.Versions[0]
	require.Equal(t, "agent", d.Source)
	require.Equal(t, "#0f766e", v.Brand["primary"])
	require.Equal(t, map[string]map[string]string{"table": {"density": "compact"}}, v.Styles, "unknown options are dropped")
	require.Len(t, v.Domains, 1, "unknown packs are dropped")
	require.Contains(t, v.Changelog[0], "gpt-oss-120b")
	require.Contains(t, v.Changelog[1], "licence")
	require.Equal(t, "mantine", v.Components[0]["from"])
	require.Len(t, d.Decisions, 1)
	opt := d.Decisions[0]["options"].([]any)[1].(map[string]any)
	require.Equal(t, "You want full control.", opt["changes_if"])
	require.Equal(t, "speed", opt["fits"].([]any)[0].(map[string]any)["goal"])

	// Deciding puts the library into the draft.
	rec = do(h, "POST", "/v1/design-systems/loyalty/decisions/primary", "dl", map[string]any{"option": "shadcn"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	d = decodeDS(t, rec.Body.Bytes())
	require.Equal(t, "decided", d.Decisions[0]["status"])
	found := false
	for _, l := range d.Versions[0].Libraries {
		if l.Kind == "primary" {
			found = l.Library == "shadcn" && l.Status == "guidance"
		}
	}
	require.True(t, found)
}

func TestImportNeedsGuidelinesAndAgentFailureCanBeRetried(t *testing.T) {
	_, or, h := setup()
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "X", "start": "import"}).Code)
	or.taskErr = context.DeadlineExceeded
	rec := do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "X", "start": "import", "guidelines": "Primary #ff0000"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = do(h, "GET", "/v1/design-systems/x", "dl", nil)
	d := decodeDS(t, rec.Body.Bytes())
	require.Equal(t, "failed", d.Job.State, "the design system is kept, with why it failed")
	require.Contains(t, d.Job.Error, "too long")
	require.NotContains(t, rec.Body.String(), "Primary #ff0000", "the saved input never goes to browsers")

	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/design-systems/x/retry", "pm", nil).Code)
	or.taskErr, or.taskOut = nil, json.RawMessage(proposal)
	rec = do(h, "POST", "/v1/design-systems/x/retry", "dl", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	d = decodeDS(t, do(h, "GET", "/v1/design-systems/x", "dl", nil).Body.Bytes())
	require.Nil(t, d.Job)
	require.Equal(t, "#0f766e", d.Versions[0].Brand["primary"])
	require.Contains(t, string(or.tasks[len(or.tasks)-1].Input), "Primary #ff0000", "Retry sends the same guidelines")
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/design-systems/x/retry", "dl", nil).Code, "nothing left to retry")
}

func TestNoEditsWhileTheAgentIsCreating(t *testing.T) {
	_, or, s := setupServer()
	var pending func()
	s.RunJob = func(id, started string, in createJob) { pending = func() { s.runCreate(id, started, in) } }
	h := s.Routes()
	or.taskOut = json.RawMessage(proposal)
	require.Equal(t, http.StatusOK, do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Care", "start": "agent", "description": "Health"}).Code)
	draft := map[string]any{"styles": map[string]any{"table": map[string]string{"density": "compact"}}}
	rec := do(h, "PATCH", "/v1/design-systems/care/draft", "dl", draft)
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "still creating")
	require.Equal(t, http.StatusConflict, do(h, "POST", "/v1/design-systems/care/publish", "dl", map[string]any{"changelog": []string{"x"}}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/design-systems/care/retry", "dl", nil).Code, "it hasn't failed")
	pending()
	require.Equal(t, http.StatusOK, do(h, "PATCH", "/v1/design-systems/care/draft", "dl", draft).Code)
}

func TestAskComponent(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(`{"component":"switch","settings":{"size":"large","colour":"success","bogus":"x"},"reply":"Larger, green switches."}`)
	path := "/v1/design-systems/nova-merchant/components/switch/ask"
	require.Equal(t, http.StatusForbidden, do(h, "POST", path, "pm", map[string]any{"question": "bigger"}).Code)
	require.Equal(t, http.StatusNotFound, do(h, "POST", "/v1/design-systems/nova-merchant/components/rocket/ask", "dl", map[string]any{"question": "x"}).Code)
	rec := do(h, "POST", path, "dl", map[string]any{"question": "Green switches, a bit larger", "settings": map[string]string{"size": "default"}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var out struct {
		Settings map[string]string
		Reply    string
		Model    string
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	require.Equal(t, map[string]string{"size": "large", "colour": "success"}, out.Settings)
	require.Equal(t, "gpt-oss-120b", out.Model)
	require.Equal(t, "design_system.ask_component", or.tasks[0].Task)
}

func TestAskComponentKeepsTheConversationShort(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(`{"component":"button","settings":{},"reply":"That touches the menu too.","beyond":true}`)
	var hist []map[string]string
	for i := range 9 {
		hist = append(hist, map[string]string{"question": fmt.Sprintf("q%d", i), "reply": "a"})
	}
	rec := do(h, "POST", "/v1/design-systems/nova-merchant/components/button/ask", "dl", map[string]any{"question": "and the menu", "history": hist})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"beyond":true`)
	var in struct{ History []map[string]string }
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	require.Len(t, in.History, 6, "only the last 6 turns go to the agent")
	require.Equal(t, "q3", in.History[0]["question"])
}

func TestProductPinsNeedPublishedVersion(t *testing.T) {
	_, _, h := setup()
	path := "/v1/products/loyalty"
	require.Equal(t, http.StatusForbidden, do(h, "PATCH", path, "dl", map[string]any{"design_system": nil}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "PATCH", path, "pm", map[string]any{"design_system": map[string]any{"id": "nova-merchant", "version": 99}}).Code)
	rec := do(h, "PATCH", path, "pm", map[string]any{"design_system": map[string]any{"id": "nova-merchant", "version": 2}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"design_system":{"id":"nova-merchant","version":2}`)
	rec = do(h, "POST", path+"/decisions/d-loyalty-ds", "pm", map[string]any{"option": "merchant"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"chosen":"merchant"`)
}

func TestCompanyPatch(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusBadRequest, do(h, "PATCH", "/v1/company", "pm", map[string]any{"owner": "x"}).Code)
	rec := do(h, "PATCH", "/v1/company", "pm", map[string]any{"scale": "50k merchants"})
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"updated_by":"priya"`)
	require.Contains(t, rec.Body.String(), `"scale":"50k merchants"`)
}

func TestCompanyNorthStarAndEchoedFields(t *testing.T) {
	_, _, h := setup()
	rec := do(h, "PATCH", "/v1/company", "pm", map[string]any{"north_star": "Merchants get paid simply.", "updated_by": "someone", "updated_at": "x"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"north_star":"Merchants get paid simply."`)
	require.Contains(t, rec.Body.String(), `"updated_by":"priya"`, "server sets who changed it")
}

func TestDesignBrief(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(`{"understanding":"A health app at a payments company.","fit":{"status":"conflict","note":"Far from payments."},"questions":[]}`)
	body := map[string]any{"name": "Care", "description": "Health app", "answers": []map[string]string{{"question": "Who?", "answer": "Patients"}}, "chat": []map[string]string{{"role": "user", "text": "Calm please"}},
		"product_brief": map[string]any{"who": "Family caregivers", "apps": "Phone app, family web view"}}
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/design-systems/brief", "pm", body).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/design-systems/brief", "dl", map[string]any{"name": " "}).Code)
	rec := do(h, "POST", "/v1/design-systems/brief", "dl", body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"model":"gpt-oss-120b"`)
	require.Contains(t, rec.Body.String(), `"status":"conflict"`)
	require.Equal(t, "design_system.brief", or.tasks[0].Task)
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	for _, k := range []string{"catalog", "domains", "answers", "chat", "product_brief"} {
		require.NotEmpty(t, in[k], k)
	}
	require.Empty(t, in["company"], "the company's goals go to the agent only when asked for")
	require.Empty(t, in["products"])
	require.Equal(t, http.StatusNotFound, do(h, "GET", "/v1/design-systems/care", "dl", nil).Code, "a brief saves nothing")
}

func TestCreateFromBriefKeepsIt(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(proposal)
	brief := map[string]any{"understanding": "A health app.", "choices": map[string]any{"domain": map[string]string{"label": "Healthcare"}}}
	rec := do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Care", "start": "agent", "brief": brief})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	require.Contains(t, string(in["brief"]), "Healthcare")
	d := decodeDS(t, do(h, "GET", "/v1/design-systems/care", "dl", nil).Body.Bytes())
	require.Contains(t, string(d.Brief), "A health app.")
	require.Contains(t, d.Versions[0].Changelog[0], "brief")
	rec = do(h, "GET", "/v1/design-systems/care", "dl", nil)
	require.Contains(t, rec.Body.String(), `"understanding":"A health app."`, "the brief is saved with it")
}

func TestComponentSpecAndGapCheck(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(`{"purpose":"Replay a UTV's day.","parts":["Map"],"states":["Empty"],"data":["Positions"],"interactions":["Scrub"],"accessibility":["Table view"],"mobile":["Full width"],"options":[]}`)
	path := "/v1/design-systems/nova-merchant/components/spec"
	body := map[string]any{"name": "UTV replay", "family": "maps", "about": "Where each UTV drove today.", "products": []string{"merchant-dashboard"}}
	require.Equal(t, http.StatusForbidden, do(h, "POST", path, "pm", body).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", path, "dl", map[string]any{"name": "x", "family": "nope", "about": "y"}).Code)
	rec := do(h, "POST", path, "dl", body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"model":"gpt-oss-120b"`)
	require.Equal(t, "design_system.component_spec", or.tasks[0].Task)
	require.Contains(t, string(or.tasks[0].Input), "Merchant Dashboard", "the named products go to the agent")

	or.taskOut = json.RawMessage(`{"summary":"One gap.","gaps":[{"component":"map","products":["merchant-dashboard"],"why":"Sites.","when":"now"}]}`)
	rec = do(h, "POST", "/v1/design-systems/nova-merchant/gap-check", "dl", map[string]any{"components": []map[string]any{{"id": "button", "name": "Button", "stage": "built"}}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"gaps"`)
	require.Equal(t, "design_system.gap_check", or.tasks[1].Task)
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[1].Input, &in))
	for _, k := range []string{"components", "products", "company", "catalog"} {
		require.NotEmpty(t, in[k], k)
	}
}

func TestDraftMapsAreChecked(t *testing.T) {
	_, _, h := setup()
	path := "/v1/design-systems/nova-merchant/draft"
	ok := []map[string]any{
		{"id": "sample_site", "name": "Sample site", "kind": "builtin", "use": "map", "builtin": "sample_site"},
		{"id": "level-3", "name": "Level 3", "kind": "upload", "use": "floor", "upload": map[string]any{"type": "image", "data": "data:image/svg+xml;base64,PHN2Zz4=", "width_m": 60, "height_m": 30}},
		{"id": "provider-osm", "name": "OSM", "kind": "provider", "use": "map", "provider": "osm"},
	}
	rec := do(h, "PATCH", path, "dl", map[string]any{"maps": ok, "components": []map[string]any{{"id": "map", "name": "Map", "stage": "later"}}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"id":"level-3"`)
	for name, bad := range map[string][]map[string]any{
		"script":   {{"id": "x", "name": "X", "kind": "upload", "use": "floor", "upload": map[string]any{"type": "image", "data": "data:text/html;base64,PHNjcmlwdD4="}}},
		"provider": {{"id": "x", "name": "X", "kind": "provider", "use": "map", "provider": "evil"}},
		"id":       {{"id": "../x", "name": "X", "kind": "builtin", "use": "map", "builtin": "world"}},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "PATCH", path, "dl", map[string]any{"maps": bad}).Code, name)
	}
	require.Equal(t, http.StatusBadRequest, do(h, "PATCH", path, "dl", map[string]any{"components": []map[string]any{{"id": "map", "name": "Map", "stage": "someday"}}}).Code)
}

func TestMapTilesOffWithoutProxy(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusServiceUnavailable, do(h, "GET", "/v1/map-tiles/osm/1/0/0", "dl", nil).Code)
	rec := do(h, "GET", "/v1/map-providers", "dl", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, "[]\n", rec.Body.String())
}

func TestProductAddonsAdjustmentsAndLook(t *testing.T) {
	_, _, h := setup()
	path := "/v1/products/ops-console"
	// An add-on from the same design system as the main one is refused.
	rec := do(h, "PATCH", path, "pm", map[string]any{"addons": []map[string]any{{"id": "nova-internal", "version": 1, "families": []string{"maps"}}}})
	require.Equal(t, http.StatusBadRequest, rec.Code, rec.Body.String())
	rec = do(h, "PATCH", path, "pm", map[string]any{"addons": []map[string]any{{"id": "nova-merchant", "version": 2, "families": []string{"charts"}}}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	// A PM's adjustment waits for a design lead; the look leaves it out until then.
	adj := []map[string]any{{"component": "table", "options": map[string]string{"density": "compact"}, "why": "Operators scan long lists"}}
	rec = do(h, "PATCH", path, "pm", map[string]any{"adjustments": adj})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var p standards.Product
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &p))
	require.Equal(t, "priya", p.Adjustments[0].By)
	require.Empty(t, p.Adjustments[0].ApprovedBy)

	rec = do(h, "GET", path+"/look", "viewer", nil)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var look standards.Look
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &look))
	require.Equal(t, "nova-internal", look.DesignSystem.DesignSystem)
	require.Len(t, look.Pending, 1)

	require.Equal(t, http.StatusForbidden, do(h, "POST", path+"/adjustments/table/approve", "pm", nil).Code)
	require.Equal(t, http.StatusOK, do(h, "POST", path+"/adjustments/table/approve", "dl", nil).Code)
	rec = do(h, "GET", path+"/look", "viewer", nil)
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &look))
	require.Equal(t, "compact", look.Styles["table"]["density"])
	require.Equal(t, "adjusted", look.StyleSources["table"].Kind)
	require.Empty(t, look.Pending)

	// A design lead may adjust, but can't re-pin the product.
	require.Equal(t, http.StatusOK, do(h, "PATCH", path, "dl", map[string]any{"adjustments": adj}).Code)
	require.Equal(t, http.StatusForbidden, do(h, "PATCH", path, "dl", map[string]any{"design_system": nil}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "PATCH", path, "pm", map[string]any{"adjustments": []map[string]any{{"component": "table", "options": map[string]string{"density": "huge"}, "why": "Operators scan long lists"}}}).Code)
}

func TestProductRequestsShowOnTheDesignSystem(t *testing.T) {
	_, _, h := setup()
	path := "/v1/products/ops-console/requests"
	require.Equal(t, http.StatusForbidden, do(h, "POST", path, "viewer", map[string]any{"name": "Heatmap"}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", path, "pm", map[string]any{"component": "nope", "name": "x"}).Code)
	rec := do(h, "POST", path, "pm", map[string]any{"component": "heatmap", "name": "Heatmap", "about": "Where vehicles wait longest"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, http.StatusBadRequest, do(h, "POST", path, "pm", map[string]any{"component": "heatmap", "name": "Heatmap"}).Code, "asked once")
	var p standards.Product
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &p))

	rec = do(h, "GET", "/v1/design-systems/nova-internal", "viewer", nil)
	d := decodeDS(t, rec.Body.Bytes())
	require.Len(t, d.Requests, 1)
	require.Equal(t, "Ops Console", d.Requests[0].ProductName)
	require.Equal(t, "priya", d.Requests[0].By)

	require.Equal(t, http.StatusOK, do(h, "DELETE", path+"/"+p.Requests[0].ID, "pm", nil).Code)
	require.Equal(t, http.StatusNotFound, do(h, "DELETE", path+"/"+p.Requests[0].ID, "pm", nil).Code)
}

func TestCreateDesignSystemFromACopy(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Nova Ops", "start": "copy"}).Code)
	rec := do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Nova Ops", "start": "copy", "from": "nova-merchant"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	d := decodeDS(t, rec.Body.Bytes())
	require.Equal(t, "copy:nova-merchant", d.Source)
	require.Equal(t, "draft", d.Versions[0].State)
	require.Contains(t, d.Versions[0].Changelog[0], "Nova Merchant v2")
	require.NotEmpty(t, d.Versions[0].Components)
}

func TestCreateProduct(t *testing.T) {
	_, _, h := setup()
	body := map[string]any{"name": "CareCircle", "description": "A health app for people who manage medicines for a family member.", "kind": "new"}
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/products", "dl", body).Code, "a design lead can't add products")
	rec := do(h, "POST", "/v1/products", "pm", body)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var p standards.Product
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &p))
	require.Equal(t, "carecircle", p.ID)
	require.Empty(t, p.Repos)
	require.Nil(t, p.DesignSystem)
	require.NotNil(t, p.Addons)
	require.Equal(t, http.StatusOK, do(h, "GET", "/v1/products/carecircle", "viewer", nil).Code)
	require.Equal(t, http.StatusConflict, do(h, "POST", "/v1/products", "pm", body).Code, "same name twice")

	for _, bad := range []map[string]any{
		{"name": "", "description": "Something useful for people.", "kind": "new"},
		{"name": "X", "description": "short", "kind": "new"},
		{"name": "X", "description": "Something useful for people.", "kind": "maybe"},
		{"name": "X", "description": "Something useful for people.", "kind": "existing"},
		{"name": "X", "description": "Something useful for people.", "kind": "new", "repos": []string{"a"}},
		{"name": "X", "description": "Something useful for people.", "kind": "existing", "repos": []string{"../etc"}},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/products", "pm", bad).Code, bad)
	}
	rec = do(h, "POST", "/v1/products", "pm", map[string]any{"name": "Care Portal", "description": "The clinic staff portal for CareCircle.", "kind": "existing", "repos": []string{"care-portal-web", "acme/care-api"}})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
}

func TestSavedTalks(t *testing.T) {
	_, or, h := setup()
	state := map[string]any{"answered": []map[string]string{{"question": "Who?", "answer": "Older adults"}}}
	body := map[string]any{"name": "CareCircle", "description": "Calm screens", "state": state}
	require.Equal(t, http.StatusForbidden, do(h, "PUT", "/v1/design-system-talks/carecircle", "pm", body).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "PUT", "/v1/design-system-talks/other", "dl", body).Code, "key must match the name")
	require.Equal(t, http.StatusBadRequest, do(h, "PUT", "/v1/design-system-talks/carecircle", "dl", map[string]any{"name": "CareCircle"}).Code)
	require.Equal(t, http.StatusOK, do(h, "PUT", "/v1/design-system-talks/carecircle", "dl", body).Code)
	state["answered"] = []map[string]string{{"question": "Who?", "answer": "Caregivers too"}}
	require.Equal(t, http.StatusOK, do(h, "PUT", "/v1/design-system-talks/carecircle", "dl", body).Code, "saving again replaces it")

	rec := do(h, "GET", "/v1/design-system-talks", "dl", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	var list []map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &list))
	require.Len(t, list, 1)
	require.Nil(t, list[0]["state"], "the list leaves out the conversation")
	rec = do(h, "GET", "/v1/design-system-talks/carecircle", "dl", nil)
	require.Contains(t, rec.Body.String(), "Caregivers too")

	// Creating the design system ends the talk.
	or.taskOut = json.RawMessage(proposal)
	require.Equal(t, http.StatusOK, do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "CareCircle", "start": "agent", "description": "Calm"}).Code)
	require.Equal(t, http.StatusNotFound, do(h, "GET", "/v1/design-system-talks/carecircle", "dl", nil).Code)
	require.Equal(t, http.StatusNoContent, do(h, "DELETE", "/v1/design-system-talks/nothing", "dl", nil).Code)
}

func TestGroupDesignSystemGetsProductsNotGoals(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(proposal)
	rec := do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Ops", "description": "Support tools", "start": "agent",
		"product_brief": map[string]any{"who": "Support staff", "scope": "group"}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	require.NotEmpty(t, in["products"])
	require.Empty(t, in["company"], "a division doesn't get the company's goals")

	bad := do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "X", "description": "Y", "start": "agent", "product_brief": map[string]any{"scope": "everyone"}})
	require.Equal(t, http.StatusBadRequest, bad.Code)
}

func TestDraftProductBrief(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(`{"who":"Family caregivers","feel":"Calm","apps":"Phone app","must":"Large text","avoid":"Alarming red","assumed":["apps"]}`)
	body := map[string]any{"name": "CareCircle", "description": "Medicine reminders for caregivers"}
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/design-systems/product-brief", "pm", body).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "POST", "/v1/design-systems/product-brief", "dl", map[string]any{"name": "X"}).Code)
	rec := do(h, "POST", "/v1/design-systems/product-brief", "dl", body)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), "Alarming red")
	require.Equal(t, "design_system.draft_product_brief", or.tasks[0].Task)
	require.NotContains(t, string(or.tasks[0].Input), "company")
}

func TestProposalShowsEveryLibraryKind(t *testing.T) {
	_, or, h := setup()
	or.taskOut = json.RawMessage(proposal)
	require.Equal(t, http.StatusOK, do(h, "POST", "/v1/design-systems", "dl", map[string]any{"name": "Kinds", "description": "x", "start": "agent"}).Code)
	d := decodeDS(t, do(h, "GET", "/v1/design-systems/kinds", "dl", nil).Body.Bytes())
	kinds := map[string]standards.LibraryChoice{}
	for _, l := range d.Versions[0].Libraries {
		kinds[l.Kind] = l
	}
	for _, k := range standards.LibraryKinds {
		require.Contains(t, kinds, k)
		require.NotEmpty(t, kinds[k].Reason, k)
	}
	require.Contains(t, kinds["maps"].Reason, "didn't consider")
	require.NotNil(t, d.AgentDraft, "the agent's own draft is kept for the changelog")
}

func TestAProductKeepsItsMarketsAndPersonasForTheNextMRD(t *testing.T) {
	st, _, h := setup()
	rec := do(h, "PATCH", "/v1/products/ops-console", "pm", map[string]any{"markets": []string{"UK", "India"}, "personas": []map[string]any{{"name": "Kim", "segment": "Support agents"}}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "t", "prd": "x", "product_id": "ops-console"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	require.Contains(t, string(st.created[len(st.created)-1].Product), `"markets":["UK","India"]`)
	require.Contains(t, string(st.created[len(st.created)-1].Product), `"personas":[{"name":"Kim","segment":"Support agents"}]`)

	require.Equal(t, http.StatusForbidden, do(h, "PATCH", "/v1/products/ops-console", "dl", map[string]any{"markets": []string{"UK"}}).Code)
	require.Equal(t, http.StatusBadRequest, do(h, "PATCH", "/v1/products/ops-console", "pm", map[string]any{"markets": []string{" "}}).Code)
}

func TestAProductsNFRsGoIntoEveryRunItStarts(t *testing.T) {
	st, _, h := setup()
	nfrs := map[string]any{"response_ms_p95": 500, "data_sensitivity": "personal", "uptime_percent": 99.9, "hosting_regions": []string{"India"}}
	rec := do(h, "PATCH", "/v1/products/ops-console", "pm", map[string]any{"nfrs": nfrs})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"response_ms_p95":500`)
	rec = do(h, "POST", "/v1/runs", "pm", map[string]any{"title": "t", "prd": "x", "product_id": "ops-console"})
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	snap := string(st.created[len(st.created)-1].Product)
	require.Contains(t, snap, `"nfrs":{"response_ms_p95":500,"data_sensitivity":"personal","uptime_percent":99.9,"hosting_regions":["India"]}`)

	// Only the pm or tech lead changes them, and numbers out of range are refused.
	require.Equal(t, http.StatusForbidden, do(h, "PATCH", "/v1/products/ops-console", "dl", map[string]any{"nfrs": nfrs}).Code)
	require.Equal(t, http.StatusOK, do(h, "PATCH", "/v1/products/ops-console", "tl", map[string]any{"nfrs": nfrs}).Code)
	for _, bad := range []map[string]any{
		{"uptime_percent": 100},
		{"data_sensitivity": "secret"},
		{"users_at_launch": 500, "users_in_a_year": 10},
		{"response_ms_p95": "fast"},
	} {
		require.Equal(t, http.StatusBadRequest, do(h, "PATCH", "/v1/products/ops-console", "pm", map[string]any{"nfrs": bad}).Code, bad)
	}
	// null clears them.
	rec = do(h, "PATCH", "/v1/products/ops-console", "pm", map[string]any{"nfrs": nil})
	require.Equal(t, http.StatusOK, rec.Code)
	require.NotContains(t, rec.Body.String(), `"nfrs"`)
}
