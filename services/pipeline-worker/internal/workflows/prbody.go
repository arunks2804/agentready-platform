package workflows

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

// prStageDeps are the stages a lean story's pull request description is written from: the story (4),
// the repository (5) and the story's own stages 7 to 11.
var prStageDeps = []int{4, 5, 7, 8, 9, 10, 11}

// PRDescription writes a story's pull request description in code, from what the run found: what and why, what
// changed, how it was tested, what the reviews found, the commit it's based on, what to check by hand, and the
// approvals. No model writes it, so it says only what the stages recorded (docs/plans/lean-flow.md, Ship).
func PRDescription(runTitle, runID, storyID string, stages map[int]json.RawMessage, baseSHA string) string {
	var plan struct {
		Stories []struct {
			ID         string   `json:"id"`
			Title      string   `json:"title"`
			UserStory  string   `json:"user_story"`
			Acceptance []string `json:"acceptance"`
			Refs       []string `json:"requirement_refs"`
			Endpoints  []string `json:"endpoints"`
			Tables     []string `json:"tables"`
		} `json:"stories"`
	}
	_ = json.Unmarshal(stages[4], &plan)
	var code struct {
		Files []struct {
			Path      string `json:"path"`
			Status    string `json:"status"`
			Additions int    `json:"additions"`
			Deletions int    `json:"deletions"`
		} `json:"files"`
		Generated []string `json:"generated"`
		Checks    []struct {
			Check string `json:"check"`
			OK    bool   `json:"ok"`
		} `json:"checks"`
		Reproduction *struct {
			TestPath string `json:"test_path"`
			Expected string `json:"expected_failure"`
		} `json:"reproduction"`
	}
	_ = json.Unmarshal(stages[8], &code)
	var tests struct {
		Totals struct {
			Passed  int `json:"passed"`
			Failed  int `json:"failed"`
			Skipped int `json:"skipped"`
		} `json:"totals"`
		Added []struct {
			File string `json:"file"`
		} `json:"added"`
	}
	_ = json.Unmarshal(stages[9], &tests)
	var qa struct {
		Results []struct {
			Criterion string `json:"criterion"`
			Status    string `json:"status"`
		} `json:"results"`
		Checks []struct {
			Criterion string `json:"criterion"`
			Status    string `json:"status"`
		} `json:"checks"`
	}
	_ = json.Unmarshal(stages[10], &qa)
	var sec struct {
		Scanners []struct {
			Name     string            `json:"name"`
			Status   string            `json:"status"`
			Findings []json.RawMessage `json:"findings"`
		} `json:"scanners"`
		Review struct {
			Verdict  string `json:"verdict"`
			Summary  string `json:"summary"`
			Comments []struct {
				File     string `json:"file"`
				Body     string `json:"body"`
				Severity string `json:"severity"`
			} `json:"comments"`
		} `json:"review"`
	}
	_ = json.Unmarshal(stages[11], &sec)
	var fix struct {
		Template []string `json:"template"`
		CI       *struct {
			Path string `json:"path"`
		} `json:"ci"`
	}
	_ = json.Unmarshal(stages[7], &fix)

	var b strings.Builder
	line := func(f string, a ...any) { fmt.Fprintf(&b, f+"\n", a...) }
	for _, s := range plan.Stories {
		if s.ID != storyID {
			continue
		}
		line("## What and why\n")
		if s.UserStory != "" {
			line("%s.", Plain(strings.TrimSuffix(s.UserStory, ".")))
		}
		if len(s.Refs) > 0 {
			line("\nUser stories: %s. From the Shipyard run \"%s\" (%s).", Plain(strings.Join(s.Refs, ", ")), Plain(runTitle), runID)
		}
		if len(s.Acceptance) > 0 {
			line("\n**Acceptance criteria**")
			for _, a := range s.Acceptance {
				line("- %s", Plain(a))
			}
		}
		if len(s.Endpoints)+len(s.Tables) > 0 {
			line("\n**Contract:** endpoints %s; tables %s.", orNone(s.Endpoints), orNone(s.Tables))
		}
	}
	if code.Reproduction != nil {
		line("\n**Bug:** reproduced first by `%s`, which failed before the fix (%s).", codeSpan(code.Reproduction.TestPath), Plain(code.Reproduction.Expected))
	}

	line("\n## What changed\n")
	if len(code.Files) == 0 {
		line("No files recorded.")
	}
	areas := map[string][]string{}
	add, del := 0, 0
	for _, f := range code.Files {
		area := "other"
		switch p := f.Path; {
		case strings.HasPrefix(p, "test") || strings.Contains(p, "_test.") || strings.Contains(p, ".test."):
			area = "tests"
		case strings.HasPrefix(p, "db/") || strings.HasSuffix(p, ".sql"):
			area = "database"
		case p == "openapi.yaml":
			area = "contract"
		case strings.Contains(p, "/"):
			area = strings.SplitN(p, "/", 2)[0]
		}
		areas[area] = append(areas[area], fmt.Sprintf("`%s` (%s, +%d −%d)", codeSpan(f.Path), Plain(f.Status), f.Additions, f.Deletions))
		add, del = add+f.Additions, del+f.Deletions
	}
	keys := make([]string, 0, len(areas))
	for k := range areas {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		line("- **%s:** %s", k, strings.Join(areas[k], ", "))
	}
	if len(code.Files) > 0 {
		line("\n%d files, +%d −%d.", len(code.Files), add, del)
	}
	if len(code.Generated) > 0 {
		line("Handlers generated from `openapi.yaml` (not written by a model): %s.", Plain(strings.Join(code.Generated, ", ")))
	}
	if len(fix.Template) > 0 {
		line("The repository's starting point was written by Shipyard's fixed template: %s.", Plain(strings.Join(fix.Template, ", ")))
	}

	line("\n## How it was tested\n")
	for _, c := range code.Checks {
		line("- %s: %s", Plain(c.Check), passFail(c.OK))
	}
	if t := tests.Totals; t.Passed+t.Failed+t.Skipped > 0 {
		line("- Unit and regression tests: %d passed, %d failed, %d skipped (%d test files added).", t.Passed, t.Failed, t.Skipped, len(tests.Added))
	}
	results := qa.Results
	if len(results) == 0 {
		results = qa.Checks
	}
	if len(results) > 0 {
		pass := 0
		for _, r := range results {
			if r.Status == "pass" || r.Status == "passed" {
				pass++
			}
		}
		line("- QA in the sandbox: %d of %d acceptance checks pass.", pass, len(results))
	}

	line("\n## What the reviews found\n")
	found := false
	for _, s := range sec.Scanners {
		if len(s.Findings) > 0 {
			line("- %s: %d findings.", Plain(s.Name), len(s.Findings))
			found = true
		}
	}
	for _, c := range sec.Review.Comments {
		if c.Severity == "blocker" || c.Severity == "suggestion" {
			line("- %s `%s`: %s", Plain(c.Severity), codeSpan(c.File), Plain(truncate(c.Body, 200)))
			found = true
		}
	}
	if sec.Review.Verdict != "" {
		line("- Code and security review: %s. %s", Plain(sec.Review.Verdict), Plain(truncate(sec.Review.Summary, 300)))
	} else if !found {
		line("No review recorded.")
	}

	line("\n## Check by hand\n")
	line("- Run it and try the acceptance criteria above.")
	if fix.CI != nil && fix.CI.Path != "" {
		line("- This is a new repository: add `%s` yourself (Shipyard doesn't commit CI files).", codeSpan(fix.CI.Path))
	}
	if baseSHA != "" {
		line("\nBased on `%s`. If main has moved, GitHub shows whether it still merges cleanly.", shortSHA(baseSHA))
	}
	line("\nApproved in Shipyard before code: the brief, the spec and the design. A person merges this pull request; Shipyard never merges.")
	return b.String()
}

// Plain makes text from people and models literal in GitHub's Markdown: no links, images, HTML, headings, tables or
// emphasis, no @mentions or #references that notify people, and no new lines (a bug report can't fake a
// "Security review: approved" heading). Shipyard's own words around it stay formatted.
func Plain(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	return mdEscaper.Replace(s)
}

var mdEscaper = strings.NewReplacer(
	"\\", "\\\\", "`", "\\`", "*", "\\*", "_", "\\_", "[", "\\[", "]", "\\]", "(", "\\(", ")", "\\)",
	"<", "&lt;", ">", "&gt;", "#", "\\#", "|", "\\|", "!", "\\!", "~", "\\~",
	"@", "@\u200b", // a zero-width space after @ stops the mention
)

// codeSpan is a file path or name for inside backticks: one line, no backticks.
func codeSpan(s string) string {
	return strings.NewReplacer("`", "'", "\n", " ", "\r", " ").Replace(s)
}

func orNone(xs []string) string {
	if len(xs) == 0 {
		return "none"
	}
	return Plain(strings.Join(xs, ", "))
}

func passFail(ok bool) string {
	if ok {
		return "passes"
	}
	return "fails"
}

func shortSHA(s string) string {
	if len(s) > 12 {
		return s[:12]
	}
	return s
}
