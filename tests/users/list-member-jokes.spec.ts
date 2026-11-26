import { test, expect } from '@fixtures';
import { JokePageSchema } from '@schemas';
import { TestData } from '@data/testData';

/**
 * GET /api/users/{userId}/jokes
 *
 * Notice we never hard-code a user ID: `sampleJoke` (a fixture) gives us a real
 * author from the live data. Hard-coded IDs break the day that user is deleted.
 */
test.describe('GET /api/users/{userId}/jokes', () => {
  test('returns 200 and only that member’s jokes @smoke', async ({ users, sampleJoke }) => {
    const authorId = sampleJoke.author.id;

    const res = await users.listJokes(authorId);
    await expect(res).toHaveStatus(200);

    const page = JokePageSchema.parse(await res.json());
    expect(page.jokes.length).toBeGreaterThan(0);
    for (const joke of page.jokes) {
      expect.soft(joke.author.id).toBe(authorId);
    }
  });

  test('anonymous callers only see approved jokes @regression', async ({ users, sampleJoke }) => {
    const page = JokePageSchema.parse(await (await users.listJokes(sampleJoke.author.id)).json());
    for (const joke of page.jokes) {
      expect.soft(joke.status, `joke ${joke.id}`).toBe('approved');
      expect.soft(joke).not.toHaveProperty('myVote');
    }
  });

  test('member list contains the sample joke and is newest first @regression', async ({ users, sampleJoke }) => {
    const page = JokePageSchema.parse(await (await users.listJokes(sampleJoke.author.id)).json());
    // sampleJoke is the newest joke site-wide, so it must be the newest for its author too.
    expect(page.jokes[0]?.id).toBe(sampleJoke.id);

    const times = page.jokes.map((j) => Date.parse(j.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  test('sends Cache-Control: private, no-store @regression', async ({ users, sampleJoke }) => {
    const res = await users.listJokes(sampleJoke.author.id);
    expect(res.headers()['cache-control']).toMatch(/private.*no-store|no-store.*private/);
  });

  test('unknown member → 404 not_found @regression', async ({ users }) => {
    await expect(await users.listJokes(TestData.nonExistentId())).toBeApiError(404, 'not_found');
  });

  test('invalid cursor → 400 invalid_cursor @regression', async ({ users, sampleJoke }) => {
    await expect(await users.listJokes(sampleJoke.author.id, 'garbage')).toBeApiError(400, 'invalid_cursor');
  });

  test('ID with URL-special characters is handled safely @regression', async ({ users }) => {
    // encodeURIComponent in the client turns this into one path segment.
    // Must be a clean 404, never a 500 or a different route.
    await expect(await users.listJokes('../jokes?x=1')).toBeApiError(404, 'not_found');
  });
});
