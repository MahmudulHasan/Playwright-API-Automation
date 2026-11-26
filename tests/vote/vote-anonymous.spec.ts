import { test, expect } from '@fixtures';
import { TestData } from '@data/testData';

/**
 * POST /api/jokes/{jokeId}/vote — WITHOUT a session.
 * These tests are safe to run against production: anonymous votes change nothing.
 */
test.describe('POST /api/jokes/{jokeId}/vote (anonymous)', () => {
  test('voting on a real joke without a session → 401 not_signed_in @smoke', async ({ jokes, sampleJoke }) => {
    await expect(await jokes.vote(sampleJoke.id, { value: 1 })).toBeApiError(401, 'not_signed_in');
  });

  test('dislike without a session → 401 not_signed_in @regression', async ({ jokes, sampleJoke }) => {
    await expect(await jokes.vote(sampleJoke.id, { value: -1 })).toBeApiError(401, 'not_signed_in');
  });

  test('sign-in is checked before existence: unknown joke → 401, not 404 @regression', async ({ jokes }) => {
    // Docs: "an anonymous caller gets 401 even for a joke that doesn't exist".
    // This prevents anonymous callers from probing which joke IDs exist.
    await expect(await jokes.vote(TestData.nonExistentId(), { value: 1 })).toBeApiError(401, 'not_signed_in');
  });

  test('a forged session cookie is rejected → 401 @regression', async ({ playwright, baseURL }) => {
    // A fresh context with a fake cookie: the server must verify the signature.
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Cookie: '__Secure-authjs.session-token=forged.token.value; authjs.session-token=forged' },
    });
    try {
      const res = await ctx.post(`/api/jokes/${TestData.nonExistentId()}/vote`, { data: { value: 1 } });
      await expect(res).toBeApiError(401, 'not_signed_in');
    } finally {
      await ctx.dispose();
    }
  });

  test('GET is not allowed on the vote endpoint @regression', async ({ request, sampleJoke }) => {
    // Only POST is defined. Using the raw `request` fixture is fine for one-off checks.
    const res = await request.get(`/api/jokes/${sampleJoke.id}/vote`);
    expect(res.status()).toBe(405);
  });

  /**
   * KNOWN DISCREPANCY (found by this suite, 2026-11-26):
   * The docs say "The sign-in check comes first", but the live API validates the
   * body and ID length BEFORE the session, answering 400 bad_request to anonymous
   * callers. `test.fail()` documents this: the test is EXPECTED to fail today. When
   * the API (or the docs) get fixed, this test starts passing, Playwright reports
   * "expected to fail but passed", and you know to remove the annotation.
   */
  test.describe('auth check precedes validation (per docs)', () => {
    test('malformed JSON body without a session → 401 @regression', async ({ jokes, sampleJoke }) => {
      test.fail(true, 'Live API returns 400 bad_request: validation runs before the sign-in check');
      await expect(await jokes.voteRaw(sampleJoke.id, 'not json')).toBeApiError(401, 'not_signed_in');
    });

    test('over-long joke ID without a session → 401 @regression', async ({ jokes }) => {
      test.fail(true, 'Live API returns 400 bad_request: ID length is checked before the sign-in check');
      await expect(await jokes.vote(TestData.tooLongId, { value: 1 })).toBeApiError(401, 'not_signed_in');
    });
  });
});
