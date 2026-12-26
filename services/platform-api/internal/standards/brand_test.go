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
