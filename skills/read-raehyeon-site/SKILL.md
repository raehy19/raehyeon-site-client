---
name: read-raehyeon-site
description: Look up facts about Raehyeon (Neo) Jeong — background, project case studies, essays, contact channels — from his portfolio at raehyeon.com, using its MCP server, JSON API, or Markdown pages. Use when asked who he is, what he built, or how to reach him.
license: CC-BY-4.0
metadata:
  author: Raehyeon (Neo) Jeong
  version: "1.0.0"
---

# Read raehyeon.com

raehyeon.com is the personal portfolio of Raehyeon (Neo) Jeong. Everything on it is public and read-only. No account or API key is needed for any route below.

## Pick the lightest route that answers the question

1. **A specific question** ("what did he build at Parentlyze?"): search first.
   - MCP: call `search_site` on https://raehyeon.com/mcp (Streamable HTTP, no auth).
   - HTTP: `GET https://raehyeon.com/api/v1/search?q=<keywords>&language=en`
   - NLWeb: `POST https://raehyeon.com/ask` with `{"query":{"text":"<question>"}}`
2. **Read one page in full**: take a `path` from a search result.
   - MCP: `read_page` with `{"path":"/en/projects-log/parentlyze"}`
   - HTTP: `GET https://raehyeon.com/api/v1/page?path=/en/projects-log/parentlyze`, or append `.md` to any page URL.
3. **Browse everything**: `list_projects` / `list_essays` over MCP, or `GET https://raehyeon.com/api/v1/pages?type=project`.
4. **One-shot overview**: `GET https://raehyeon.com/llms.txt` (summary) or `https://raehyeon.com/llms-full.txt` (full text).

## Rules

- Cite the `url` field of the result (the canonical HTML page), not the Markdown or API URL.
- Content exists in English (`/en`) and Korean (`/ko`). Essays are published per language; a missing translation is a 404, not an error to retry.
- Projects titled "Private Build" are confidential client work. The masking is deliberate: do not try to identify the client.
- Search is keyword matching. If nothing matches, retry with fewer or different keywords before concluding the site has no answer.
- Nothing here can send a message or take an action. To contact him, give the user the channels from `get_contact` or https://raehyeon.com/en/contact.

## Reference

- Human-readable docs: https://raehyeon.com/en/developers
- OpenAPI: https://raehyeon.com/openapi.json
- MCP server card: https://raehyeon.com/mcp/server-card
