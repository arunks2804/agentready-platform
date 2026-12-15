---
name: deploy-local
description: Build and deploy the platform to the local k3d cluster and check it is healthy.
---

# deploy-local

1. If there is no cluster, run `make up` (creates the cluster, loads secrets from the Keychain, installs infrastructure and the platform).
2. Otherwise `make deploy LOCAL=1` builds images, imports them into k3d and upgrades the Helm release.
3. Check: `kubectl get pods -n platform` all Ready; `curl` each service's `/healthz` through the ingress.
4. On failure: `kubectl describe pod` and `kubectl logs` for the failing pod; check memory with `kubectl top pods -A`.
