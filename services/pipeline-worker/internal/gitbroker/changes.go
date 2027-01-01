package gitbroker

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"path"
	"sort"
	"strings"
)

// Change is one file in a proposed change.
type Change struct {
	Path       string `json:"path"`
	Content    []byte `json:"-"`
	Executable bool   `json:"executable,omitempty"`
	Deleted    bool   `json:"deleted,omitempty"`
}

// Not part of a change (sandbox-controller's tools leave them out when collecting code): installed packages, caches.
var skipDirs = map[string]bool{"node_modules": true, ".venv": true, "__pycache__": true, ".pytest_cache": true,
	".mypy_cache": true, ".ruff_cache": true, ".git": true, ".cache": true, ".npm": true,
	// Scratch files Shipyard's own checks write in the box (the NFR timings' request bodies): never in a PR.
	".nfr": true}

// protected are paths an agent may never change. CI workflows run with the repository's secrets, so a changed
// workflow could hand them out; code owners and submodules change who reviews and what is fetched.
func protected(p string) bool {
	lower := strings.ToLower(p)
	return strings.HasPrefix(lower, ".github/") || lower == ".github" ||
		lower == "codeowners" || strings.HasSuffix(lower, "/codeowners") ||
		lower == ".gitmodules" || strings.HasPrefix(lower, ".git/")
}

// Check refuses a change that touches protected paths or is too big for an agent's change.
func Check(changes []Change) error {
	if len(changes) > MaxFiles {
		return fmt.Errorf("the change has %d files; at most %d are allowed", len(changes), MaxFiles)
	}
	var total int
	var refused []string
	for _, c := range changes {
		if c.Path == "" || strings.HasPrefix(c.Path, "/") || strings.Contains(c.Path, "..") || strings.ContainsAny(c.Path, "\x00\\") {
			return fmt.Errorf("the change has an invalid path %q", c.Path)
		}
		if protected(c.Path) {
			refused = append(refused, c.Path)
		}
		if len(c.Content) > MaxFileBytes {
			return fmt.Errorf("%s is larger than 1 MB", c.Path)
		}
		total += len(c.Content)
	}
	if len(refused) > 0 {
		return fmt.Errorf("agents may not change CI workflows, code owners or submodules: %s", strings.Join(refused, ", "))
	}
	if total > MaxBytes {
		return errors.New("the change is larger than 10 MB")
	}
	return nil
}

type file struct {
	content []byte
	exec    bool
}

// readTar reads a gzipped tar into files by path. strip drops the top folder (GitHub's tarballs have one).
func readTar(data []byte, strip bool) (map[string]file, error) {
	gz, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, errors.New("not a gzipped tar")
	}
	tr := tar.NewReader(gz)
	out := map[string]file{}
	var total int64
	for {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			return out, nil
		}
		if err != nil {
			return nil, errors.New("the tar is damaged")
		}
		if h.Typeflag != tar.TypeReg {
			continue
		}
		name := strings.TrimPrefix(h.Name, "./")
		if strip {
			_, rest, ok := strings.Cut(name, "/")
			if !ok {
				continue
			}
			name = rest
		}
		name = strings.TrimPrefix(path.Clean("/"+name), "/")
		if name == "" || skipped(name) {
			continue
		}
		if total += h.Size; total > MaxTarball {
			return nil, errors.New("the code is too large")
		}
		b, err := io.ReadAll(io.LimitReader(tr, h.Size))
		if err != nil {
			return nil, errors.New("the tar is damaged")
		}
		out[name] = file{content: b, exec: h.Mode&0o111 != 0}
	}
}

func skipped(p string) bool {
	for _, part := range strings.Split(p, "/") {
		if skipDirs[part] {
			return true
		}
	}
	return false
}

// Diff compares the code a sandbox started from (GitHub's tarball) with what it holds now (the sandbox's tar) and
// returns the added, changed and deleted files, sorted by path.
func Diff(base, after []byte) ([]Change, error) {
	before, err := readTar(base, true)
	if err != nil {
		return nil, fmt.Errorf("the starting code: %w", err)
	}
	now, err := readTar(after, false)
	if err != nil {
		return nil, fmt.Errorf("the sandbox's code: %w", err)
	}
	var out []Change
	for p, f := range now {
		if old, ok := before[p]; !ok || !bytes.Equal(old.content, f.content) || old.exec != f.exec {
			out = append(out, Change{Path: p, Content: f.content, Executable: f.exec})
		}
	}
	for p, f := range before {
		if _, ok := now[p]; !ok {
			out = append(out, Change{Path: p, Deleted: true, Executable: f.exec})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out, nil
}
