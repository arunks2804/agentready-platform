#!/usr/bin/env bash
# Creates the cluster's secrets. Never prints a secret value.
#  - Provider keys: read from the macOS Keychain on every run (agentready-nvidia, agentready-groq, agentready-anthropic, agentready-openai).
#  - Map-tile keys, optional: agentready-maptiler, agentready-stadia, agentready-mapbox, agentready-esri,
#    agentready-thunderforest (platform-api only).
#  - Web search key, optional: agentready-tavily (web-research only). Without it, search uses DuckDuckGo.
#  - Keys added in the app (Settings → Connections) live in the "-app" secrets; this script creates them empty once
#    and never touches them again, so it never overwrites a key added in the app.
#  - key-sources (a config map) lists which keys came from the Keychain: names only, never values.
#  - Database, Keycloak admin and Grafana passwords, and the keys between services: generated once per cluster.
#  - Test-user login password: generated once and stored in the Keychain as agentready-dev-login.
set -euo pipefail
# Always act on the Shipyard cluster (k3d name: agentready), whatever the current kubectl context is.
CTX=${KUBE_CONTEXT:-k3d-agentready}

for n in data identity temporal platform observability; do
  kubectl --context "$CTX" get ns "$n" >/dev/null 2>&1 || kubectl --context "$CTX" create ns "$n" >/dev/null
done

# apply_secret NAMESPACE NAME < KEY=VALUE lines on stdin
apply_secret() {
  kubectl --context "$CTX" create secret generic "$2" -n "$1" --from-env-file=/dev/stdin --dry-run=client -o yaml | kubectl --context "$CTX" apply -f - >/dev/null
}
rand() { openssl rand -hex 24; }

if ! kubectl --context "$CTX" -n data get secret postgres-users >/dev/null 2>&1; then
  pg=$(rand); pl=$(rand); rg=$(rand); kc=$(rand); ka=$(rand); ga=$(rand)
  printf 'POSTGRES_PASSWORD=%s\nPLATFORM_DB_PASSWORD=%s\nREGISTRY_DB_PASSWORD=%s\nKEYCLOAK_DB_PASSWORD=%s\n' "$pg" "$pl" "$rg" "$kc" | apply_secret data postgres-users
  printf 'DATABASE_URL=postgres://platform:%s@postgres.data.svc:5432/platform?sslmode=disable\n' "$pl" | apply_secret platform platform-db
  printf 'DATABASE_URL=postgresql+psycopg://registry:%s@postgres.data.svc:5432/registry\n' "$rg" | apply_secret platform registry-db
  printf 'KC_DB_PASSWORD=%s\n' "$kc" | apply_secret identity keycloak-db
  printf 'KC_BOOTSTRAP_ADMIN_PASSWORD=%s\n' "$ka" | apply_secret identity keycloak-admin
  printf 'admin-user=admin\nadmin-password=%s\n' "$ga" | apply_secret observability grafana-admin
  echo "Generated database, Keycloak and Grafana passwords (stored only in cluster secrets)."
fi

sources=()
keys=""
for pair in "nvidia NVIDIA_NIM_API_KEY" "groq GROQ_API_KEY" "anthropic ANTHROPIC_API_KEY" "openai OPENAI_API_KEY"; do
  set -- $pair
  if v=$(security find-generic-password -s "agentready-$1" -w 2>/dev/null) && [ -n "$v" ]; then
    keys+="$2=$v"$'\n'
    sources+=("--from-literal=$2=keychain")
    echo "Provider $1: key found in Keychain"
  else
    echo "Provider $1: no key (agentready-$1 not in Keychain)"
  fi
done
if [ -z "$keys" ]; then
  echo "No provider keys in the Keychain; add them in Settings → Connections, or to the Keychain." >&2
  kubectl --context "$CTX" create secret generic provider-keys -n platform --dry-run=client -o yaml | kubectl --context "$CTX" apply -f - >/dev/null
else
  printf '%s' "$keys" | apply_secret platform provider-keys
fi
unset keys v
# Map-tile keys (optional): only platform-api gets them, to fetch tiles for previews.
mapkeys=""
for pair in "maptiler MAPTILER_API_KEY" "stadia STADIA_API_KEY" "mapbox MAPBOX_ACCESS_TOKEN" "esri ESRI_API_KEY" "thunderforest THUNDERFOREST_API_KEY"; do
  set -- $pair
  if v=$(security find-generic-password -s "agentready-$1" -w 2>/dev/null) && [ -n "$v" ]; then
    mapkeys+="$2=$v"$'\n'
    sources+=("--from-literal=$2=keychain")
    echo "Map provider $1: key found in Keychain"
  fi
done
if [ -z "$mapkeys" ]; then
  kubectl --context "$CTX" create secret generic map-keys -n platform --dry-run=client -o yaml | kubectl --context "$CTX" apply -f - >/dev/null
else
  printf '%s' "$mapkeys" | apply_secret platform map-keys
fi
unset mapkeys v
# Web search key (optional): only web-research gets it. Without it, search falls back to DuckDuckGo.
if v=$(security find-generic-password -s agentready-tavily -w 2>/dev/null) && [ -n "$v" ]; then
  printf 'TAVILY_API_KEY=%s\n' "$v" | apply_secret platform search-keys
  sources+=("--from-literal=TAVILY_API_KEY=keychain")
  echo "Search provider tavily: key found in Keychain"
else
  kubectl --context "$CTX" create secret generic search-keys -n platform --dry-run=client -o yaml | kubectl --context "$CTX" apply -f - >/dev/null
  echo "Search provider tavily: no key (agentready-tavily not in Keychain); web search uses DuckDuckGo"
fi
unset v
# GitHub key (optional): only pipeline-worker gets it (its git broker opens pull requests; sandboxes never see it).
if v=$(security find-generic-password -s agentready-github -w 2>/dev/null) && [ -n "$v" ]; then
  printf 'GITHUB_TOKEN=%s\n' "$v" | apply_secret platform github
  sources+=("--from-literal=GITHUB_TOKEN=keychain")
  echo "GitHub: key found in Keychain"
else
  kubectl --context "$CTX" create secret generic github -n platform --dry-run=client -o yaml | kubectl --context "$CTX" apply -f - >/dev/null
  echo "GitHub: no key (agentready-github not in Keychain); add one in Settings → Connections for the code stages"
fi
unset v

# Keys between services, generated once per cluster: gateway-admin lets platform-api (and nobody else) change
# spending in the model gateway; sandbox-key lets pipeline-worker (and nobody else) use the sandbox service.
kubectl --context "$CTX" -n platform get secret gateway-admin >/dev/null 2>&1 || printf 'GATEWAY_ADMIN_TOKEN=%s\n' "$(rand)" | apply_secret platform gateway-admin
kubectl --context "$CTX" -n platform get secret sandbox-key >/dev/null 2>&1 || printf 'SANDBOX_KEY=%s\n' "$(rand)" | apply_secret platform sandbox-key

# Secrets for keys added in the app: created empty once, never overwritten here.
for s in provider-keys-app map-keys-app github-app search-keys-app; do
  kubectl --context "$CTX" -n platform get secret "$s" >/dev/null 2>&1 || kubectl --context "$CTX" create secret generic "$s" -n platform >/dev/null
done
# Which keys came from the Keychain (names only), for Settings → Connections.
kubectl --context "$CTX" create configmap key-sources -n platform ${sources[@]+"${sources[@]}"} --dry-run=client -o yaml | kubectl --context "$CTX" apply -f - >/dev/null
kubectl --context "$CTX" -n platform get deploy platform-api >/dev/null 2>&1 && kubectl --context "$CTX" -n platform rollout restart deploy/platform-api >/dev/null || true

# Pick up changed keys if the gateway and search service are already running.
kubectl --context "$CTX" -n platform get deploy model-gateway >/dev/null 2>&1 && kubectl --context "$CTX" -n platform rollout restart deploy/model-gateway >/dev/null || true
kubectl --context "$CTX" -n platform get deploy web-research >/dev/null 2>&1 && kubectl --context "$CTX" -n platform rollout restart deploy/web-research >/dev/null || true
kubectl --context "$CTX" -n platform get deploy pipeline-worker >/dev/null 2>&1 && kubectl --context "$CTX" -n platform rollout restart deploy/pipeline-worker >/dev/null || true

if ! security find-generic-password -s agentready-dev-login -w >/dev/null 2>&1; then
  security add-generic-password -a agentready -s agentready-dev-login -w "$(openssl rand -base64 18 | tr -d '/+=')" -U
  echo "Generated the test-user password; read it with: security find-generic-password -s agentready-dev-login -w"
fi
