"""Client for the web-research service. Page text is untrusted data: callers wrap it before a model sees it."""

from __future__ import annotations

import os
from dataclasses import dataclass

import httpx


class WebError(Exception):
    pass


@dataclass
class SearchResult:
    title: str
    url: str
    snippet: str


@dataclass
class Page:
    url: str
    title: str
    text: str


class WebClient:
    def __init__(self, base_url: str | None = None, transport: httpx.AsyncBaseTransport | None = None):
        self.base_url = base_url or os.environ.get("WEB_RESEARCH_URL", "http://localhost:8010")
        self._transport = transport

    def _client(self, timeout: float = 30) -> httpx.AsyncClient:
        return httpx.AsyncClient(base_url=self.base_url, timeout=timeout, transport=self._transport)

    async def healthy(self) -> bool:
        try:
            async with self._client(5) as c:
                r = await c.get("/healthz")
            return r.status_code == 200
        except httpx.HTTPError:
            return False

    async def search(self, query: str, n: int = 5) -> list[SearchResult]:
        async with self._client() as c:
            r = await c.get("/v1/search", params={"q": query, "n": n})
        if r.status_code != 200:
            raise WebError(f"search {r.status_code}")
        return [SearchResult(x["title"], x["url"], x.get("snippet", "")) for x in r.json()["results"]]

    async def fetch(self, url: str) -> Page:
        async with self._client() as c:
            r = await c.post("/v1/fetch", json={"url": url})
        if r.status_code != 200:
            raise WebError(f"fetch {r.status_code}")
        d = r.json()
        return Page(d["url"], d.get("title", ""), d.get("text", ""))
