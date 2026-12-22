import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createBridge } from '../src/bridge.js';
import { RaehyeonApiError, createClient } from '../src/index.js';

const reply = (status, body, type = 'application/json') => new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': type } });
/** Never answers on its own; rejects the way fetch does when its signal aborts. */
const hang = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
/** A lost timeout or abort must fail the test, not hang the run. */
const WITHIN = { timeout: 10_000 };
const isError = (status, code) => (error) => error instanceof RaehyeonApiError && error.status === status && error.code === code;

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

test('every failure is a RaehyeonApiError: no connection, timeout, dropped body, body that is not JSON', WITHIN, async () => {
  const withFetch = (fetch, options) => createClient({ baseUrl: 'https://example.test', fetch, ...options });
  await assert.rejects(withFetch(async () => { throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') }); }).search('x'), (error) => isError(0, 'network_error')(error) && /ENOTFOUND/.test(error.message));
  await assert.rejects(withFetch(hang, { timeoutMs: 20 }).getPage('/en'), isError(0, 'timeout'));
  const dropped = new ReadableStream({ start: (controller) => controller.error(new TypeError('terminated')) });
  await assert.rejects(withFetch(async () => new Response(dropped)).listPages(), isError(0, 'network_error'));
  await assert.rejects(withFetch(async () => reply(200, '<html>', 'text/html')).search('x'), isError(200, 'invalid_response'));
  await assert.rejects(withFetch(async () => reply(502, '<html>', 'text/html')).ask('x'), isError(502, 'http_error'));
});

test('an aborted call rejects with the reason of its signal', WITHIN, async () => {
  const client = createClient({ fetch: hang });
  const reason = new Error('stop');
  for (const call of [(signal) => client.search('x', { signal }), (signal) => client.getPage('/en', { signal }), (signal) => client.ask('x', { signal }), (signal) => client.allPages({ signal }).next()]) {
    const controller = new AbortController();
    const pending = call(controller.signal);
    controller.abort(reason);
    await assert.rejects(pending, (error) => error === reason);
  }
});

test('client methods work without their object', async () => {
  const { allPages } = createClient({ fetch: async () => reply(200, { data: [{ path: '/a' }], next_cursor: null }) });
  assert.deepEqual((await allPages().next()).value, { path: '/a' });
});

const bridge = (fetch, options) => {
  const out = [];
  return { out, handle: createBridge({ url: 'https://example.test/mcp', write: (message) => out.push(message), fetch, ...options }) };
};
const call = (id, method = 'tools/list') => JSON.stringify({ jsonrpc: '2.0', id, method });

test('the bridge answers every request once, whatever the remote does', WITHIN, async () => {
  const cases = [
    ['an HTML error page', async () => reply(502, '<html>Bad gateway</html>', 'text/html'), /HTTP 502/],
    ['an error body that is not JSON-RPC', async () => reply(429, { error: { code: 'rate_limited' } }), /HTTP 429/],
    ['an error without the request id', async () => reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }), /^Parse error$/],
    ['an empty body', async () => reply(202), /without an answer/],
    ['no connection', async () => { throw new TypeError('fetch failed'); }, /Could not reach/],
    ['no answer in time', hang, /within 20 ms/],
  ];
  for (const [name, fetch, message] of cases) {
    const { out, handle } = bridge(fetch, { timeoutMs: 20 });
    await handle(call(7));
    assert.equal(out.length, 1, name);
    assert.equal(out[0].jsonrpc, '2.0', name);
    assert.equal(out[0].id, 7, name);
    assert.match(out[0].error.message, message, name);
  }
});

test('the bridge passes answers through, as JSON or SSE, and is silent for notifications', async () => {
  const answer = { jsonrpc: '2.0', id: 'a', result: { tools: [] } };
  const progress = { jsonrpc: '2.0', method: 'notifications/message', params: {} };
  const json = bridge(async () => reply(200, answer));
  await json.handle(call('a'));
  assert.deepEqual(json.out, [answer]);
  const sse = bridge(async () => reply(200, `event: message\ndata: ${JSON.stringify(progress)}\n\nevent: message\ndata: ${JSON.stringify(answer)}\n\n`, 'text/event-stream'));
  await sse.handle(call('a'));
  assert.deepEqual(sse.out, [progress, answer]);
  const notification = bridge(async () => reply(500, 'oops', 'text/plain'));
  await notification.handle('{"jsonrpc":"2.0","method":"notifications/initialized"}');
  await notification.handle('   ');
  assert.deepEqual(notification.out, []);
  const broken = bridge(async () => assert.fail('must not be forwarded'));
  await broken.handle('{not json');
  await broken.handle('[]');
  assert.deepEqual(broken.out.map(({ id, error }) => [id, error.code]), [[null, -32700], [null, -32600]]);
});

test('the bridge runs requests side by side, honours cancellation, and sends the negotiated version', WITHIN, async () => {
  const versions = [];
  const { out, handle } = bridge((url, init) => {
    const { id, method } = JSON.parse(init.body);
    versions.push([method, init.headers['MCP-Protocol-Version']]);
    if (method === 'slow') return hang(url, init);
    return Promise.resolve(reply(200, { jsonrpc: '2.0', id, result: method === 'initialize' ? { protocolVersion: '2025-06-18' } : {} }));
  });
  await handle(call(1, 'initialize'));
  const slow = handle(call(2, 'slow'));
  await handle(call(3)); // Finishes while request 2 is still open.
  assert.deepEqual(out.map((message) => message.id), [1, 3]);
  await handle('{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":2}}');
  await slow;
  assert.deepEqual(out.map((message) => message.id), [1, 3]);
  assert.deepEqual(versions, [['initialize', undefined], ['slow', '2025-06-18'], ['tools/list', '2025-06-18']]);
});

test('the CLI prints help and rejects bad input without a network call', () => {
  const run = (...args) => spawnSync(process.execPath, ['bin/raehyeon.js', ...args], { encoding: 'utf8' });
  assert.match(run('--help').stdout, /raehyeon search <query>/);
  assert.equal(run('nope').status, 1);
  assert.match(run('search').stderr, /Usage: raehyeon search/);
  assert.match(run('pages', '--lang', 'fr').stderr, /--lang must be/);
  assert.match(run('search', 'x', '--lang').stderr, /--lang needs a value/);
  for (const limit of ['abc', '0', '26', '2.5']) assert.match(run('search', 'x', '--limit', limit).stderr, /--limit must be an integer from 1 to 25/);
  assert.equal(run('--version').stdout.trim(), JSON.parse(readFileSync('package.json', 'utf8')).version);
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
