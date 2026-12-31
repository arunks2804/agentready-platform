package activities

import (
	"context"
	"errors"
	"net/url"
	"strings"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/gitbroker"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/sandbox"
)

// Code holds the activities of the code stages: a sandbox per task, and the git broker, the only holder of the
// GitHub token. The sandbox never sees the token: code goes in and comes out through these activities.
type Code struct {
	Git       *gitbroker.Broker
	Sandboxes *sandbox.Client
	Boxes     BoxStore
}

type StartSandboxInput struct {
	Task       string `json:"task"`
	Runtime    string `json:"runtime"`
	TTLMinutes int    `json:"ttl_minutes"`
}

func (c *Code) StartSandbox(ctx context.Context, in StartSandboxInput) (sandbox.Sandbox, error) {
	return c.Sandboxes.Start(ctx, in.Task, in.Runtime, in.TTLMinutes)
}

func (c *Code) StopSandbox(ctx context.Context, id string) error {
	return c.Sandboxes.Stop(ctx, id)
}

type PRStateInput struct {
	Owner  string `json:"owner"`
	Name   string `json:"name"`
	Number int    `json:"number"`
}

// PRState is where the story's pull request stands on GitHub (open, merged or closed).
func (c *Code) PRState(ctx context.Context, in PRStateInput) (gitbroker.PRState, error) {
	return c.Git.PullRequestState(ctx, in.Owner, in.Name, in.Number)
}

type CreateRepoInput struct {
	Owner       string `json:"owner"` // empty: the token's own account
	Name        string `json:"name"`
	Description string `json:"description"`
}

func (c *Code) CreateRepo(ctx context.Context, in CreateRepoInput) (gitbroker.Repo, error) {
	return c.Git.CreateRepo(ctx, in.Owner, in.Name, in.Description)
}

type LoadCodeInput struct {
	Address string `json:"address"` // the sandbox's tool API, from StartSandbox
	Owner   string `json:"owner"`
	Repo    string `json:"repo"`
	Branch  string `json:"branch"`
}

// LoadCodeOutput names the exact commit loaded; ProposeChange compares with it and branches from it.
type LoadCodeOutput struct {
	SHA string `json:"sha"`
}

func (c *Code) LoadCode(ctx context.Context, in LoadCodeInput) (LoadCodeOutput, error) {
	if err := sandboxAddress(in.Address); err != nil {
		return LoadCodeOutput{}, err
	}
	sha, err := c.Git.HeadSHA(ctx, in.Owner, in.Repo, in.Branch)
	if err != nil {
		return LoadCodeOutput{}, err
	}
	tgz, err := c.Git.Tarball(ctx, in.Owner, in.Repo, sha)
	if err != nil {
		return LoadCodeOutput{}, err
	}
	if err := c.Sandboxes.Load(ctx, in.Address, tgz, true); err != nil {
		return LoadCodeOutput{}, err
	}
	return LoadCodeOutput{SHA: sha}, nil
}

type ProposeChangeInput struct {
	Address string `json:"address"`
	Owner   string `json:"owner"`
	Repo    string `json:"repo"`
	Base    string `json:"base"` // the branch the pull request goes into
	From    string `json:"from"` // the commit LoadCode loaded
	Branch  string `json:"branch"`
	Title   string `json:"title"`
	Body    string `json:"body"`
}

// ProposeChange collects the sandbox's code, works out what changed since the loaded commit, checks it against the
// rules (no CI workflows, code owners or submodules; size limits) and opens a pull request for people to review.
func (c *Code) ProposeChange(ctx context.Context, in ProposeChangeInput) (gitbroker.PullRequest, error) {
	if err := sandboxAddress(in.Address); err != nil {
		return gitbroker.PullRequest{}, err
	}
	base, err := c.Git.Tarball(ctx, in.Owner, in.Repo, in.From)
	if err != nil {
		return gitbroker.PullRequest{}, err
	}
	now, err := c.Sandboxes.Collect(ctx, in.Address)
	if err != nil {
		return gitbroker.PullRequest{}, err
	}
	changes, err := gitbroker.Diff(base, now)
	if err != nil {
		return gitbroker.PullRequest{}, err
	}
	return c.Git.OpenPullRequest(ctx, in.Owner, in.Repo, in.Base, in.From, in.Branch, in.Title, in.Body, changes)
}

// sandboxAddress accepts only a sandbox's tool API (http://<pod IP>:7070), never another address.
func sandboxAddress(a string) error {
	u, err := url.Parse(a)
	if err != nil || u.Scheme != "http" || u.Port() != "7070" || u.Path != "" || u.User != nil || strings.Count(u.Hostname(), ".") != 3 {
		return errors.New("not a sandbox address")
	}
	for _, part := range strings.Split(u.Hostname(), ".") {
		if part == "" || strings.Trim(part, "0123456789") != "" {
			return errors.New("not a sandbox address")
		}
	}
	return nil
}
