"""Agent specs: Markdown with YAML front matter. Version = hash of the spec and the skills it includes."""

from __future__ import annotations

import hashlib
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

_FRONT = re.compile(r"\A---\n(.*?)\n---\n(.*)\Z", re.DOTALL)
_NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,62}$")


class SpecError(ValueError):
    pass


@dataclass(frozen=True)
class Spec:
    name: str
    stage: int | None
    description: str
    prompt: str
    spec_hash: str
    skills: list[str] = field(default_factory=list)
    tools: list[str] = field(default_factory=list)
    temperature: float = 0.1
    max_tokens: int = 2048
    json_output: bool = False
    # The field written as a fenced code block beside the JSON, not inside it: code in a JSON string needs every
    # quote escaped, which models get wrong somewhere in a long screen.
    code_field: str = ""
    timeout_s: int = 120
    output_schema: str = ""
    requires: list[dict] = field(default_factory=list)


def _split(text: str, where: str) -> tuple[dict, str]:
    m = _FRONT.match(text)
    if not m:
        raise SpecError(f"{where}: missing YAML front matter")
    front = yaml.safe_load(m.group(1)) or {}
    if not isinstance(front, dict):
        raise SpecError(f"{where}: front matter must be a mapping")
    return front, m.group(2).strip()


def default_dirs() -> tuple[Path, Path]:
    env = os.environ.get("SPECS_ROOT")
    # In the image SPECS_ROOT is set; in a source checkout, fall back to the repository root.
    root = Path(env) if env else Path(__file__).resolve().parents[4]
    return root / "agents", root / "skills"


def load_spec(name: str, agents_dir: Path | None = None, skills_dir: Path | None = None) -> Spec:
    if not _NAME.match(name):
        raise SpecError(f"invalid agent name {name!r}")
    a_dir, s_dir = default_dirs()
    agents_dir, skills_dir = agents_dir or a_dir, skills_dir or s_dir
    path = agents_dir / f"{name}.md"
    if not path.is_file():
        raise SpecError(f"agent spec not found: {name}")
    raw = path.read_text()
    front, body = _split(raw, path.name)
    if front.get("name") != name:
        raise SpecError(f"{path.name}: front matter name must be {name!r}")

    skill_names = list(front.get("skills") or [])
    skill_texts = []
    for s in skill_names:
        if not _NAME.match(str(s)):
            raise SpecError(f"{path.name}: invalid skill name {s!r}")
        sp = skills_dir / f"{s}.md"
        if not sp.is_file():
            raise SpecError(f"{path.name}: skill not found: {s}")
        s_raw = sp.read_text()
        _, s_body = _split(s_raw, sp.name)
        skill_texts.append((s, s_raw, s_body))

    digest = hashlib.sha256(raw.encode())
    for s, s_raw, _ in skill_texts:
        digest.update(b"\0skill:" + s.encode() + b"\0" + s_raw.encode())
    prompt = "\n\n".join([body, *(b for _, _, b in skill_texts)])

    settings = front.get("settings") or {}
    limits = front.get("limits") or {}
    return Spec(
        name=name,
        stage=front.get("stage"),
        description=str(front.get("description", "")),
        prompt=prompt,
        spec_hash=digest.hexdigest()[:12],
        skills=skill_names,
        tools=list(front.get("tools") or []),
        temperature=float(settings.get("temperature", 0.1)),
        max_tokens=int(limits.get("max_tokens", 2048)),
        json_output=bool(settings.get("json_output", False)),
        code_field=str(settings.get("code_field", "")),
        timeout_s=int(limits.get("timeout_s", 120)),
        output_schema=str(front.get("output_schema", "")),
        requires=_requires(front.get("requires") or [], path.name),
    )


_KINDS = {"artifact", "content", "repo", "access", "semantic"}


def _requires(raw: list, where: str) -> list[dict]:
    """What the agent needs before it runs. Each item is checked by the readiness check (see readiness/)."""
    if not isinstance(raw, list):
        raise SpecError(f"{where}: requires must be a list")
    out = []
    for r in raw:
        if not isinstance(r, dict) or not isinstance(r.get("id"), str):
            raise SpecError(f"{where}: each requires item needs an id")
        kind = r.get("kind")
        if kind not in _KINDS:
            raise SpecError(f"{where}: requires {r['id']}: kind must be one of {sorted(_KINDS)}")
        if kind == "semantic" and not (r.get("check") and r.get("input")):
            raise SpecError(f"{where}: requires {r['id']}: a semantic item needs a check question and an input")
        out.append(
            {
                "id": r["id"],
                "kind": kind,
                "title": str(r.get("title", r["id"])),
                "blocking": bool(r.get("blocking", True)),
                "owner": str(r.get("owner", "pm")),
                "on": str(r.get("input", "")),
                "check": str(r.get("check", "")),
                "resolutions": list(r.get("resolutions") or ["answer", "accept_risk"]),
            }
        )
    return out
