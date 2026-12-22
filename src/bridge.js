/** Bridges newline-delimited JSON-RPC (MCP stdio) to the remote, stateless Streamable HTTP server. */
import { DEFAULT_TIMEOUT_MS, RaehyeonApiError, fetchText } from './http.js';

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value) => typeof value === 'string' || typeof value === 'number';

/** The JSON-RPC messages in a response body: plain JSON, or the `data:` events of an SSE stream. */
function parseMessages(text, contentType) {
  if (!contentType?.includes('text/event-stream')) return [JSON.parse(text)];
  return text
    .split(/\r?\n\r?\n/)
    .map((event) => event.split(/\r?\n/).filter((row) => row.startsWith('data:')).map((row) => row.slice(5).trimStart()).join('\n'))
    .filter(Boolean)
    .map((data) => JSON.parse(data));
}

/**
 * Returns `handle(line)`, which forwards one input line and resolves when it is dealt with. `write` gets
 * one JSON-RPC message per call. Every request gets exactly one answer, whatever the remote does, because
 * an MCP client waits for it: a timeout, an HTML error page, or an error body without the request id all
 * become a JSON-RPC error for that request. Requests run side by side, so a slow one does not hold up the rest.
 */
export function createBridge({ url, write, fetch: fetcher = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const inFlight = new Map();
  let protocolVersion;

  const fail = (id, code, message) => write({ jsonrpc: '2.0', id, error: { code, message } });

  async function forward(message) {
    const id = isId(message.id) && typeof message.method === 'string' ? message.id : undefined;
    const controller = new AbortController();
    if (id !== undefined) inFlight.set(id, controller);
    try {
      const { ok, status, headers, text } = await fetchText(fetcher, url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          // Required by the protocol on every request after initialization.
          ...(protocolVersion && message.method !== 'initialize' && { 'MCP-Protocol-Version': protocolVersion }),
        },
        body: JSON.stringify(message),
        signal: controller.signal,
      }, timeoutMs);
      if (id === undefined) return; // Notifications and responses get no answer.

      let messages = [];
      try {
        messages = parseMessages(text, headers.get('content-type')).filter((entry) => isObject(entry) && entry.jsonrpc === '2.0');
      } catch {
        // Not JSON, for example an error page. Reported below.
      }
      let answer;
      for (const entry of messages) {
        if (typeof entry.method === 'string') write(entry); // A server notification sent along with the answer.
        else if (entry.id === id) answer = entry;
        else if (entry.error && entry.id == null) answer ??= { ...entry, id }; // The remote could not read the id.
      }
      if (!answer) return fail(id, -32603, `${url} returned HTTP ${status}${ok ? ' without an answer to this request' : ''}.`);
      if (message.method === 'initialize') protocolVersion = answer.result?.protocolVersion;
      write(answer);
    } catch (cause) {
      // A cancelled request gets no answer, as the protocol asks.
      if (id !== undefined && !controller.signal.aborted) fail(id, -32603, cause instanceof RaehyeonApiError ? cause.message : `Bridge error: ${cause.message}`);
    } finally {
      if (inFlight.get(id) === controller) inFlight.delete(id);
    }
  }

  return async function handle(line) {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return fail(null, -32700, 'Parse error: the input line is not valid JSON.');
    }
    if (!isObject(message)) return fail(null, -32600, 'Invalid Request: expected one JSON-RPC 2.0 object per line.');
    if (message.method === 'notifications/cancelled') return inFlight.get(message.params?.requestId)?.abort();
    await forward(message);
  };
}
