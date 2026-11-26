import type { APIResponse } from '@playwright/test';
import { BaseClient } from './BaseClient';
import { JokePageSchema, type Joke, type VoteValue } from '../schemas';

/** `/api/jokes` and `/api/jokes/{id}/vote` */
export class JokesClient extends BaseClient {
  /** GET /api/jokes — one batch (max 20), newest first. */
  list(cursor?: string): Promise<APIResponse> {
    return this.get('/api/jokes', { cursor });
  }

  /**
   * POST /api/jokes/{jokeId}/vote
   * `body` is `unknown` on purpose so negative tests can send malformed bodies.
   */
  vote(jokeId: string, body: { value: VoteValue } | unknown): Promise<APIResponse> {
    return this.post(`/api/jokes/${this.seg(jokeId)}/vote`, body);
  }

  /** Raw-string body variant, for "not even JSON" negative tests. */
  voteRaw(jokeId: string, rawBody: string): Promise<APIResponse> {
    return this.post(`/api/jokes/${this.seg(jokeId)}/vote`, rawBody, {
      'Content-Type': 'application/json',
    });
  }

  /**
   * Convenience: walk every page by following `nextCursor` until it is null.
   * `maxPages` is a safety net so a pagination bug can't loop forever.
   */
  async listAll(maxPages = 50): Promise<{ jokes: Joke[]; pages: number }> {
    const jokes: Joke[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const res = await this.list(cursor);
      if (!res.ok()) throw new Error(`GET /api/jokes failed: ${res.status()} ${await res.text()}`);
      const page = JokePageSchema.parse(await res.json());
      jokes.push(...page.jokes);
      cursor = page.nextCursor ?? undefined;
      pages++;
    } while (cursor && pages < maxPages);
    return { jokes, pages };
  }
}
