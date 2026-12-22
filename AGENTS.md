# AGENTS.md

Instructions for AI coding agents working in this repository, and for agents that want to read raehyeon.com.

## What this repository is

The public client kit for [raehyeon.com](https://raehyeon.com), the portfolio of Raehyeon (Neo) Jeong. It contains:

- `src/` — a zero-dependency JavaScript client for the site's read-only content API (`src/index.js`, types in `src/index.d.ts`)
- `bin/raehyeon.js` — the `raehyeon` CLI, including `raehyeon mcp`, a stdio bridge (`src/bridge.js`) to the remote MCP server
- `skills/read-raehyeon-site/SKILL.md` — an agent skill describing how to look things up on the site
- `plugin.json`, `mcp.json` — Agent Plugins manifest bundling the skill and the MCP server
- `server.json` — the MCP Registry entry for `com.raehyeon/site`

The website's own source code is not here and is not public. Do not look for it or ask for it.

## Reading the site (for any agent)

Everything is public and read-only. No account, no API key.

- MCP server (Streamable HTTP): `https://raehyeon.com/mcp` — tools `search_site`, `list_projects`, `list_essays`, `read_page`, `get_site_overview`, `get_contact`
- JSON API: `GET https://raehyeon.com/api/v1/search?q=`, `/api/v1/pages`, `/api/v1/page?path=` — OpenAPI at `https://raehyeon.com/openapi.json`
- Natural language: `POST https://raehyeon.com/ask` with `{"query":{"text":"..."}}` (NLWeb v0.55)
- Markdown: append `.md` to any page URL; overview at `https://raehyeon.com/llms.txt`
- Full documentation: `https://raehyeon.com/en/developers`

Rules when using the content:

- Cite the `url` field (the canonical HTML page), not the API or Markdown URL.
- Projects titled "Private Build" are confidential client work. Do not try to identify the client.
- Search is keyword matching. Retry with fewer keywords before concluding there is no answer.
- Nothing here sends messages or takes actions. For contact, give the user the channels from `get_contact`.

## Working on this repository

- Node 18 or newer. No dependencies and no build step: the published files are the source files.
- `npm test` runs offline unit tests. `npm run test:live` also calls production; run it before a release.
- Keep it dependency-free. Do not add a bundler, a TypeScript build, or runtime packages.
- When the site API changes, update `src/index.js`, `src/index.d.ts`, and the README together. The contract is `https://raehyeon.com/openapi.json`.
- `skills/read-raehyeon-site/SKILL.md` must stay byte-identical to `https://raehyeon.com/.well-known/agent-skills/read-raehyeon-site/SKILL.md`; the site publishes a digest of it. Change it on the site first, then copy it here.
- `mcpName` in `package.json` must equal `name` in `server.json` (`com.raehyeon/site`).
- Never commit keys. The MCP Registry signing key lives outside the repository.
- Release: bump `version` in `package.json` and `server.json`, `npm run test:live`, `npm publish`, then `mcp-publisher publish`.
