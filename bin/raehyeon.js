#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createBridge } from '../src/bridge.js';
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
  --lang <en|ko>    Content language (default: en for projects and essays, both for the rest)
  --limit <n>       Maximum number of search results, 1 to 25 (default 8)
  --json            Print raw JSON
  -h, --help        Show this help
  -v, --version     Show the version

Everything is read-only and needs no account or API key.
Docs: https://raehyeon.com/en/developers`;

function parse(argv) {
  const options = { positional: [] };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--json') options.json = true;
    else if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '-v' || arg === '--version') options.version = true;
    else if (arg === '--lang' || arg === '--limit') {
      const value = argv[++index];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value.`);
      options[arg.slice(2)] = value;
    }
    else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}. Run "raehyeon --help".`);
    else options.positional.push(arg);
  }
  return options;
}

const line = (page) => `${page.title}\n  ${page.summary}\n  ${page.url}  (path: ${page.path})`;

/** Runs until stdin closes and every open request is answered. */
async function runMcpBridge() {
  const handle = createBridge({ url: MCP_URL, write: (message) => process.stdout.write(`${JSON.stringify(message)}\n`) });
  // Nobody is reading any more: stop instead of crashing with an uncaught EPIPE.
  process.stdout.on('error', () => process.exit());
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    const done = handle(line);
    // Later requests carry the protocol version this one negotiates, so wait for it.
    if (line.includes('"initialize"')) await done;
  }
}

async function main() {
  const { positional: [command, ...rest], json, help, version, lang, limit } = parse(process.argv.slice(2));
  if (version) return console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  if (help || !command) return console.log(HELP);
  if (lang !== undefined && lang !== 'en' && lang !== 'ko') throw new Error('--lang must be "en" or "ko".');
  if (limit !== undefined && !/^([1-9]|1\d|2[0-5])$/.test(limit)) throw new Error('--limit must be an integer from 1 to 25.');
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
