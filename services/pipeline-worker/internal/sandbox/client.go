// Package sandbox is pipeline-worker's client for sandboxes: it asks sandbox-controller for one, loads code into it
// and collects the code back (contracts/openapi/sandbox-controller.yaml and sandbox-tools.yaml).
package sandbox

import (
	"bytes"
	"context"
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

const maxCode = 300 << 20

type Client struct {
	Controller string // http://sandbox-controller:8080
	Key        string // the sandbox service's key; sent to the controller only, never to a sandbox
	HTTP       *http.Client
	Poll       time.Duration
}

func New(controller string) *Client {
	return &Client{Controller: controller, HTTP: &http.Client{Timeout: 5 * time.Minute}, Poll: 2 * time.Second}
}

type Sandbox struct {
	ID      string `json:"id"`
	Status  string `json:"status"`
	Address string `json:"address"`
}

var idRe = regexp.MustCompile(`^sbx-[0-9a-f]{12}$`)

func (c *Client) call(ctx context.Context, method, u, ctype string, body io.Reader, out any) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, method, u, body)
	if err != nil {
		return nil, err
	}
	if ctype != "" {
		req.Header.Set("Content-Type", ctype)
	}
	// The key goes to the controller only: code in a sandbox must never see it.
	if c.Key != "" && strings.HasPrefix(u, c.Controller+"/") {
		req.Header.Set("Authorization", "Bearer "+c.Key)
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("couldn't reach the sandbox service: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	b, err := io.ReadAll(io.LimitReader(res.Body, maxCode+1))
	if err != nil {
		return nil, err
	}
	if res.StatusCode >= 300 {
		var p struct {
			Detail string `json:"detail"`
		}
		_ = json.Unmarshal(b, &p)
		return nil, fmt.Errorf("sandbox service answered %d: %s", res.StatusCode, p.Detail)
	}
	if len(b) > maxCode {
		return nil, errors.New("the code is too large")
	}
	if out != nil {
		return b, json.Unmarshal(b, out)
	}
	return b, nil
}

// Start asks for a sandbox and waits until it is ready.
func (c *Client) Start(ctx context.Context, task, runtime string, ttlMinutes int) (Sandbox, error) {
	in, _ := json.Marshal(map[string]any{"task": task, "runtime": runtime, "ttl_minutes": ttlMinutes})
	var sb Sandbox
	if _, err := c.call(ctx, http.MethodPost, c.Controller+"/v1/sandboxes", "application/json", bytes.NewReader(in), &sb); err != nil {
		return Sandbox{}, err
	}
	for sb.Status != "ready" {
		if sb.Status == "ended" {
			return sb, errors.New("the sandbox stopped before it was ready")
		}
		select {
		case <-ctx.Done():
			return sb, ctx.Err()
		case <-time.After(c.Poll):
		}
		if _, err := c.call(ctx, http.MethodGet, c.Controller+"/v1/sandboxes/"+url.PathEscape(sb.ID), "", nil, &sb); err != nil {
			return sb, err
		}
	}
	return sb, nil
}

// Load replaces the sandbox's repository with a gzipped tar (strip drops GitHub's top folder).
// Status is a sandbox's state now: starting, ready or ended.
func (c *Client) Status(ctx context.Context, id string) (Sandbox, error) {
	var sb Sandbox
	if !idRe.MatchString(id) {
		return sb, errors.New("not a sandbox id")
	}
	_, err := c.call(ctx, http.MethodGet, c.Controller+"/v1/sandboxes/"+id, "", nil, &sb)
	return sb, err
}

func (c *Client) Load(ctx context.Context, address string, tgz []byte, strip bool) error {
	u := address + "/v1/repo"
	if strip {
		u += "?strip=1"
	}
	_, err := c.call(ctx, http.MethodPut, u, "application/gzip", bytes.NewReader(tgz), nil)
	return err
}

// Collect returns the sandbox's repository as a gzipped tar, without installed packages or caches.
func (c *Client) Collect(ctx context.Context, address string) ([]byte, error) {
	return c.call(ctx, http.MethodGet, address+"/v1/repo", "", nil, nil)
}

func (c *Client) Stop(ctx context.Context, id string) error {
	if !idRe.MatchString(id) {
		return errors.New("not a sandbox id")
	}
	_, err := c.call(ctx, http.MethodDelete, c.Controller+"/v1/sandboxes/"+id, "", nil, nil)
	return err
}
