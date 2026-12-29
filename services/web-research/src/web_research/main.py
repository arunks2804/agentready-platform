"""web-research: search and fetch for research agents. See README.md for the safety rules."""

from __future__ import annotations

import asyncio
import datetime as dt
import html
import ipaddress
import json
import os
import re
import socket
import time
from collections.abc import Awaitable, Callable
from html.parser import HTMLParser
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import Column, DateTime, MetaData, String, Table, Text, create_engine, select
from sqlalchemy.engine import Engine

MAX_BYTES = 2 * 1024 * 1024
MAX_TEXT = 20_000
MAX_REDIRECTS = 3
CACHE_TTL = dt.timedelta(days=7)
TIMEOUT = 10.0
# DuckDuckGo answers a User-Agent that contains a URL with a 202 challenge page, so keep it short.
UA = "Shipyard-Research/0.1"
DDG = "https://html.duckduckgo.com/html/"
TAVILY = "https://api.tavily.com/search"

meta = MetaData()
search_cache = Table(
    "web_search_cache",
    meta,
    Column("query", String(500), primary_key=True),
    Column("results", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)
page_cache = Table(
    "web_page_cache",
    meta,
    Column("url", String(2000), primary_key=True),
    Column("title", Text, nullable=False),
    Column("text", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)


class BlockedURL(ValueError):
    pass


Resolver = Callable[[str], Awaitable[list[str]]]


async def system_resolve(host: str) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, None, type=socket.SOCK_STREAM)
    return list({i[4][0] for i in infos})


async def check_url(url: str, resolve: Resolver) -> str:
    """Allow only public http(s) URLs on standard ports. Raises BlockedURL otherwise."""
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise BlockedURL("only http and https URLs are allowed")
    if u.username or u.password:
        raise BlockedURL("credentials in URLs are not allowed")
    if u.port not in (None, 80, 443):
        raise BlockedURL("only ports 80 and 443 are allowed")
    host = u.hostname
    try:
        addrs = [host] if _is_ip(host) else await resolve(host)
    except OSError as e:
        raise BlockedURL(f"cannot resolve {host}") from e
    if not addrs:
        raise BlockedURL(f"cannot resolve {host}")
    for a in addrs:
        check_ip(host, a)
    return url


def check_ip(host: str, addr: str) -> None:
    ip = ipaddress.ip_address(addr.split("%")[0])
    if not ip.is_global or ip.is_multicast:
        raise BlockedURL(f"{host} resolves to a non-public address")


def check_peer(r: httpx.Response, host: str) -> None:
    """Check the address the connection actually went to, not just the one looked up before: a site can answer the
    look-up with a public address and the connection's own look-up with a private one (DNS rebinding)."""
    stream = r.extensions.get("network_stream")
    peer = stream.get_extra_info("server_addr") if stream is not None else None
    if peer:
        check_ip(host, str(peer[0]))


def _is_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host.strip("[]"))
        return True
    except ValueError:
        return False


class _Text(HTMLParser):
    """Readable text from HTML: skips scripts, styles, navigation and other chrome."""

    SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "form", "aside", "template"}
    BLOCK = {"p", "div", "li", "br", "h1", "h2", "h3", "h4", "tr", "section", "article", "td"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.title = ""
        self._skip = 0
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self._skip += 1
        elif tag == "title":
            self._in_title = True
        elif tag in self.BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self._skip:
            self._skip -= 1
        elif tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif not self._skip:
            self.parts.append(data)


def extract_text(body: str, content_type: str) -> tuple[str, str]:
    if "html" not in content_type:
        return "", re.sub(r"\s+\n", "\n", body)[:MAX_TEXT]
    p = _Text()
    p.feed(body)
    text = re.sub(r"[ \t\r\f\v]+", " ", "".join(p.parts))
    text = re.sub(r"\n\s*\n+", "\n\n", text).strip()
    return p.title.strip()[:300], text[:MAX_TEXT]


_DDG_BLOCK = re.compile(
    r'<a[^>]+class="result__a"[^>]*href="([^"]*)"[^>]*>(.*?)</a>.*?<a[^>]+class="result__snippet"[^>]*>(.*?)</a>',
    re.DOTALL,
)
_TAGS = re.compile(r"<[^>]+>")


def parse_ddg(page: str, n: int) -> list[dict]:
    out = []
    for href, title, snippet in _DDG_BLOCK.findall(page):
        url = href
        if "uddg=" in href:
            url = unquote(parse_qs(urlparse(href if href.startswith("http") else "https:" + href).query)["uddg"][0])
        title = html.unescape(_TAGS.sub("", title)).strip()
        snippet = html.unescape(_TAGS.sub("", snippet)).strip()
        if title and url.startswith("http"):
            out.append({"title": title, "url": url, "snippet": snippet})
        if len(out) >= n:
            break
    return out


def norm_query(q: str) -> str:
    return " ".join(sorted(set(re.findall(r"[a-z0-9]+", q.lower()))))[:500]


class FetchIn(BaseModel):
    url: str = Field(min_length=8, max_length=2000)


class Service:
    def __init__(
        self, engine: Engine, transport: httpx.AsyncBaseTransport | None = None, resolve: Resolver | None = None
    ):
        self.engine = engine
        self.transport = transport
        self.resolve = resolve or system_resolve
        self.searxng = os.environ.get("SEARXNG_URL", "")
        # Tavily first when its key is set (never logged or returned); DuckDuckGo is the free fallback.
        self.tavily_key = os.environ.get("TAVILY_API_KEY", "").strip()
        self._last_ddg = 0.0
        self._lock = asyncio.Lock()
        meta.create_all(engine)

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=TIMEOUT,
            transport=self.transport,
            headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"},
            follow_redirects=False,
        )

    def _fresh(self, created: dt.datetime) -> bool:
        if created.tzinfo is None:
            created = created.replace(tzinfo=dt.UTC)
        return dt.datetime.now(dt.UTC) - created < CACHE_TTL

    async def search(self, q: str, n: int) -> list[dict]:
        key = norm_query(q)
        with self.engine.connect() as c:
            row = c.execute(select(search_cache).where(search_cache.c.query == key)).first()
        if row and self._fresh(row.created_at):
            return json.loads(row.results)[:n]
        results = await self._search_live(q, n)
        if results:
            with self.engine.begin() as c:
                c.execute(search_cache.delete().where(search_cache.c.query == key))
                c.execute(
                    search_cache.insert().values(
                        query=key, results=json.dumps(results), created_at=dt.datetime.now(dt.UTC)
                    )
                )
        return results

    async def _search_tavily(self, c: httpx.AsyncClient, q: str, n: int) -> list[dict]:
        """Tavily: an official search API for agents. It also returns each page's text, which goes into the page cache,
        so fetching that page later needs no scraping. Any failure (no key, quota used up, down) returns [] and the
        caller falls back to DuckDuckGo."""
        if not self.tavily_key:
            return []
        try:
            r = await c.post(
                TAVILY,
                headers={"Authorization": f"Bearer {self.tavily_key}"},
                json={"query": q, "max_results": n, "search_depth": "basic", "include_raw_content": "text"},
            )
            if r.status_code != 200:
                return []
            items = r.json().get("results", [])
        except (httpx.HTTPError, ValueError):
            return []
        out, now = [], dt.datetime.now(dt.UTC)
        for x in items:
            url, title = str(x.get("url", "")), str(x.get("title", "")).strip()
            if not (title and url.startswith(("http://", "https://"))):
                continue
            out.append({"title": title, "url": url, "snippet": str(x.get("content", ""))[:500]})
            raw = str(x.get("raw_content") or "").strip()
            if raw:
                with self.engine.begin() as db:
                    db.execute(page_cache.delete().where(page_cache.c.url == url))
                    db.execute(page_cache.insert().values(url=url, title=title, text=raw[:MAX_TEXT], created_at=now))
        return out[:n]

    async def _search_live(self, q: str, n: int) -> list[dict]:
        async with self._client() as c:
            if res := await self._search_tavily(c, q, n):
                return res
            if self.searxng:
                try:
                    r = await c.get(f"{self.searxng}/search", params={"q": q, "format": "json", "language": "en"})
                    if r.status_code == 200:
                        res = [
                            {"title": x["title"], "url": x["url"], "snippet": x.get("content", "")}
                            for x in r.json().get("results", [])
                            if x.get("title") and str(x.get("url", "")).startswith("http")
                        ]
                        if res:
                            return res[:n]
                except (httpx.HTTPError, ValueError):
                    pass
            # Be polite to DuckDuckGo: at most one request a second from this service. A 202 is its
            # "unusual traffic" page; try once more with GET after a pause.
            async with self._lock:
                for attempt in range(2):
                    wait = (1.0 if attempt == 0 else 2.5) - (time.monotonic() - self._last_ddg)
                    if wait > 0:
                        await asyncio.sleep(wait)
                    self._last_ddg = time.monotonic()
                    r = await (c.post(DDG, data={"q": q}) if attempt == 0 else c.get(DDG, params={"q": q}))
                    if r.status_code == 200:
                        return parse_ddg(r.text, n)
            raise HTTPException(502, "search engine unavailable")

    async def fetch(self, url: str) -> dict:
        with self.engine.connect() as c:
            row = c.execute(select(page_cache).where(page_cache.c.url == url)).first()
        if row and self._fresh(row.created_at):
            return {"url": url, "title": row.title, "text": row.text}
        current = url
        async with self._client() as c:
            for _ in range(MAX_REDIRECTS + 1):
                await check_url(current, self.resolve)
                async with c.stream("GET", current) as r:
                    check_peer(r, urlparse(current).hostname or "")
                    if r.status_code in (301, 302, 303, 307, 308) and "location" in r.headers:
                        current = urljoin(current, r.headers["location"])
                        continue
                    if r.status_code != 200:
                        raise HTTPException(502, f"page returned {r.status_code}")
                    ctype = r.headers.get("content-type", "").lower()
                    if not (ctype.startswith("text/html") or ctype.startswith("text/plain")):
                        raise HTTPException(415, "only HTML and text pages are fetched")
                    body = b""
                    async for chunk in r.aiter_bytes():
                        body += chunk
                        if len(body) > MAX_BYTES:
                            raise HTTPException(413, "page too large")
                    title, text = extract_text(body.decode(r.encoding or "utf-8", errors="replace"), ctype)
                    break
            else:
                raise HTTPException(502, "too many redirects")
        with self.engine.begin() as c:
            c.execute(page_cache.delete().where(page_cache.c.url == url))
            c.execute(page_cache.insert().values(url=url, title=title, text=text, created_at=dt.datetime.now(dt.UTC)))
        return {"url": current, "title": title, "text": text}


def create_app(svc: Service) -> FastAPI:
    app = FastAPI(title="web-research", version="0.1.0")

    @app.get("/healthz")
    def healthz():
        return {"status": "ok"}

    @app.get("/v1/search")
    async def search(q: str = Query(min_length=2, max_length=300), n: int = Query(5, ge=1, le=10)):
        try:
            return {"query": q, "results": await svc.search(q, n)}
        except httpx.HTTPError as e:
            raise HTTPException(502, "search engine unavailable") from e

    @app.post("/v1/fetch")
    async def fetch(body: FetchIn):
        try:
            return await svc.fetch(body.url)
        except BlockedURL as e:
            raise HTTPException(400, str(e)) from e
        except httpx.HTTPError as e:
            raise HTTPException(502, "could not fetch the page") from e

    return app


def app_factory() -> FastAPI:
    engine = create_engine(os.environ.get("DATABASE_URL", "sqlite:////tmp/web_research.db"), pool_pre_ping=True)
    return create_app(Service(engine))
