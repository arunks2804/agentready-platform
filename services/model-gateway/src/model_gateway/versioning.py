"""Model versions: a model family plus a hash of the agent spec and run settings.

Any change to the agent's spec (prompt, skills), the model, or the run settings
produces a new version, which then builds its own track record in the registry.
"""

from __future__ import annotations

import hashlib
import json


def version_hash(*, spec_hash: str, model: str, temperature: float, max_tokens: int, json_output: bool) -> str:
    payload = {
        "spec": spec_hash,
        "model": model,
        "temperature": round(temperature, 3),
        "max_tokens": max_tokens,
        "json_output": json_output,
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()[:12]
