import { test, expect } from '@fixtures';
import { JokePageSchema, type JokePage } from '@schemas';
import { TestData } from '@data/testData';
import { graphemeLength } from '@helpers/text';

/**
 * GET /api/jokes
 * Docs: "All approved jokes, newest first, in batches of 20".
 */
test.describe('GET /api/jokes', () => {
  test('returns 200 with a valid JokePage @smoke', async ({ jokes }) => {
    const res = await jokes.list();

    await expect(res).toHaveStatus(200);
    expect(res.headers()['content-type']).toContain('application/json');

    // Type it `unknown`, not `any`: an API response is untrusted until validated.
    // (Bonus: Playwright only offers custom matchers like toMatchSchema on non-`any` values.)
    const body: unknown = await res.json();
    expect(body).toMatchSchema(JokePageSchema);
  });

  test('sends Cache-Control: private, no-store @regression', async ({ jokes }) => {
    const res = await jokes.list();
    const cacheControl = res.headers()['cache-control'] ?? '';
    expect(cacheControl).toContain('private');
    expect(cacheControl).toContain('no-store');
  });

  test.describe('content rules', () => {
    // Fetch once, check many rules. `test.step` makes each rule show up in the report.
    let page: JokePage;

    test.beforeEach(async ({ jokes }) => {
      page = JokePageSchema.parse(await (await jokes.list()).json());
    });

    test('public list only contains approved, human jokes @regression', async () => {
      for (const joke of page.jokes) {
        expect.soft(joke.status, `joke ${joke.id}`).toBe('approved');
        expect.soft(joke.isBot, `joke ${joke.id}`).toBe(false);
      }
    });

    test('anonymous callers never get `myVote` @regression', async () => {
      // `expect.soft` keeps going after a failure, so ONE run reports EVERY bad joke.
      for (const joke of page.jokes) {
        expect.soft(joke, `joke ${joke.id}`).not.toHaveProperty('myVote');
      }
    });

    test('jokes are sorted newest first @regression', async () => {
      const times = page.jokes.map((j) => Date.parse(j.createdAt));
      const sorted = [...times].sort((a, b) => b - a);
      expect(times).toEqual(sorted);
    });

    test('joke text is 10–500 user-perceived characters @regression', async () => {
      for (const joke of page.jokes) {
        const len = graphemeLength(joke.text);
        expect.soft(len, `joke ${joke.id}`).toBeGreaterThanOrEqual(TestData.jokeTextMin);
        expect.soft(len, `joke ${joke.id}`).toBeLessThanOrEqual(TestData.jokeTextMax);
      }
    });

    test('no response leaks email addresses or vote counts @regression', async () => {
      const raw = JSON.stringify(page);
      expect(raw).not.toMatch(/"email"/i);
      expect(raw).not.toMatch(/"(likes|dislikes|votes|score|upvotes|downvotes)"/i);
      // And no email-looking value anywhere (e.g. as a displayName)
      expect(raw).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    });

    test('joke IDs are unique within a page @regression', async () => {
      const ids = page.jokes.map((j) => j.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  test.describe('pagination', () => {
    test('a page holds at most 20 jokes; a full page has a nextCursor @regression', async ({ jokes }) => {
      const page = JokePageSchema.parse(await (await jokes.list()).json());
      expect(page.jokes.length).toBeLessThanOrEqual(TestData.pageSize);
      if (page.jokes.length < TestData.pageSize) {
        // Fewer than 20 ⇒ this must be the last page.
        expect(page.nextCursor).toBeNull();
      }
    });

    test('following nextCursor walks the whole list without duplicates @regression', async ({ jokes }) => {
      const { jokes: all, pages } = await jokes.listAll();
      test.info().annotations.push({ type: 'info', description: `${all.length} jokes across ${pages} page(s)` });

      const ids = all.map((j) => j.id);
      expect(new Set(ids).size, 'no joke appears twice across pages').toBe(ids.length);

      const times = all.map((j) => Date.parse(j.createdAt));
      expect(times, 'newest first across page boundaries').toEqual([...times].sort((a, b) => b - a));
    });

    test('empty cursor is treated as the first page @regression', async ({ jokes }) => {
      const first = JokePageSchema.parse(await (await jokes.list()).json());
      const res = await jokes.list('');
      await expect(res).toHaveStatus(200);
      const empty = JokePageSchema.parse(await res.json());
      expect(empty.jokes.map((j) => j.id)).toEqual(first.jokes.map((j) => j.id));
    });

    // Data-driven tests: one test per input, each reported separately.
    for (const cursor of TestData.invalidCursors) {
      test(`invalid cursor "${cursor.slice(0, 20)}" → 400 invalid_cursor @regression`, async ({ jokes }) => {
        await expect(await jokes.list(cursor)).toBeApiError(400, 'invalid_cursor');
      });
    }
  });
});
