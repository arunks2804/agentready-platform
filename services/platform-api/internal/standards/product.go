package standards

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
)

// Families are the component groups an add-on can bring from another design system.
var Families = []string{"core", "charts", "maps", "live", "media", "content", "navigation", "input", "booking", "account", "commerce", "social", "ai"}

// Limits on what a product can add on top of its design system.
const (
	MaxAddons      = 4
	MaxAdjustments = 50
	MaxRequests    = 50
)

// Addon brings some component families from another design system, pinned to a version.
type Addon struct {
	ID       string   `json:"id"`
	Version  int      `json:"version"`
	Families []string `json:"families"`
}

// Adjustment changes a component's options for one product. It needs a design lead's approval to reach prototypes.
type Adjustment struct {
	Component  string            `json:"component"`
	Options    map[string]string `json:"options"`
	Why        string            `json:"why"`
	By         string            `json:"by"`
	At         string            `json:"at"`
	ApprovedBy string            `json:"approved_by,omitempty"`
}

// Request is a component a product asked its design team for.
type Request struct {
	ID        string `json:"id"`
	Component string `json:"component,omitempty"` // a catalog id, or empty for one the catalog doesn't have
	Name      string `json:"name"`
	About     string `json:"about"`
	By        string `json:"by"`
	At        string `json:"at"`
}

// ProductRequest is a request as the design system shows it: with the product that made it.
type ProductRequest struct {
	Request
	Product     string `json:"product"`
	ProductName string `json:"product_name"`
}

// Getter loads a design system by id.
type Getter func(id string) (DesignSystem, error)

// VersionOf returns a published version.
func (d *DesignSystem) VersionOf(version int) (DSVersion, bool) {
	for _, v := range d.Versions {
		if v.Version == version && v.State == "published" {
			return v, true
		}
	}
	return DSVersion{}, false
}

// CheckProduct rejects add-ons and adjustments that can't be combined into one look.
func CheckProduct(p Product, get Getter) error {
	if len(p.Markets) > 20 || len(p.Personas) > 20 {
		return ErrBadRequest("up to 20 markets and 20 personas")
	}
	for _, m := range p.Markets {
		if strings.TrimSpace(m) == "" || len([]rune(m)) > 60 {
			return ErrBadRequest("a market name is 1 to 60 characters")
		}
	}
	for _, x := range p.Personas {
		if strings.TrimSpace(x.Name) == "" || len([]rune(x.Name)) > 60 || len([]rune(x.Segment)) > 120 || len([]rune(x.Summary)) > 300 {
			return ErrBadRequest("a persona needs a name (up to 60 characters), a segment (120) and a summary (300)")
		}
	}
	if err := CheckNFRs(p.NFRs); err != nil {
		return err
	}
	if len(p.Addons) > 0 && p.DesignSystem == nil {
		return ErrBadRequest("pick the product's main design system before adding parts of others")
	}
	if len(p.Addons) > MaxAddons {
		return ErrBadRequest(fmt.Sprintf("up to %d add-ons", MaxAddons))
	}
	seen := map[string]bool{}
	for _, a := range p.Addons {
		if a.ID == p.DesignSystem.ID {
			return ErrBadRequest("an add-on must come from a different design system than the main one")
		}
		if seen[a.ID] {
			return ErrBadRequest("add each design system once")
		}
		seen[a.ID] = true
		if len(a.Families) == 0 {
			return ErrBadRequest("pick which component families the add-on brings")
		}
		for _, f := range a.Families {
			if !slices.Contains(Families, f) {
				return ErrBadRequest(fmt.Sprintf("unknown component family %q", f))
			}
		}
		d, err := get(a.ID)
		if err != nil {
			return ErrBadRequest(fmt.Sprintf("design system %q doesn't exist", a.ID))
		}
		if !d.HasPublished(a.Version) {
			return ErrBadRequest(fmt.Sprintf("pick a published version of %s", d.Name))
		}
	}
	if len(p.Adjustments) > MaxAdjustments {
		return ErrBadRequest(fmt.Sprintf("up to %d adjustments", MaxAdjustments))
	}
	adjusted := map[string]bool{}
	for _, a := range p.Adjustments {
		if !HasComponent(a.Component) {
			return ErrBadRequest(fmt.Sprintf("unknown component %q", a.Component))
		}
		if adjusted[a.Component] {
			return ErrBadRequest("adjust each component once")
		}
		adjusted[a.Component] = true
		if len(a.Options) == 0 {
			return ErrBadRequest("an adjustment must change at least one option")
		}
		if err := CheckStyles(map[string]map[string]string{a.Component: a.Options}); err != nil {
			return ErrBadRequest(err.Error())
		}
		if n := len(strings.TrimSpace(a.Why)); n < 5 || n > 500 {
			return ErrBadRequest("say why this product needs the change (5 to 500 characters)")
		}
	}
	return nil
}

// MergeAdjustments keeps approvals on unchanged adjustments and records who changed the rest.
// A design lead's change is approved by them; anyone else's waits for a design lead.
func MergeAdjustments(old, in []Adjustment, user string, designLead bool, now string) []Adjustment {
	out := make([]Adjustment, 0, len(in))
	for _, a := range in {
		a.Why = strings.TrimSpace(a.Why)
		i := slices.IndexFunc(old, func(o Adjustment) bool { return o.Component == a.Component })
		if i >= 0 && maps.Equal(old[i].Options, a.Options) && old[i].Why == a.Why {
			out = append(out, old[i])
			continue
		}
		a.By, a.At, a.ApprovedBy = user, now, ""
		if designLead {
			a.ApprovedBy = user
		}
		out = append(out, a)
	}
	return out
}

// Source says where a part of a product's look comes from.
type Source struct {
	Kind         string `json:"kind"` // main | addon | adjusted
	DesignSystem string `json:"design_system"`
	Name         string `json:"name"`
	Version      int    `json:"version"`
}

// Look is a product's combined design system: its main design system, the parts its add-ons bring and its
// approved adjustments. The Design agent and the product page's preview both read it.
type Look struct {
	Product      string                       `json:"product"`
	ProductName  string                       `json:"product_name"`
	DesignSystem Source                       `json:"design_system"`
	Brand        map[string]any               `json:"brand"`
	Voice        json.RawMessage              `json:"voice"`
	Libraries    []LibraryChoice              `json:"libraries"`
	Rules        []map[string]any             `json:"rules"`
	Domains      []json.RawMessage            `json:"domains"`
	Components   []map[string]any             `json:"components"` // each with a "source"; "needed later" ones are left out
	Styles       map[string]map[string]string `json:"styles"`
	StyleSources map[string]Source            `json:"style_sources"`
	Maps         []map[string]any             `json:"maps"`
	Addons       []Addon                      `json:"addons"`
	Pending      []Adjustment                 `json:"pending"` // adjustments waiting for a design lead
}

func stageOf(c map[string]any) string {
	if s := str(c, "stage"); s != "" {
		return s
	}
	switch str(c, "status") {
	case "implemented":
		return "built"
	case "guidance":
		return "approved"
	}
	return "proposed"
}

func familyOf(c map[string]any) string {
	if f := str(c, "family"); f != "" {
		return f
	}
	if o, ok := components[str(c, "id")]; ok && o.Family != "" {
		return o.Family
	}
	return "core"
}

func withSource(m map[string]any, s Source) map[string]any {
	out := maps.Clone(m)
	delete(out, "products")
	out["source"] = s
	return out
}

// Resolve combines a product's design systems into one look. The main design system always wins: an add-on only
// adds components (and their styles and map sources) the main one doesn't have.
func Resolve(p Product, get Getter) (Look, error) {
	look := Look{
		Product: p.ID, ProductName: p.Name, Styles: map[string]map[string]string{}, StyleSources: map[string]Source{},
		Components: []map[string]any{}, Maps: []map[string]any{}, Addons: nonNilSlice(p.Addons), Pending: []Adjustment{},
	}
	if p.DesignSystem == nil {
		return look, ErrBadRequest("this product has no design system")
	}
	main, err := get(p.DesignSystem.ID)
	if err != nil {
		return look, err
	}
	v, ok := main.VersionOf(p.DesignSystem.Version)
	if !ok {
		return look, ErrBadRequest("the product's design system version isn't published")
	}
	src := Source{Kind: "main", DesignSystem: main.ID, Name: main.Name, Version: v.Version}
	look.DesignSystem = src
	look.Brand, look.Voice, look.Libraries, look.Rules, look.Domains = v.Brand, v.Voice, v.Libraries, v.Rules, v.Domains
	have := map[string]bool{}
	for _, c := range v.Components {
		if stageOf(c) != "later" { // a "needed later" entry can be filled by an add-on that has it
			have[str(c, "id")] = true
			look.Components = append(look.Components, withSource(c, src))
		}
	}
	for comp, opts := range v.Styles {
		look.Styles[comp], look.StyleSources[comp] = maps.Clone(opts), src
	}
	mapIDs := map[string]bool{}
	for _, m := range v.Maps {
		mapIDs[str(m, "id")] = true
		look.Maps = append(look.Maps, withSource(m, src))
	}

	for _, a := range p.Addons {
		d, err := get(a.ID)
		if err != nil {
			return look, err
		}
		av, ok := d.VersionOf(a.Version)
		if !ok {
			continue
		}
		asrc := Source{Kind: "addon", DesignSystem: d.ID, Name: d.Name, Version: av.Version}
		for _, c := range av.Components {
			id := str(c, "id")
			if have[id] || stageOf(c) == "later" || !slices.Contains(a.Families, familyOf(c)) {
				continue
			}
			have[id] = true
			look.Components = append(look.Components, withSource(c, asrc))
			if opts, ok := av.Styles[id]; ok {
				if _, mainHas := look.Styles[id]; !mainHas {
					look.Styles[id], look.StyleSources[id] = maps.Clone(opts), asrc
				}
			}
		}
		if slices.Contains(a.Families, "maps") {
			for _, m := range av.Maps {
				if id := str(m, "id"); !mapIDs[id] {
					mapIDs[id] = true
					look.Maps = append(look.Maps, withSource(m, asrc))
				}
			}
		}
	}

	for _, adj := range p.Adjustments {
		if adj.ApprovedBy == "" {
			look.Pending = append(look.Pending, adj)
			continue
		}
		merged := maps.Clone(look.Styles[adj.Component])
		if merged == nil {
			merged = map[string]string{}
		}
		maps.Copy(merged, adj.Options)
		look.Styles[adj.Component] = merged
		look.StyleSources[adj.Component] = Source{Kind: "adjusted", DesignSystem: p.ID, Name: p.Name}
	}
	return look, nil
}

func nonNilSlice[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

// CopyVersion turns a published version into the first draft of a new design system.
// Product requests stay with the original; everything else is copied.
func CopyVersion(v DSVersion, fromName string) DSVersion {
	b, _ := json.Marshal(v)
	var out DSVersion
	_ = json.Unmarshal(b, &out)
	for _, c := range out.Components {
		delete(c, "products")
	}
	if out.Styles == nil {
		out.Styles = map[string]map[string]string{}
	}
	out.Version, out.State, out.PublishedAt, out.PublishedBy = 1, "draft", "", ""
	out.Changelog = []string{fmt.Sprintf("Copied from %s v%d.", fromName, v.Version)}
	return out
}
