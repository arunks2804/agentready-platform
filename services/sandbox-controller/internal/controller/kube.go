package controller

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
	"net/url"
	"os"
	"time"
)

// Kube is the Cluster in Kubernetes, using the pod's service account. Its Role allows only pods in the sandboxes
// namespace (deploy/helm/agentready values: sandbox-controller rbac).
type Kube struct {
	base, ns, token string
	client          *http.Client
}

const saDir = "/var/run/secrets/kubernetes.io/serviceaccount"

// InCluster returns the client for namespace ns, or an error outside a cluster.
func InCluster(ns string) (*Kube, error) {
	host, port := os.Getenv("KUBERNETES_SERVICE_HOST"), os.Getenv("KUBERNETES_SERVICE_PORT")
	tok, err1 := os.ReadFile(saDir + "/token")
	ca, err2 := os.ReadFile(saDir + "/ca.crt")
	if host == "" || err1 != nil || err2 != nil {
		return nil, errors.New("not running in a cluster with a service account")
	}
	pool := x509.NewCertPool()
	pool.AppendCertsFromPEM(ca)
	return &Kube{base: "https://" + host + ":" + port, ns: ns, token: string(bytes.TrimSpace(tok)),
		client: &http.Client{Timeout: 15 * time.Second, Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12}}}}, nil
}

func (k *Kube) pods() string { return "/api/v1/namespaces/" + url.PathEscape(k.ns) + "/pods" }

func (k *Kube) do(ctx context.Context, method, path string, body any, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, k.base+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+k.token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := k.client.Do(req)
	if err != nil {
		return errors.New("couldn't reach the cluster")
	}
	defer func() { _ = res.Body.Close() }()
	b, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode == http.StatusNotFound {
		return ErrNotFound
	}
	if res.StatusCode >= 300 {
		var st struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(b, &st)
		return fmt.Errorf("cluster answered %d for %s: %s", res.StatusCode, method, st.Message)
	}
	if out != nil {
		return json.Unmarshal(b, out)
	}
	return nil
}

type kubePod struct {
	Metadata struct {
		Name              string            `json:"name"`
		Labels            map[string]string `json:"labels"`
		Annotations       map[string]string `json:"annotations"`
		DeletionTimestamp *time.Time        `json:"deletionTimestamp"`
	} `json:"metadata"`
	Status struct {
		Phase      string `json:"phase"`
		PodIP      string `json:"podIP"`
		Conditions []struct {
			Type   string `json:"type"`
			Status string `json:"status"`
		} `json:"conditions"`
	} `json:"status"`
}

func (p kubePod) pod() Pod {
	out := Pod{Name: p.Metadata.Name, Task: p.Metadata.Labels[LabelTask], Runtime: p.Metadata.Annotations[AnnotRuntime],
		Phase: p.Status.Phase, IP: p.Status.PodIP, Deleting: p.Metadata.DeletionTimestamp != nil}
	out.Expires, _ = time.Parse(time.RFC3339, p.Metadata.Annotations[AnnotExpires])
	for _, c := range p.Status.Conditions {
		if c.Type == "Ready" && c.Status == "True" {
			out.Ready = true
		}
	}
	return out
}

func (k *Kube) Create(ctx context.Context, pod map[string]any) error {
	return k.do(ctx, http.MethodPost, k.pods(), pod, nil)
}

func (k *Kube) Get(ctx context.Context, name string) (Pod, error) {
	var p kubePod
	if err := k.do(ctx, http.MethodGet, k.pods()+"/"+url.PathEscape(name), nil, &p); err != nil {
		return Pod{}, err
	}
	if p.Metadata.Labels[LabelApp] != sandboxApp {
		return Pod{}, ErrNotFound
	}
	return p.pod(), nil
}

func (k *Kube) List(ctx context.Context) ([]Pod, error) {
	var l struct {
		Items []kubePod `json:"items"`
	}
	if err := k.do(ctx, http.MethodGet, k.pods()+"?labelSelector="+url.QueryEscape(LabelApp+"="+sandboxApp), nil, &l); err != nil {
		return nil, err
	}
	out := make([]Pod, 0, len(l.Items))
	for _, p := range l.Items {
		out = append(out, p.pod())
	}
	return out, nil
}

func (k *Kube) Delete(ctx context.Context, name string) error {
	if _, err := k.Get(ctx, name); err != nil {
		return err
	}
	return k.do(ctx, http.MethodDelete, k.pods()+"/"+url.PathEscape(name)+"?gracePeriodSeconds=5", nil, nil)
}
