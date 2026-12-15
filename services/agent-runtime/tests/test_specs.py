from pathlib import Path

import pytest

from agent_runtime.specs import SpecError, load_spec

REPO = Path(__file__).resolve().parents[3]


def write(d: Path, name: str, text: str) -> None:
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{name}.md").write_text(text)


def test_real_prd_reviewer_spec_loads():
    spec = load_spec("prd-reviewer", REPO / "agents", REPO / "skills")
    assert spec.stage == 1 and spec.json_output and spec.skills == ["prd-quality"]
    assert "PRD quality checklist" in spec.prompt  # skill included
    assert len(spec.spec_hash) == 12


def test_hash_changes_when_spec_or_skill_changes(tmp_path):
    a, s = tmp_path / "agents", tmp_path / "skills"
    write(a, "x", "---\nname: x\nskills: [k]\n---\nbody")
    write(s, "k", "---\nname: k\n---\nskill v1")
    h1 = load_spec("x", a, s).spec_hash
    write(s, "k", "---\nname: k\n---\nskill v2")
    h2 = load_spec("x", a, s).spec_hash
    write(a, "x", "---\nname: x\nskills: [k]\n---\nbody changed")
    h3 = load_spec("x", a, s).spec_hash
    assert len({h1, h2, h3}) == 3


def test_same_content_same_hash(tmp_path):
    a, s = tmp_path / "agents", tmp_path / "skills"
    write(a, "x", "---\nname: x\n---\nbody")
    assert load_spec("x", a, s).spec_hash == load_spec("x", a, s).spec_hash


@pytest.mark.parametrize("name", ["../etc/passwd", "X", "a/b", ""])
def test_invalid_names_rejected(tmp_path, name):
    with pytest.raises(SpecError):
        load_spec(name, tmp_path, tmp_path)


def test_missing_front_matter(tmp_path):
    write(tmp_path, "x", "no front matter")
    with pytest.raises(SpecError, match="front matter"):
        load_spec("x", tmp_path, tmp_path)


def test_missing_skill(tmp_path):
    write(tmp_path / "a", "x", "---\nname: x\nskills: [nope]\n---\nbody")
    with pytest.raises(SpecError, match="skill not found"):
        load_spec("x", tmp_path / "a", tmp_path / "s")


def test_name_mismatch(tmp_path):
    write(tmp_path, "x", "---\nname: y\n---\nbody")
    with pytest.raises(SpecError, match="must be"):
        load_spec("x", tmp_path, tmp_path)


def test_specs_root_env_is_used(tmp_path, monkeypatch):
    write(tmp_path / "agents", "x", "---\nname: x\n---\nbody")
    monkeypatch.setenv("SPECS_ROOT", str(tmp_path))
    assert load_spec("x").name == "x"
