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
  search(q: string, options?: PageFilter & { limit?: number }): Promise<SearchHit[]>;
  listPages(options?: PageFilter & { limit?: number; cursor?: string }): Promise<PageList>;
  allPages(filter?: PageFilter): AsyncGenerator<Page, void, void>;
  getPage(path: string): Promise<PageWithMarkdown>;
  ask(text: string, options?: { language?: Language }): Promise<AskResult[]>;
}
export class RaehyeonApiError extends Error {
  status: number;
  code: string;
  hint?: string;
}
export const DEFAULT_BASE_URL: string;
export const MCP_URL: string;
export function createClient(options?: { baseUrl?: string; fetch?: typeof fetch }): Client;
export const search: Client['search'];
export const listPages: Client['listPages'];
export const getPage: Client['getPage'];
export const ask: Client['ask'];
