package activities

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/gitbroker"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/sandbox"
)

// route sends each request to the fake for its host, so the sandbox's real address shape can be used.
type route map[string]http.Handler

func (r route) RoundTrip(req *http.Request) (*http.Response, error) {
	rec := httptest.NewRecorder()
	h, ok := r[req.URL.Host]
	if !ok {
		rec.WriteHeader(http.StatusBadGateway)
	} else {
		h.ServeHTTP(rec, req)
	}
	return rec.Result(), nil
}

const boxAddr = "http://10.42.0.9:7070"

type fakeWorld struct {
	mu      sync.Mutex
	started int
	stopped []string
	loaded  [][]byte
	strip   []bool
	inBox   []byte // what the box hands back on collect
	saved   map[string][2][]byte
}

func (w *fakeWorld) SaveBox(_ context.Context, run, story string, info, tgz []byte) error {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.saved[run+"/"+story] = [2][]byte{info, tgz}
	return nil
}

func (w *fakeWorld) WillCreate(context.Context, string) error            { return nil }
func (w *fakeWorld) Forget(context.Context, string) error                { return nil }
func (w *fakeWorld) Created(context.Context, string, int64) error        { return nil }
func (w *fakeWorld) IsOurs(context.Context, string, int64) (bool, error) { return true, nil }

func (w *fakeWorld) LoadBox(_ context.Context, run, story string) ([]byte, []byte, bool, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	v, ok := w.saved[run+"/"+story]
	return v[0], v[1], ok, nil
}

func tgzOf(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	for name, body := range files {
		_ = tw.WriteHeader(&tar.Header{Name: name, Mode: 0o644, Size: int64(len(body)), Typeflag: tar.TypeReg})
		_, _ = io.WriteString(tw, body)
	}
	_ = tw.Close()
	_ = gz.Close()
	return buf.Bytes()
}

func world(t *testing.T) (*Code, *fakeWorld) {
	t.Helper()
	w := &fakeWorld{saved: map[string][2][]byte{}}
	ctl := http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		w.mu.Lock()
		defer w.mu.Unlock()
		switch r.Method {
		case "POST":
			w.started++
			rw.WriteHeader(201)
			_, _ = io.WriteString(rw, `{"id":"sbx-0123456789ab","status":"starting"}`)
		case "GET":
			_, _ = io.WriteString(rw, `{"id":"sbx-0123456789ab","status":"ready","address":"`+boxAddr+`"}`)
		case "DELETE":
			w.stopped = append(w.stopped, strings.TrimPrefix(r.URL.Path, "/v1/sandboxes/"))
			rw.WriteHeader(204)
		}
	})
	box := http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		w.mu.Lock()
		defer w.mu.Unlock()
		if r.Method == "PUT" {
			b, _ := io.ReadAll(r.Body)
			w.loaded = append(w.loaded, b)
			w.strip = append(w.strip, r.URL.Query().Get("strip") == "1")
			_, _ = io.WriteString(rw, `{"files":0}`)
			return
		}
		_, _ = rw.Write(w.inBox)
	})
	client := &sandbox.Client{Controller: "http://ctl", Key: "k", HTTP: &http.Client{Transport: route{"ctl": ctl, "10.42.0.9:7070": box}}, Poll: time.Millisecond}
	return &Code{Git: gitbroker.New(""), Sandboxes: client, Boxes: w}, w
}

func TestWithoutGitHubABoxStartsEmptyAndTheChangeIsKept(t *testing.T) {
	c, w := world(t)
	info, err := c.PrepareBox(t.Context(), PrepareBoxInput{RunID: "1234abcd-0000", StoryID: "S-1", Runtime: "node", Repo: "fitness", NewRepo: true})
	if err != nil {
		t.Fatal(err)
	}
	if info.GitHub || info.Address != boxAddr || !strings.Contains(info.Note, "GitHub isn't connected") {
		t.Fatalf("info %+v", info)
	}
	if !bytes.Equal(w.loaded[0], EmptyTarGz()) || w.strip[0] {
		t.Fatal("a new product without GitHub starts from an empty repository")
	}
	w.inBox = tgzOf(t, map[string]string{"src/a.js": "export const a = 1\n", "package.json": "{}"})
	if err := c.SaveBox(t.Context(), SaveBoxInput{RunID: "1234abcd-0000", StoryID: "S-1", Info: info}); err != nil {
		t.Fatal(err)
	}
	if saved := w.saved["1234abcd-0000/S-1"]; strings.Contains(string(saved[0]), "sbx-") || strings.Contains(string(saved[0]), "10.42") {
		t.Fatalf("the saved info keeps no box id or address: %s", saved[0])
	}
	out, err := c.FinishCode(t.Context(), FinishCodeInput{RunID: "1234abcd-0000", StoryID: "S-1", Info: info, Attempt: 1, Title: "S-1: List"})
	if err != nil {
		t.Fatal(err)
	}
	if out.PR != nil || len(out.ChangeFiles) != 2 || out.ChangeFiles[1].Path != "src/a.js" || out.ChangeFiles[1].Content != "export const a = 1\n" {
		t.Fatalf("change %+v", out.ChangeFiles)
	}
}

func TestAnEndedBoxIsReplacedFromTheSavedFiles(t *testing.T) {
	c, w := world(t)
	saved := tgzOf(t, map[string]string{"src/a.js": "x"})
	_ = w.SaveBox(t.Context(), "r1", "S-2", []byte(`{"runtime":"node","repo":"fitness","note":"n"}`), saved)
	old := &BoxInfo{ID: "sbx-aaaaaaaaaaaa", Address: "http://10.42.0.7:7070"}
	info, err := c.PrepareBox(t.Context(), PrepareBoxInput{RunID: "r1", StoryID: "S-2", Runtime: "node", Repo: "fitness", Current: old})
	if err != nil {
		t.Fatal(err)
	}
	if info.ID != "sbx-0123456789ab" || info.Repo != "fitness" || info.Note != "n" {
		t.Fatalf("info %+v", info)
	}
	if !bytes.Equal(w.loaded[0], saved) || w.strip[0] {
		t.Fatal("the new box gets the saved files as they were")
	}
	if len(w.stopped) != 1 || w.stopped[0] != "sbx-aaaaaaaaaaaa" {
		t.Fatalf("the old box is removed: %v", w.stopped)
	}
}

func TestAReadyBoxIsKept(t *testing.T) {
	c, w := world(t)
	cur := &BoxInfo{ID: "sbx-0123456789ab", Address: boxAddr, Repo: "fitness"}
	info, err := c.PrepareBox(t.Context(), PrepareBoxInput{RunID: "r1", StoryID: "S-1", Current: cur})
	if err != nil || info.ID != cur.ID || info.Address != cur.Address || w.started != 0 {
		t.Fatalf("info %+v err %v started %d", info, err, w.started)
	}
}

func TestPrepareBoxChecksItsInput(t *testing.T) {
	c, _ := world(t)
	if _, err := c.PrepareBox(t.Context(), PrepareBoxInput{RunID: "r1", StoryID: "../x"}); err == nil {
		t.Fatal("a bad story id was accepted")
	}
	c.Git = gitbroker.New("token")
	if _, err := c.PrepareBox(t.Context(), PrepareBoxInput{RunID: "r1", StoryID: "S-1", Repo: "a/b/c"}); err == nil || !strings.Contains(err.Error(), "not a repository") {
		t.Fatalf("err = %v", err)
	}
}

func TestABoxTooBigToKeepSaysSoClearly(t *testing.T) {
	c, w := world(t)
	info, err := c.PrepareBox(t.Context(), PrepareBoxInput{RunID: "1234abcd-0000", StoryID: "S-1", Runtime: "node", Repo: "fitness"})
	if err != nil {
		t.Fatal(err)
	}
	w.inBox = make([]byte, maxSaved+1)
	err = c.SaveBox(t.Context(), SaveBoxInput{RunID: "1234abcd-0000", StoryID: "S-1", Info: info})
	if err == nil || !strings.Contains(err.Error(), "more than the 50 MB") {
		t.Fatalf("err = %v", err)
	}
	if _, ok := w.saved["1234abcd-0000/S-1"]; ok {
		t.Fatal("nothing is saved")
	}
}
