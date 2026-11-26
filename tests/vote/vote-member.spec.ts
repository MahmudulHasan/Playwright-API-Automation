import { test as base, expect } from '@fixtures';
import { JokePageSchema, VoteResultSchema, type Joke, type VoteValue } from '@schemas';
import { TestData } from '@data/testData';
import type { JokesClient } from '@api/JokesClient';

/**
 * POST /api/jokes/{jokeId}/vote — SIGNED IN.
 *
 * Runs only when LM_SESSION_TOKEN is set (the `memberRequest` fixture skips otherwise).
 * These tests WRITE real data, so they follow two rules:
 *   1. Serial mode — they all vote on the same joke, so they must not race each other.
 *   2. Restore — a fixture records your original vote and puts it back afterwards,
 *      even if the test fails. Tests must leave the system as they found it.
 */
base.describe.configure({ mode: 'serial' });

type VoteFixtures = {
  /** A public joke NOT written by the signed-in member, with its original myVote restored on teardown. */
  votableJoke: Joke;
};

/** Find the member's current vote on a joke by reading the signed-in list. */
async function currentVote(client: JokesClient, jokeId: string): Promise<1 | -1 | null> {
  const { jokes } = await client.listAll();
  const joke = jokes.find((j) => j.id === jokeId);
  if (!joke) throw new Error(`Joke ${jokeId} not found in list`);
  return joke.myVote ?? null;
}

/** Drive the vote state machine to a target value. */
async function setVote(client: JokesClient, jokeId: string, target: 1 | -1 | null): Promise<void> {
  const now = await currentVote(client, jokeId);
  if (now === target) return;
  if (target === null) {
    await client.vote(jokeId, { value: now as VoteValue }); // same value toggles off
  } else {
    await client.vote(jokeId, { value: target }); // none→target or switch
  }
}

const test = base.extend<VoteFixtures>({
  votableJoke: async ({ memberJokes, me }, use) => {
    const { jokes } = await memberJokes.listAll();
    const joke = jokes.find((j) => j.author.id !== me.user.id);
    base.skip(!joke, 'No joke by another member to vote on');

    const original = joke!.myVote ?? null;
    await use(joke!);
    await setVote(memberJokes, joke!.id, original); // teardown: restore
  },
});

test.describe('POST /api/jokes/{jokeId}/vote (signed in) @auth', () => {
  test('signed-in list includes myVote on every joke @auth', async ({ memberJokes }) => {
    const page = JokePageSchema.parse(await (await memberJokes.list()).json());
    for (const joke of page.jokes) {
      expect.soft(joke, `joke ${joke.id}`).toHaveProperty('myVote');
    }
  });

  test('vote state machine: like, toggle off, dislike, switch @auth', async ({ memberJokes, votableJoke }) => {
    const id = votableJoke.id;
    await setVote(memberJokes, id, null); // known start state

    // Each step is a row of the table in docs/API.md. test.step names show in the report.
    const steps: Array<{ name: string; send: VoteValue; expect: 1 | -1 | null }> = [
      { name: 'none + like → 1', send: 1, expect: 1 },
      { name: '1 + like → removed', send: 1, expect: null },
      { name: 'none + dislike → -1', send: -1, expect: -1 },
      { name: '-1 + like → switched to 1', send: 1, expect: 1 },
      { name: '1 + dislike → switched to -1', send: -1, expect: -1 },
      { name: '-1 + dislike → removed', send: -1, expect: null },
    ];

    for (const step of steps) {
      await test.step(step.name, async () => {
        const res = await memberJokes.vote(id, { value: step.send });
        await expect(res).toHaveStatus(200);
        const body: unknown = await res.json();
        expect(body).toMatchSchema(VoteResultSchema);
        expect(body).toEqual({ myVote: step.expect }); // also proves no vote totals are returned
      });
    }

    await test.step('the list reflects the final vote', async () => {
      expect(await currentVote(memberJokes, id)).toBeNull();
    });
  });

  test('voting on your own joke → 403 own_joke @auth', async ({ memberJokes, users, me }) => {
    const res = await users.listJokes(me.user.id);
    test.skip(res.status() !== 200, 'Signed-in member has no public profile');
    const mine = JokePageSchema.parse(await res.json()).jokes.find((j) => j.status === 'approved');
    test.skip(!mine, 'Signed-in member has no approved jokes');

    await expect(await memberJokes.vote(mine!.id, { value: 1 })).toBeApiError(403, 'own_joke');
  });

  test('unknown joke → 404 not_found @auth', async ({ memberJokes }) => {
    await expect(await memberJokes.vote(TestData.nonExistentId(), { value: 1 })).toBeApiError(404, 'not_found');
  });

  test('ID longer than 200 chars → 400 bad_request @auth', async ({ memberJokes }) => {
    await expect(await memberJokes.vote(TestData.tooLongId, { value: 1 })).toBeApiError(400, 'bad_request');
  });

  for (const { name, body } of TestData.invalidVoteBodies) {
    test(`invalid body (${name}) → 400 bad_request @auth`, async ({ memberJokes, votableJoke }) => {
      await expect(await memberJokes.vote(votableJoke.id, body)).toBeApiError(400, 'bad_request');
    });
  }

  test('malformed JSON → 400 bad_request @auth', async ({ memberJokes, votableJoke }) => {
    await expect(await memberJokes.voteRaw(votableJoke.id, '{value: 1')).toBeApiError(400, 'bad_request');
  });
});
