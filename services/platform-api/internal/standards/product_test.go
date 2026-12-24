package standards

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func dsFixture() map[string]DesignSystem {
	return map[string]DesignSystem{
		"main": {ID: "main", Name: "Main", Current: 2, Versions: []DSVersion{
			{Version: 2, State: "published", Brand: map[string]any{"primary": "#112233"},
				Components: []map[string]any{
					{"id": "button", "name": "Button", "status": "implemented"},
					{"id": "table", "name": "Table", "status": "implemented", "products": []any{"p"}},
					{"id": "heatmap", "name": "Heatmap", "stage": "later"},
				},
				Styles: map[string]map[string]string{"table": {"density": "spacious"}},
				Maps:   []map[string]any{{"id": "world", "name": "World", "kind": "builtin", "use": "map", "builtin": "world"}},
			},
			{Version: 3, State: "draft"},
		}},
		"ops": {ID: "ops", Name: "Ops", Current: 1, Versions: []DSVersion{
			{Version: 1, State: "published", Brand: map[string]any{"primary": "#ff0000"},
				Components: []map[string]any{
					{"id": "table", "name": "Table", "stage": "approved"},
					{"id": "heatmap", "name": "Heatmap", "stage": "approved"},
					{"id": "line_chart", "name": "Line chart", "stage": "approved"},
				},
				Styles: map[string]map[string]string{"table": {"density": "compact"}, "heatmap": {"scale": "magma"}},
				Maps:   []map[string]any{{"id": "site", "name": "Site", "kind": "builtin", "use": "map", "builtin": "sample_site"}, {"id": "world", "name": "Other world", "kind": "builtin", "use": "map", "builtin": "world"}},
			},
		}},
	}
}

func getter(m map[string]DesignSystem) Getter {
	return func(id string) (DesignSystem, error) {
		d, ok := m[id]
		if !ok {
			return d, ErrBadRequest("missing")
		}
		return d, nil
	}
}

func TestResolveMainWinsAndAddonsAddOnlyTheirFamilies(t *testing.T) {
	if !HasComponent("heatmap") {
		t.Skip("catalog has no heatmap")
	}
	p := Product{ID: "p", Name: "Ops console", DesignSystem: &Pin{ID: "main", Version: 2},
		Addons: []Addon{{ID: "ops", Version: 1, Families: []string{"maps"}}}}
	look, err := Resolve(p, getter(dsFixture()))
	require.NoError(t, err)
	require.Equal(t, "#112233", look.Brand["primary"], "brand always comes from the main design system")
	ids := map[string]string{}
	for _, c := range look.Components {
		ids[c["id"].(string)] = c["source"].(Source).DesignSystem
		require.NotContains(t, c, "products")
	}
	require.Equal(t, map[string]string{"button": "main", "table": "main", "heatmap": "ops"}, ids, "the main's 'needed later' heatmap comes from the add-on; charts aren't added")
	require.Equal(t, "spacious", look.Styles["table"]["density"], "the main design system wins")
	require.Equal(t, "magma", look.Styles["heatmap"]["scale"])
	require.Len(t, look.Maps, 2, "the add-on's map with the same id is skipped")
}

func TestResolveAppliesOnlyApprovedAdjustments(t *testing.T) {
	p := Product{ID: "p", Name: "P", DesignSystem: &Pin{ID: "main", Version: 2}, Adjustments: []Adjustment{
		{Component: "table", Options: map[string]string{"density": "compact"}, Why: "gloves", ApprovedBy: "dana"},
		{Component: "button", Options: map[string]string{"size": "large"}, Why: "gloves"},
	}}
	look, err := Resolve(p, getter(dsFixture()))
	require.NoError(t, err)
	require.Equal(t, "compact", look.Styles["table"]["density"])
	require.Equal(t, "adjusted", look.StyleSources["table"].Kind)
	require.NotContains(t, look.Styles, "button")
	require.Len(t, look.Pending, 1)
}

func TestCheckProduct(t *testing.T) {
	get := getter(dsFixture())
	main := &Pin{ID: "main", Version: 2}
	ok := Product{DesignSystem: main, Addons: []Addon{{ID: "ops", Version: 1, Families: []string{"maps"}}},
		Adjustments: []Adjustment{{Component: "table", Options: map[string]string{"density": "compact"}, Why: "Used with gloves"}}}
	require.NoError(t, CheckProduct(ok, get))
	for name, p := range map[string]Product{
		"no main":       {Addons: ok.Addons},
		"same as main":  {DesignSystem: main, Addons: []Addon{{ID: "main", Version: 2, Families: []string{"maps"}}}},
		"draft version": {DesignSystem: main, Addons: []Addon{{ID: "ops", Version: 2, Families: []string{"maps"}}}},
		"no families":   {DesignSystem: main, Addons: []Addon{{ID: "ops", Version: 1}}},
		"bad family":    {DesignSystem: main, Addons: []Addon{{ID: "ops", Version: 1, Families: []string{"brand"}}}},
		"bad option":    {DesignSystem: main, Adjustments: []Adjustment{{Component: "table", Options: map[string]string{"density": "huge"}, Why: "Used with gloves"}}},
		"no reason":     {DesignSystem: main, Adjustments: []Adjustment{{Component: "table", Options: map[string]string{"density": "compact"}, Why: " "}}},
		"twice":         {DesignSystem: main, Adjustments: []Adjustment{ok.Adjustments[0], ok.Adjustments[0]}},
		"unknown":       {DesignSystem: main, Adjustments: []Adjustment{{Component: "nope", Options: map[string]string{"a": "b"}, Why: "Used with gloves"}}},
	} {
		require.Error(t, CheckProduct(p, get), name)
	}
}

func TestMergeAdjustmentsKeepsApprovalOnlyWhenUnchanged(t *testing.T) {
	old := []Adjustment{{Component: "table", Options: map[string]string{"density": "compact"}, Why: "gloves", ApprovedBy: "dana", By: "sam"}}
	same := MergeAdjustments(old, []Adjustment{{Component: "table", Options: map[string]string{"density": "compact"}, Why: "gloves"}}, "pat", false, "now")
	require.Equal(t, "dana", same[0].ApprovedBy)
	changed := MergeAdjustments(old, []Adjustment{{Component: "table", Options: map[string]string{"density": "spacious"}, Why: "gloves"}}, "pat", false, "now")
	require.Equal(t, "", changed[0].ApprovedBy)
	require.Equal(t, "pat", changed[0].By)
	lead := MergeAdjustments(nil, []Adjustment{{Component: "table", Options: map[string]string{"density": "spacious"}, Why: "gloves"}}, "dana", true, "now")
	require.Equal(t, "dana", lead[0].ApprovedBy)
}

func TestCopyVersion(t *testing.T) {
	v := CopyVersion(dsFixture()["main"].Versions[0], "Main")
	require.Equal(t, 1, v.Version)
	require.Equal(t, "draft", v.State)
	require.NotContains(t, v.Components[1], "products")
	require.Contains(t, dsFixture()["main"].Versions[0].Components[1], "products", "the original is untouched")
}
