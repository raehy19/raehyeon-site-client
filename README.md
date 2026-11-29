# raehyeon

Client, CLI, and agent kit for [raehyeon.com](https://raehyeon.com), the portfolio of Raehyeon (Neo) Jeong.

The site publishes its content for machines as well as people: an MCP server, a small JSON API, a natural-language search endpoint, and Markdown for every page. This repository is the easy way in. Everything is read-only and public. No account and no API key.

Full documentation: <https://raehyeon.com/en/developers>

## MCP server

Add the remote server to any MCP client:

```json
{
  "mcpServers": {
    "raehyeon": { "type": "http", "url": "https://raehyeon.com/mcp" }
  }
}
```

With Claude Code:

```sh
claude mcp add --transport http raehyeon https://raehyeon.com/mcp
```

For clients that only speak stdio, the CLI bridges to the same server:

```json
{
  "mcpServers": {
    "raehyeon": { "command": "npx", "args": ["-y", "github:raehy19/raehyeon-site-client", "mcp"] }
  }
}
```

Tools: `search_site`, `list_projects`, `list_essays`, `read_page`, `get_site_overview`, `get_contact`. Every published page is also a Markdown resource. Registry name: `com.raehyeon/site`.

## CLI

```sh
npx github:raehy19/raehyeon-site-client search "payments platform"
npx github:raehy19/raehyeon-site-client ask "What did he build at Parentlyze?"
npx github:raehy19/raehyeon-site-client read /en/projects-log/parentlyze
npx github:raehy19/raehyeon-site-client projects --lang ko
```

Add `--json` for raw JSON and `--help` for every command. Installed globally (`npm install -g github:raehy19/raehyeon-site-client`), the command is `raehyeon`.

## Library

```sh
npm install github:raehy19/raehyeon-site-client
```

```js
import { search, getPage, ask, createClient } from 'raehyeon';

const hits = await search('speech engine', { language: 'en', limit: 5 });
const page = await getPage(hits[0].path);   // { title, url, markdown, ... }
const items = await ask('How can I contact him?');

// Walk every project, following cursors
const client = createClient();
for await (const project of client.allPages({ type: 'project', language: 'en' })) {
  console.log(project.title, project.url);
}
```

Zero dependencies, ESM, types included. Errors are `RaehyeonApiError` with `status`, `code`, and `hint` from the API.

## Agent skill

`skills/read-raehyeon-site/SKILL.md` teaches an agent which route to use for which question.

```sh
npx skills add raehy19/raehyeon-site-client
```

The same file is served at <https://raehyeon.com/.well-known/agent-skills/read-raehyeon-site/SKILL.md>.

## HTTP, without this package

```sh
curl "https://raehyeon.com/api/v1/search?q=parentlyze&language=en"
curl "https://raehyeon.com/api/v1/page?path=/en/about"
curl -X POST https://raehyeon.com/ask -H "Content-Type: application/json" \
  -d '{"query":{"text":"What did he build at Parentlyze?"}}'
```

OpenAPI: <https://raehyeon.com/openapi.json>

## What it does not do

Nothing here writes data, sends messages, or reaches the products described in the case studies. Search is keyword matching over published pages; no text is generated. Confidential client projects stay masked, exactly as on the website. The website's source code is not part of this repository.

## License

Code: MIT. Site content returned by the API belongs to Raehyeon (Neo) Jeong; cite the canonical page URL included in every result.
