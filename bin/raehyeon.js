#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { MCP_URL, RaehyeonApiError, createClient } from '../src/index.js';

const HELP = `raehyeon — read raehyeon.com, the portfolio of Raehyeon (Neo) Jeong, from a terminal.

Usage:
  raehyeon search <query>       Search published pages
  raehyeon ask <question>       Ask in natural language (NLWeb)
  raehyeon read <path>          Print one page as Markdown, e.g. /en/about
  raehyeon projects             List project case studies
  raehyeon essays               List essays
  raehyeon pages                List every published page
  raehyeon mcp                  Run a stdio MCP server that bridges to ${MCP_URL}

Options:
  --lang <en|ko>    Content language (default: en for lists, both for search)
  --limit <n>       Maximum number of search results
  --json            Print raw JSON
  -h, --help        Show this help

Everything is read-only and needs no account or API key.
Docs: https://raehyeon.com/en/developers`;

function parse(argv) {
  const options = { positional: [] };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--json') options.json = true;
    else if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '--lang' || arg === '--limit') options[arg.slice(2)] = argv[++index];
    else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}. Run "raehyeon --help".`);
    else options.positional.push(arg);
  }
  return options;
}

const line = (page) => `${page.title}\n  ${page.summary}\n  ${page.url}  (path: ${page.path})`;

/** Bridges newline-delimited JSON-RPC on stdio to the remote Streamable HTTP server. */
async function runMcpBridge() {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const raw of input) {
    if (!raw.trim()) continue;
    let id = null;
    try {
      id = JSON.parse(raw).id ?? null;
      const response = await fetch(MCP_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: raw });
      const body = await response.text();
      // Notifications are acknowledged with 202 and no body.
      if (body) process.stdout.write(`${JSON.stringify(JSON.parse(body))}\n`);
    } catch (cause) {
      if (id !== null) process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32603, message: `Bridge error: ${cause.message}` } })}\n`);
    }
  }
}

async function main() {
  const { positional: [command, ...rest], json, help, lang, limit } = parse(process.argv.slice(2));
  if (help || !command) return console.log(HELP);
  if (lang && lang !== 'en' && lang !== 'ko') throw new Error('--lang must be "en" or "ko".');
  if (command === 'mcp') return runMcpBridge();

  const client = createClient();
  const print = (value, text) => console.log(json ? JSON.stringify(value, null, 2) : text(value));
  const text = rest.join(' ').trim();
  const list = async (type) => {
    const pages = [];
    for await (const page of client.allPages({ type, language: lang ?? (type ? 'en' : undefined) })) pages.push(page);
    print(pages, (items) => items.map(line).join('\n\n'));
  };

  switch (command) {
    case 'search': {
      if (!text) throw new Error('Usage: raehyeon search <query>');
      return print(await client.search(text, { language: lang, limit: limit && Number(limit) }), (hits) => hits.length ? hits.map((hit) => `${line(hit)}\n  … ${hit.snippet}`).join('\n\n') : 'No published page matches. Try fewer or different keywords.');
    }
    case 'ask': {
      if (!text) throw new Error('Usage: raehyeon ask <question>');
      return print(await client.ask(text, { language: lang }), (items) => items.length ? items.map((item) => `${item.name}\n  ${item.description}\n  ${item.url}`).join('\n\n') : 'No published page matches. Try different keywords.');
    }
    case 'read': {
      if (!text) throw new Error('Usage: raehyeon read <path>, for example: raehyeon read /en/about');
      return print(await client.getPage(text), (page) => page.markdown);
    }
    case 'projects': return list('project');
    case 'essays': return list('essay');
    case 'pages': return list(undefined);
    default: throw new Error(`Unknown command "${command}". Run "raehyeon --help".`);
  }
}

main().catch((cause) => {
  console.error(cause instanceof RaehyeonApiError && cause.hint ? `${cause.message} ${cause.hint}` : cause.message);
  process.exitCode = 1;
});
