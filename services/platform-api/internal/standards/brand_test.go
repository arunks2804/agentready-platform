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
