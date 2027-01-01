// Package standards holds the company-standards documents (design systems, tech profiles, products, the company),
// the platform's reference data, and the rules for changing them. The files in data/ are generated from the web app
// (apps/web/src/test/catalogSync.test.ts), so the editor, the server and the agents share one catalog.
package standards

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

//go:embed data/*.json
var data embed.FS

// Doc kinds, as stored.
const (
	KindCompany      = "company"
	KindDesignSystem = "design_system"
	KindTechProfile  = "tech_profile"
	KindProduct      = "product"
	KindTalk         = "talk" // a person's unfinished talks with the Design System agent
	KindChat         = "chat" // the chat on a page: a run stage, a product, a design system, New Run
)

// DomainAreas are the component groups a domain pack can add to.
var DomainAreas = []string{"tables", "forms", "statuses", "charts", "components", "rules"}

var hex = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// colourKeys are the colours a design system may set by hand; the rest come from the brand colour.
var colourKeys = []string{"accent", "background", "foreground", "muted", "border", "success", "warning", "destructive", "info"}

// MaxChartColours is how many chart series colours a design system may set.
const MaxChartColours = 8

// fontData is a base64 font file; imageData (maps.go) is the same check for images.
var (
	fontData = regexp.MustCompile(`^data:(font/woff2|application/font-woff2|font/woff|application/font-woff);base64,[A-Za-z0-9+/=]+$`)
)

// Brand file limits: data URLs are stored with the design system.
const (
	MaxBrandImage = 420_000 // about 300 KB of file, base64
	MaxBrandFont  = 560_000 // about 400 KB of file, base64
)

// BrandReasons are the brand choices the Design System agent explains in brand.why.
var BrandReasons = []string{"primary", "neutral", "fonts", "radius", "density", "shadow", "motion", "text_size", "contrast", "tap", "border", "icons", "focus", "imagery"}

// brandChoices are the settings with a fixed set of values.
var brandChoices = map[string][]string{
	"shadow": {"flat", "subtle", "raised"}, "motion": {"none", "subtle", "lively"}, "text_size": {"small", "regular", "large"},
	"contrast": {"AA", "AAA"}, "tap": {"standard", "large"}, "border": {"hairline", "regular"},
}

// checkBrandSettings checks the logo files, font files and the brand's other settings.
func checkBrandSettings(b map[string]any) error {
	for k, allowed := range brandChoices {
		if v, ok := b[k]; ok && v != nil && !slices.Contains(allowed, fmt.Sprint(v)) {
			return ErrBadRequest(fmt.Sprintf("brand %s must be one of %s", k, strings.Join(allowed, ", ")))
		}
	}
	for _, k := range []string{"logo_data", "logo_dark", "app_icon"} {
		if v, ok := b[k]; ok && v != nil {
			s, _ := v.(string)
			if len(s) > MaxBrandImage || !imageData.MatchString(s) {
				return ErrBadRequest("logo files must be PNG, SVG, WebP or JPEG images under 300 KB")
			}
		}
	}
	if v, ok := b["fonts"]; ok && v != nil {
		m, ok := v.(map[string]any)
		if !ok {
			return ErrBadRequest("brand fonts must have heading and body files")
		}
		for k, f := range m {
			switch k {
			case "licensed":
				continue
			case "heading", "body":
			default:
				return ErrBadRequest("unknown brand font " + k)
			}
			if f == nil {
				continue
			}
			ff, _ := f.(map[string]any)
			data, _ := ff["data"].(string)
			if len(data) > MaxBrandFont || !fontData.MatchString(data) {
				return ErrBadRequest("font files must be woff2 or woff, under 400 KB")
			}
			if lic, _ := m["licensed"].(bool); !lic {
				return ErrBadRequest("confirm you have the rights to embed these fonts before uploading them")
			}
		}
	}
	if v, ok := b["why"]; ok && v != nil {
		m, ok := v.(map[string]any)
		if !ok {
			return ErrBadRequest("brand why must map settings to reasons")
		}
		for k, r := range m {
			if !slices.Contains(BrandReasons, k) {
				return ErrBadRequest("brand why has an unknown setting " + k)
			}
			if s, ok := r.(string); !ok || len(s) > 200 {
				return ErrBadRequest("keep each brand reason as text under 200 characters")
			}
		}
	}
	nested := map[string]map[string][]string{
		"icons":   {"style": {"outline", "filled"}, "weight": {"thin", "regular", "bold"}},
		"focus":   {"colour": {"brand", "high"}, "width": {"thin", "thick"}},
		"imagery": {"kind": {"photos", "illustrations", "none"}},
	}
	for k, fields := range nested {
		v, ok := b[k]
		if !ok || v == nil {
			continue
		}
		m, ok := v.(map[string]any)
		if !ok {
			return ErrBadRequest("brand " + k + " must be an object")
		}
		for f, val := range m {
			if f == "note" && k == "imagery" {
				if s, _ := val.(string); len(s) > 300 {
					return ErrBadRequest("keep the imagery note under 300 characters")
				}
				continue
			}
			allowed, known := fields[f]
			if !known {
				return ErrBadRequest("unknown brand setting " + k + "." + f)
			}
			if val != nil && !slices.Contains(allowed, fmt.Sprint(val)) {
				return ErrBadRequest(fmt.Sprintf("brand %s.%s must be one of %s", k, f, strings.Join(allowed, ", ")))
			}
		}
	}
	return nil
}

// checkColours accepts a missing set, or named hex colours from keys.
func checkColours(v any, keys []string, what string) error {
	if v == nil {
		return nil
	}
	m, ok := v.(map[string]any)
	if !ok {
		return ErrBadRequest(what + " must be named hex colours")
	}
	for k, c := range m {
		if !slices.Contains(keys, k) {
			return ErrBadRequest("unknown colour " + k + " in " + what)
		}
		if s, _ := c.(string); !hex.MatchString(s) {
			return ErrBadRequest("the " + k + " colour must be a hex colour like #2563eb")
		}
	}
	return nil
}

func mustRead(name string) []byte {
	b, err := data.ReadFile("data/" + name)
	if err != nil {
		panic(err)
	}
	return b
}

// Raw reference data, served as is.
var (
	LibrariesJSON = json.RawMessage(mustRead("libraries.json"))
	DomainsJSON   = json.RawMessage(mustRead("domains.json"))
	OptionsJSON   = json.RawMessage(mustRead("component-options.json"))
)

// Library is the part of a catalog entry the server needs.
type Library struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Name string `json:"name"`
}

type componentOptions struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Family  string `json:"family"`
	Options map[string]struct {
		Values  []string `json:"values"`
		Default string   `json:"default"`
	} `json:"options"`
}

var (
	Libraries  []Library
	packIDs    []string
	components = map[string]componentOptions{}
	defaults   DSVersion
)

func init() {
	must(json.Unmarshal(LibrariesJSON, &Libraries))
	var packs []struct {
		ID string `json:"id"`
	}
	must(json.Unmarshal(DomainsJSON, &packs))
	for _, p := range packs {
		packIDs = append(packIDs, p.ID)
	}
	var opts []componentOptions
	must(json.Unmarshal(OptionsJSON, &opts))
	for _, c := range opts {
		components[c.ID] = c
	}
	must(json.Unmarshal(mustRead("defaults.json"), &defaults))
}

func must(err error) {
	if err != nil {
		panic(err)
	}
}

// IsPack reports whether id is a domain pack the platform offers.
func IsPack(id string) bool { return slices.Contains(packIDs, id) }

// LibraryByID finds a catalog entry.
func LibraryByID(id string) (Library, bool) {
	i := slices.IndexFunc(Libraries, func(l Library) bool { return l.ID == id })
	if i < 0 {
		return Library{}, false
	}
	return Libraries[i], true
}

// HasComponent reports whether the component catalog has id.
func HasComponent(id string) bool { _, ok := components[id]; return ok }

// CheckStyles rejects components, options or values the preview can't draw.
func CheckStyles(styles map[string]map[string]string) error {
	for comp, opts := range styles {
		c, ok := components[comp]
		if !ok {
			return fmt.Errorf("unknown component %q", comp)
		}
		for k, v := range opts {
			o, ok := c.Options[k]
			if !ok {
				return fmt.Errorf("%s has no option %q", comp, k)
			}
			if !slices.Contains(o.Values, v) {
				return fmt.Errorf("%s %s can't be %q; use one of %s", comp, k, v, strings.Join(o.Values, ", "))
			}
		}
	}
	return nil
}

// CleanSettings keeps only one component's valid options, for agent output.
func CleanSettings(comp string, in map[string]string) map[string]string {
	out := map[string]string{}
	c, ok := components[comp]
	if !ok {
		return out
	}
	for k, v := range in {
		if o, ok := c.Options[k]; ok && slices.Contains(o.Values, v) {
			out[k] = v
		}
	}
	return out
}

// ---------- Documents ----------

type Pin struct {
	ID      string `json:"id"`
	Version int    `json:"version"`
}

type UsedBy struct {
	Product string `json:"product"`
	Name    string `json:"name"`
	Version int    `json:"version"`
}

type LibraryChoice struct {
	Kind    string `json:"kind"`
	Library string `json:"library"`
	Status  string `json:"status"`
	Reason  string `json:"reason"`
	// AgentPick and AgentReason keep what the agent suggested once a person changes it.
	AgentPick   string `json:"agent_pick,omitempty"`
	AgentReason string `json:"agent_reason,omitempty"`
}

// Decision is a decision record. Only the fields the server acts on are typed; the rest pass through.
type Decision map[string]any

func (d Decision) str(k string) string { s, _ := d[k].(string); return s }

// HasOption reports whether option is one of the decision's shortlisted or other candidates.
func (d Decision) HasOption(option string) bool {
	for _, k := range []string{"options", "others"} {
		list, _ := d[k].([]any)
		for _, o := range list {
			if m, ok := o.(map[string]any); ok && m["id"] == option {
				return true
			}
		}
	}
	return false
}

type DSVersion struct {
	Version     int                          `json:"version"`
	State       string                       `json:"state"`
	PublishedAt string                       `json:"published_at,omitempty"`
	PublishedBy string                       `json:"published_by,omitempty"`
	Changelog   []string                     `json:"changelog"`
	Brand       map[string]any               `json:"brand"`
	Voice       json.RawMessage              `json:"voice"`
	Libraries   []LibraryChoice              `json:"libraries"`
	Components  []map[string]any             `json:"components"`
	Rules       []map[string]any             `json:"rules"`
	Domains     []json.RawMessage            `json:"domains"`
	Styles      map[string]map[string]string `json:"styles"`
	Maps        []map[string]any             `json:"maps,omitempty"`
}

type DesignSystem struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Description string      `json:"description"`
	Owner       string      `json:"owner"`
	Source      string      `json:"source"`
	Current     int         `json:"current"`
	Versions    []DSVersion `json:"versions"`
	Decisions   []Decision  `json:"decisions"`
	UsedBy      []UsedBy    `json:"used_by"`
	// Requests are what products using this design system asked the design team for (filled in when served).
	Requests []ProductRequest `json:"requests,omitempty"`
	// Brief is what the design lead agreed with the agent before it was created: its understanding, the answers,
	// and the choice per area with the agent's reasons. Shown on the design system so people see why.
	Brief json.RawMessage `json:"brief,omitempty"`
	// Job is the agent creating this design system in the background, until it finishes. Nil when there's none.
	Job *Job `json:"job,omitempty"`
	// ProductBrief is what the apps using this design system are for: the north star the agent works to.
	ProductBrief *ProductBrief `json:"product_brief,omitempty"`
	// AgentDraft is the agent's first draft as it made it, so publishing can tell its picks from people's changes.
	AgentDraft *DSVersion `json:"agent_draft,omitempty"`
}

// ProductBrief is the design system brief: who the screens are for, how they should feel, the apps it covers, its
// must-haves and what to avoid. Every line is optional. (It keeps its old name in the API, "product_brief".)
type ProductBrief struct {
	Who   string `json:"who"`             // who uses the screens made with it
	Feel  string `json:"feel"`            // how they should feel
	Apps  string `json:"apps"`            // the apps it covers
	Must  string `json:"must,omitempty"`  // must-haves: accessibility level, brand rules
	Avoid string `json:"avoid,omitempty"` // what it should avoid
	// Older briefs had these two product lines; they're still read and shown, but no longer asked for.
	Promise string `json:"promise,omitempty"`
	Focus   string `json:"focus,omitempty"`
	// Scope is who the design system serves: "system" (just this design system, the default), "group" (a division or
	// several related products) or "company" (the whole company, so agents also get its goals and products).
	Scope string `json:"scope,omitempty"`
	// UseCompany is true when Scope is "company"; kept so older briefs still work.
	UseCompany bool `json:"use_company,omitempty"`
}

// Scopes a design system brief may have.
var Scopes = []string{"system", "group", "company"}

// Clean trims each line, checks lengths and the scope, and keeps Scope and UseCompany in step; nil when empty.
func (b *ProductBrief) Clean() (*ProductBrief, error) {
	if b == nil {
		return nil, nil
	}
	out := *b
	for _, f := range []*string{&out.Who, &out.Feel, &out.Apps, &out.Must, &out.Avoid, &out.Promise, &out.Focus} {
		*f = strings.TrimSpace(*f)
		if len(*f) > 400 {
			return nil, ErrBadRequest("keep each line of the design system brief under 400 characters")
		}
	}
	switch {
	case out.Scope == "" && out.UseCompany:
		out.Scope = "company"
	case out.Scope == "":
		out.Scope = "system"
	case !slices.Contains(Scopes, out.Scope):
		return nil, ErrBadRequest("the brief's scope must be system, group or company")
	}
	out.UseCompany = out.Scope == "company"
	if out.Who+out.Feel+out.Apps+out.Must+out.Avoid+out.Promise+out.Focus == "" && out.Scope == "system" {
		return nil, nil
	}
	return &out, nil
}

// Job is an agent working on a design system on the server, so closing the browser doesn't stop it.
type Job struct {
	State     string          `json:"state"` // creating or failed
	Error     string          `json:"error,omitempty"`
	StartedAt string          `json:"started_at"`
	Input     json.RawMessage `json:"input,omitempty"` // what Retry runs again; never sent to browsers
}

// ErrCreating means the agent is still creating the design system, so it can't be changed yet.
var ErrCreating = errors.New("the agent is still creating this design system; wait for it to finish")

type TPVersion struct {
	Version     int             `json:"version"`
	State       string          `json:"state"`
	PublishedAt string          `json:"published_at,omitempty"`
	Changelog   []string        `json:"changelog"`
	Choices     json.RawMessage `json:"choices"`
}

type TechProfile struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Description string      `json:"description"`
	Owner       string      `json:"owner"`
	Current     int         `json:"current"`
	Versions    []TPVersion `json:"versions"`
	Decisions   []Decision  `json:"decisions"`
	UsedBy      []UsedBy    `json:"used_by"`
}

type Product struct {
	ID           string          `json:"id"`
	Name         string          `json:"name"`
	Description  string          `json:"description"`
	Kind         string          `json:"kind"`
	Repos        []string        `json:"repos"`
	DesignSystem *Pin            `json:"design_system"`
	TechProfile  *Pin            `json:"tech_profile"`
	Stack        json.RawMessage `json:"stack"`
	Decisions    []Decision      `json:"decisions"`
	Runs         int             `json:"runs"`
	// Addons bring component families from other design systems; brand, rules and words stay the main one's.
	Addons []Addon `json:"addons"`
	// Adjustments are small per-product changes to component options, each with a reason.
	Adjustments []Adjustment `json:"adjustments"`
	// Requests are components the product asked the design team for.
	Requests []Request `json:"requests"`
	// Markets the product serves and its personas so far: the next MRD starts from them instead of from scratch.
	Markets  []string  `json:"markets,omitempty"`
	Personas []Persona `json:"personas,omitempty"`
	// NFRs are how well the product must work; each run starts from them (nfr.go).
	NFRs *NFRs `json:"nfrs,omitempty"`
}

// Persona is one of a product's known personas, as an MRD named it.
type Persona struct {
	Name    string `json:"name"`
	Segment string `json:"segment"`
	Summary string `json:"summary,omitempty"`
}

// Seed is the demo company the server starts with (data/seed.json).
type Seed struct {
	Company       json.RawMessage   `json:"company"`
	DesignSystems []json.RawMessage `json:"design_systems"`
	TechProfiles  []json.RawMessage `json:"tech_profiles"`
	Products      []json.RawMessage `json:"products"`
}

func LoadSeed() (Seed, error) {
	var s Seed
	err := json.Unmarshal(mustRead("seed.json"), &s)
	return s, err
}

// ---------- Rules ----------

// Decide records a person's choice on a decision.
func Decide(d Decision, option, user string) error {
	if !d.HasOption(option) {
		return ErrBadRequest("pick one of the options")
	}
	d["status"], d["chosen"], d["decided_by"] = "decided", option, user
	return nil
}

// ErrBadRequest is a message for the person, returned as 400.
type ErrBadRequest string

func (e ErrBadRequest) Error() string { return string(e) }

// Draft returns the design system's draft, creating it from the current version if there is none.
func (d *DesignSystem) Draft() *DSVersion {
	for i := range d.Versions {
		if d.Versions[i].State == "draft" {
			return &d.Versions[i]
		}
	}
	var base DSVersion
	for _, v := range d.Versions {
		if v.Version == d.Current {
			base = v
		}
	}
	b, _ := json.Marshal(base)
	var v DSVersion
	_ = json.Unmarshal(b, &v)
	v.Version, v.State, v.PublishedAt, v.PublishedBy, v.Changelog = d.Current+1, "draft", "", "", []string{}
	d.Versions = append(d.Versions, v)
	return &d.Versions[len(d.Versions)-1]
}

// HasPublished reports whether version is a published version.
func (d *DesignSystem) HasPublished(version int) bool {
	return slices.ContainsFunc(d.Versions, func(v DSVersion) bool { return v.Version == version && v.State == "published" })
}

// Publish turns the draft into the current version.
func (d *DesignSystem) Publish(changelog []string, user, now string) error {
	i := slices.IndexFunc(d.Versions, func(v DSVersion) bool { return v.State == "draft" })
	if i < 0 {
		return ErrBadRequest("there are no unpublished changes")
	}
	lines := nonEmpty(changelog)
	if len(lines) == 0 {
		return ErrBadRequest("say what changed, so product owners can decide whether to upgrade")
	}
	v := &d.Versions[i]
	v.State, v.PublishedAt, v.PublishedBy, v.Changelog = "published", now, user, lines
	d.Current = v.Version
	return nil
}

// DiscardDraft drops unpublished changes.
func (d *DesignSystem) DiscardDraft() error {
	if d.Current == 0 {
		return ErrBadRequest("this design system has never been published; delete it instead")
	}
	d.Versions = slices.DeleteFunc(d.Versions, func(v DSVersion) bool { return v.State == "draft" })
	return nil
}

// ChooseLibrary puts a decided library into the draft, replacing the one of its kind.
func (d *DesignSystem) ChooseLibrary(dec Decision, option, user string) {
	lib, ok := LibraryByID(option)
	if !ok {
		return
	}
	reason := "Chosen by " + user + " over the recommendation."
	if dec.str("recommended") == option {
		reason = dec.str("why")
	}
	dr := d.Draft()
	dr.Libraries = slices.DeleteFunc(dr.Libraries, func(l LibraryChoice) bool { return l.Kind == lib.Kind })
	dr.Libraries = append(dr.Libraries, LibraryChoice{Kind: lib.Kind, Library: lib.ID, Status: "guidance", Reason: reason})
}

// DraftPatch is what a person can change on a design system draft. Nil fields are left as they are.
type DraftPatch struct {
	Brand      map[string]any               `json:"brand"`
	Voice      json.RawMessage              `json:"voice"`
	Libraries  []LibraryChoice              `json:"libraries"`
	Rules      []map[string]any             `json:"rules"`
	Components []map[string]any             `json:"components"`
	Domains    []json.RawMessage            `json:"domains"`
	Styles     map[string]map[string]string `json:"styles"`
	Maps       []map[string]any             `json:"maps"`
}

func (p DraftPatch) Check() error {
	if err := CheckComponents(p.Components); err != nil {
		return ErrBadRequest(err.Error())
	}
	if err := CheckMaps(p.Maps); err != nil {
		return ErrBadRequest(err.Error())
	}
	if p.Brand != nil {
		if s, _ := p.Brand["primary"].(string); !hex.MatchString(s) {
			return ErrBadRequest("the brand's main colour must be a hex colour like #2563eb")
		}
		if err := checkColours(p.Brand["colours"], colourKeys, "brand colours"); err != nil {
			return err
		}
		if err := checkBrandSettings(p.Brand); err != nil {
			return err
		}
		if err := checkColours(p.Brand["dark"], append([]string{"primary"}, colourKeys...), "dark mode colours"); err != nil {
			return err
		}
		if ch, ok := p.Brand["chart"]; ok && ch != nil {
			list, ok := ch.([]any)
			if !ok || len(list) > MaxChartColours {
				return ErrBadRequest(fmt.Sprintf("chart colours must be a list of up to %d hex colours", MaxChartColours))
			}
			for i, v := range list {
				if s, _ := v.(string); s != "" && !hex.MatchString(s) {
					return ErrBadRequest(fmt.Sprintf("chart colour %d must be a hex colour like #2563eb", i+1))
				}
			}
		}
	}
	if p.Styles != nil {
		if err := CheckStyles(p.Styles); err != nil {
			return ErrBadRequest(err.Error())
		}
	}
	for _, raw := range p.Domains {
		var d struct {
			Pack string `json:"pack"`
		}
		if json.Unmarshal(raw, &d) != nil || !IsPack(d.Pack) {
			return ErrBadRequest("unknown domain pack")
		}
	}
	return nil
}

// Apply copies the set fields into the draft.
func (p DraftPatch) Apply(v *DSVersion) {
	if p.Brand != nil {
		v.Brand = p.Brand
	}
	if p.Voice != nil {
		v.Voice = p.Voice
	}
	if p.Libraries != nil {
		v.Libraries = p.Libraries
	}
	if p.Rules != nil {
		v.Rules = p.Rules
	}
	if p.Components != nil {
		v.Components = p.Components
	}
	if p.Domains != nil {
		v.Domains = p.Domains
	}
	if p.Styles != nil {
		v.Styles = p.Styles
	}
	if p.Maps != nil {
		v.Maps = p.Maps
	}
}

// Slug turns a name into an id.
func Slug(name string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(name) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			dash = false
		} else if !dash && b.Len() > 0 {
			b.WriteByte('-')
			dash = true
		}
	}
	s := strings.TrimSuffix(b.String(), "-")
	if s == "" {
		return "design-system"
	}
	return s
}

func nonEmpty(in []string) []string {
	var out []string
	for _, s := range in {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return out
}

// Defaults returns a fresh copy of the platform's first draft for a new design system.
func Defaults() DSVersion {
	b, _ := json.Marshal(defaults)
	var v DSVersion
	_ = json.Unmarshal(b, &v)
	if v.Styles == nil {
		v.Styles = map[string]map[string]string{}
	}
	return v
}

// AllAreas switches every component group of a domain pack on or off.
func AllAreas(on bool) map[string]bool {
	m := map[string]bool{}
	for _, a := range DomainAreas {
		m[a] = on
	}
	return m
}
