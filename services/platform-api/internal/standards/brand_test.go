package standards

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestDraftPatchBrandColours(t *testing.T) {
	ok := DraftPatch{Brand: map[string]any{"primary": "#18633c", "colours": map[string]any{"success": "#0e7490", "background": "#fafafa"}}}
	require.NoError(t, ok.Check())

	unknown := DraftPatch{Brand: map[string]any{"primary": "#18633c", "colours": map[string]any{"sparkle": "#ffffff"}}}
	require.ErrorContains(t, unknown.Check(), "unknown colour sparkle")

	notHex := DraftPatch{Brand: map[string]any{"primary": "#18633c", "colours": map[string]any{"border": "grey"}}}
	require.ErrorContains(t, notHex.Check(), "border colour must be a hex")

	dark := DraftPatch{Brand: map[string]any{"primary": "#18633c", "dark": map[string]any{"primary": "#4ade80", "background": "#101010"}, "chart": []any{"#18633c", "", "#b8508f"}}}
	require.NoError(t, dark.Check())

	badChart := DraftPatch{Brand: map[string]any{"primary": "#18633c", "chart": []any{"red"}}}
	require.ErrorContains(t, badChart.Check(), "chart colour 1")
}

func TestDesignSystemBriefScope(t *testing.T) {
	b, err := (&ProductBrief{Who: " Carers "}).Clean()
	require.NoError(t, err)
	require.Equal(t, "Carers", b.Who)
	require.Equal(t, "system", b.Scope, "just this design system by default")
	require.False(t, b.UseCompany)

	b, err = (&ProductBrief{Scope: "company"}).Clean()
	require.NoError(t, err)
	require.True(t, b.UseCompany, "the whole company: agents get its goals")

	b, err = (&ProductBrief{UseCompany: true}).Clean()
	require.NoError(t, err)
	require.Equal(t, "company", b.Scope, "older briefs keep working")

	b, err = (&ProductBrief{Scope: "group"}).Clean()
	require.NoError(t, err)
	require.False(t, b.UseCompany)

	_, err = (&ProductBrief{Scope: "everyone"}).Clean()
	require.Error(t, err)

	b, err = (&ProductBrief{}).Clean()
	require.NoError(t, err)
	require.Nil(t, b, "an empty brief is no brief: it's optional")
}

func TestBrandSettings(t *testing.T) {
	base := func(extra map[string]any) DraftPatch {
		b := map[string]any{"primary": "#8a4f7d"}
		for k, v := range extra {
			b[k] = v
		}
		return DraftPatch{Brand: b}
	}
	png := "data:image/png;base64,iVBORw0KGgo="
	woff := "data:font/woff2;base64,d09GMgABAAA="
	ok := base(map[string]any{
		"shadow": "raised", "motion": "none", "text_size": "large", "contrast": "AAA", "tap": "large", "border": "regular",
		"logo_data": png, "logo_dark": png, "app_icon": png,
		"fonts":   map[string]any{"licensed": true, "heading": map[string]any{"name": "Nova.woff2", "data": woff}},
		"icons":   map[string]any{"style": "filled", "weight": "thin"},
		"focus":   map[string]any{"colour": "high", "width": "thick"},
		"imagery": map[string]any{"kind": "photos", "note": "Real people, warm light"},
	})
	require.NoError(t, ok.Check())

	require.ErrorContains(t, base(map[string]any{"motion": "wild"}).Check(), "brand motion must be one of")
	require.ErrorContains(t, base(map[string]any{"logo_data": "data:text/html;base64,PHNjcmlwdD4="}).Check(), "logo files must be")
	require.ErrorContains(t, base(map[string]any{"fonts": map[string]any{"heading": map[string]any{"name": "x", "data": woff}}}).Check(), "rights to embed")
	require.ErrorContains(t, base(map[string]any{"fonts": map[string]any{"licensed": true, "body": map[string]any{"data": png}}}).Check(), "woff2 or woff")
	require.ErrorContains(t, base(map[string]any{"icons": map[string]any{"colour": "red"}}).Check(), "unknown brand setting")
	require.ErrorContains(t, base(map[string]any{"focus": map[string]any{"width": "huge"}}).Check(), "focus.width")
}

func TestAgentBrandReasonsReachTheDraft(t *testing.T) {
	why := map[string]any{}
	for _, k := range BrandReasons {
		why[k] = "Fits the brief."
	}
	brand := map[string]any{"primary": "#8a4f7d", "logo_text": "B", "contrast": "AAA", "motion": "subtle",
		"icons": map[string]any{"style": "filled", "weight": "regular"}, "focus": map[string]any{"colour": "high", "width": "thick"}, "why": why}
	v, _ := FromProposal(Proposal{Brand: brand}, "m", "agent", nil)
	require.Equal(t, "AAA", v.Brand["contrast"])
	require.Equal(t, why, v.Brand["why"])
	require.NoError(t, DraftPatch{Brand: v.Brand}.Check())

	require.ErrorContains(t, DraftPatch{Brand: map[string]any{"primary": "#8a4f7d", "why": map[string]any{"logo": "x"}}}.Check(), "unknown setting logo")

	bad := map[string]any{"primary": "#8a4f7d", "logo_text": "B", "motion": "wild", "why": why}
	v, _ = FromProposal(Proposal{Brand: bad}, "m", "agent", nil)
	require.NotContains(t, v.Brand, "motion")
	require.Equal(t, "#8a4f7d", v.Brand["primary"])
}
