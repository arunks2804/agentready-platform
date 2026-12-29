// Package tools is the small tool API that runs inside each sandbox: read, write and list files in the repository,
// load or download the whole repository, and run a command. It holds no secrets; the network policy lets only
// agent-runtime and pipeline-worker call it (see contracts/openapi/sandbox-tools.yaml).
package tools

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	MaxFile        = 5 << 20   // one file written or read
	MaxRepo        = 300 << 20 // the repository, unpacked
	MaxEntries     = 50_000    // files in an uploaded repository
	MaxOutput      = 64 << 10  // stdout or stderr kept from a command (the end, where errors are)
	DefaultTimeout = 5 * time.Minute
	MaxTimeout     = 30 * time.Minute
	MaxTree        = 5_000
)

// Skipped when the repository is downloaded: installed packages and caches, never part of a change.
var skipDirs = map[string]bool{"node_modules": true, ".venv": true, "__pycache__": true, ".pytest_cache": true,
	".mypy_cache": true, ".ruff_cache": true, ".git": true, ".cache": true, ".npm": true}

type Server struct {
	Root string // the repository, e.g. /work/repo
	mu   sync.Mutex
}

func (s *Server) Routes() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, 200, map[string]string{"status": "ok"}) })
	m.HandleFunc("PUT /v1/repo", s.putRepo)
	m.HandleFunc("GET /v1/repo", s.getRepo)
	m.HandleFunc("GET /v1/files", s.readFile)
	m.HandleFunc("PUT /v1/files", s.writeFile)
	m.HandleFunc("DELETE /v1/files", s.deleteFile)
	m.HandleFunc("GET /v1/tree", s.tree)
	m.HandleFunc("POST /v1/run", s.run)
	return m
}

// resolve turns a repository-relative path into a path under Root, refusing anything that leaves it,
// including through a symbolic link the code in the box may have made.
func (s *Server) resolve(rel string) (string, error) {
	if rel == "" || strings.ContainsRune(rel, 0) {
		return "", errors.New("path is required")
	}
	clean := path.Clean("/" + filepath.ToSlash(rel))
	full := filepath.Join(s.Root, filepath.FromSlash(clean))
	root, err := filepath.EvalSymlinks(s.Root)
	if err != nil {
		return "", err
	}
	// Check the deepest part of the path that exists, so links can't point outside.
	probe := full
	for {
		if real, err := filepath.EvalSymlinks(probe); err == nil {
			if real != root && !strings.HasPrefix(real, root+string(filepath.Separator)) {
				return "", errors.New("path leaves the repository")
			}
			break
		}
		parent := filepath.Dir(probe)
		if parent == probe {
			break
		}
		probe = parent
	}
	if full == filepath.Clean(s.Root) {
		return "", errors.New("path is the repository itself")
	}
	return full, nil
}

func (s *Server) readFile(w http.ResponseWriter, r *http.Request) {
	p, err := s.resolve(r.URL.Query().Get("path"))
	if err != nil {
		problem(w, 400, err.Error())
		return
	}
	f, err := os.Open(p)
	if errors.Is(err, fs.ErrNotExist) {
		problem(w, 404, "no such file")
		return
	} else if err != nil {
		problem(w, 400, "can't read it")
		return
	}
	defer func() { _ = f.Close() }()
	if st, err := f.Stat(); err != nil || !st.Mode().IsRegular() {
		problem(w, 400, "not a file")
		return
	} else if st.Size() > MaxFile {
		problem(w, 413, "file is too large to read")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	_, _ = io.Copy(w, io.LimitReader(f, MaxFile))
}

func (s *Server) writeFile(w http.ResponseWriter, r *http.Request) {
	p, err := s.resolve(r.URL.Query().Get("path"))
	if err != nil {
		problem(w, 400, err.Error())
		return
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, MaxFile+1))
	if err != nil || len(b) > MaxFile {
		problem(w, 413, "file is too large")
		return
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		problem(w, 400, "can't make its folder")
		return
	}
	// Never write through a link.
	if st, err := os.Lstat(p); err == nil && st.Mode()&fs.ModeSymlink != 0 {
		problem(w, 400, "path is a link")
		return
	}
	if err := os.WriteFile(p, b, 0o644); err != nil {
		problem(w, 400, "can't write it")
		return
	}
	writeJSON(w, 200, map[string]any{"path": r.URL.Query().Get("path"), "bytes": len(b)})
}

func (s *Server) deleteFile(w http.ResponseWriter, r *http.Request) {
	p, err := s.resolve(r.URL.Query().Get("path"))
	if err != nil {
		problem(w, 400, err.Error())
		return
	}
	if err := os.RemoveAll(p); err != nil {
		problem(w, 400, "can't delete it")
		return
	}
	w.WriteHeader(204)
}

type entry struct {
	Path string `json:"path"`
	Dir  bool   `json:"dir,omitempty"`
	Size int64  `json:"size,omitempty"`
}

func (s *Server) tree(w http.ResponseWriter, r *http.Request) {
	base := s.Root
	if q := r.URL.Query().Get("path"); q != "" && q != "." && q != "/" {
		p, err := s.resolve(q)
		if err != nil {
			problem(w, 400, err.Error())
			return
		}
		base = p
	}
	var out []entry
	truncated := false
	err := filepath.WalkDir(base, func(p string, d fs.DirEntry, err error) error {
		if err != nil || p == base {
			return nil
		}
		if d.IsDir() && skipDirs[d.Name()] {
			return filepath.SkipDir
		}
		if len(out) >= MaxTree {
			truncated = true
			return filepath.SkipAll
		}
		rel, _ := filepath.Rel(s.Root, p)
		e := entry{Path: filepath.ToSlash(rel), Dir: d.IsDir()}
		if info, err := d.Info(); err == nil && d.Type().IsRegular() {
			e.Size = info.Size()
		}
		out = append(out, e)
		return nil
	})
	if err != nil {
		problem(w, 400, "can't list it")
		return
	}
	if out == nil {
		out = []entry{}
	}
	writeJSON(w, 200, map[string]any{"entries": out, "truncated": truncated})
}

// putRepo replaces the repository with a gzipped tar. Only plain files and folders are taken: no links, devices or
// paths that leave the repository.
func (s *Server) putRepo(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := clearDir(s.Root); err != nil {
		problem(w, 500, "can't clear the repository")
		return
	}
	n, size, err := untar(io.LimitReader(r.Body, MaxRepo), s.Root, r.URL.Query().Get("strip") == "1")
	if err != nil {
		problem(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"files": n, "bytes": size})
}

func clearDir(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	items, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, it := range items {
		if err := os.RemoveAll(filepath.Join(dir, it.Name())); err != nil {
			return err
		}
	}
	return nil
}

// untar unpacks into dir. strip drops the first path element (GitHub's tarballs put everything under one folder).
func untar(r io.Reader, dir string, strip bool) (int, int64, error) {
	gz, err := gzip.NewReader(r)
	if err != nil {
		return 0, 0, errors.New("not a gzipped tar")
	}
	tr := tar.NewReader(gz)
	var n int
	var total int64
	for {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			return n, total, nil
		}
		if err != nil {
			return n, total, errors.New("the tar is damaged or too large")
		}
		name := filepath.ToSlash(h.Name)
		if strip {
			_, rest, ok := strings.Cut(strings.TrimPrefix(name, "./"), "/")
			if !ok || rest == "" {
				continue
			}
			name = rest
		}
		// Cleaning from "/" removes any "..", so the path can only land inside dir; the check below makes sure.
		clean := path.Clean("/" + name)
		if clean == "/" {
			continue
		}
		target := filepath.Join(dir, filepath.FromSlash(clean))
		if !strings.HasPrefix(target, filepath.Clean(dir)+string(filepath.Separator)) {
			return n, total, errors.New("the tar has a path outside the repository")
		}
		switch h.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0o755); err != nil {
				return n, total, errors.New("can't make a folder")
			}
		case tar.TypeReg:
			n++
			if n > MaxEntries {
				return n, total, errors.New("the repository has too many files")
			}
			total += h.Size
			if total > MaxRepo {
				return n, total, errors.New("the repository is too large")
			}
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return n, total, errors.New("can't make a folder")
			}
			mode := os.FileMode(0o644)
			if h.Mode&0o111 != 0 {
				mode = 0o755
			}
			f, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode)
			if err != nil {
				return n, total, errors.New("can't write a file")
			}
			_, err = io.Copy(f, io.LimitReader(tr, h.Size))
			_ = f.Close()
			if err != nil {
				return n, total, errors.New("can't write a file")
			}
		default:
			// Links, devices and the rest are skipped.
		}
	}
}

// getRepo sends the repository back as a gzipped tar, without installed packages or caches, and without links.
func (s *Server) getRepo(w http.ResponseWriter, _ *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var buf bytes.Buffer
	if err := tarDir(s.Root, &buf); err != nil {
		problem(w, 500, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/gzip")
	_, _ = io.Copy(w, &buf)
}

func tarDir(dir string, out io.Writer) error {
	gz := gzip.NewWriter(out)
	tw := tar.NewWriter(gz)
	var total int64
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || p == dir {
			return nil
		}
		if d.IsDir() {
			if skipDirs[d.Name()] {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return nil
		}
		if total += info.Size(); total > MaxRepo {
			return errors.New("the repository is too large to send")
		}
		rel, _ := filepath.Rel(dir, p)
		h := &tar.Header{Name: filepath.ToSlash(rel), Mode: int64(info.Mode().Perm()), Size: info.Size(), ModTime: info.ModTime(), Typeflag: tar.TypeReg}
		if err := tw.WriteHeader(h); err != nil {
			return err
		}
		f, err := os.Open(p)
		if err != nil {
			return err
		}
		_, err = io.Copy(tw, io.LimitReader(f, info.Size()))
		_ = f.Close()
		return err
	})
	if err != nil {
		return err
	}
	if err := tw.Close(); err != nil {
		return err
	}
	return gz.Close()
}

type runIn struct {
	Argv     []string `json:"argv"`
	Dir      string   `json:"dir"`
	TimeoutS int      `json:"timeout_s"`
}

type runOut struct {
	ExitCode  int     `json:"exit_code"`
	Stdout    string  `json:"stdout"`
	Stderr    string  `json:"stderr"`
	TimedOut  bool    `json:"timed_out"`
	Truncated bool    `json:"truncated"`
	Seconds   float64 `json:"seconds"`
}

// tail keeps the last MaxOutput bytes, where errors and test summaries are.
type tail struct {
	buf       []byte
	truncated bool
}

func (t *tail) Write(p []byte) (int, error) {
	t.buf = append(t.buf, p...)
	if len(t.buf) > MaxOutput {
		t.buf = t.buf[len(t.buf)-MaxOutput:]
		t.truncated = true
	}
	return len(p), nil
}

func (s *Server) run(w http.ResponseWriter, r *http.Request) {
	var in runIn
	if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&in); err != nil || len(in.Argv) == 0 || in.Argv[0] == "" {
		problem(w, 400, "argv is required")
		return
	}
	timeout := DefaultTimeout
	if in.TimeoutS > 0 {
		timeout = min(time.Duration(in.TimeoutS)*time.Second, MaxTimeout)
	}
	dir := s.Root
	if in.Dir != "" && in.Dir != "." {
		p, err := s.resolve(in.Dir)
		if err != nil {
			problem(w, 400, err.Error())
			return
		}
		dir = p
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	writeJSON(w, 200, Run(r.Context(), dir, in.Argv, timeout))
}

// Run runs argv in dir with the container's own environment (which holds no secrets), stopping the whole process
// group at the timeout.
func Run(ctx context.Context, dir string, argv []string, timeout time.Duration) runOut {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, argv[0], argv[1:]...)
	cmd.Dir = dir
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }
	cmd.WaitDelay = 5 * time.Second
	var stdout, stderr tail
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	start := time.Now()
	err := cmd.Run()
	out := runOut{Seconds: time.Since(start).Round(time.Millisecond).Seconds()}
	var exitErr *exec.ExitError
	switch {
	case ctx.Err() == context.DeadlineExceeded:
		out.TimedOut, out.ExitCode = true, -1
	case errors.As(err, &exitErr):
		out.ExitCode = exitErr.ExitCode()
	case err != nil:
		out.ExitCode = 127
		stderr.Write([]byte(fmt.Sprintf("couldn't start %s: %v\n", argv[0], errors.Unwrap(err))))
	}
	out.Stdout, out.Stderr = string(stdout.buf), string(stderr.buf)
	out.Truncated = stdout.truncated || stderr.truncated
	return out
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func problem(w http.ResponseWriter, code int, detail string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]any{"status": code, "title": http.StatusText(code), "detail": detail})
}
