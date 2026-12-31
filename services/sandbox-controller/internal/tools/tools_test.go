package tools

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func newServer(t *testing.T) (*Server, *httptest.Server) {
	t.Helper()
	root := filepath.Join(t.TempDir(), "repo")
	if err := os.MkdirAll(root, 0o755); err != nil {
		t.Fatal(err)
	}
	s := &Server{Root: root}
	ts := httptest.NewServer(s.Routes())
	t.Cleanup(ts.Close)
	return s, ts
}

func do(t *testing.T, method, url string, body io.Reader) (int, []byte) {
	t.Helper()
	req, _ := http.NewRequest(method, url, body)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, b
}

type file struct {
	name, body string
	typ        byte
	link       string
}

func tgz(t *testing.T, files ...file) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	for _, f := range files {
		typ := f.typ
		if typ == 0 {
			typ = tar.TypeReg
		}
		h := &tar.Header{Name: f.name, Mode: 0o644, Size: int64(len(f.body)), Typeflag: typ, Linkname: f.link}
		if typ != tar.TypeReg {
			h.Size = 0
		}
		if err := tw.WriteHeader(h); err != nil {
			t.Fatal(err)
		}
		if typ == tar.TypeReg {
			_, _ = tw.Write([]byte(f.body))
		}
	}
	_ = tw.Close()
	_ = gz.Close()
	return &buf
}

func TestWriteReadListDelete(t *testing.T) {
	_, ts := newServer(t)
	code, _ := do(t, "PUT", ts.URL+"/v1/files?path=src/app.js", strings.NewReader("console.log(1)"))
	if code != 200 {
		t.Fatalf("write: %d", code)
	}
	code, b := do(t, "GET", ts.URL+"/v1/files?path=src/app.js", nil)
	if code != 200 || string(b) != "console.log(1)" {
		t.Fatalf("read: %d %q", code, b)
	}
	code, b = do(t, "GET", ts.URL+"/v1/tree", nil)
	if code != 200 || !strings.Contains(string(b), `"path":"src/app.js"`) {
		t.Fatalf("tree: %d %s", code, b)
	}
	if code, _ = do(t, "DELETE", ts.URL+"/v1/files?path=src/app.js", nil); code != 204 {
		t.Fatalf("delete: %d", code)
	}
	if code, _ = do(t, "GET", ts.URL+"/v1/files?path=src/app.js", nil); code != 404 {
		t.Fatalf("read after delete: %d", code)
	}
}

func TestPathsCantLeaveTheRepository(t *testing.T) {
	s, ts := newServer(t)
	secret := filepath.Join(filepath.Dir(s.Root), "secret.txt")
	_ = os.WriteFile(secret, []byte("outside"), 0o644)
	// A link the code in the box made, pointing outside.
	_ = os.Symlink(filepath.Dir(s.Root), filepath.Join(s.Root, "up"))
	for _, p := range []string{"../secret.txt", "up/secret.txt", "up/new.txt"} {
		if code, b := do(t, "GET", ts.URL+"/v1/files?path="+p, nil); code == 200 {
			t.Errorf("read %s: got the file %q", p, b)
		}
		if code, _ := do(t, "PUT", ts.URL+"/v1/files?path="+p, strings.NewReader("x")); code == 200 && strings.HasPrefix(p, "up/") {
			t.Errorf("write %s: allowed through the link", p)
		}
	}
	// "../secret.txt" is cleaned to the repository's own secret.txt, so nothing outside changed.
	if b, _ := os.ReadFile(secret); string(b) != "outside" {
		t.Fatalf("file outside the repository changed: %q", b)
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(s.Root), "new.txt")); err == nil {
		t.Fatal("a file was written outside the repository")
	}
}

func TestUploadSkipsLinksAndStripsTheTopFolder(t *testing.T) {
	s, ts := newServer(t)
	_ = os.WriteFile(filepath.Join(s.Root, "old.txt"), []byte("old"), 0o644)
	body := tgz(t,
		file{name: "repo-abc/", typ: tar.TypeDir},
		file{name: "repo-abc/README.md", body: "hi"},
		file{name: "repo-abc/src/main.go", body: "package main"},
		file{name: "repo-abc/evil", typ: tar.TypeSymlink, link: "/etc/passwd"},
		file{name: "repo-abc/../../escape.txt", body: "no"},
	)
	code, b := do(t, "PUT", ts.URL+"/v1/repo?strip=1", body)
	if code != 200 {
		t.Fatalf("upload: %d %s", code, b)
	}
	if _, err := os.Stat(filepath.Join(s.Root, "old.txt")); err == nil {
		t.Error("the old repository wasn't cleared")
	}
	if got, _ := os.ReadFile(filepath.Join(s.Root, "src/main.go")); string(got) != "package main" {
		t.Errorf("main.go = %q", got)
	}
	if _, err := os.Lstat(filepath.Join(s.Root, "evil")); err == nil {
		t.Error("a link was unpacked")
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(filepath.Dir(s.Root)), "escape.txt")); err == nil {
		t.Error("a file was unpacked outside the repository")
	}
}

func TestDownloadLeavesOutPackagesAndCaches(t *testing.T) {
	s, ts := newServer(t)
	_ = os.MkdirAll(filepath.Join(s.Root, "node_modules/x"), 0o755)
	_ = os.WriteFile(filepath.Join(s.Root, "node_modules/x/index.js"), []byte("x"), 0o644)
	_ = os.WriteFile(filepath.Join(s.Root, "app.js"), []byte("app"), 0o644)
	code, b := do(t, "GET", ts.URL+"/v1/repo", nil)
	if code != 200 {
		t.Fatalf("download: %d", code)
	}
	gz, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	tr := tar.NewReader(gz)
	var names []string
	for {
		h, err := tr.Next()
		if err != nil {
			break
		}
		names = append(names, h.Name)
	}
	if strings.Join(names, ",") != "app.js" {
		t.Fatalf("files = %v", names)
	}
}

func TestRunKeepsOutputAndExitCode(t *testing.T) {
	_, ts := newServer(t)
	body, _ := json.Marshal(map[string]any{"argv": []string{"sh", "-c", "echo hello; echo oops >&2; exit 3"}})
	code, b := do(t, "POST", ts.URL+"/v1/run", bytes.NewReader(body))
	var out runOut
	_ = json.Unmarshal(b, &out)
	if code != 200 || out.ExitCode != 3 || out.Stdout != "hello\n" || out.Stderr != "oops\n" {
		t.Fatalf("run: %d %+v", code, out)
	}
}

func TestRunStopsAtTheTimeout(t *testing.T) {
	start := time.Now()
	out := Run(context.Background(), t.TempDir(), []string{"sh", "-c", "sleep 30 & sleep 30"}, 300*time.Millisecond)
	if !out.TimedOut || out.ExitCode != -1 {
		t.Fatalf("out = %+v", out)
	}
	if time.Since(start) > 7*time.Second {
		t.Fatalf("took %s: the process group wasn't stopped", time.Since(start))
	}
}

func TestRunKeepsTheEndOfLongOutput(t *testing.T) {
	out := Run(context.Background(), t.TempDir(), []string{"sh", "-c", "yes line | head -n 20000; echo LAST"}, 10*time.Second)
	if !out.Truncated || len(out.Stdout) > MaxOutput || !strings.HasSuffix(out.Stdout, "LAST\n") {
		t.Fatalf("truncated=%v len=%d end=%q", out.Truncated, len(out.Stdout), out.Stdout[len(out.Stdout)-10:])
	}
}

func TestRunNeedsACommand(t *testing.T) {
	_, ts := newServer(t)
	if code, _ := do(t, "POST", ts.URL+"/v1/run", strings.NewReader(`{"argv":[]}`)); code != 400 {
		t.Fatalf("code = %d", code)
	}
}
