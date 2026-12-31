package controller

import (
	"strconv"
	"time"
)

// Runtimes are the images a sandbox can start from, by name: callers pick a runtime, never an image, so nothing
// can make the cluster pull an image of its choosing.
var Runtimes = map[string]string{
	"node":   "node:24-alpine",
	"python": "python:3.13-slim",
	"go":     "golang:1.27-alpine",
}

const (
	ToolsPort     = 7070
	LabelApp      = "app.kubernetes.io/name"
	LabelTask     = "shipyard.dev/task"
	AnnotExpires  = "shipyard.dev/expires-at"
	AnnotRuntime  = "shipyard.dev/runtime"
	sandboxApp    = "sandbox"
	workDir       = "/work"
	repoDir       = "/work/repo"
	toolsDir      = "/tools"
	toolsBinary   = "/tools/sandbox-tools"
	sandboxUID    = 1000
	cpuLimit      = "1"
	memoryLimit   = "1Gi"
	diskLimit     = "2Gi"
	toolsDiskSize = "64Mi"
)

type PodConfig struct {
	ToolsImage      string // this service's own image; it carries the in-box tools
	ToolsPullPolicy string
	ProxyURL        string // the package proxy, e.g. http://package-proxy.sandboxes.svc:3128
}

func locked() map[string]any {
	return map[string]any{
		"allowPrivilegeEscalation": false,
		"readOnlyRootFilesystem":   true,
		"runAsNonRoot":             true,
		"capabilities":             map[string]any{"drop": []string{"ALL"}},
		"seccompProfile":           map[string]any{"type": "RuntimeDefault"},
	}
}

// podSpec is a sandbox: one task's box, with no service account token, no secrets, no host access, a read-only
// system, limits on CPU, memory and disk, and a hard time limit. Its network is set by the sandboxes namespace's
// network policy (only agent-runtime and pipeline-worker reach it; it reaches only the package proxy).
func podSpec(name, task, runtime, image string, ttl time.Duration, expires time.Time, c PodConfig) map[string]any {
	proxy := c.ProxyURL
	env := []map[string]string{
		{"name": "HOME", "value": workDir + "/home"},
		{"name": "TMPDIR", "value": workDir + "/tmp"},
		{"name": "CI", "value": "true"},
		{"name": "HTTPS_PROXY", "value": proxy}, {"name": "https_proxy", "value": proxy},
		{"name": "HTTP_PROXY", "value": proxy}, {"name": "http_proxy", "value": proxy},
		{"name": "npm_config_cache", "value": workDir + "/home/.npm"},
		{"name": "npm_config_update_notifier", "value": "false"},
		{"name": "PIP_CACHE_DIR", "value": workDir + "/home/.cache/pip"},
		{"name": "UV_CACHE_DIR", "value": workDir + "/home/.cache/uv"},
		{"name": "PYTHONDONTWRITEBYTECODE", "value": "1"},
		{"name": "GOPATH", "value": workDir + "/home/go"},
		{"name": "GOCACHE", "value": workDir + "/home/.cache/go-build"},
		{"name": "GOPROXY", "value": "https://proxy.golang.org"},
		{"name": "GOTOOLCHAIN", "value": "local"},
		{"name": "GOFLAGS", "value": "-modcacherw"},
	}
	return map[string]any{
		"apiVersion": "v1",
		"kind":       "Pod",
		"metadata": map[string]any{
			"name":        name,
			"labels":      map[string]string{LabelApp: sandboxApp, LabelTask: task},
			"annotations": map[string]string{AnnotExpires: expires.UTC().Format(time.RFC3339), AnnotRuntime: runtime},
		},
		"spec": map[string]any{
			"automountServiceAccountToken":  false,
			"enableServiceLinks":            false, // no environment variables naming the cluster's services
			"restartPolicy":                 "Never",
			"activeDeadlineSeconds":         int(ttl.Seconds()),
			"terminationGracePeriodSeconds": 5,
			"securityContext": map[string]any{
				"runAsNonRoot": true, "runAsUser": sandboxUID, "runAsGroup": sandboxUID, "fsGroup": sandboxUID,
				"seccompProfile": map[string]any{"type": "RuntimeDefault"},
			},
			// The tools come from this service's image: copied into a shared folder, then run in the runtime's image.
			"initContainers": []map[string]any{{
				"name":            "tools",
				"image":           c.ToolsImage,
				"imagePullPolicy": c.ToolsPullPolicy,
				"args":            []string{"install-tools", toolsBinary},
				"securityContext": locked(),
				"resources":       resources("50m", "32Mi", "100m", "64Mi", toolsDiskSize),
				"volumeMounts":    []map[string]any{{"name": "tools", "mountPath": toolsDir}},
			}},
			"containers": []map[string]any{{
				"name":            "box",
				"image":           image,
				"imagePullPolicy": "IfNotPresent",
				"command":         []string{toolsBinary, "tools", "--root", repoDir, "--port", strconv.Itoa(ToolsPort)},
				"env":             env,
				"ports":           []map[string]any{{"name": "tools", "containerPort": ToolsPort}},
				"readinessProbe": map[string]any{
					"httpGet": map[string]any{"path": "/healthz", "port": ToolsPort}, "periodSeconds": 2, "failureThreshold": 3,
				},
				"securityContext": locked(),
				"resources":       resources("100m", "256Mi", cpuLimit, memoryLimit, diskLimit),
				"volumeMounts": []map[string]any{
					{"name": "work", "mountPath": workDir},
					{"name": "tools", "mountPath": toolsDir, "readOnly": true},
				},
			}},
			"volumes": []map[string]any{
				{"name": "work", "emptyDir": map[string]any{"sizeLimit": diskLimit}},
				{"name": "tools", "emptyDir": map[string]any{"sizeLimit": toolsDiskSize}},
			},
		},
	}
}

func resources(cpuReq, memReq, cpuLim, memLim, disk string) map[string]any {
	return map[string]any{
		"requests": map[string]string{"cpu": cpuReq, "memory": memReq, "ephemeral-storage": "64Mi"},
		"limits":   map[string]string{"cpu": cpuLim, "memory": memLim, "ephemeral-storage": disk},
	}
}
