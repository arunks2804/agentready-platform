"""The sandbox tool API (contracts/openapi/sandbox-tools.yaml): read, write and run code in a story's box.

Agents never run code here: their model loop stays in agent-runtime, and only what they propose is written into the
box and run there (ADR 0005). The box has no keys and reaches only the package proxy.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

import httpx

# A box's tool API is http://<pod IP>:7070 and nothing else (the worker checks the same before it gives one out).
_ADDRESS = re.compile(r"^http://(\d{1,3}\.){3}\d{1,3}:7070$")
MAX_READ = 200_000


class BoxError(RuntimeError):
    pass


@dataclass
class RunOut:
    exit_code: int
    stdout: str
    stderr: str
    timed_out: bool
    seconds: float

    @property
    def ok(self) -> bool:
        return self.exit_code == 0 and not self.timed_out

    def tail(self, n: int = 4000) -> str:
        text = (self.stdout + ("\n" + self.stderr if self.stderr else "")).strip()
        return text[-n:]


class Box:
    def __init__(self, address: str, http: httpx.AsyncClient | None = None):
        if not _ADDRESS.match(address or ""):
            raise BoxError(f"not a sandbox address: {address!r}")
        self.address = address
        self.http = http or httpx.AsyncClient(timeout=httpx.Timeout(60.0, read=1900.0))

    async def _req(self, method: str, path: str, **kw) -> httpx.Response:
        try:
            r = await self.http.request(method, self.address + path, **kw)
        except httpx.HTTPError as e:
            raise BoxError(f"couldn't reach the sandbox: {e}") from e
        if r.status_code >= 400 and r.status_code != 404:
            detail = ""
            try:
                detail = r.json().get("detail", "")
            except ValueError:
                pass
            raise BoxError(f"sandbox answered {r.status_code}: {detail or r.text[:200]}")
        return r

    async def tree(self) -> list[str]:
        r = await self._req("GET", "/v1/tree")
        return [e["path"] for e in r.json().get("entries", []) if not e.get("dir")]

    async def read(self, path: str) -> str | None:
        r = await self._req("GET", "/v1/files", params={"path": path})
        if r.status_code == 404:
            return None
        return r.content[:MAX_READ].decode("utf-8", errors="replace")

    async def write(self, path: str, content: str) -> None:
        await self._req("PUT", "/v1/files", params={"path": path}, content=content.encode())

    async def delete(self, path: str) -> None:
        await self._req("DELETE", "/v1/files", params={"path": path})

    async def run(self, argv: list[str], timeout_s: int = 300) -> RunOut:
        r = await self._req("POST", "/v1/run", json={"argv": argv, "timeout_s": timeout_s})
        j = r.json()
        return RunOut(
            int(j.get("exit_code", -1)),
            str(j.get("stdout", "")),
            str(j.get("stderr", "")),
            bool(j.get("timed_out")),
            float(j.get("seconds", 0)),
        )
