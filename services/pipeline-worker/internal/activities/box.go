package activities

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"

	"go.temporal.io/sdk/temporal"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/gitbroker"
)

// A story's sandbox ("box"), kept across its stages. The box can end (its time runs out, or a stage waits days for a
// person): after every stage that changes code its files are saved, so a new box picks up where the old one stopped.

// BoxInfo is what the workflow keeps about a story's box, and what the agent sees of it (never a token).
type BoxInfo struct {
	ID      string `json:"id"`
	Address string `json:"address"`
	Runtime string `json:"runtime"`
	Repo    string `json:"repo"` // owner/name on GitHub, or the new repository's name
	Owner   string `json:"owner,omitempty"`
	Name    string `json:"name,omitempty"`
	Base    string `json:"base,omitempty"` // the branch the pull request goes into
	SHA     string `json:"sha,omitempty"`  // the commit the box started from
	GitHub  bool   `json:"github"`
	// Set at CI and merge (stage 12).
	Branch  string `json:"branch,omitempty"`
	Attempt int    `json:"attempt,omitempty"` // the try the pull request was opened for
	// The branch's newest commit Shipyard knows: its own last commit, or a person's push it synced the box to. The
	// box's files are that commit's plus whatever Shipyard changed since.
	Head        string                 `json:"head,omitempty"`
	PR          *gitbroker.PullRequest `json:"pr,omitempty"`
	ChangeFiles []ChangeFile           `json:"change_files,omitempty"` // without GitHub: the change, kept with the run
	Note        string                 `json:"note,omitempty"`
}

type ChangeFile struct {
	Path    string `json:"path"`
	Content string `json:"content,omitempty"`
	Deleted bool   `json:"deleted,omitempty"`
}

// BoxStore keeps each story's saved files (a gzipped tar) and its BoxInfo.
type BoxStore interface {
	SaveBox(ctx context.Context, runID, storyID string, info, tgz []byte) error
	LoadBox(ctx context.Context, runID, storyID string) (info, tgz []byte, found bool, err error)
	gitbroker.Made // the repositories Shipyard created
}

const (
	boxMinutes = 120
	// Without GitHub, the change is kept in the stage's output: text files only, up to this much.
	maxKept = 1 << 20
	// The most of a story's files (packed) that is kept between stages; story_boxes allows the same.
	maxSaved = 50 << 20
)

var (
	runtimes = map[string]bool{"node": true, "python": true, "go": true}
	repoRe   = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,100}(/[A-Za-z0-9_.-]{1,100})?$`)
	storyRe  = regexp.MustCompile(`^[SB]-\d{1,3}$`) // S-n stories, B-n bug stories
)

type PrepareBoxInput struct {
	RunID   string   `json:"run_id"`
	StoryID string   `json:"story_id"`
	Runtime string   `json:"runtime"`
	Repo    string   `json:"repo"`     // stage 5: owner/name, or a new repository's name
	NewRepo bool     `json:"new_repo"` // stage 5: Shipyard creates it (with GitHub)
	Title   string   `json:"title"`
	Current *BoxInfo `json:"current,omitempty"`
	// Sync: a person pushed to the story's branch, so the box starts again from the branch's newest commit. Only
	// asked for while nothing Shipyard made is uncommitted (the pull request is open and waiting).
	Sync bool `json:"sync,omitempty"`
}

// PrepareBox gives the story a ready box: the current one if it's still running, else a new one with the story's
// saved files, else (the first time) the repository's code from GitHub, or an empty project without GitHub.
func (c *Code) PrepareBox(ctx context.Context, in PrepareBoxInput) (BoxInfo, error) {
	info, err := c.prepareBox(ctx, in)
	if err != nil {
		return info, err
	}
	if cur := in.Current; cur != nil && info.PR == nil && cur.PR != nil {
		// Files saved before the pull request was opened: the story's pull request carries on.
		info.Branch, info.PR, info.Attempt, info.Head = cur.Branch, cur.PR, cur.Attempt, cur.Head
	}
	if !in.Sync {
		return info, nil
	}
	return c.syncBox(ctx, info)
}

// syncBox loads the story branch's newest commit into the box, when a person pushed to it.
func (c *Code) syncBox(ctx context.Context, info BoxInfo) (BoxInfo, error) {
	if !info.GitHub || info.Branch == "" || info.PR == nil || c.Git == nil || c.Git.Token == "" {
		return info, nil
	}
	head, err := c.Git.HeadSHA(ctx, info.Owner, info.Name, info.Branch)
	if err != nil || head == info.Head {
		return info, err
	}
	code, err := c.Git.Tarball(ctx, info.Owner, info.Name, head)
	if err != nil {
		return info, err
	}
	if err := c.Sandboxes.Load(ctx, info.Address, code, true); err != nil {
		return info, err
	}
	info.Head = head
	return info, nil
}

func (c *Code) prepareBox(ctx context.Context, in PrepareBoxInput) (BoxInfo, error) {
	if !storyRe.MatchString(in.StoryID) {
		return BoxInfo{}, fmt.Errorf("not a story id: %q", in.StoryID)
	}
	if in.Current != nil && in.Current.ID != "" {
		if sb, err := c.Sandboxes.Status(ctx, in.Current.ID); err == nil && sb.Status == "ready" && sb.Address == in.Current.Address {
			return *in.Current, nil
		}
		_ = c.Sandboxes.Stop(ctx, in.Current.ID) // gone or ending: make sure it's removed, then start another
	}
	if !runtimes[in.Runtime] {
		in.Runtime = "node"
	}
	sb, err := c.Sandboxes.Start(ctx, taskID(in.RunID, in.StoryID), in.Runtime, boxMinutes)
	if err != nil {
		return BoxInfo{}, err
	}
	if err := sandboxAddress(sb.Address); err != nil {
		return BoxInfo{}, err
	}
	stop := func(err error) (BoxInfo, error) {
		_ = c.Sandboxes.Stop(context.WithoutCancel(ctx), sb.ID)
		return BoxInfo{}, err
	}

	raw, tgz, found, err := c.Boxes.LoadBox(ctx, in.RunID, in.StoryID)
	if err != nil {
		return stop(err)
	}
	if found {
		var info BoxInfo
		if err := json.Unmarshal(raw, &info); err != nil {
			return stop(err)
		}
		if err := c.Sandboxes.Load(ctx, sb.Address, tgz, false); err != nil {
			return stop(err)
		}
		info.ID, info.Address = sb.ID, sb.Address
		return info, nil
	}

	info := BoxInfo{ID: sb.ID, Address: sb.Address, Runtime: in.Runtime, Repo: in.Repo}
	if c.Git == nil || c.Git.Token == "" {
		if err := c.Sandboxes.Load(ctx, sb.Address, EmptyTarGz(), false); err != nil {
			return stop(err)
		}
		info.Note = "GitHub isn't connected, so the code stays with this run. Add a GitHub key in Settings → Connections to get pull requests."
		return info, nil
	}
	if !repoRe.MatchString(in.Repo) {
		return stop(fmt.Errorf("not a repository name: %q", in.Repo))
	}
	repo, err := c.findOrCreate(ctx, in)
	if err != nil {
		return stop(err)
	}
	sha, err := c.Git.HeadSHA(ctx, repo.Owner, repo.Name, repo.DefaultBranch)
	if err != nil {
		return stop(err)
	}
	code, err := c.Git.Tarball(ctx, repo.Owner, repo.Name, sha)
	if err != nil {
		return stop(err)
	}
	if err := c.Sandboxes.Load(ctx, sb.Address, code, true); err != nil {
		return stop(err)
	}
	info.GitHub, info.Owner, info.Name, info.Base, info.SHA = true, repo.Owner, repo.Name, repo.DefaultBranch, sha
	info.Repo = repo.Owner + "/" + repo.Name
	return info, nil
}

func (c *Code) findOrCreate(ctx context.Context, in PrepareBoxInput) (gitbroker.Repo, error) {
	owner, name, ok := strings.Cut(in.Repo, "/")
	if !ok {
		owner, name = "", in.Repo
	}
	r, err := c.Git.FindOrCreate(ctx, owner, name, in.Title, in.NewRepo, c.Boxes)
	if errors.Is(err, gitbroker.ErrRepoTaken) {
		return r, temporal.NewNonRetryableApplicationError(err.Error(), "RepoTaken", nil)
	}
	return r, err
}

type SaveBoxInput struct {
	RunID   string  `json:"run_id"`
	StoryID string  `json:"story_id"`
	Info    BoxInfo `json:"info"`
}

// SaveBox keeps the box's files (without installed packages) so the story survives the box ending.
func (c *Code) SaveBox(ctx context.Context, in SaveBoxInput) error {
	if err := sandboxAddress(in.Info.Address); err != nil {
		return err
	}
	tgz, err := c.Sandboxes.Collect(ctx, in.Info.Address)
	if err != nil {
		return err
	}
	if len(tgz) > maxSaved {
		return temporal.NewNonRetryableApplicationError(fmt.Sprintf(
			"The story's files are %d MB packed (without installed packages), more than the %d MB Shipyard keeps between stages. Remove large generated or binary files, then retry.",
			(len(tgz)+(1<<20)-1)>>20, maxSaved>>20), "BoxTooBig", nil)
	}
	keep := in.Info
	keep.ID, keep.Address = "", ""
	raw, _ := json.Marshal(keep)
	return c.Boxes.SaveBox(ctx, in.RunID, in.StoryID, raw, tgz)
}

type FinishCodeInput struct {
	RunID   string  `json:"run_id"`
	StoryID string  `json:"story_id"`
	Info    BoxInfo `json:"info"`
	Attempt int     `json:"attempt"` // the stage's version, so each try gets its own branch
	Title   string  `json:"title"`
	Body    string  `json:"body"`
}

// FinishCode works out the story's change. With GitHub it opens a pull request on a new branch, or, when the story's
// pull request is still open, adds a commit to it on the same branch (never merging it); without, it keeps the
// changed text files with the run.
func (c *Code) FinishCode(ctx context.Context, in FinishCodeInput) (BoxInfo, error) {
	info := in.Info
	if err := sandboxAddress(info.Address); err != nil {
		return info, err
	}
	now, err := c.Sandboxes.Collect(ctx, info.Address)
	if err != nil {
		return info, err
	}
	if info.GitHub && info.PR != nil && info.Branch != "" {
		st, err := c.Git.PullRequestState(ctx, info.Owner, info.Name, info.PR.Number)
		if err != nil {
			return info, err
		}
		if st.State == "open" && st.Branch == info.Branch {
			return c.updatePR(ctx, in, info, now)
		}
	}
	base := EmptyTarGz()
	if info.GitHub {
		if base, err = c.Git.Tarball(ctx, info.Owner, info.Name, info.SHA); err != nil {
			return info, err
		}
	}
	changes, err := gitbroker.Diff(base, now)
	if err != nil {
		return info, err
	}
	if len(changes) == 0 {
		return info, errors.New("the story changed no files")
	}
	if !info.GitHub {
		info.ChangeFiles = keepFiles(changes)
		return info, nil
	}
	info.Branch = fmt.Sprintf("shipyard/%s-%s-v%d", strings.ToLower(in.StoryID), short(in.RunID), max(1, in.Attempt))
	pr, err := c.Git.OpenPullRequest(ctx, info.Owner, info.Name, info.Base, info.SHA, info.Branch, in.Title, in.Body, changes)
	if err != nil {
		return info, err
	}
	info.PR, info.Attempt, info.Head = &pr, max(1, in.Attempt), pr.Head
	return info, nil
}

// updatePR adds the box's change since the branch's last known commit to the story's open pull request.
func (c *Code) updatePR(ctx context.Context, in FinishCodeInput, info BoxInfo, now []byte) (BoxInfo, error) {
	if info.Head == "" {
		// Opened before Shipyard kept the branch's commit: it's still the branch's newest unless someone pushed,
		// which the update below checks.
		head, err := c.Git.HeadSHA(ctx, info.Owner, info.Name, info.Branch)
		if err != nil {
			return info, err
		}
		info.Head = head
	}
	base, err := c.Git.Tarball(ctx, info.Owner, info.Name, info.Head)
	if err != nil {
		return info, err
	}
	changes, err := gitbroker.Diff(base, now)
	if err != nil {
		return info, err
	}
	info.Attempt = max(1, in.Attempt)
	if len(changes) == 0 {
		return info, nil // nothing new since the branch's last commit (a rerun of the checks after a push)
	}
	pr, err := c.Git.UpdatePullRequest(ctx, info.Owner, info.Name, info.Branch, info.Head, info.PR.Number, in.Title, in.Body, changes)
	if errors.Is(err, gitbroker.ErrSameFiles) {
		return info, temporal.NewNonRetryableApplicationError(fmt.Sprintf(
			"Someone pushed to %s while Shipyard worked, changing the same files (%s). Shipyard won't overwrite their work: "+
				"ask in the chat to redo the change on top of theirs, or finish it on GitHub.",
			info.Branch, strings.TrimPrefix(err.Error(), gitbroker.ErrSameFiles.Error()+": ")), "SameFiles", nil)
	}
	if err != nil {
		return info, err
	}
	if pr.URL == "" {
		pr.URL = info.PR.URL
	}
	info.PR, info.Head = &pr, pr.Head
	return info, nil
}

func (c *Code) StopBox(ctx context.Context, id string) error {
	if id == "" {
		return nil
	}
	return c.Sandboxes.Stop(ctx, id)
}

func keepFiles(changes []gitbroker.Change) []ChangeFile {
	out := []ChangeFile{}
	used := 0
	for _, ch := range changes {
		if ch.Deleted {
			out = append(out, ChangeFile{Path: ch.Path, Deleted: true})
			continue
		}
		if !utf8.Valid(ch.Content) || used+len(ch.Content) > maxKept {
			out = append(out, ChangeFile{Path: ch.Path, Content: "(not kept: binary or too large)"})
			continue
		}
		used += len(ch.Content)
		out = append(out, ChangeFile{Path: ch.Path, Content: string(ch.Content)})
	}
	return out
}

func taskID(runID, storyID string) string {
	return strings.ToLower(storyID) + "-" + short(runID)
}

func short(runID string) string {
	id := strings.ToLower(strings.ReplaceAll(runID, "-", ""))
	if len(id) > 8 {
		id = id[:8]
	}
	return id
}

// EmptyTarGz is an empty repository, for a new product without GitHub.
func EmptyTarGz() []byte {
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	_ = tar.NewWriter(gz).Close()
	_ = gz.Close()
	return buf.Bytes()
}
