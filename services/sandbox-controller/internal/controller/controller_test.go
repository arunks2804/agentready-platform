package controller

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeCluster struct {
	mu      sync.Mutex
	pods    map[string]Pod
	created []map[string]any
}

func (f *fakeCluster) Create(_ context.Context, pod map[string]any) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	meta := pod["metadata"].(map[string]any)
	name := meta["name"].(string)
	ann := meta["annotations"].(map[string]string)
	exp, _ := time.Parse(time.RFC3339, ann[AnnotExpires])
	f.pods[name] = Pod{Name: name, Task: meta["labels"].(map[string]string)[LabelTask], Runtime: ann[AnnotRuntime], Phase: "Pending", Expires: exp}
	f.created = append(f.created, pod)
	return nil
}

func (f *fakeCluster) Get(_ context.Context, name string) (Pod, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p, ok := f.pods[name]
	if !ok {
		return Pod{}, ErrNotFound
	}
	return p, nil
}

func (f *fakeCluster) List(context.Context) ([]Pod, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []Pod
	for _, p := range f.pods {
		out = append(out, p)
	}
	return out, nil
}

func (f *fakeCluster) Delete(_ context.Context, name string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.pods[name]; !ok {
		return ErrNotFound
	}
	delete(f.pods, name)
	return nil
}

const testKey = "test-sandbox-key"

var now = time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)

func setup(t *testing.T) (*fakeCluster, *Server, *httptest.Server) {
	t.Helper()
	fc := &fakeCluster{pods: map[string]Pod{}}
	s := &Server{Cluster: fc, Key: testKey, Now: func() time.Time { return now }, Pods: PodConfig{ToolsImage: "tools:dev", ToolsPullPolicy: "Never", ProxyURL: "http://package-proxy:3128"}}
	routes := s.Routes()
	// The tests below call as pipeline-worker does, with the key; TestTheKeyIsRequired calls without it.
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Header.Set("Authorization", "Bearer "+testKey)
		routes.ServeHTTP(w, r)
	}))
	t.Cleanup(ts.Close)
	return fc, s, ts
}

func post(t *testing.T, url, body string) (int, map[string]any) {
	t.Helper()
	res, err := http.Post(url, "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	b, _ := io.ReadAll(res.Body)
	var out map[string]any
	_ = json.Unmarshal(b, &out)
	return res.StatusCode, out
}

func TestCreateMakesALockedDownPod(t *testing.T) {
	fc, _, ts := setup(t)
	code, out := post(t, ts.URL+"/v1/sandboxes", `{"task":"story-42","runtime":"node","ttl_minutes":30}`)
	if code != 201 || out["status"] != "starting" || !strings.HasPrefix(out["id"].(string), "sbx-") {
		t.Fatalf("create: %d %v", code, out)
	}
	b, _ := json.Marshal(fc.created[0])
	pod := string(b)
	for _, want := range []string{
		`"automountServiceAccountToken":false`, `"enableServiceLinks":false`, `"activeDeadlineSeconds":1800`,
		`"runAsNonRoot":true`, `"readOnlyRootFilesystem":true`, `"allowPrivilegeEscalation":false`, `"drop":["ALL"]`,
		`"RuntimeDefault"`, `"image":"node:24-alpine"`, `"memory":"1Gi"`, `"HTTPS_PROXY","value":"http://package-proxy:3128"`,
	} {
		if !strings.Contains(pod, want) {
			t.Errorf("pod is missing %s", want)
		}
	}
	for _, never := range []string{"hostNetwork", "hostPath", "privileged", "secretKeyRef", "envFrom", "serviceAccountName"} {
		if strings.Contains(pod, never) {
			t.Errorf("pod has %s", never)
		}
	}
}

func TestCreateRefusesUnknownRuntimesAndBadTasks(t *testing.T) {
	_, _, ts := setup(t)
	for _, body := range []string{
		`{"task":"story-1","runtime":"ubuntu"}`,
		`{"task":"story-1","runtime":"evil/image:latest"}`,
		`{"task":"Story 1!","runtime":"node"}`,
		`{"task":"story-1","runtime":"node","ttl_minutes":-1}`,
	} {
		if code, _ := post(t, ts.URL+"/v1/sandboxes", body); code != 400 {
			t.Errorf("%s: code %d, want 400", body, code)
		}
	}
}

func TestLongTimesAreCapped(t *testing.T) {
	fc, _, ts := setup(t)
	post(t, ts.URL+"/v1/sandboxes", `{"task":"t","runtime":"go","ttl_minutes":10000}`)
	b, _ := json.Marshal(fc.created[0])
	if !strings.Contains(string(b), `"activeDeadlineSeconds":7200`) {
		t.Fatal("ttl wasn't capped at two hours")
	}
}

func TestOnlyTwoRunAtOnce(t *testing.T) {
	_, _, ts := setup(t)
	for i := 0; i < MaxSandboxes; i++ {
		if code, _ := post(t, ts.URL+"/v1/sandboxes", `{"task":"t","runtime":"python"}`); code != 201 {
			t.Fatalf("create %d: %d", i, code)
		}
	}
	if code, _ := post(t, ts.URL+"/v1/sandboxes", `{"task":"t","runtime":"python"}`); code != 429 {
		t.Fatalf("third sandbox: %d, want 429", code)
	}
}

func TestReadyGivesTheAddress(t *testing.T) {
	fc, _, ts := setup(t)
	_, out := post(t, ts.URL+"/v1/sandboxes", `{"task":"t","runtime":"node"}`)
	id := out["id"].(string)
	p := fc.pods[id]
	p.Phase, p.Ready, p.IP = "Running", true, "10.42.0.9"
	fc.pods[id] = p
	res, _ := http.Get(ts.URL + "/v1/sandboxes/" + id)
	var got sandbox
	_ = json.NewDecoder(res.Body).Decode(&got)
	_ = res.Body.Close()
	if got.Status != "ready" || got.Address != "http://10.42.0.9:7070" {
		t.Fatalf("got %+v", got)
	}
}

func TestOnlySandboxesCanBeReadOrDeleted(t *testing.T) {
	fc, _, ts := setup(t)
	fc.pods["package-proxy-abc"] = Pod{Name: "package-proxy-abc", Phase: "Running"}
	req, _ := http.NewRequest("DELETE", ts.URL+"/v1/sandboxes/package-proxy-abc", nil)
	res, _ := http.DefaultClient.Do(req)
	_ = res.Body.Close()
	if res.StatusCode != 404 {
		t.Fatalf("delete: %d", res.StatusCode)
	}
	if _, ok := fc.pods["package-proxy-abc"]; !ok {
		t.Fatal("the proxy's pod was deleted")
	}
}

func TestReapRemovesExpiredAndEnded(t *testing.T) {
	fc, s, _ := setup(t)
	fc.pods["sbx-000000000001"] = Pod{Name: "sbx-000000000001", Phase: "Running", Expires: now.Add(-time.Minute)}
	fc.pods["sbx-000000000002"] = Pod{Name: "sbx-000000000002", Phase: "Failed", Expires: now.Add(time.Hour)}
	fc.pods["sbx-000000000003"] = Pod{Name: "sbx-000000000003", Phase: "Running", Expires: now.Add(time.Hour)}
	fc.pods["package-proxy-abc"] = Pod{Name: "package-proxy-abc", Phase: "Failed"}
	s.Reap(context.Background())
	if len(fc.pods) != 2 || fc.pods["sbx-000000000003"].Name == "" || fc.pods["package-proxy-abc"].Name == "" {
		t.Fatalf("left %v", fc.pods)
	}
}

func TestTheKeyIsRequired(t *testing.T) {
	fc, s, _ := setup(t)
	bare := httptest.NewServer(s.Routes())
	t.Cleanup(bare.Close)
	for _, key := range []string{"", "Bearer wrong", testKey} {
		req, _ := http.NewRequest("POST", bare.URL+"/v1/sandboxes", strings.NewReader(`{"task":"t","runtime":"node"}`))
		if key != "" {
			req.Header.Set("Authorization", key)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != http.StatusUnauthorized {
			t.Errorf("key %q: got %d, want 401", key, res.StatusCode)
		}
	}
	if len(fc.created) != 0 {
		t.Fatal("a pod was created without the key")
	}
	empty := httptest.NewServer((&Server{Cluster: fc}).Routes())
	t.Cleanup(empty.Close)
	res, err := http.Get(empty.URL + "/v1/sandboxes")
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusUnauthorized {
		t.Errorf("no key configured: got %d, want 401", res.StatusCode)
	}
	if res, _ := http.Get(bare.URL + "/healthz"); res == nil || res.StatusCode != 200 {
		t.Error("health check needs no key")
	}
}

func TestCreatesAtTheSameMomentKeepTheLimit(t *testing.T) {
	fc, _, ts := setup(t)
	var wg sync.WaitGroup
	for range 6 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res, err := http.Post(ts.URL+"/v1/sandboxes", "application/json", strings.NewReader(`{"task":"story-1","runtime":"node"}`))
			if err == nil {
				_ = res.Body.Close()
			}
		}()
	}
	wg.Wait()
	if n := len(fc.created); n != MaxSandboxes {
		t.Fatalf("%d boxes created at once, want %d", n, MaxSandboxes)
	}
}
