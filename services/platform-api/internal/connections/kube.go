package connections

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"
)

// Secrets is where keys go. The cluster implementation can only patch the named "-app" secrets, read the key-sources
// config map and restart the model gateway (see the platform-api Role in the Helm chart).
type Secrets interface {
	// SetKey puts a key in a secret; an empty value removes it.
	SetKey(ctx context.Context, secret, env, value string) error
	// Keychain lists the env names that make secrets loaded from the Keychain (no values).
	Keychain(ctx context.Context) (map[string]bool, error)
	// Restart restarts a deployment so it reads its secrets again.
	Restart(ctx context.Context, deployment string) error
}

// Kube talks to the Kubernetes API with the pod's service account.
type Kube struct {
	base, ns, token string
	client          *http.Client
}

const saDir = "/var/run/secrets/kubernetes.io/serviceaccount"

// InCluster returns the cluster client, or nil when not running in a cluster with a service account token.
func InCluster() *Kube {
	host, port := os.Getenv("KUBERNETES_SERVICE_HOST"), os.Getenv("KUBERNETES_SERVICE_PORT")
	tok, err1 := os.ReadFile(saDir + "/token")
	ca, err2 := os.ReadFile(saDir + "/ca.crt")
	ns, err3 := os.ReadFile(saDir + "/namespace")
	if host == "" || err1 != nil || err2 != nil || err3 != nil {
		return nil
	}
	pool := x509.NewCertPool()
	pool.AppendCertsFromPEM(ca)
	return &Kube{base: "https://" + host + ":" + port, ns: string(bytes.TrimSpace(ns)), token: string(bytes.TrimSpace(tok)),
		client: &http.Client{Timeout: 10 * time.Second, Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12}}}}
}

func (k *Kube) do(ctx context.Context, method, path, ctype string, body any) ([]byte, error) {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, k.base+path, rd)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+k.token)
	if ctype != "" {
		req.Header.Set("Content-Type", ctype)
	}
	res, err := k.client.Do(req)
	if err != nil {
		return nil, errors.New("couldn't reach the cluster")
	}
	defer func() { _ = res.Body.Close() }()
	out, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		// The body of a failed secret patch can echo the request, so it is never passed on.
		return nil, fmt.Errorf("cluster answered %d for %s", res.StatusCode, method)
	}
	return out, nil
}

func (k *Kube) SetKey(ctx context.Context, secret, env, value string) error {
	var patch any = map[string]any{"stringData": map[string]string{env: value}}
	if value == "" {
		patch = map[string]any{"data": map[string]any{env: nil}}
	}
	_, err := k.do(ctx, http.MethodPatch, "/api/v1/namespaces/"+k.ns+"/secrets/"+secret, "application/merge-patch+json", patch)
	return err
}

func (k *Kube) Keychain(ctx context.Context) (map[string]bool, error) {
	b, err := k.do(ctx, http.MethodGet, "/api/v1/namespaces/"+k.ns+"/configmaps/key-sources", "", nil)
	if err != nil {
		return nil, err
	}
	var cm struct {
		Data map[string]string `json:"data"`
	}
	if err := json.Unmarshal(b, &cm); err != nil {
		return nil, err
	}
	out := map[string]bool{}
	for k, v := range cm.Data {
		out[k] = v == "keychain"
	}
	return out, nil
}

func (k *Kube) Restart(ctx context.Context, deployment string) error {
	patch := map[string]any{"spec": map[string]any{"template": map[string]any{"metadata": map[string]any{"annotations": map[string]string{
		"agentready.dev/keys-changed-at": time.Now().UTC().Format(time.RFC3339)}}}}}
	_, err := k.do(ctx, http.MethodPatch, "/apis/apps/v1/namespaces/"+k.ns+"/deployments/"+deployment, "application/strategic-merge-patch+json", patch)
	return err
}
