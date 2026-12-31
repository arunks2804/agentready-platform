# web-research

Web search and page fetching for the Research Agent (stage 0, MRD). The only platform component with general internet access.

- `GET /v1/search?q=&n=`: tried in order, moving on when one fails or finds nothing:
  1. **Tavily** when `TAVILY_API_KEY` is set (Keychain `agentready-tavily`, or Settings → Connections). It also returns each page's text, which goes into the page cache, so those pages aren't scraped. A refused key, used-up quota or outage falls through.
  2. **SearXNG** when `SEARXNG_URL` is set.
  3. **DuckDuckGo's HTML endpoint**: free, no key, at most one request a second.
- `POST /v1/fetch {"url"}`: fetches one page and returns its readable text.
- The Tavily key is mounted only into this service and is never logged or returned.
- Results and pages are cached in the database (`DATABASE_URL`) for 7 days.

**Safety.** Only `http`/`https` on ports 80 and 443. Every host, including after each redirect, must resolve to public addresses only, and the address each connection actually reached is checked again (so a DNS answer that changes between look-ups can't slip through), so the service can't be used to reach the cluster or the Mac (SSRF). Responses are capped at 2 MB and must be HTML or text. A NetworkPolicy also blocks its egress to private ranges. Page text is untrusted: agents wrap it as data.

```bash
uv run pytest      # tests
uv run uvicorn web_research.main:app_factory --factory --port 8010
```
