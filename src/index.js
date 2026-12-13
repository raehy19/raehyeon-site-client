/**
 * Client for the public, read-only content API of raehyeon.com.
 * No API key, no dependencies. Works anywhere `fetch` exists (Node 18+, browsers, edge runtimes).
 */

import { DEFAULT_TIMEOUT_MS, RaehyeonApiError, fetchText } from './http.js';

export { RaehyeonApiError };
export const DEFAULT_BASE_URL = 'https://raehyeon.com';
export const MCP_URL = 'https://raehyeon.com/mcp';

export function createClient({ baseUrl = DEFAULT_BASE_URL, fetch: fetcher = (...args) => globalThis.fetch(...args), timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const root = baseUrl.replace(/\/+$/, '');

  async function request(path, init) {
    const { ok, status, text } = await fetchText(fetcher, `${root}${path}`, { ...init, headers: { Accept: 'application/json', ...init?.headers } }, timeoutMs);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: an error page from a proxy, or an empty body.
    }
    if (!ok) {
      const error = body?.error ?? {};
      throw new RaehyeonApiError(status, error.code ?? 'http_error', error.message ?? `raehyeon.com returned HTTP ${status}`, error.hint);
    }
    if (typeof body !== 'object' || body === null) throw new RaehyeonApiError(status, 'invalid_response', `raehyeon.com returned HTTP ${status} without a JSON body.`);
    return body;
  }

  const query = (params) => {
    const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null);
    return entries.length ? `?${new URLSearchParams(entries.map(([key, value]) => [key, String(value)]))}` : '';
  };

  /** One page of the page list. Pass `nextCursor` back as `cursor` to continue. */
  async function listPages({ language, type, limit, cursor, signal } = {}) {
    const body = await request(`/api/v1/pages${query({ language, type, limit, cursor })}`, { signal });
    return { pages: body.data, nextCursor: body.next_cursor, hasMore: body.has_more, total: body.total };
  }

  return {
    /** Keyword search over every published page. Returns ranked hits with a snippet. */
    async search(q, { language, type, limit, signal } = {}) {
      return (await request(`/api/v1/search${query({ q, language, type, limit })}`, { signal })).data;
    },

    listPages,

    /** Every page matching the filter, following cursors. */
    async *allPages(filter = {}) {
      let cursor;
      do {
        const page = await listPages({ ...filter, limit: 100, cursor });
        yield* page.pages;
        cursor = page.nextCursor;
      } while (cursor);
    },

    /** One page with its full Markdown. `path` is a site path such as /en/about, or a raehyeon.com URL. */
    async getPage(path, { signal } = {}) {
      return (await request(`/api/v1/page${query({ path })}`, { signal })).data;
    },

    /**
     * NLWeb /ask: pages matching a natural-language question, as schema.org items.
     * Returns an empty array when nothing matches. Retrieval only; no text is generated.
     */
    async ask(text, { language, signal } = {}) {
      const body = await request('/ask', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: { text }, prefer: { streaming: false, ...(language && { 'accept-language': language }) } }),
      });
      if (body._meta?.response_type === 'failure') {
        if (body.error?.code === 'NO_RESULTS') return [];
        throw new RaehyeonApiError(200, body.error?.code ?? 'ask_failed', body.error?.message ?? 'The question could not be answered.');
      }
      return body.results;
    },
  };
}

const client = createClient();
export const search = client.search;
export const listPages = client.listPages;
export const getPage = client.getPage;
export const ask = client.ask;
