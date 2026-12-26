#!/usr/bin/env bash
# Installs or upgrades the platform. --local builds images on this machine and imports them into k3d.
set -euo pipefail
# Always act on the Shipyard cluster (k3d name: agentready), whatever the current kubectl context is.
CTX=${KUBE_CONTEXT:-k3d-agentready}
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
cluster=${CLUSTER:-agentready}
args=()

if [ "${1:-}" = "--local" ]; then
  echo "Building images…"
  docker build -q -t agentready/web:dev apps/web >/dev/null
  docker build -q -t agentready/platform-api:dev services/platform-api >/dev/null
  docker build -q -t agentready/pipeline-worker:dev services/pipeline-worker >/dev/null
  docker build -q -t agentready/agent-runtime:dev -f services/agent-runtime/Dockerfile . >/dev/null
  docker build -q -t agentready/model-gateway:dev services/model-gateway >/dev/null
  docker build -q -t agentready/web-research:dev services/web-research >/dev/null
  echo "Importing images into k3d…"
  k3d image import -c "$cluster" agentready/web:dev agentready/platform-api:dev agentready/pipeline-worker:dev \
    agentready/agent-runtime:dev agentready/model-gateway:dev agentready/web-research:dev >/dev/null
  for s in web platform-api pipeline-worker agent-runtime model-gateway web-research; do
    args+=(--set "$s.image.repository=agentready/$s" --set "$s.image.tag=dev" --set "$s.image.pullPolicy=Never")
  done
else
  tag=${TAG:-main}
  for s in web platform-api pipeline-worker agent-runtime model-gateway web-research; do args+=(--set "$s.image.tag=$tag"); done
fi

helm --kube-context "$CTX" dependency build deploy/helm/agentready >/dev/null
echo "Installing the platform…"
helm --kube-context "$CTX" upgrade --install agentready deploy/helm/agentready -n platform --wait --timeout 5m "${args[@]}" >/dev/null
# With a fixed local tag, restart so pods pick up the new images.
[ "${1:-}" = "--local" ] && kubectl --context "$CTX" -n platform rollout restart deploy -l app.kubernetes.io/part-of=agentready >/dev/null \
  && kubectl --context "$CTX" -n platform rollout status deploy -l app.kubernetes.io/part-of=agentready --timeout 3m >/dev/null
echo "Platform ready: http://localhost:8080"
