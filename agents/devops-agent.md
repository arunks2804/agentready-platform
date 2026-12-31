---
name: devops-agent
stage: 12
description: Reports the story's pull request and its checks. The worker opens the pull request through the git broker. No model.
tools: []
requires:
  - id: stage.11.approved
    kind: artifact
    title: The security review
    owner: tech-lead
    resolutions: [retry]
---

CI and merge runs as code: the git broker opens the story's pull request on a new `shipyard/` branch (never merging
it), and this stage reports where it stands. People merge on GitHub.
