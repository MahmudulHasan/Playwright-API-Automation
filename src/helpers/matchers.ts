import { expect as base, type APIResponse } from '@playwright/test';
import type { ZodTypeAny } from 'zod';
import { ErrorSchema } from '../schemas';

/**
 * Custom matchers with `expect.extend`.
 *
 * Instead of repeating 3–4 lines in every test:
 *     expect(res.status()).toBe(400);
 *     const body = await res.json();
 *     expect(body).toEqual({ error: 'invalid_cursor' });
 * you write:
 *     await expect(res).toBeApiError(400, 'invalid_cursor');
 *
 * And failures print the response body, which is what you need when debugging.
 */
export const expect = base.extend({
  /** Validate any value against a zod schema; prints every violated path on failure. */
  // `received: any` so this matcher can be called on any value.
  toMatchSchema(received: any, schema: ZodTypeAny) {
    const result = schema.safeParse(received);
    const pass = result.success;
    const issues = result.success
      ? ''
      : result.error.issues.map((i) => `  • ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
    return {
      pass,
      name: 'toMatchSchema',
      message: () =>
        pass
          ? 'Expected value NOT to match the schema, but it did.'
          : `Schema validation failed:\n${issues}\n\nReceived:\n${JSON.stringify(received, null, 2).slice(0, 2000)}`,
    };
  },

  /** Assert a documented error response: status + `{ "error": code }` + JSON content type. */
  async toBeApiError(res: APIResponse, status: number, code: string) {
    const text = await res.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    const isJson = (res.headers()['content-type'] ?? '').includes('application/json');
    const shapeOk = ErrorSchema.safeParse(body).success;
    const pass =
      res.status() === status && isJson && shapeOk && (body as { error?: string }).error === code;
    return {
      pass,
      name: 'toBeApiError',
      message: () =>
        `Expected ${status} { "error": "${code}" } (application/json)\n` +
        `Received ${res.status()} ${res.headers()['content-type']}\n${text.slice(0, 1000)}`,
    };
  },

  /** Assert the HTTP status and show the body when it doesn't match. */
  async toHaveStatus(res: APIResponse, status: number) {
    const pass = res.status() === status;
    // `message` must be synchronous, so read the body up front.
    const body = pass ? '' : (await res.text()).slice(0, 1000);
    return {
      pass,
      name: 'toHaveStatus',
      message: () => `Expected HTTP ${status}, got ${res.status()} for ${res.url()}\n${body}`,
    };
  },
});
