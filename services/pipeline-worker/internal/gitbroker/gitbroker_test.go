package gitbroker

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

const startSHA = "1111111111111111111111111111111111111111"

// fakeGitHub records each call; it never sees a real token.
type fakeGitHub struct {
	mu       sync.Mutex
	calls    []string
	bodies   map[string]map[string]any
	tokens   []string
	refTaken bool
	prFails  bool
	prOpen   bool // the taken branch already has an open pull request
	tarball  []byte
	// The story's branch: its newest commit, and the files a person changed since startSHA.
	branchHead string
	theirs     []string
}

func (f *fakeGitHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	key := r.Method + " " + r.URL.Path
	f.calls = append(f.calls, key)
	f.tokens = append(f.tokens, r.Header.Get("Authorization"))
	var body map[string]any
	_ = json.NewDecoder(r.Body).Decode(&body)
	f.bodies[key] = body
	reply := func(code int, v any) { w.WriteHeader(code); _ = json.NewEncoder(w).Encode(v) }
	switch {
	case key == "GET /repos/arun/app/pulls/7":
		reply(200, map[string]any{"state": "closed", "merged": true, "head": map[string]any{"ref": "shipyard/x"}})
	case key == "GET /repos/arun/app/pulls/8":
		reply(200, map[string]any{"state": "open", "merged": false, "mergeable_state": "dirty"})
	case key == "GET /repos/arun/app/pulls/9":
		reply(200, map[string]any{"state": "closed", "merged": false})
	case key == "GET /repos/arun/taken":
		reply(200, map[string]any{"id": 11, "name": "taken", "description": "Someone's own project", "default_branch": "main", "owner": map[string]any{"login": "arun"}})
	case key == "GET /repos/arun/ours":
		reply(200, map[string]any{"id": 22, "name": "ours", "description": ShipyardMark + "Fitness", "default_branch": "main", "owner": map[string]any{"login": "arun"}})
	case key == "GET /user":
		reply(200, map[string]any{"login": "arun"})
	case key == "POST /user/repos" || strings.HasPrefix(key, "POST /orgs/"):
		reply(201, map[string]any{"name": body["name"], "html_url": "https://github.com/arun/" + body["name"].(string), "default_branch": "main", "private": true, "owner": map[string]any{"login": "arun"}})
	case strings.HasSuffix(key, "/git/ref/heads/shipyard/story-42"):
		reply(200, map[string]any{"object": map[string]any{"sha": f.branchHead}})
	case strings.Contains(key, "/compare/"):
		files := []map[string]any{}
		for _, n := range f.theirs {
			files = append(files, map[string]any{"filename": n})
		}
		reply(200, map[string]any{"status": "ahead", "files": files})
	case r.Method == "PATCH" && strings.Contains(key, "/git/refs/heads/shipyard/"):
		reply(200, map[string]any{})
	case key == "PATCH /repos/arun/app/pulls/7":
		reply(200, map[string]any{"html_url": "https://github.com/arun/app/pull/7"})
	case strings.Contains(key, "/git/commits/") && r.Method == "GET":
		reply(200, map[string]any{"tree": map[string]any{"sha": "tree0"}})
	case strings.HasSuffix(key, "/git/ref/heads/main"):
		reply(200, map[string]any{"object": map[string]any{"sha": startSHA}})
	case strings.Contains(key, "/tarball/"):
		w.WriteHeader(200)
		_, _ = w.Write(f.tarball)
	case strings.HasSuffix(key, "/git/commits/"+startSHA):
		reply(200, map[string]any{"tree": map[string]any{"sha": "tree0"}})
	case strings.HasSuffix(key, "/git/blobs"):
		reply(201, map[string]any{"sha": "blob" + string(rune('a'+len(f.calls)))})
	case strings.HasSuffix(key, "/git/trees"):
		reply(201, map[string]any{"sha": "tree1"})
	case strings.HasSuffix(key, "/git/commits") && r.Method == "POST":
		reply(201, map[string]any{"sha": "2222222222222222222222222222222222222222"})
	case strings.HasSuffix(key, "/git/refs"):
		if f.refTaken {
			reply(422, map[string]any{"message": "Reference already exists"})
			return
		}
		reply(201, map[string]any{})
	case key == "GET /repos/arun/app/pulls":
		if f.prOpen && r.URL.Query().Get("head") == "arun:shipyard/story-42" && r.URL.Query().Get("state") == "open" {
			reply(200, []map[string]any{{"number": 9, "html_url": "https://github.com/arun/app/pull/9"}})
			return
		}
		reply(200, []map[string]any{})
	case strings.HasSuffix(key, "/pulls") && f.prFails:
		reply(502, map[string]any{"message": "Server Error"})
	case r.Method == "DELETE" && strings.Contains(key, "/git/refs/heads/shipyard/"):
		w.WriteHeader(204)
	case strings.HasSuffix(key, "/pulls"):
		reply(201, map[string]any{"number": 7, "html_url": "https://github.com/arun/app/pull/7"})
	default:
		reply(404, map[string]any{"message": "Not Found"})
	}
}

func setup(t *testing.T) (*fakeGitHub, *Broker) {
	t.Helper()
	f := &fakeGitHub{bodies: map[string]map[string]any{}}
	ts := httptest.NewServer(f)
	t.Cleanup(ts.Close)
	return f, &Broker{Token: "test-token", API: ts.URL, HTTP: ts.Client()}
}

type tf struct {
	name, body string
	mode       int64
}

func tgz(t *testing.T, files ...tf) []byte {
	t.Helper()
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	for _, f := range files {
		mode := f.mode
		if mode == 0 {
			mode = 0o644
		}
		_ = tw.WriteHeader(&tar.Header{Name: f.name, Mode: mode, Size: int64(len(f.body)), Typeflag: tar.TypeReg})
		_, _ = io.WriteString(tw, f.body)
	}
	_ = tw.Close()
	_ = gz.Close()
	return buf.Bytes()
}

func TestCreateRepoIsPrivateUnderTheTokensAccount(t *testing.T) {
	f, b := setup(t)
	r, err := b.CreateRepo(t.Context(), "", "fitness-freak", "An app for fitness freaks")
	if err != nil {
		t.Fatal(err)
	}
	body := f.bodies["POST /user/repos"]
	if body["private"] != true || body["auto_init"] != true || r.DefaultBranch != "main" || r.Owner != "arun" {
		t.Fatalf("body %v, repo %+v", body, r)
	}
}

// madeRepos is Shipyard's record of the repositories it created.
type madeRepos map[string]int64

func (m madeRepos) WillCreate(_ context.Context, n string) error {
	if _, ok := m[n]; !ok {
		m[n] = 0
	}
	return nil
}
func (m madeRepos) Forget(_ context.Context, n string) error {
	if m[n] == 0 {
		delete(m, n)
	}
	return nil
}
func (m madeRepos) Created(_ context.Context, n string, id int64) error { m[n] = id; return nil }
func (m madeRepos) IsOurs(_ context.Context, n string, id int64) (bool, error) {
	got, ok := m[n]
	if ok && (got == 0 || got == id) {
		m[n] = id
		return true, nil
	}
	return false, nil
}

func TestANewProductNeverTakesOverSomeoneElsesRepository(t *testing.T) {
	_, b := setup(t)
	made := madeRepos{}
	if _, err := b.FindOrCreate(t.Context(), "", "taken", "Fitness", true, made); !errors.Is(err, ErrRepoTaken) {
		t.Fatalf("a same-named repository Shipyard didn't make stops for a person, got %v", err)
	}
	if _, err := b.FindOrCreate(t.Context(), "", "ours", "Fitness", true, made); !errors.Is(err, ErrRepoTaken) {
		t.Fatalf("a description saying Shipyard made it is not proof (anyone with access can write it): %v", err)
	}
	made["arun/ours"] = 99
	if _, err := b.FindOrCreate(t.Context(), "", "ours", "Fitness", true, made); !errors.Is(err, ErrRepoTaken) {
		t.Fatalf("a different repository under the name Shipyard used is refused: %v", err)
	}
	made["arun/ours"] = 22
	if r, err := b.FindOrCreate(t.Context(), "", "ours", "Fitness", true, made); err != nil || r.Name != "ours" {
		t.Fatalf("Shipyard's own repository (an earlier story of the product) is used: %+v %v", r, err)
	}
	if r, err := b.FindOrCreate(t.Context(), "", "taken", "", false, made); err != nil || r.Name != "taken" {
		t.Fatalf("a repository connected to the product is used as it is: %+v %v", r, err)
	}
	f, b := setup(t)
	if _, err := b.FindOrCreate(t.Context(), "", "fresh", "Fitness", true, made); err != nil {
		t.Fatal(err)
	}
	if _, ok := made["arun/fresh"]; !ok {
		t.Fatal("a new repository is recorded as Shipyard's")
	}
	if d, _ := f.bodies["POST /user/repos"]["description"].(string); !strings.HasPrefix(d, ShipyardMark) {
		t.Fatalf("a new repository is marked as Shipyard's: %q", d)
	}
}

func TestCreateRepoInAnOrganisation(t *testing.T) {
	f, b := setup(t)
	if _, err := b.CreateRepo(t.Context(), "nova", "receipts", ""); err != nil {
		t.Fatal(err)
	}
	if f.calls[1] != "POST /orgs/nova/repos" {
		t.Fatalf("calls %v", f.calls)
	}
}

func TestOpenPullRequestBranchesFromTheLoadedCommit(t *testing.T) {
	f, b := setup(t)
	changes := []Change{{Path: "src/app.js", Content: []byte("x")}, {Path: "old.js", Deleted: true}, {Path: "run.sh", Content: []byte("#!/bin/sh"), Executable: true}}
	pr, err := b.OpenPullRequest(t.Context(), "arun", "app", "main", startSHA, "shipyard/story-42", "Add receipts", "Story S-42", changes)
	if err != nil {
		t.Fatal(err)
	}
	if pr.Number != 7 || pr.Branch != "shipyard/story-42" || pr.Files != 3 {
		t.Fatalf("pr %+v", pr)
	}
	commit := f.bodies["POST /repos/arun/app/git/commits"]
	if parents := commit["parents"].([]any); parents[0] != startSHA {
		t.Fatalf("parent = %v, want the loaded commit", parents)
	}
	tree := f.bodies["POST /repos/arun/app/git/trees"]
	if tree["base_tree"] != "tree0" {
		t.Fatalf("base_tree = %v", tree["base_tree"])
	}
	entries, _ := json.Marshal(tree["tree"])
	if !strings.Contains(string(entries), `"path":"old.js","sha":null`) || !strings.Contains(string(entries), `"mode":"100755","path":"run.sh"`) {
		t.Fatalf("tree entries %s", entries)
	}
	if f.bodies["POST /repos/arun/app/git/refs"]["ref"] != "refs/heads/shipyard/story-42" {
		t.Fatal("wrong branch")
	}
	for _, c := range f.calls {
		if strings.Contains(c, "/merge") || strings.Contains(c, "PATCH") {
			t.Fatalf("the broker must never merge or move a branch: %s", c)
		}
	}
}

func TestAnExistingBranchIsNeverMoved(t *testing.T) {
	f, b := setup(t)
	f.refTaken = true
	_, err := b.OpenPullRequest(t.Context(), "arun", "app", "main", startSHA, "shipyard/story-42", "t", "", []Change{{Path: "a", Content: []byte("x")}})
	if err == nil || !strings.Contains(err.Error(), "already exists") {
		t.Fatalf("err = %v", err)
	}
}

func TestARetryGetsTheSameOpenPullRequestBack(t *testing.T) {
	f, b := setup(t)
	f.refTaken, f.prOpen = true, true
	pr, err := b.OpenPullRequest(t.Context(), "arun", "app", "main", startSHA, "shipyard/story-42", "t", "", []Change{{Path: "a", Content: []byte("x")}})
	if err != nil || pr.Number != 9 || pr.Branch != "shipyard/story-42" || pr.Files != 1 {
		t.Fatalf("pr = %+v, err = %v", pr, err)
	}
	for _, c := range f.calls {
		if strings.HasPrefix(c, "DELETE") || c == "POST /repos/arun/app/pulls" {
			t.Fatalf("unexpected call %q", c)
		}
	}
}

func TestAFailedPullRequestRemovesItsNewBranchSoARetryWorks(t *testing.T) {
	f, b := setup(t)
	f.prFails = true
	changes := []Change{{Path: "a", Content: []byte("x")}}
	if _, err := b.OpenPullRequest(t.Context(), "arun", "app", "main", startSHA, "shipyard/story-42", "t", "", changes); err == nil {
		t.Fatal("want the pull request error")
	}
	if last := f.calls[len(f.calls)-1]; last != "DELETE /repos/arun/app/git/refs/heads/shipyard/story-42" {
		t.Fatalf("last call %q, want the new branch removed", last)
	}
	f.prFails = false
	if _, err := b.OpenPullRequest(t.Context(), "arun", "app", "main", startSHA, "shipyard/story-42", "t", "", changes); err != nil {
		t.Fatalf("retry: %v", err)
	}
}

func TestOnlyShipyardBranches(t *testing.T) {
	_, b := setup(t)
	for _, br := range []string{"main", "feature/x", "shipyard/", "shipyard/../main", "shipyard/UPPER", "refs/heads/shipyard/x"} {
		if _, err := b.OpenPullRequest(t.Context(), "arun", "app", "main", startSHA, br, "t", "", []Change{{Path: "a", Content: []byte("x")}}); err == nil {
			t.Errorf("branch %q was allowed", br)
		}
	}
}

func TestCIWorkflowsAndCodeOwnersAreRefused(t *testing.T) {
	f, b := setup(t)
	for _, p := range []string{".github/workflows/ci.yml", ".GitHub/workflows/x.yml", "CODEOWNERS", "docs/CODEOWNERS", ".gitmodules"} {
		_, err := b.OpenPullRequest(t.Context(), "arun", "app", "main", startSHA, "shipyard/s1", "t", "", []Change{{Path: "ok.js", Content: []byte("x")}, {Path: p, Content: []byte("x")}})
		if err == nil || !strings.Contains(err.Error(), "may not change") {
			t.Errorf("%s: err = %v", p, err)
		}
	}
	if len(f.calls) != 0 {
		t.Fatalf("GitHub was called for a refused change: %v", f.calls)
	}
}

func TestTooBigChangesAreRefused(t *testing.T) {
	big := make([]Change, MaxFiles+1)
	for i := range big {
		big[i] = Change{Path: "f" + string(rune('a'+i%26)), Content: []byte("x")}
	}
	if Check(big) == nil {
		t.Error("too many files allowed")
	}
	if Check([]Change{{Path: "a", Content: make([]byte, MaxFileBytes+1)}}) == nil {
		t.Error("too large a file allowed")
	}
	if Check([]Change{{Path: "../x", Content: []byte("x")}}) == nil {
		t.Error("a path leaving the repository was allowed")
	}
}

func TestNoKeyMeansNoCalls(t *testing.T) {
	f, b := setup(t)
	b.Token = ""
	if _, err := b.CreateRepo(t.Context(), "", "x", ""); err != ErrNoKey {
		t.Fatalf("err = %v", err)
	}
	if len(f.calls) != 0 {
		t.Fatal("GitHub was called without a key")
	}
}

func TestDiffFindsAddedChangedAndDeleted(t *testing.T) {
	base := tgz(t, tf{name: "repo-sha/README.md", body: "hi"}, tf{name: "repo-sha/src/a.js", body: "1"}, tf{name: "repo-sha/gone.js", body: "x"},
		tf{name: "repo-sha/node_modules/x/i.js", body: "pkg"}, tf{name: "repo-sha/run.sh", body: "echo"})
	after := tgz(t, tf{name: "README.md", body: "hi"}, tf{name: "src/a.js", body: "2"}, tf{name: "src/b.js", body: "new"},
		tf{name: "run.sh", body: "echo", mode: 0o755})
	changes, err := Diff(base, after)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, c := range changes {
		s := c.Path
		if c.Deleted {
			s += " (deleted)"
		}
		if c.Executable {
			s += " (exec)"
		}
		got = append(got, s)
	}
	// node_modules in the base is not a deletion: the sandbox leaves installed packages out.
	if strings.Join(got, ", ") != "gone.js (deleted), run.sh (exec), src/a.js, src/b.js" {
		t.Fatalf("changes: %v", got)
	}
}

func TestTheTokenIsSentOnlyToTheAPI(t *testing.T) {
	f, b := setup(t)
	_, _ = b.CreateRepo(t.Context(), "", "x", "")
	for _, tok := range f.tokens {
		if tok != "Bearer test-token" {
			t.Fatalf("token header = %q", tok)
		}
	}
}

func TestWhereAPullRequestStands(t *testing.T) {
	_, b := setup(t)
	for n, want := range map[int]PRState{7: {State: "merged", Branch: "shipyard/x"}, 8: {State: "open", Conflicts: true}, 9: {State: "closed"}} {
		got, err := b.PullRequestState(t.Context(), "arun", "app", n)
		if err != nil || got != want {
			t.Fatalf("#%d: %+v %v, want %+v", n, got, err, want)
		}
	}
	if _, err := b.PullRequestState(t.Context(), "arun", "../x", 7); err == nil {
		t.Fatal("bad names are refused before any request")
	}
}

const pushedSHA = "3333333333333333333333333333333333333333"

func TestAStorysPullRequestIsUpdatedOnItsOwnBranch(t *testing.T) {
	f, b := setup(t)
	f.branchHead = startSHA
	pr, err := b.UpdatePullRequest(t.Context(), "arun", "app", "shipyard/story-42", startSHA, 7, "S-42", "new body", []Change{{Path: "src/a.js", Content: []byte("x")}})
	if err != nil || pr.Number != 7 || pr.Head != "2222222222222222222222222222222222222222" {
		t.Fatalf("pr = %+v, err = %v", pr, err)
	}
	if ref := f.bodies["PATCH /repos/arun/app/git/refs/heads/shipyard/story-42"]; ref["force"] != false {
		t.Fatalf("the branch only moves forward: %v", ref)
	}
	if f.bodies["PATCH /repos/arun/app/pulls/7"]["body"] != "new body" {
		t.Fatal("the description is updated")
	}
	for _, c := range f.calls {
		if c == "POST /repos/arun/app/pulls" || c == "POST /repos/arun/app/git/refs" {
			t.Fatalf("no new branch or pull request: %s", c)
		}
	}
}

func TestAPersonsPushIsKeptUnderShipyardsCommit(t *testing.T) {
	f, b := setup(t)
	f.branchHead, f.theirs = pushedSHA, []string{"README.md"}
	if _, err := b.UpdatePullRequest(t.Context(), "arun", "app", "shipyard/story-42", startSHA, 7, "S-42", "", []Change{{Path: "src/a.js", Content: []byte("x")}}); err != nil {
		t.Fatal(err)
	}
	if parents := f.bodies["POST /repos/arun/app/git/commits"]["parents"].([]any); parents[0] != pushedSHA {
		t.Fatalf("parent = %v, want the person's commit", parents)
	}
}

func TestShipyardNeverOverwritesAPersonsChangeToTheSameFile(t *testing.T) {
	f, b := setup(t)
	f.branchHead, f.theirs = pushedSHA, []string{"src/a.js"}
	_, err := b.UpdatePullRequest(t.Context(), "arun", "app", "shipyard/story-42", startSHA, 7, "S-42", "", []Change{{Path: "src/a.js", Content: []byte("x")}})
	if !errors.Is(err, ErrSameFiles) || !strings.Contains(err.Error(), "src/a.js") {
		t.Fatalf("err = %v", err)
	}
	for _, c := range f.calls {
		if strings.HasPrefix(c, "PATCH") || strings.HasSuffix(c, "/git/commits") {
			t.Fatalf("nothing is committed: %s", c)
		}
	}
	if _, err := b.UpdatePullRequest(t.Context(), "arun", "app", "main", startSHA, 7, "t", "", []Change{{Path: "a", Content: []byte("x")}}); err == nil {
		t.Fatal("only shipyard/ branches are updated")
	}
}
