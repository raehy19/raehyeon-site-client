export type Language = 'en' | 'ko';
export type PageType = 'home' | 'profile' | 'contact' | 'privacy' | 'developers' | 'project-index' | 'essay-index' | 'project' | 'essay';

export interface Page {
  /** Stable identifier: the site path, such as /en/projects-log/parentlyze. */
  path: string;
  type: PageType;
  language: Language;
  title: string;
  summary: string;
  /** Canonical HTML page. Cite this URL. */
  url: string;
  markdownUrl: string;
  /** Last update (YYYY-MM-DD) when published. */
  updated?: string;
}
export interface PageWithMarkdown extends Page {
  markdown: string;
}
export interface SearchHit extends Page {
  score: number;
  snippet: string;
}
export interface AskResult {
  '@type': string;
  '@id': string;
  name: string;
  url: string;
  description: string;
  inLanguage: Language;
  dateModified?: string;
  site: string;
  score: number;
  grounding: { snippet: string; source: string };
}
export interface RequestOptions {
  /** Cancels the call, which then rejects with `signal.reason`. */
  signal?: AbortSignal;
}
export interface PageFilter {
  language?: Language;
  type?: PageType;
}
export interface PageList {
  pages: Page[];
  nextCursor: string | null;
  hasMore: boolean;
  total: number;
}
export interface Client {
  /** `limit` is 1 to 25. Default 8. */
  search(q: string, options?: PageFilter & RequestOptions & { limit?: number }): Promise<SearchHit[]>;
  /** `limit` is 1 to 100. Default 20. */
  listPages(options?: PageFilter & RequestOptions & { limit?: number; cursor?: string }): Promise<PageList>;
  allPages(filter?: PageFilter & RequestOptions): AsyncGenerator<Page, void, void>;
  getPage(path: string, options?: RequestOptions): Promise<PageWithMarkdown>;
  ask(text: string, options?: RequestOptions & { language?: Language }): Promise<AskResult[]>;
}
/** Thrown for every failed call except one you abort yourself. */
export class RaehyeonApiError extends Error {
  /** HTTP status, or 0 when there was no complete answer. */
  status: number;
  /** A code from the API, or `network_error`, `timeout`, `invalid_response`, `http_error`. */
  code: string;
  hint?: string;
}
export const DEFAULT_BASE_URL: string;
export const MCP_URL: string;
export function createClient(options?: {
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Longest wait for one complete answer, in milliseconds. Default 30000. 0 disables it. */
  timeoutMs?: number;
}): Client;
export const search: Client['search'];
export const listPages: Client['listPages'];
export const getPage: Client['getPage'];
export const ask: Client['ask'];
