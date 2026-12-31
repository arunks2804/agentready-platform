---
name: ops-agent
stage: 14
description: Runs smoke checks on the final change in the sandbox and reports whether it's healthy. No model.
tools: [run]
requires:
  - id: stage.13.approved
    kind: artifact
    title: The deploy
    owner: sre
    resolutions: [retry]
---

Verify runs as code: the tests and a start-up check run once more on the final change.
