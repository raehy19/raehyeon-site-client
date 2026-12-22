/** Internal transport shared by the client (index.js) and the MCP bridge (bridge.js). */

/**
 * Thrown for every failed call except one you abort yourself, which rejects with `signal.reason`.
 * For an API error, `code` and `hint` come from the JSON error body. Without a usable answer `code` is
 * `network_error` or `timeout` (status 0), or `invalid_response` (a success whose body is not JSON).
 */
export class RaehyeonApiError extends Error {
  constructor(status, code, message, hint, cause) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'RaehyeonApiError';
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

export const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * One HTTP exchange, body included, under one timeout: a connection can also drop, stall, or be
 * cancelled after the headers arrived.
 */
export async function fetchText(fetcher, url, { signal, ...init }, timeoutMs) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  let timedOut = false;
  const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : undefined;
  const onAbort = () => controller.abort(signal.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetcher(url, { ...init, signal: controller.signal });
    return { ok: response.ok, status: response.status, headers: response.headers, text: await response.text() };
  } catch (cause) {
    signal?.throwIfAborted();
    if (timedOut) throw new RaehyeonApiError(0, 'timeout', `No complete answer from ${url} within ${timeoutMs} ms.`, undefined, cause);
    throw new RaehyeonApiError(0, 'network_error', `Could not reach ${url}: ${cause?.cause?.message || cause?.message || cause}`, undefined, cause);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
