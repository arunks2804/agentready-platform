# web-research

Web search and page fetching for the Research Agent (stage 0, MRD). The only platform component with general internet access.

- `GET /v1/search?q=&n=`: SearXNG if `SEARXNG_URL` is set and up, otherwise DuckDuckGo's HTML endpoint. No API keys.
- `POST /v1/fetch {"url"}`: fetches one page and returns its readable text.
- Results and pages are cached in the database (`DATABASE_URL`) for 7 days.

**Safety.** Only `http`/`https` on ports 80 and 443. Every host, including after each redirect, must resolve to public addresses only, so the service can't be used to reach the cluster or the Mac (SSRF). Responses are capped at 2 MB and must be HTML or text. A NetworkPolicy also blocks its egress to private ranges. Page text is untrusted: agents wrap it as data.

```bash
uv run pytest      # tests
uv run uvicorn web_research.main:app_factory --factory --port 8010
```
