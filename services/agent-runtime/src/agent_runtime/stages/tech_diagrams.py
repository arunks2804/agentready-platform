"""The Tech plan's diagrams, drawn by code from what the agents wrote (docs/plans/lean-flow.md): the architecture,
a system flow for each key journey, the data model from schema.sql, the deployment, and a sensitive-data flow when
the data is personal or more. Nothing here calls a model, so each diagram matches the plan exactly."""

from __future__ import annotations

import re

SENSITIVE = ("personal", "financial", "health")
_CREATE = re.compile(r"create\s+table\s+(?:if\s+not\s+exists\s+)?\"?(\w+)\"?\s*\((.*?)\)\s*;", re.I | re.S)
_REF = re.compile(r"references\s+\"?(\w+)\"?", re.I)
RUNS_ON = {
    "client": "Static hosting with a CDN",
    "service": "A container",
    "store": "Managed PostgreSQL",
    "cache": "Managed Redis",
    "queue": "A managed queue",
    "external": "Outside service",
}
PROTECT = {
    "client": "Sign-in token; no sensitive data kept on the device",
    "service": "Checks who is signed in on every call; sensitive fields never logged",
    "store": "Encrypted at rest; backups encrypted",
    "cache": "Short expiry; no sensitive fields cached",
    "queue": "Only ids in messages, not the data",
    "external": "Only what the outside service needs is sent",
}


def _from(e: dict) -> str:
    return e.get("from") or e.get("from_") or ""


def data_model(schema_sql: str) -> list[dict]:
    """Tables, their columns and the tables they point at, from the contract's schema.sql."""
    out = []
    for name, body in _CREATE.findall(schema_sql or ""):
        cols, refs = [], []
        for line in re.split(r",(?![^(]*\))", body):
            w = line.strip().split()
            if not w:
                continue
            if w[0].lower() not in ("primary", "foreign", "unique", "constraint", "check"):
                cols.append(w[0].strip('"'))
            refs += [r.lower() for r in _REF.findall(line)]
        out.append({"table": name.lower(), "columns": cols[:20], "refs": sorted(set(refs))})
    return out[:30]


def journey_flows(a: dict, contracts: dict, journeys: list[dict]) -> list[dict]:
    """For each key journey: the person, then each part the journey's first requirement passes through, with the
    endpoint it calls where the contract names one."""
    flows = {f["story"]: f["parts"] for f in a.get("flows") or []}
    eps = {s["story"]: s["endpoints"] for s in contracts.get("story_endpoints") or []}
    labels = {p["id"]: p["label"] for p in a.get("parts") or []}
    out = []
    for j in journeys:
        rid = next((r for r in j.get("uses") or [] if r in flows), None)
        if rid is None:
            continue
        parts = flows[rid]
        calls = eps.get(rid) or []
        steps = [
            {
                "from": j.get("persona") or "Person",
                "to": labels.get(parts[0], parts[0]),
                "label": (j.get("steps") or [""])[0],
            }
        ]
        for i, (x, y) in enumerate(zip(parts, parts[1:], strict=False)):
            steps.append(
                {"from": labels.get(x, x), "to": labels.get(y, y), "label": calls[0] if i == 0 and calls else ""}
            )
        out.append({"journey": j.get("job", ""), "persona": j.get("persona", ""), "requirement": rid, "steps": steps})
    return out


def deployment(a: dict, nfr: dict) -> dict:
    """Where each part runs, how many copies, and in which regions. Two copies of what keeps state or serves
    requests when uptime is 99.9% or more."""
    copies = 2 if (nfr.get("uptime_percent") or 0) >= 99.9 else 1
    units = [
        {
            "part": p["id"],
            "label": p["label"],
            "runs_on": RUNS_ON.get(p["kind"], p["kind"]),
            "copies": copies if p["kind"] in ("service", "store", "cache") else 1,
        }
        for p in a.get("parts") or []
    ]
    return {"regions": list(nfr.get("hosting_regions") or []), "units": units}


def sensitive_flow(a: dict, nfr: dict) -> dict | None:
    """Where personal, financial or health data goes, and how it's protected at each hop and where it rests."""
    kind = nfr.get("data_sensitivity")
    if kind not in SENSITIVE:
        return None
    parts = {p["id"]: p for p in a.get("parts") or []}
    hops = []
    for e in a.get("links") or []:
        x, y = parts.get(_from(e)), parts.get(e.get("to"))
        if not x or not y:
            continue
        hops.append({"from": x["label"], "to": y["label"], "protection": "TLS in transit" + (
            "; only what it needs is sent" if y["kind"] == "external" else "")})  # fmt: skip
    rests = [{"part": p["label"], "protection": PROTECT[p["kind"]]} for p in parts.values() if p["kind"] in PROTECT]
    return {"kind": kind, "hops": hops, "parts": rests}


def diagrams(a: dict, contracts: dict, nfr: dict, journeys: list[dict]) -> dict:
    return {
        "architecture": {
            "nodes": [{"id": p["id"], "label": p["label"], "kind": p["kind"]} for p in a.get("parts") or []],
            "edges": [{"from": _from(e), "to": e["to"], "label": e.get("label") or ""} for e in a.get("links") or []],
        },
        "journeys": journey_flows(a, contracts, journeys),
        "data_model": data_model(contracts.get("schema_sql") or ""),
        "deployment": deployment(a, nfr),
        "sensitive": sensitive_flow(a, nfr),
    }
