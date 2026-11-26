import { test as base, type APIRequestContext } from '@playwright/test';
import { JokesClient } from '../api/JokesClient';
import { UsersClient } from '../api/UsersClient';
import { AuthClient } from '../api/AuthClient';
import { ShareCardClient } from '../api/ShareCardClient';
import { JokePageSchema, SessionSchema, type Joke, type Session } from '../schemas';

/**
 * Custom fixtures — Playwright's dependency-injection system.
 *
 * A test just names what it needs:
 *     test('...', async ({ jokes, sampleJoke }) => { ... })
 * and Playwright builds those objects (and tears them down) for that test only.
 * No beforeEach boilerplate, no shared mutable state between tests.
 */

type ApiFixtures = {
  // Anonymous clients (built on Playwright's built-in `request` fixture)
  jokes: JokesClient;
  users: UsersClient;
  auth: AuthClient;
  shareCard: ShareCardClient;

  // Data fixtures
  /** The newest public joke. Skips the test if the site has no jokes. */
  sampleJoke: Joke;

  // Signed-in fixtures — the test is SKIPPED automatically when LM_SESSION_TOKEN is not set.
  memberRequest: APIRequestContext;
  memberJokes: JokesClient;
  memberAuth: AuthClient;
  /** Current session of the signed-in member. */
  me: Session;
};

/** Auth.js uses the `__Secure-` prefix on HTTPS only. */
function sessionCookieName(baseURL: string): string {
  return baseURL.startsWith('https://') ? '__Secure-authjs.session-token' : 'authjs.session-token';
}

export const test = base.extend<ApiFixtures>({
  jokes: async ({ request }, use) => use(new JokesClient(request)),
  users: async ({ request }, use) => use(new UsersClient(request)),
  auth: async ({ request }, use) => use(new AuthClient(request)),
  shareCard: async ({ request }, use) => use(new ShareCardClient(request)),

  sampleJoke: async ({ jokes }, use) => {
    const res = await jokes.list();
    const page = JokePageSchema.parse(await res.json());
    base.skip(page.jokes.length === 0, 'No public jokes on this environment');
    await use(page.jokes[0]!);
  },

  memberRequest: async ({ playwright, baseURL }, use) => {
    const token = process.env.LM_SESSION_TOKEN;
    base.skip(!token, 'Set LM_SESSION_TOKEN in .env to run signed-in tests');

    // A separate request context = a separate "user". It carries the session cookie,
    // while the default `request` fixture stays anonymous. Both can be used in one test.
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: {
        Accept: 'application/json',
        Cookie: `${sessionCookieName(baseURL!)}=${token}`,
      },
    });
    await use(ctx);
    await ctx.dispose(); // teardown: always release the context
  },

  memberJokes: async ({ memberRequest }, use) => use(new JokesClient(memberRequest)),
  memberAuth: async ({ memberRequest }, use) => use(new AuthClient(memberRequest)),

  me: async ({ memberAuth }, use) => {
    const res = await memberAuth.session();
    const body = await res.json();
    if (body === null) {
      throw new Error('LM_SESSION_TOKEN is set but the session is null — the token is expired or invalid.');
    }
    await use(SessionSchema.parse(body));
  },
});

export { expect } from '../helpers/matchers';
