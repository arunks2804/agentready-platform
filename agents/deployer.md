---
name: deployer
stage: 13
description: Builds and starts the merged change in the sandbox as a preview. Production needs a connected cluster. No model.
tools: [run]
requires:
  - id: stage.12.approved
    kind: artifact
    title: The merged pull request
    owner: service-owner
    resolutions: [retry]
---

Deploy runs as code: it builds the change and starts it in the story's sandbox. A real staging or production
deploy needs a cluster to deploy to; until one is connected, production stays not started and says why.
