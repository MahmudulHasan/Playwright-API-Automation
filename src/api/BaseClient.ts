import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * Base class for every API client ("API Object Model" — the API-testing cousin
 * of the Page Object Model).
 *
 * Why wrap Playwright's `request` at all?
 *  - Tests read like intent: `jokes.list()` instead of `request.get('/api/jokes')`.
 *  - If an endpoint path changes, you fix ONE file, not fifty tests.
 *  - Clients return the raw `APIResponse`, so tests still decide what to assert
 *    (status, headers, body). Clients never assert — that keeps them reusable for
 *    both positive and negative tests.
 */
export abstract class BaseClient {
  constructor(protected readonly request: APIRequestContext) {}

  /** Encode a path segment so IDs with odd characters can't break the URL. */
  protected seg(value: string): string {
    return encodeURIComponent(value);
  }

  protected get(path: string, params?: Record<string, string | undefined>): Promise<APIResponse> {
    return this.request.get(path, { params: clean(params) });
  }

  protected post(path: string, data?: unknown, headers?: Record<string, string>): Promise<APIResponse> {
    return this.request.post(path, { data, headers });
  }
}

/** Drop undefined query params so `?cursor=undefined` is never sent. */
function clean(params?: Record<string, string | undefined>): Record<string, string> | undefined {
  if (!params) return undefined;
  return Object.fromEntries(
    Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined),
  );
}
