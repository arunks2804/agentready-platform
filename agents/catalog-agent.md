---
name: catalog-agent
stage: 5
description: Maps each story to the repository its code goes to (the product's, or a new one Shipyard creates). No model.
tools: []
requires:
  - id: stage.4.approved
    kind: artifact
    title: Approved stories
    owner: pm
    resolutions: [answer]
---

Service discovery runs as code, not a model: every story goes to the product's repository, or to a new repository
created for the product when it has none. The tech lead owns them.
