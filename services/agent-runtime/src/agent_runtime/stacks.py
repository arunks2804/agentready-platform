"""Fixed starting points for a new repository, one per stack, written by code (docs/plans/lean-flow.md).

Each gives a build file, test and lint commands, one passing test, a README, AGENTS.md, a .gitignore and a CI
workflow. The CI file isn't committed by Shipyard (the git broker refuses CI files in pull requests): a person adds
it once per repository, so it comes back separately as `ci`.

`handlers` generates, from the story's endpoints in openapi.yaml, the handler files the logic step fills in: the
routes and types come from the contract, so the model writes only what happens inside each handler."""

from __future__ import annotations

import json
import re

AGENTS_MD = """# Rules for agents

- The contract files are the source of truth: `openapi.yaml` (the API) and `db/schema.sql` (the database). Change
  them first, in the same pull request, when a story needs a new endpoint or column.
- Each story is one pull request: its code, its tests, nothing else.
- Every change keeps `{test}` and `{lint}` passing. Add a test for each acceptance criterion.
- No secrets in code or config: read them from the environment.
- CI files and code owners are changed by people only.
"""

GITIGNORE = {
    "node": "node_modules/\ndist/\ncoverage/\n.env\n",
    "python": "__pycache__/\n.venv/\n.pytest_cache/\n.env\n",
    "go": "/bin/\n/app\n.env\n",
}

CMDS = {
    "node": ("npm test", "npm run lint"),
    "python": ("python -m pytest -q", "python -m compileall -q ."),
    "go": ("go test ./...", "go vet ./..."),
}

CI = {
    "node": "      - uses: actions/setup-node@v4\n        with: {node-version: 22}\n"
    "      - run: npm ci || npm install\n      - run: npm run lint\n      - run: npm test\n",
    "python": "      - uses: actions/setup-python@v5\n        with: {python-version: '3.12'}\n"
    "      - run: pip install -r requirements.txt\n      - run: python -m compileall -q .\n"
    "      - run: python -m pytest -q\n",
    "go": "      - uses: actions/setup-go@v5\n        with: {go-version: stable}\n      - run: go vet ./...\n"
    "      - run: go test ./...\n",
}

_SLUG = re.compile(r"[^a-z0-9]+")


def slug(text: str) -> str:
    return _SLUG.sub("-", text.lower()).strip("-")[:60] or "app"


def ci_file(runtime: str) -> dict:
    body = (
        "name: ci\non:\n  pull_request:\n  push:\n    branches: [main]\npermissions:\n  contents: read\n"
        "jobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n" + CI[runtime]
    )
    return {"path": ".github/workflows/ci.yml", "content": body}


def _node(name: str) -> dict[str, str]:
    pkg = {
        "name": slug(name),
        "version": "0.1.0",
        "private": True,
        "type": "module",
        "scripts": {
            "start": "node src/server.js",
            "test": "node --test",
            "lint": "node --check src/server.js && node --check src/app.js && node --check src/routes.js",
        },
    }
    return {
        "package.json": json.dumps(pkg, indent=2) + "\n",
        "src/routes.js": (
            "// Generated from openapi.yaml by Shipyard; each story adds its endpoints here.\n"
            "import { health } from './handlers/health.js';\n\n"
            "export const routes = {\n  'GET /health': health,\n};\n"
        ),
        "src/handlers/health.js": (
            "export async function health() {\n  return { status: 200, body: { ok: true } };\n}\n"
        ),
        "src/app.js": (
            "import { routes } from './routes.js';\n\n"
            "// The handler for a request, or undefined (404).\n"
            "export function handle(method, path) {\n  return routes[`${method} ${path}`];\n}\n"
        ),
        "src/server.js": (
            "import http from 'node:http';\nimport { handle } from './app.js';\n\n"
            "http.createServer(async (req, res) => {\n"
            "  const h = handle(req.method, new URL(req.url, 'http://x').pathname);\n"
            "  const out = h ? await h(req) : { status: 404, body: { error: 'not found' } };\n"
            "  res.writeHead(out.status, { 'content-type': 'application/json' });\n"
            "  res.end(JSON.stringify(out.body));\n"
            "}).listen(Number(process.env.PORT || 8080));\n"
        ),
        "test/health.test.js": (
            "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n"
            "import { handle } from '../src/app.js';\n\n"
            "test('health answers ok', async () => {\n  const out = await handle('GET', '/health')();\n"
            "  assert.equal(out.status, 200);\n});\n"
        ),
    }


def _python(name: str) -> dict[str, str]:
    return {
        "pyproject.toml": f'[project]\nname = "{slug(name)}"\nversion = "0.1.0"\nrequires-python = ">=3.11"\n',
        "requirements.txt": "pytest\n",
        "app/__init__.py": "",
        "app/routes.py": (
            '"""Generated from openapi.yaml by Shipyard; each story adds its endpoints here."""\n\n'
            'from app.handlers.health import health\n\nROUTES = {"GET /health": health}\n'
        ),
        "app/handlers/__init__.py": "",
        "app/handlers/health.py": 'def health(request=None):\n    return 200, {"ok": True}\n',
        "tests/test_health.py": (
            "from app.routes import ROUTES\n\n\ndef test_health_answers_ok():\n"
            '    assert ROUTES["GET /health"]()[0] == 200\n'
        ),
    }


def _go(name: str) -> dict[str, str]:
    mod = slug(name)
    return {
        "go.mod": f"module {mod}\n\ngo 1.22\n",
        "main.go": (
            'package main\n\nimport (\n\t"encoding/json"\n\t"net/http"\n\t"os"\n)\n\n'
            "// Routes is generated from openapi.yaml by Shipyard; each story adds its endpoints here.\n"
            'var Routes = map[string]http.HandlerFunc{\n\t"GET /health": Health,\n}\n\n'
            "func Health(w http.ResponseWriter, r *http.Request) {\n"
            '\t_ = json.NewEncoder(w).Encode(map[string]bool{"ok": true})\n}\n\n'
            "func main() {\n\tmux := http.NewServeMux()\n\tfor p, h := range Routes {\n\t\tmux.HandleFunc(p, h)\n\t}\n"
            '\tport := os.Getenv("PORT")\n\tif port == "" {\n\t\tport = "8080"\n\t}\n'
            '\t_ = http.ListenAndServe(":"+port, mux)\n}\n'
        ),
        "main_test.go": (
            'package main\n\nimport (\n\t"net/http/httptest"\n\t"testing"\n)\n\n'
            "func TestHealthAnswersOK(t *testing.T) {\n\tw := httptest.NewRecorder()\n"
            '\tHealth(w, httptest.NewRequest("GET", "/health", nil))\n'
            "\tif w.Code != 200 {\n\t\tt.Fatal(w.Code)\n\t}\n}\n"
        ),
    }


def starting_point(runtime: str, name: str, description: str = "") -> dict[str, str]:
    """The files of a new repository for the stack, without the CI file (see ci_file)."""
    files = {"node": _node, "python": _python, "go": _go}[runtime](name)
    test, lint = CMDS[runtime]
    files["README.md"] = (
        f"# {name}\n\n{description}\n\n## Run it\n\n- Tests: `{test}`\n- Lint: `{lint}`\n\n"
        "The API is in `openapi.yaml` and the database in `db/schema.sql`.\n"
    )
    files["AGENTS.md"] = AGENTS_MD.format(test=test, lint=lint)
    files[".gitignore"] = GITIGNORE[runtime]
    return files


def contract_files(contracts: dict) -> dict[str, str]:
    """The run's contract files where every story finds them; the first migration is the schema as it starts."""
    out = {}
    if contracts.get("openapi_yaml"):
        out["openapi.yaml"] = contracts["openapi_yaml"]
    if contracts.get("schema_sql"):
        out["db/schema.sql"] = contracts["schema_sql"]
        if m := contracts.get("migration"):
            out["db/" + m] = contracts["schema_sql"]
    return out


def handler_name(endpoint: str) -> str:
    method, path = endpoint.split(" ", 1)
    words = [w for w in re.split(r"[^A-Za-z0-9]+", path) if w]
    return method.lower() + "".join(w[:1].upper() + w[1:] for w in words) or method.lower()


def handlers(runtime: str, endpoints: list[str], existing: set[str]) -> dict[str, str]:
    """Handler files for the story's endpoints that don't exist yet: each answers 501 until the logic step fills it
    in. Only for node and python; Go stories register their handlers in main.go's Routes."""
    out: dict[str, str] = {}
    for e in endpoints:
        name = handler_name(e)
        if runtime == "node":
            path = f"src/handlers/{name}.js"
            body = (
                f"// {e}: generated from openapi.yaml. The logic step writes what happens here.\n"
                f"export async function {name}(req) {{\n"
                "  return { status: 501, body: { error: 'not built yet' } };\n}\n"
            )
        elif runtime == "python":
            snake = re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()
            path = f"app/handlers/{snake}.py"
            body = (
                f'"""{e}: generated from openapi.yaml. The logic step writes what happens here."""\n\n\n'
                f'def {snake}(request=None):\n    return 501, {{"error": "not built yet"}}\n'
            )
        else:
            continue
        if path not in existing:
            out[path] = body
    return out
