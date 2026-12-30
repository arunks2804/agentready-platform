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
  docker build -q -t agentready/sandbox-controller:dev services/sandbox-controller >/dev/null
  echo "Importing images into k3d…"
  k3d image import -c "$cluster" agentready/web:dev agentready/platform-api:dev agentready/pipeline-worker:dev \
    agentready/agent-runtime:dev agentready/model-gateway:dev agentready/web-research:dev agentready/sandbox-controller:dev >/dev/null
  for s in web platform-api pipeline-worker agent-runtime model-gateway web-research sandbox-controller; do
    args+=(--set "$s.image.repository=agentready/$s" --set "$s.image.tag=dev" --set "$s.image.pullPolicy=Never")
  done
  # Sandboxes start from the controller's own image, which carries the in-sandbox tools.
  args+=(--set sandbox-controller.env.TOOLS_IMAGE=agentready/sandbox-controller:dev --set sandbox-controller.env.TOOLS_PULL_POLICY=Never)
else
  # Pin to the exact commit's images (CI tags each by its commit), never the moving "main" tag.
  tag=${TAG:-$(git rev-parse HEAD)}
  for s in web platform-api pipeline-worker agent-runtime model-gateway web-research sandbox-controller; do args+=(--set "$s.image.tag=$tag"); done
  args+=(--set "sandbox-controller.env.TOOLS_IMAGE=ghcr.io/arunks2804/agentready-platform/sandbox-controller:$tag")
fi

api=()
# The API server's own addresses, so the network rules allow only those (never port 6443 anywhere).
for ip in $(kubectl --context "$CTX" get endpointslices -n default -l kubernetes.io/service-name=kubernetes \
  -o jsonpath='{.items[*].endpoints[*].addresses[*]}'); do api+=("$ip/32"); done
[ "${#api[@]}" -gt 0 ] || { echo "couldn't find the Kubernetes API server's address" >&2; exit 1; }
args+=(--set "kubeAPI.cidrs={$(IFS=,; echo "${api[*]}")}")

helm --kube-context "$CTX" dependency build deploy/helm/agentready >/dev/null
echo "Installing the platform…"
# The gateway updates by stopping first (singleCopy). A gateway installed before that still carries rolling-update
# settings, which Kubernetes won't mix with Recreate: switch it over once (this doesn't restart it).
if [ "$(kubectl --context "$CTX" -n platform get deploy model-gateway -o jsonpath='{.spec.strategy.type}' 2>/dev/null)" = "RollingUpdate" ]; then
  kubectl --context "$CTX" -n platform patch deploy model-gateway --type=json \
    -p='[{"op":"remove","path":"/spec/strategy/rollingUpdate"},{"op":"replace","path":"/spec/strategy/type","value":"Recreate"}]' >/dev/null
fi
helm --kube-context "$CTX" upgrade --install agentready deploy/helm/agentready -n platform --wait --timeout 5m "${args[@]}" >/dev/null
# With a fixed local tag, restart so pods pick up the new images.
[ "${1:-}" = "--local" ] && kubectl --context "$CTX" -n platform rollout restart deploy -l app.kubernetes.io/part-of=agentready >/dev/null \
  && kubectl --context "$CTX" -n sandboxes rollout restart deploy/package-proxy >/dev/null \
  && kubectl --context "$CTX" -n platform rollout status deploy -l app.kubernetes.io/part-of=agentready --timeout 3m >/dev/null
echo "Platform ready: http://localhost:8080"
