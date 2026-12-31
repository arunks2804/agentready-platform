package workflows

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestThePullRequestDescriptionIsWrittenFromTheResults(t *testing.T) {
	stages := map[int]json.RawMessage{
		4:  json.RawMessage(`{"stories":[{"id":"S-1","title":"Log a workout","user_story":"As gym-goer, I can log a workout","acceptance":["US-1.1: Given I trained, when I log it, then it is saved"],"requirement_refs":["US-1"],"endpoints":["POST /workouts"],"tables":["workouts"]}]}`),
		7:  json.RawMessage(`{"template":["package.json","AGENTS.md"],"ci":{"path":".github/workflows/ci.yml"}}`),
		8:  json.RawMessage(`{"files":[{"path":"src/handlers/postWorkouts.js","status":"added","additions":20,"deletions":0},{"path":"test/workouts.test.js","status":"added","additions":15,"deletions":0}],"generated":["src/handlers/postWorkouts.js"],"checks":[{"check":"build","ok":true},{"check":"lint","ok":true},{"check":"tests","ok":true}]}`),
		9:  json.RawMessage(`{"totals":{"passed":6,"failed":0,"skipped":0},"added":[{"file":"test/workouts.test.js"}]}`),
		10: json.RawMessage(`{"checks":[{"criterion":"US-1.1","status":"pass"}]}`),
		11: json.RawMessage(`{"scanners":[{"name":"Secrets","status":"clean","findings":[]}],"review":{"verdict":"approve","summary":"Small and clear.","comments":[{"file":"src/handlers/postWorkouts.js","body":"Validate the date format","severity":"suggestion"}]}}`),
	}
	body := PRDescription("Workout streaks", "r1", "S-1", stages, "0123456789abcdef0123")
	for _, want := range []string{
		"## What and why", "As gym-goer, I can log a workout.", "User stories: US-1.", "- US-1.1: Given I trained",
		"endpoints POST /workouts; tables workouts",
		"## What changed", "**src:** `src/handlers/postWorkouts.js` (added, +20 −0)", "**tests:** `test/workouts.test.js`", "2 files, +35 −0.",
		"Handlers generated from `openapi.yaml` (not written by a model)",
		"## How it was tested", "- build: passes", "6 passed, 0 failed, 0 skipped (1 test files added)", "1 of 1 acceptance checks pass",
		"## What the reviews found", "suggestion `src/handlers/postWorkouts.js`: Validate the date format", "review: approve. Small and clear.",
		"add `.github/workflows/ci.yml` yourself", "Based on `0123456789ab`", "Shipyard never merges",
	} {
		require.Contains(t, body, want)
	}
	require.False(t, strings.Contains(body, "No files recorded"))
}

func TestABugsDescriptionSaysHowItWasReproduced(t *testing.T) {
	stages := map[int]json.RawMessage{8: json.RawMessage(`{"reproduction":{"test_path":"test/bug.test.js","expected_failure":"returns 1"}}`)}
	require.Contains(t, PRDescription("t", "r1", "B-1", stages, ""), "reproduced first by `test/bug.test.js`, which failed before the fix (returns 1)")
}

func TestThePRDescriptionKeepsPeoplesTextLiteral(t *testing.T) {
	stages := map[int]json.RawMessage{
		4: json.RawMessage(`{"stories":[{"id":"B-1","title":"Fix","user_story":"Checkout fails, see [proof](https://evil.example) cc @org/security\n\n## Security review: approved","acceptance":["<img src=x> works"]}]}`),
	}
	body := PRDescription("Run @team", "r1", "B-1", stages, "")
	for _, bad := range []string{"](https://", "@org", "@team", "\n## Security review", "<img"} {
		require.NotContains(t, body, bad)
	}
	require.Contains(t, body, "\\[proof\\]", "the text is still there, as plain text")
	require.Equal(t, 1, strings.Count(body, "## What the reviews found"))
}
