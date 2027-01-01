// Package gitbroker is the only code in Shipyard that uses the GitHub token. It creates a product's repository, fetches
// a repository's code for a sandbox, and turns a sandbox's change into a pull request on a new shipyard/ branch.
// It never pushes to an existing branch, never force-pushes and never merges: people review and merge.
//
// The sandbox never sees the token: pipeline-worker fetches the code and loads it into the sandbox, then collects the
// changed files and commits them itself, after checking them against the rules in Check.
package gitbroker

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

const (
	MaxTarball = 300 << 20
	// What a single change may hold; anything bigger is for a person to look at, not an agent.
	MaxFiles     = 300
	MaxFileBytes = 1 << 20
	MaxBytes     = 10 << 20
	BranchPrefix = "shipyard/"
)

var (
	nameRe   = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,100}$`)
	branchRe = regexp.MustCompile(`^shipyard/[a-z0-9][a-z0-9._/-]{0,80}$`)
	shaRe    = regexp.MustCompile(`^[0-9a-f]{40}$`)
	ErrNoKey = errors.New("no GitHub key: add one in Settings → Connections")
	// ErrNotFound: GitHub has no such repository (or the token can't see it).
	ErrNotFound = errors.New("not found on GitHub")
)

type Broker struct {
	Token string
	API   string // https://api.github.com; tests point it at a fake
	HTTP  *http.Client
}

func New(token string) *Broker {
	return &Broker{Token: strings.TrimSpace(token), API: "https://api.github.com", HTTP: &http.Client{Timeout: 2 * time.Minute}}
}

type Repo struct {
	ID            int64  `json:"id"` // GitHub's own id: it stays the same when the repository is renamed or edited
	Owner         string `json:"owner"`
	Name          string `json:"name"`
	URL           string `json:"url"`
	DefaultBranch string `json:"default_branch"`
	Private       bool   `json:"private"`
	Description   string `json:"description,omitempty"`
}

// Made remembers the repositories Shipyard created, by GitHub's id, in Shipyard's own database. A repository's
// description can be edited by anyone with access to it, so it's only a label; this is the check.
type Made interface {
	// WillCreate notes that Shipyard is about to create owner/name, so a retry after the create can't be mistaken
	// for someone else's repository; Forget undoes it when the create fails.
	WillCreate(ctx context.Context, fullName string) error
	Forget(ctx context.Context, fullName string) error
	// Created records the new repository's id.
	Created(ctx context.Context, fullName string, id int64) error
	// IsOurs: Shipyard created owner/name with this id (or was creating it).
	IsOurs(ctx context.Context, fullName string, id int64) (bool, error)
}

// ShipyardMark starts the description of every repository Shipyard creates, so a later run can tell its own
// repository from someone else's with the same name.
const ShipyardMark = "Made by Shipyard. "

// ErrRepoTaken: a new product's repository name is already used by a repository Shipyard didn't make.
var ErrRepoTaken = errors.New("repository name taken")

type PullRequest struct {
	Number int    `json:"number"`
	URL    string `json:"url"`
	Branch string `json:"branch"`
	Files  int    `json:"files"`
	Head   string `json:"head,omitempty"` // the branch's commit after Shipyard's change
}

// ErrSameFiles: a person pushed to the story's branch, changing files Shipyard changed too. Shipyard never
// overwrites their work.
var ErrSameFiles = errors.New("a person changed the same files")

// apiError is GitHub's answer to a request it refused; its message never holds the token.
type apiError struct {
	Status  int
	Message string
}

func (e *apiError) Error() string { return fmt.Sprintf("GitHub answered %d: %s", e.Status, e.Message) }

func (b *Broker) do(ctx context.Context, method, path string, in, out any) error {
	if b.Token == "" {
		return ErrNoKey
	}
	var body io.Reader
	if in != nil {
		j, err := json.Marshal(in)
		if err != nil {
			return err
		}
		body = bytes.NewReader(j)
	}
	req, err := http.NewRequestWithContext(ctx, method, b.API+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+b.Token)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	req.Header.Set("User-Agent", "Shipyard")
	if in != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := b.HTTP.Do(req)
	if err != nil {
		return errors.New("couldn't reach GitHub")
	}
	defer func() { _ = res.Body.Close() }()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if res.StatusCode >= 300 {
		var e struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(raw, &e)
		return &apiError{Status: res.StatusCode, Message: e.Message}
	}
	if out != nil {
		return json.Unmarshal(raw, out)
	}
	return nil
}

func checkName(owner, repo string) error {
	if !nameRe.MatchString(owner) || !nameRe.MatchString(repo) || strings.HasPrefix(repo, ".") {
		return errors.New("owner and repository names are letters, digits, dots, dashes and underscores")
	}
	return nil
}

// CreateRepo makes a private repository with a first commit (so it has a default branch). With owner empty, or the
// token's own account, it goes under that account; otherwise under that organisation.
func (b *Broker) CreateRepo(ctx context.Context, owner, name, description string) (Repo, error) {
	var me struct {
		Login string `json:"login"`
	}
	if err := b.do(ctx, http.MethodGet, "/user", nil, &me); err != nil {
		return Repo{}, err
	}
	if owner == "" {
		owner = me.Login
	}
	if err := checkName(owner, name); err != nil {
		return Repo{}, err
	}
	path := "/orgs/" + url.PathEscape(owner) + "/repos"
	if strings.EqualFold(owner, me.Login) {
		path = "/user/repos"
	}
	in := map[string]any{"name": name, "description": truncate(ShipyardMark+description, 300), "private": true, "auto_init": true}
	var out struct {
		ID            int64  `json:"id"`
		Name          string `json:"name"`
		HTMLURL       string `json:"html_url"`
		DefaultBranch string `json:"default_branch"`
		Private       bool   `json:"private"`
		Description   string `json:"description"`
		Owner         struct {
			Login string `json:"login"`
		} `json:"owner"`
	}
	if err := b.do(ctx, http.MethodPost, path, in, &out); err != nil {
		return Repo{}, err
	}
	return Repo{ID: out.ID, Owner: out.Owner.Login, Name: out.Name, URL: out.HTMLURL, DefaultBranch: out.DefaultBranch, Private: out.Private, Description: out.Description}, nil
}

// FindOrCreate gets the story's repository. An existing one is used as it is, unless the run planned a new one
// (create) and the existing one isn't Shipyard's: then it's someone else's project with the same name, and a person
// decides (connect it to the product, or rename). Without create, a missing repository is ErrNotFound.
func (b *Broker) FindOrCreate(ctx context.Context, owner, name, description string, create bool, made Made) (Repo, error) {
	if create && owner == "" {
		var me struct {
			Login string `json:"login"`
		}
		if err := b.do(ctx, http.MethodGet, "/user", nil, &me); err != nil {
			return Repo{}, err
		}
		owner = me.Login
	}
	full := strings.ToLower(owner + "/" + name)
	r, err := b.FindRepo(ctx, owner, name)
	switch {
	case err == nil && create:
		ours, err := made.IsOurs(ctx, full, r.ID)
		if err != nil {
			return Repo{}, err
		}
		if !ours {
			return Repo{}, fmt.Errorf("%w: %s/%s already exists and Shipyard didn't make it. Connect it to the product if it's the product's code, or rename the product, then retry", ErrRepoTaken, r.Owner, r.Name)
		}
		return r, nil
	case err == nil:
		return r, nil
	case !errors.Is(err, ErrNotFound) || !create:
		return Repo{}, err
	}
	if err := made.WillCreate(ctx, full); err != nil {
		return Repo{}, err
	}
	r, err = b.CreateRepo(ctx, owner, name, description)
	if err != nil {
		_ = made.Forget(context.WithoutCancel(ctx), full)
		return Repo{}, err
	}
	return r, made.Created(ctx, full, r.ID)
}

// FindRepo looks a repository up; owner empty means the token's own account.
func (b *Broker) FindRepo(ctx context.Context, owner, name string) (Repo, error) {
	if owner == "" {
		var me struct {
			Login string `json:"login"`
		}
		if err := b.do(ctx, http.MethodGet, "/user", nil, &me); err != nil {
			return Repo{}, err
		}
		owner = me.Login
	}
	if err := checkName(owner, name); err != nil {
		return Repo{}, err
	}
	var out struct {
		ID            int64  `json:"id"`
		Name          string `json:"name"`
		HTMLURL       string `json:"html_url"`
		DefaultBranch string `json:"default_branch"`
		Private       bool   `json:"private"`
		Description   string `json:"description"`
		Owner         struct {
			Login string `json:"login"`
		} `json:"owner"`
	}
	if err := b.do(ctx, http.MethodGet, "/repos/"+url.PathEscape(owner)+"/"+url.PathEscape(name), nil, &out); err != nil {
		var ae *apiError
		if errors.As(err, &ae) && ae.Status == http.StatusNotFound {
			return Repo{}, ErrNotFound
		}
		return Repo{}, err
	}
	return Repo{ID: out.ID, Owner: out.Owner.Login, Name: out.Name, URL: out.HTMLURL, DefaultBranch: out.DefaultBranch, Private: out.Private, Description: out.Description}, nil
}

// Tarball fetches the code at ref as GitHub's gzipped tar (one top folder).
func (b *Broker) Tarball(ctx context.Context, owner, repo, ref string) ([]byte, error) {
	if b.Token == "" {
		return nil, ErrNoKey
	}
	if err := checkName(owner, repo); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		b.API+"/repos/"+url.PathEscape(owner)+"/"+url.PathEscape(repo)+"/tarball/"+url.PathEscape(ref), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+b.Token)
	req.Header.Set("User-Agent", "Shipyard")
	// GitHub redirects to a short-lived download link on another host; Go drops the token on that redirect.
	res, err := b.HTTP.Do(req)
	if err != nil {
		return nil, errors.New("couldn't reach GitHub")
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return nil, &apiError{Status: res.StatusCode, Message: "couldn't download the code"}
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, MaxTarball+1))
	if err != nil {
		return nil, errors.New("couldn't download the code")
	}
	if len(data) > MaxTarball {
		return nil, errors.New("the repository is too large")
	}
	return data, nil
}

// HeadSHA is the commit a branch points at now.
func (b *Broker) HeadSHA(ctx context.Context, owner, repo, branch string) (string, error) {
	if err := checkName(owner, repo); err != nil {
		return "", err
	}
	var ref struct {
		Object struct {
			SHA string `json:"sha"`
		} `json:"object"`
	}
	if err := b.do(ctx, http.MethodGet, "/repos/"+url.PathEscape(owner)+"/"+url.PathEscape(repo)+"/git/ref/heads/"+escapeRef(branch), nil, &ref); err != nil {
		return "", err
	}
	if !shaRe.MatchString(ref.Object.SHA) {
		return "", errors.New("GitHub gave no commit for " + branch)
	}
	return ref.Object.SHA, nil
}

// PRState is where a pull request stands on GitHub: open, merged or closed (without merging), and whether it has
// conflicts with its base.
type PRState struct {
	State     string `json:"state"`
	Conflicts bool   `json:"conflicts,omitempty"`
	Branch    string `json:"branch,omitempty"` // the pull request's own branch
	Head      string `json:"head,omitempty"`   // the branch's newest commit: a new one means someone pushed
}

// PullRequestState asks GitHub where a pull request stands. Shipyard polls it while a person merges (local clusters
// can't receive GitHub's webhooks).
func (b *Broker) PullRequestState(ctx context.Context, owner, repo string, number int) (PRState, error) {
	if err := checkName(owner, repo); err != nil {
		return PRState{}, err
	}
	if number < 1 {
		return PRState{}, errors.New("no pull request number")
	}
	var pr struct {
		State          string `json:"state"`
		Merged         bool   `json:"merged"`
		MergeableState string `json:"mergeable_state"`
		Head           struct {
			Ref string `json:"ref"`
			SHA string `json:"sha"`
		} `json:"head"`
	}
	if err := b.do(ctx, http.MethodGet, fmt.Sprintf("/repos/%s/%s/pulls/%d", url.PathEscape(owner), url.PathEscape(repo), number), nil, &pr); err != nil {
		return PRState{}, err
	}
	head := pr.Head.SHA
	if !shaRe.MatchString(head) {
		head = ""
	}
	switch {
	case pr.Merged:
		return PRState{State: "merged", Branch: pr.Head.Ref, Head: head}, nil
	case pr.State == "closed":
		return PRState{State: "closed", Branch: pr.Head.Ref, Head: head}, nil
	}
	return PRState{State: "open", Conflicts: pr.MergeableState == "dirty", Branch: pr.Head.Ref, Head: head}, nil
}

// OpenPullRequest commits the changes on a new branch and opens a pull request into base. The branch starts from
// from, the commit the sandbox started from, so a change made on base meanwhile shows as a conflict on GitHub instead
// of being overwritten. The branch must be new and start with shipyard/; the changes must pass Check.
func (b *Broker) OpenPullRequest(ctx context.Context, owner, repo, base, from, branch, title, body string, changes []Change) (PullRequest, error) {
	if err := checkName(owner, repo); err != nil {
		return PullRequest{}, err
	}
	if !branchRe.MatchString(branch) || strings.Contains(branch, "..") || strings.HasSuffix(branch, "/") {
		return PullRequest{}, errors.New("the branch must start with shipyard/ and use lowercase letters, digits, dots, dashes and slashes")
	}
	if len(changes) == 0 {
		return PullRequest{}, errors.New("there is no change to propose")
	}
	if err := Check(changes); err != nil {
		return PullRequest{}, err
	}
	if !shaRe.MatchString(from) {
		return PullRequest{}, errors.New("the starting commit is missing")
	}
	r := "/repos/" + url.PathEscape(owner) + "/" + url.PathEscape(repo)
	sha, err := b.commit(ctx, r, from, title, changes)
	if err != nil {
		return PullRequest{}, err
	}
	// Creating the ref fails if the branch exists: an existing branch is never moved.
	if err := b.do(ctx, http.MethodPost, r+"/git/refs", map[string]string{"ref": "refs/heads/" + branch, "sha": sha}, nil); err != nil {
		var ae *apiError
		if errors.As(err, &ae) && ae.Status == http.StatusUnprocessableEntity {
			// A try that opened its pull request but never heard back: give that pull request again.
			if pr, ok := b.openPullRequest(ctx, r, owner, branch); ok {
				pr.Files = len(changes)
				return pr, nil
			}
			return PullRequest{}, errors.New("the branch " + branch + " already exists")
		}
		return PullRequest{}, err
	}
	var pr struct {
		Number  int    `json:"number"`
		HTMLURL string `json:"html_url"`
	}
	in := map[string]any{"title": truncate(title, 200), "head": branch, "base": base, "body": truncate(body, 60_000)}
	if err := b.do(ctx, http.MethodPost, r+"/pulls", in, &pr); err != nil {
		// The branch was made a moment ago by this call and has no pull request: remove it, so a retry with the
		// same branch name isn't blocked by "already exists". Only this new branch is ever deleted.
		if derr := b.do(context.WithoutCancel(ctx), http.MethodDelete, r+"/git/refs/heads/"+branch, nil, nil); derr != nil {
			return PullRequest{}, fmt.Errorf("%w (and the new branch %s couldn't be removed: %v)", err, branch, derr)
		}
		return PullRequest{}, err
	}
	return PullRequest{Number: pr.Number, URL: pr.HTMLURL, Branch: branch, Files: len(changes), Head: sha}, nil
}

// commit makes one commit of the changes on top of parent and returns it. Nothing points at it yet.
func (b *Broker) commit(ctx context.Context, r, parent, title string, changes []Change) (string, error) {
	var commit struct {
		Tree struct {
			SHA string `json:"sha"`
		} `json:"tree"`
	}
	if err := b.do(ctx, http.MethodGet, r+"/git/commits/"+parent, nil, &commit); err != nil {
		return "", err
	}
	tree := make([]map[string]any, 0, len(changes))
	for _, c := range changes {
		mode := "100644"
		if c.Executable {
			mode = "100755"
		}
		if c.Deleted {
			tree = append(tree, map[string]any{"path": c.Path, "mode": mode, "type": "blob", "sha": nil})
			continue
		}
		var blob struct {
			SHA string `json:"sha"`
		}
		in := map[string]string{"content": base64.StdEncoding.EncodeToString(c.Content), "encoding": "base64"}
		if err := b.do(ctx, http.MethodPost, r+"/git/blobs", in, &blob); err != nil {
			return "", err
		}
		tree = append(tree, map[string]any{"path": c.Path, "mode": mode, "type": "blob", "sha": blob.SHA})
	}
	var newTree, newCommit struct {
		SHA string `json:"sha"`
	}
	if err := b.do(ctx, http.MethodPost, r+"/git/trees", map[string]any{"base_tree": commit.Tree.SHA, "tree": tree}, &newTree); err != nil {
		return "", err
	}
	msg := truncate(title, 200) + "\n\nProposed by Shipyard. Review before merging."
	if err := b.do(ctx, http.MethodPost, r+"/git/commits", map[string]any{"message": msg, "tree": newTree.SHA, "parents": []string{parent}}, &newCommit); err != nil {
		return "", err
	}
	if !shaRe.MatchString(newCommit.SHA) {
		return "", errors.New("GitHub gave no commit")
	}
	return newCommit.SHA, nil
}

// UpdatePullRequest adds a commit with the changes to the story's open pull request, on its own branch, and updates
// its description. seen is the branch's commit the changes were worked out from. If a person pushed since, the
// commit goes on top of theirs, as long as they changed other files; if they changed the same files, nothing is
// committed and the error is ErrSameFiles. The branch only ever moves forward: a person's commits are never lost.
func (b *Broker) UpdatePullRequest(ctx context.Context, owner, repo, branch, seen string, number int, title, body string, changes []Change) (PullRequest, error) {
	if err := checkName(owner, repo); err != nil {
		return PullRequest{}, err
	}
	if !branchRe.MatchString(branch) || strings.Contains(branch, "..") || strings.HasSuffix(branch, "/") {
		return PullRequest{}, errors.New("only a shipyard/ branch is updated")
	}
	if number < 1 || !shaRe.MatchString(seen) {
		return PullRequest{}, errors.New("the pull request or its commit is missing")
	}
	if len(changes) == 0 {
		return PullRequest{}, errors.New("there is no change to propose")
	}
	if err := Check(changes); err != nil {
		return PullRequest{}, err
	}
	r := "/repos/" + url.PathEscape(owner) + "/" + url.PathEscape(repo)
	head, err := b.HeadSHA(ctx, owner, repo, branch)
	if err != nil {
		return PullRequest{}, err
	}
	if head != seen {
		theirs, err := b.changedBetween(ctx, r, seen, head)
		if err != nil {
			return PullRequest{}, err
		}
		var same []string
		for _, c := range changes {
			if theirs[c.Path] {
				same = append(same, c.Path)
			}
		}
		if len(same) > 0 {
			return PullRequest{}, fmt.Errorf("%w: %s", ErrSameFiles, strings.Join(same, ", "))
		}
	}
	sha, err := b.commit(ctx, r, head, title, changes)
	if err != nil {
		return PullRequest{}, err
	}
	// force false: GitHub refuses unless the new commit follows the branch's head, so a push that lands meanwhile
	// is never overwritten (the call fails and is tried again from the new head).
	if err := b.do(ctx, http.MethodPatch, r+"/git/refs/heads/"+escapeRef(branch), map[string]any{"sha": sha, "force": false}, nil); err != nil {
		return PullRequest{}, err
	}
	var pr struct {
		HTMLURL string `json:"html_url"`
	}
	if err := b.do(ctx, http.MethodPatch, fmt.Sprintf("%s/pulls/%d", r, number), map[string]any{"body": truncate(body, 60_000)}, &pr); err != nil {
		return PullRequest{}, err
	}
	return PullRequest{Number: number, URL: pr.HTMLURL, Branch: branch, Files: len(changes), Head: sha}, nil
}

// changedBetween is the set of files changed from one commit to a later one.
func (b *Broker) changedBetween(ctx context.Context, r, from, to string) (map[string]bool, error) {
	var cmp struct {
		Status string `json:"status"`
		Files  []struct {
			Filename         string `json:"filename"`
			PreviousFilename string `json:"previous_filename"`
		} `json:"files"`
	}
	if err := b.do(ctx, http.MethodGet, r+"/compare/"+from+"..."+to, nil, &cmp); err != nil {
		return nil, err
	}
	if len(cmp.Files) >= 300 {
		return nil, fmt.Errorf("%w: too many files changed to compare", ErrSameFiles) // GitHub lists at most 300
	}
	if cmp.Status != "ahead" {
		// The branch was rewritten (force-pushed): Shipyard's view of it is gone, so it changes nothing.
		return nil, fmt.Errorf("%w: the branch was rewritten", ErrSameFiles)
	}
	out := map[string]bool{}
	for _, f := range cmp.Files {
		out[f.Filename] = true
		if f.PreviousFilename != "" {
			out[f.PreviousFilename] = true
		}
	}
	return out, nil
}

// openPullRequest finds the open pull request whose head is this branch, if there is one.
func (b *Broker) openPullRequest(ctx context.Context, r, owner, branch string) (PullRequest, bool) {
	var prs []struct {
		Number  int    `json:"number"`
		HTMLURL string `json:"html_url"`
	}
	q := url.Values{"state": {"open"}, "head": {owner + ":" + branch}}
	if err := b.do(ctx, http.MethodGet, r+"/pulls?"+q.Encode(), nil, &prs); err != nil || len(prs) != 1 {
		return PullRequest{}, false
	}
	return PullRequest{Number: prs[0].Number, URL: prs[0].HTMLURL, Branch: branch}, true
}

func escapeRef(ref string) string {
	parts := strings.Split(ref, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	return strings.Join(parts, "/")
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}
