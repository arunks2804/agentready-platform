# Shipyard — run `make help`
SHELL := /bin/bash
# Prefer Homebrew Node 24 when present (Vite needs Node 20.19+).
export PATH := $(if $(wildcard /opt/homebrew/opt/node@24/bin),/opt/homebrew/opt/node@24/bin:,)$(PATH)
CLUSTER ?= agentready
KUBE_CONTEXT ?= k3d-$(CLUSTER)
export KUBE_CONTEXT
# make up/deploy build images locally until CI publishes them; LOCAL= uses registry images.
LOCAL ?= 1
GO_SERVICES := platform-api pipeline-worker sandbox-controller
PY_SERVICES := agent-runtime model-gateway web-research

.PHONY: help
help: ## List targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-16s\033[0m %s\n",$$1,$$2}'

## ---------- local platform ----------
.PHONY: up down secrets deploy status
up: cluster secrets infra deploy ## Create cluster, load secrets, install infra and platform
	@$(MAKE) --no-print-directory status

cluster: ## Create the k3d cluster (idempotent)
	@k3d cluster list $(CLUSTER) >/dev/null 2>&1 || k3d cluster create --config deploy/k3d/cluster.yaml

down: ## Delete the k3d cluster
	k3d cluster delete $(CLUSTER)

secrets: ## Load provider keys from the macOS Keychain into a Kubernetes secret
	@deploy/k3d/load-secrets.sh

infra: ## Install shared infrastructure (PostgreSQL, NATS, Temporal, Keycloak, monitoring)
	@deploy/k3d/install-infra.sh

deploy: ## Install or upgrade the platform (LOCAL=1 builds images locally)
	@deploy/k3d/deploy.sh $(if $(LOCAL),--local,)

status: ## Show pods and URLs
	@kubectl --context $(KUBE_CONTEXT) get pods -A | grep -Ev 'kube-system'; echo
	@echo "Web:      http://localhost:8080   (test users: priya=pm, tom=tech-lead, olga=service-owner, sara=sre, ada=platform-admin, val=viewer)"
	@echo "Password: security find-generic-password -s agentready-dev-login -w"
	@echo "Temporal: http://temporal.localhost:8080"
	@echo "Grafana:  http://grafana.localhost:8080  (admin password: kubectl --context $(KUBE_CONTEXT) -n observability get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d)"

## ---------- quality ----------
.PHONY: lint test lint-go lint-py lint-web lint-contracts lint-charts test-go test-py test-web e2e
lint: lint-go lint-py lint-web lint-contracts lint-charts ## Lint everything

test: test-go test-py test-web ## Unit tests for every language

lint-go:
	@for s in $(GO_SERVICES); do (cd services/$$s && go vet ./...) || exit 1; done

lint-py:
	@for s in $(PY_SERVICES); do (cd services/$$s && uv run ruff check . && uv run ruff format --check .) || exit 1; done

lint-web:
	@cd apps/web && npm run lint && npm run typecheck

lint-contracts:
	@npx --yes @redocly/cli@2 lint contracts/openapi/*.yaml

lint-charts:
	@helm dependency build deploy/helm/agentready >/dev/null
	@for c in deploy/helm/*/; do helm lint $$c --quiet || exit 1; done

test-go:
	@for s in $(GO_SERVICES); do (cd services/$$s && go test $(if $(SHORT),-short,) ./...) || exit 1; done

test-py:
	@for s in $(PY_SERVICES); do (cd services/$$s && uv run pytest -q) || exit 1; done

test-web:
	@cd apps/web && npm test -- --run

e2e: ## Playwright end-to-end tests against the local cluster (test-user password from the Keychain)
	@cd e2e && npm ci --silent && npx playwright install chromium >/dev/null
	@cd e2e && E2E_PASSWORD="$$(security find-generic-password -s agentready-dev-login -w)" npx playwright test
