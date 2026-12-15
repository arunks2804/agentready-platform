# web

The AgentReady web app (React, TypeScript, Vite). Screens follow `docs/design/UX.md`.

Needs Node 20.19+ (`brew install node@24`).

```bash
npm ci
npm run gen:api   # regenerate API types from contracts/openapi/platform-api.yaml
npm test
npm run dev       # proxies /api and /auth to the local cluster on :8080
```
