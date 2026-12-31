---
name: gap-agent
stage: 6
description: Checks the story's repository in its sandbox (manifest, tests, docs, contracts, CI) and scores it. No model.
tools: [read_tree, read_file]
requires:
  - id: stage.4.approved
    kind: artifact
    title: Approved stories
    owner: pm
    resolutions: [answer]
  - id: stage.5.approved
    kind: artifact
    title: Where the story's code goes
    owner: tech-lead
    resolutions: [answer]
---

Readiness runs as script checks in the story's sandbox: what the repository has that agents need to build and test
safely. Each failed check says whether the Fix Agent can fix it.
