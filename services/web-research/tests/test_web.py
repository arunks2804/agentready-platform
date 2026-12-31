import httpx
import pytest
import respx
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from web_research.main import BlockedURL, Service, check_url, create_app, extract_text, norm_query, parse_ddg

DDG = """
<div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.example%2Freceipts&amp;rut=x">Receipts <b>guide</b></a>
<a class="result__snippet" href="x">How merchants send &amp; store receipts</a></div>
<div class="result"><a class="result__a" href="https://b.example/">B</a><a class="result__snippet" href="y">snip b</a></div>
"""


async def public(host):
    return {
        "a.example": ["93.184.216.34"],
        "b.example": ["93.184.216.35"],
        "evil.example": ["10.0.0.5"],
        "rebind.example": ["93.184.216.36", "127.0.0.1"],
    }.get(host, ["93.184.216.40"])


@pytest.fixture
def svc(tmp_path):
    return Service(create_engine(f"sqlite:///{tmp_path}/c.db"), resolve=public)


def test_parse_ddg():
    r = parse_ddg(DDG, 5)
    assert r[0] == {
        "title": "Receipts guide",
        "url": "https://a.example/receipts",
        "snippet": "How merchants send & store receipts",
    }
    assert r[1]["url"] == "https://b.example/"
    assert len(parse_ddg(DDG, 1)) == 1


def test_extract_text_skips_chrome():
    title, text = extract_text(
        "<html><head><title>T</title><script>evil()</script></head><body><nav>menu</nav>"
        "<p>Hello</p><p>World &amp; more</p></body></html>",
        "text/html",
    )
    assert title == "T"
    assert "evil" not in text and "menu" not in text
    assert "Hello" in text and "World & more" in text


def test_norm_query_ignores_order_and_case():
    assert norm_query("Receipt software MARKET") == norm_query("market receipt software")


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://a.example/x",
        "http://127.0.0.1/",
        "http://10.1.2.3/",
        "http://169.254.169.254/latest",
        "http://[::1]/",
        "http://evil.example/",
        "http://rebind.example/",
        "http://a.example:8080/",
        "http://user:pw@a.example/",
        "http://localhost/",
    ],
)
async def test_check_url_blocks_non_public(url):
    async def res(host):
        return ["127.0.0.1"] if host == "localhost" else await public(host)

    with pytest.raises(BlockedURL):
        await check_url(url, res)


async def test_check_url_allows_public():
    assert await check_url("https://a.example/x", public) == "https://a.example/x"


@respx.mock
async def test_search_uses_ddg_and_caches(svc):
    route = respx.post("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(200, text=DDG))
    r1 = await svc.search("receipts merchants", 5)
    r2 = await svc.search("merchants receipts", 5)
    assert r1 == r2 and len(r1) == 2
    assert route.call_count == 1, "the second search is served from the cache"


@respx.mock
async def test_fetch_extracts_text_and_caches(svc):
    route = respx.get("https://a.example/p").mock(
        return_value=httpx.Response(200, html="<title>A</title><p>Body text</p>")
    )
    p = await svc.fetch("https://a.example/p")
    assert p["title"] == "A" and "Body text" in p["text"]
    await svc.fetch("https://a.example/p")
    assert route.call_count == 1


@respx.mock
async def test_redirect_to_private_address_is_blocked(svc):
    respx.get("https://a.example/r").mock(
        return_value=httpx.Response(302, headers={"location": "http://evil.example/admin"})
    )
    with pytest.raises(BlockedURL):
        await svc.fetch("https://a.example/r")


@respx.mock
def test_api(svc):
    respx.get("https://a.example/big").mock(
        return_value=httpx.Response(200, content=b"x", headers={"content-type": "application/pdf"})
    )
    c = TestClient(create_app(svc))
    assert c.get("/healthz").status_code == 200
    assert c.post("/v1/fetch", json={"url": "http://169.254.169.254/latest/meta-data"}).status_code == 400
    assert c.post("/v1/fetch", json={"url": "https://a.example/big"}).status_code == 415
    assert c.get("/v1/search", params={"q": "x"}).status_code == 422


@respx.mock
async def test_search_falls_back_to_get_after_a_challenge(svc, monkeypatch):
    async def no_sleep(_s):
        pass

    monkeypatch.setattr("web_research.main.asyncio.sleep", no_sleep)
    respx.post("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(202, text="challenge"))
    get = respx.get("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(200, text=DDG))
    assert len(await svc.search("receipts fallback", 5)) == 2
    assert (
        "URL" not in get.calls[0].request.headers["user-agent"]
        and "http" not in get.calls[0].request.headers["user-agent"]
    )


@respx.mock
async def test_search_reports_unavailable_when_challenged_twice(svc, monkeypatch):
    async def no_sleep(_s):
        pass

    monkeypatch.setattr("web_research.main.asyncio.sleep", no_sleep)
    respx.post("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(202))
    respx.get("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(202))
    with pytest.raises(HTTPException):
        await svc.search("receipts blocked", 5)


TAVILY_OK = {
    "results": [
        {
            "title": "Receipts market",
            "url": "https://t.example/a",
            "content": "Short summary",
            "raw_content": "Full page",
        },
        {"title": "No URL", "url": "javascript:x", "content": "dropped"},
    ]
}


@pytest.fixture
def tavily(tmp_path, monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "tvly-test-key")
    return Service(create_engine(f"sqlite:///{tmp_path}/t.db"), resolve=public)


@respx.mock
async def test_tavily_is_used_first_and_its_page_text_is_cached(tavily):
    route = respx.post("https://api.tavily.com/search").mock(return_value=httpx.Response(200, json=TAVILY_OK))
    ddg = respx.post("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(200, text=DDG))
    page = respx.get("https://t.example/a").mock(return_value=httpx.Response(200, html="<p>scraped</p>"))
    res = await tavily.search("receipts market size", 5)
    assert res == [{"title": "Receipts market", "url": "https://t.example/a", "snippet": "Short summary"}]
    assert route.calls[0].request.headers["authorization"] == "Bearer tvly-test-key"
    assert ddg.call_count == 0
    assert (await tavily.fetch("https://t.example/a"))["text"] == "Full page"
    assert page.call_count == 0, "Tavily's page text is used, so the page isn't scraped"


@pytest.mark.parametrize("status", [401, 429, 432, 500])
@respx.mock
async def test_tavily_failure_falls_back_to_duckduckgo(tavily, status):
    respx.post("https://api.tavily.com/search").mock(return_value=httpx.Response(status, json={"detail": "x"}))
    ddg = respx.post("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(200, text=DDG))
    assert len(await tavily.search(f"receipts fallback {status}", 5)) == 2
    assert ddg.call_count == 1


@respx.mock
async def test_tavily_down_falls_back_to_duckduckgo(tavily):
    respx.post("https://api.tavily.com/search").mock(side_effect=httpx.ConnectError("down"))
    respx.post("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(200, text=DDG))
    assert len(await tavily.search("receipts down", 5)) == 2


@respx.mock
async def test_without_a_key_tavily_is_never_called(svc):
    route = respx.post("https://api.tavily.com/search").mock(return_value=httpx.Response(200, json=TAVILY_OK))
    respx.post("https://html.duckduckgo.com/html/").mock(return_value=httpx.Response(200, text=DDG))
    await svc.search("receipts nokey", 5)
    assert route.call_count == 0


class _Stream:
    def __init__(self, ip: str):
        self.ip = ip

    def get_extra_info(self, name: str):
        return (self.ip, 443) if name == "server_addr" else None


@respx.mock
async def test_connection_to_a_private_address_is_blocked_after_lookup(svc):
    # The look-up said public, but the connection went to a private address (DNS rebinding).
    respx.get("https://a.example/rebind").mock(
        return_value=httpx.Response(
            200,
            text="secret",
            headers={"content-type": "text/plain"},
            extensions={"network_stream": _Stream("10.0.0.5")},
        )
    )
    with pytest.raises(BlockedURL):
        await svc.fetch("https://a.example/rebind")


@respx.mock
async def test_connection_to_a_public_address_is_read(svc):
    respx.get("https://a.example/ok").mock(
        return_value=httpx.Response(
            200,
            text="fine",
            headers={"content-type": "text/plain"},
            extensions={"network_stream": _Stream("93.184.215.14")},
        )
    )
    assert "fine" in (await svc.fetch("https://a.example/ok"))["text"]
