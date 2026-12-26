package standards

import (
	"encoding/json"
	"fmt"
	"strings"
)

// Proposal is the Design System agent's output (DesignSystemProposal in services/agent-runtime/.../schemas.py).
type Proposal struct {
	Brand map[string]any `json:"brand"`
	Tone  []string       `json:"tone"`
	Words []struct {
		Say   string `json:"say"`
		Avoid string `json:"avoid"`
		Why   string `json:"why"`
	} `json:"words"`
	Libraries []struct {
		Kind    string `json:"kind"`
		Library string `json:"library"`
		Reason  string `json:"reason"`
	} `json:"libraries"`
	Rules   []string `json:"rules"`
	Domains []struct {
		Pack   string   `json:"pack"`
		Areas  []string `json:"areas"`
		Reason string   `json:"reason"`
	} `json:"domains"`
	Styles    map[string]map[string]string `json:"styles"`
	Decisions []map[string]any             `json:"decisions"`
	Notes     []string                     `json:"notes"`
}

type dsDomain struct {
	Pack   string          `json:"pack"`
	Areas  map[string]bool `json:"areas"`
	Status string          `json:"status"`
	Reason string          `json:"reason"`
}

// ChosenDomains are the packs a person picked when creating a design system, saved as guidance.
func ChosenDomains(ids []string) []json.RawMessage {
	out := []json.RawMessage{}
	for _, id := range ids {
		if IsPack(id) {
			b, _ := json.Marshal(dsDomain{Pack: id, Areas: AllAreas(true), Status: "guidance", Reason: "Chosen when the design system was created."})
			out = append(out, b)
		}
	}
	return out
}

// FromProposal turns the agent's proposal into a first draft and its decisions. Every item is "proposed": a design
// lead reviews it before anything becomes guidance. chosen are domain packs the person picked themselves, which win.
func FromProposal(p Proposal, model, by string, chosen []string) (DSVersion, []Decision) {
	v := Defaults()
	v.Version, v.State = 1, "draft"
	if p.Brand != nil {
		v.Brand = p.Brand
		// The agent runtime validates the brand, but a draft must never start in a state people can't save:
		// drop the newer settings if any of them fail the same check a save does.
		if checkBrandSettings(v.Brand) != nil {
			for _, k := range []string{"shadow", "motion", "text_size", "contrast", "tap", "border", "icons", "focus", "imagery", "why", "logo_data", "logo_dark", "app_icon", "fonts"} {
				delete(v.Brand, k)
			}
		}
	}
	use := []map[string]string{}
	for _, w := range p.Words {
		use = append(use, map[string]string{"say": w.Say, "avoid": w.Avoid, "why": w.Why})
	}
	v.Voice, _ = json.Marshal(map[string]any{"tone": p.Tone, "use": use})

	if len(p.Libraries) > 0 {
		v.Libraries = nil
		seen := map[string]bool{}
		for _, l := range p.Libraries {
			if seen[l.Kind] {
				continue
			}
			seen[l.Kind] = true
			v.Libraries = append(v.Libraries, LibraryChoice{Kind: l.Kind, Library: l.Library, Status: "proposed", Reason: l.Reason})
		}
		// Every kind gets a row with a reason, so a gap is visible rather than a silent "Not needed".
		for _, k := range LibraryKinds {
			if !seen[k] && k != "primary" {
				v.Libraries = append(v.Libraries, LibraryChoice{Kind: k, Library: "none", Status: "proposed", Reason: "The agent didn't consider this. Choose one if your apps need it."})
			}
		}
	}
	primary, tables := "", ""
	for _, l := range v.Libraries {
		if _, ok := LibraryByID(l.Library); ok && l.Kind == "primary" {
			primary = l.Library
		}
		if _, ok := LibraryByID(l.Library); ok && l.Kind == "tables" {
			tables = l.Library
		}
	}
	for _, c := range v.Components {
		c["status"] = "proposed"
		if c["from"] == "shadcn" && primary != "" {
			c["from"] = primary
		}
		if c["id"] == "table" && tables != "" {
			c["from"] = tables
		}
	}
	for i, r := range p.Rules {
		v.Rules = append(v.Rules, map[string]any{"id": fmt.Sprintf("c%d", i), "text": r, "source": "company", "status": "proposed"})
	}

	if len(chosen) > 0 {
		v.Domains = ChosenDomains(chosen)
	} else {
		v.Domains = []json.RawMessage{}
		for _, d := range p.Domains {
			if !IsPack(d.Pack) {
				continue
			}
			areas := AllAreas(false)
			for _, a := range d.Areas {
				if _, ok := areas[a]; ok {
					areas[a] = true
				}
			}
			b, _ := json.Marshal(dsDomain{Pack: d.Pack, Areas: areas, Status: "proposed", Reason: d.Reason})
			v.Domains = append(v.Domains, b)
		}
	}

	v.Styles = map[string]map[string]string{}
	for comp, opts := range p.Styles {
		if s := CleanSettings(comp, opts); len(s) > 0 {
			v.Styles[comp] = s
		}
	}

	v.Changelog = []string{by + " (" + model + ")."}
	for _, n := range p.Notes {
		v.Changelog = append(v.Changelog, "Check: "+strings.TrimSpace(n))
	}

	decisions := []Decision{}
	for _, d := range p.Decisions {
		decisions = append(decisions, decisionFromAgent(d, model))
	}
	return v, decisions
}

// decisionFromAgent maps the agent's decision format to the one the web app shows.
func decisionFromAgent(d map[string]any, model string) Decision {
	out := Decision{}
	for k, v := range d {
		out[k] = v
	}
	out["status"], out["model"] = "proposed", model
	if out["others"] == nil {
		out["others"] = []any{}
	}
	if out["assumptions"] == nil {
		out["assumptions"] = []any{}
	}
	opts, _ := d["options"].([]any)
	for _, o := range opts {
		m, ok := o.(map[string]any)
		if !ok {
			continue
		}
		if b, ok := m["better_if"].(string); ok && b != "" {
			m["changes_if"] = b
		}
		delete(m, "better_if")
		for _, k := range []string{"lock_in", "effort", "team_fit"} {
			if s, ok := m[k].(string); ok && s != "" {
				m[k] = strings.ToUpper(s[:1]) + s[1:]
			}
		}
		fits, _ := m["fits"].([]any)
		for _, f := range fits {
			if fm, ok := f.(map[string]any); ok {
				against, _ := fm["against"].(string)
				fm["goal"], fm["label"], fm["reason"] = against, against, fm["why"]
				delete(fm, "against")
				delete(fm, "why")
			}
		}
	}
	return out
}

// LibraryKinds are the kinds of library a design system chooses, in the order people see them.
var LibraryKinds = []string{"primary", "tables", "charts", "editor", "diagrams", "maps", "spatial"}
