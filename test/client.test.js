import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { RaehyeonApiError, createClient } from '../src/index.js';

const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

test('requests are built from options and errors carry the API code and hint', async () => {
  const calls = [];
  const client = createClient({
    baseUrl: 'https://example.test/',
    fetch: async (url, init) => {
      calls.push([url, init?.method ?? 'GET']);
      if (url.includes('/page?')) return reply(404, { error: { code: 'not_found', message: 'No published page.', hint: 'List valid paths.' } });
      if (url.includes('cursor=abc')) return reply(200, { data: [{ path: '/b' }], next_cursor: null, has_more: false, total: 2 });
      if (url.includes('/pages')) return reply(200, { data: [{ path: '/a' }], next_cursor: 'abc', has_more: true, total: 2 });
      if (url.endsWith('/ask')) return reply(200, JSON.parse(init.body).query.text === 'none' ? { _meta: { response_type: 'failure' }, error: { code: 'NO_RESULTS' } } : { _meta: { response_type: 'answer' }, results: [{ name: 'x' }] });
      return reply(200, { data: [{ path: '/hit' }] });
    },
  });
  assert.deepEqual(await client.search('a b', { language: 'ko', limit: 3 }), [{ path: '/hit' }]);
  assert.equal(calls[0][0], 'https://example.test/api/v1/search?q=a+b&language=ko&limit=3');
  const all = [];
  for await (const page of client.allPages({ type: 'project' })) all.push(page.path);
  assert.deepEqual(all, ['/a', '/b']);
  assert.deepEqual(await client.ask('none'), []);
  assert.deepEqual(await client.ask('something'), [{ name: 'x' }]);
  await assert.rejects(client.getPage('/en/nope'), (error) => error instanceof RaehyeonApiError && error.status === 404 && error.code === 'not_found' && error.hint === 'List valid paths.');
});

test('the CLI prints help and rejects bad input without a network call', () => {
  const run = (...args) => spawnSync(process.execPath, ['bin/raehyeon.js', ...args], { encoding: 'utf8' });
  assert.match(run('--help').stdout, /raehyeon search <query>/);
  assert.equal(run('nope').status, 1);
  assert.match(run('search').stderr, /Usage: raehyeon search/);
  assert.match(run('pages', '--lang', 'fr').stderr, /--lang must be/);
});

// Live checks against production. Run with: npm run test:live
test('live: search, read, ask, and the MCP bridge work against raehyeon.com', { skip: !process.env.RAEHYEON_LIVE }, async () => {
  const client = createClient();
  const hits = await client.search('parentlyze', { language: 'en', limit: 3 });
  assert.equal(hits[0].path, '/en/projects-log/parentlyze');
  assert.ok((await client.getPage(hits[0].path)).markdown.startsWith('---\n'));
  assert.ok((await client.ask('What did he build at Parentlyze?')).length > 0);
  assert.equal((await client.listPages({ type: 'project', language: 'ko', limit: 5 })).pages.length, 5);
  const bridge = spawnSync(process.execPath, ['bin/raehyeon.js', 'mcp'], { encoding: 'utf8', input: '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"0"}}}\n{"jsonrpc":"2.0","method":"notifications/initialized"}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n' });
  const lines = bridge.stdout.trim().split('\n').map((entry) => JSON.parse(entry));
  assert.deepEqual(lines.map((entry) => entry.id), [1, 2]);
  assert.equal(lines[1].result.tools.length, 6);
});
