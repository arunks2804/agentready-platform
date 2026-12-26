#!/usr/bin/env bash
# Installs shared infrastructure into the k3d cluster. Idempotent.
set -euo pipefail
# Always act on the Shipyard cluster (k3d name: agentready), whatever the current kubectl context is.
CTX=${KUBE_CONTEXT:-k3d-agentready}
cd "$(dirname "$0")/../helm"

echo "PostgreSQL…"
helm --kube-context "$CTX" upgrade --install postgres ./postgres -n data --wait --timeout 5m >/dev/null
echo "Temporal…"
helm --kube-context "$CTX" upgrade --install temporal ./temporal -n temporal --wait --timeout 5m >/dev/null
echo "Keycloak (first start takes a minute or two)…"
helm --kube-context "$CTX" upgrade --install keycloak ./keycloak -n identity --wait --timeout 10m >/dev/null

echo "Setting test users, their roles and passwords from the Keychain…"
# "name:role1,role2" per user. The realm is imported only on first start, so users and roles added later are created here.
users=$(helm --kube-context "$CTX" get values keycloak -n identity --all -o json | python3 -c 'import json,sys; print(" ".join(u["username"]+":"+",".join(u["roles"]) for u in json.load(sys.stdin)["users"]))')
admin=$(kubectl --context "$CTX" -n identity get secret keycloak-admin -o jsonpath='{.data.KC_BOOTSTRAP_ADMIN_PASSWORD}' | base64 -d)
login=$(security find-generic-password -s agentready-dev-login -w)
# Passwords go over stdin, not on a command line.
printf '%s\n%s\n' "$admin" "$login" | kubectl --context "$CTX" -n identity exec -i deploy/keycloak -- bash -c '
  set -e; read -r A; read -r P
  kc=/opt/keycloak/bin/kcadm.sh
  $kc config credentials --server http://localhost:8080/auth --realm master --user admin --password "$A" >/dev/null
  # The name on the sign-in page (the realm id stays "agentready").
  $kc update realms/agentready -s displayName=Shipyard -s displayNameHtml=Shipyard >/dev/null
  for spec in '"$users"'; do
    u=${spec%%:*}; roles=${spec#*:}
    for r in ${roles//,/ }; do $kc get "roles/$r" -r agentready >/dev/null 2>&1 || $kc create roles -r agentready -s name="$r" >/dev/null; done
    found=$($kc get users -r agentready -q exact=true -q username="$u" --fields id)
    if [[ $found != *id* ]]; then
      $kc create users -r agentready -s username="$u" -s enabled=true -s firstName="${u^}" -s lastName=Test \
        -s email="$u@agentready.test" -s emailVerified=true >/dev/null
    fi
    for r in ${roles//,/ }; do $kc add-roles -r agentready --uusername "$u" --rolename "$r" >/dev/null; done
    $kc set-password -r agentready --username "$u" --new-password "$P" >/dev/null
  done'
unset admin login

echo "Monitoring (Prometheus, Grafana)…"
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts >/dev/null 2>&1 || true
helm repo add grafana https://grafana.github.io/helm-charts >/dev/null 2>&1 || true
helm repo update prometheus-community grafana >/dev/null
helm --kube-context "$CTX" upgrade --install prometheus prometheus-community/prometheus -n observability --wait --timeout 5m \
  -f ../k3d/values-prometheus.yaml >/dev/null
helm --kube-context "$CTX" upgrade --install grafana grafana/grafana -n observability --wait --timeout 5m \
  -f ../k3d/values-grafana.yaml >/dev/null
echo "Infrastructure ready."
