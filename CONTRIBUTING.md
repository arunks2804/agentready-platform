# Contributing

## Prerequisites (macOS)

- Docker Desktop with **10 GB** memory (Settings → Resources)
- `brew install go helm k3d uv node@24` (Node 20.19+ is needed by Vite)
- Provider keys in the macOS Keychain (at least one):

```bash
security add-generic-password -a "nvidia" -s "agentready-nvidia" -w   # prompts for the key
security add-generic-password -a "groq"   -s "agentready-groq"   -w
```

- Optional: a [Tavily](https://app.tavily.com) key for the Research Agent's web search (free: 1,000 searches a month). Without it, search uses DuckDuckGo, which is slower and sometimes blocks.

```bash
security add-generic-password -a "tavily" -s "agentready-tavily" -w
```

## Run it

```bash
make up        # cluster, secrets, infrastructure, platform
make e2e       # end-to-end check
make down      # remove everything
```

## Work on it

1. Pick a story from `docs/backlog/`; branch as `s0.4-model-gateway` (story ID first).
2. Change contracts first if an API changes.
3. Write tests with the change; run `make lint test`.
4. Open a pull request titled with the story ID. CI must be green; an automated review runs; a human merges.

## Pull request checklist

- [ ] Acceptance criteria of the story met
- [ ] Unit tests added or updated, all passing
- [ ] No secrets, keys or tokens in code, tests or logs
- [ ] Docs updated if behaviour changed
- [ ] Resource limits set for any new or changed chart
