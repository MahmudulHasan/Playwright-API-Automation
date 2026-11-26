# Learning Playwright API Testing, Using This Project

This guide walks through the project in the order I built it. Each section covers one idea, why it matters, and where it lives in the code. Read the linked file after each section; most files have teaching comments.

---

## 1. The mental model

Playwright is known for browser testing, but it also ships an HTTP client. You don't need a browser to test an API.

| Concept | What it is |
|---|---|
| `request` fixture | A ready-made **`APIRequestContext`**, an HTTP client, for each test. |
| `APIRequestContext` | Has `.get()`, `.post()`, `.put()`, `.patch()`, `.delete()`, `.fetch()`. Keeps a cookie jar, like a mini browser. |
| `APIResponse` | What you get back: `.status()`, `.ok()`, `.headers()`, `.json()`, `.text()`, `.body()` (a Buffer). |
| `expect` | The same assertion library used for UI tests. |

The simplest possible API test:

```ts
import { test, expect } from '@playwright/test';

test('list jokes', async ({ request }) => {
  const res = await request.get('https://laughter-master.vercel.app/api/jokes');
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.jokes.length).toBeLessThanOrEqual(20);
});
```

Everything else in this project improves that test so that it stays readable, reliable and maintainable at 50, 500 or 5,000 tests.

---

## 2. Step 1: Read the API spec and probe the live API first

Before writing code, I read `docs/API.md` and called every endpoint with `curl`. I checked real status codes, headers and bodies. That's how I learned that:

- `/api/jokes` currently has 12 jokes, so a single page. Pagination tests can't assume a second page exists.
- An anonymous `POST /vote` with a **bad body** returns `400`, while the docs say auth is checked first and should return `401`. That's a real bug or doc mismatch (see §11).

> **Best practice:** the spec tells you what *should* happen and probing tells you what *does* happen. Your tests are the bridge between the two.

---

## 3. Configuration: `playwright.config.ts`

[`playwright.config.ts`](../playwright.config.ts)

```ts
use: {
  baseURL: process.env.BASE_URL ?? 'https://laughter-master.vercel.app',
  extraHTTPHeaders: { Accept: 'application/json' },
  trace: 'retain-on-failure',
}
```

- **`baseURL`**: tests call `request.get('/api/jokes')` with a relative path. The same tests run against production, staging or `localhost:3000` by changing one env var.
- **`extraHTTPHeaders`**: headers sent on every request. A common use is an `Authorization: Bearer …` header for APIs that use tokens.
- **`dotenv`**: secrets and environment URLs live in `.env`, which is git-ignored, never in code.
- **`retries`, `workers`, `forbidOnly`**: tuned for CI. A live shared site gets 1 retry and few workers so the suite stays polite.
- **No `projects` with browsers**: so you don't need `npx playwright install`.

---

## 4. API clients (the "API Object Model")

[`src/api/`](../src/api)

Writing `request.get('/api/users/' + id + '/jokes?cursor=' + c)` in 30 tests is fragile. If the path changes, you have 30 fixes. So each resource gets a small class:

```ts
export class UsersClient extends BaseClient {
  listJokes(userId: string, cursor?: string) {
    return this.get(`/api/users/${this.seg(userId)}/jokes`, { cursor });
  }
}
```

Design rules I followed:

1. **Clients return the raw `APIResponse`; they never assert.** The same `jokes.vote()` serves the happy path (expects 200) and negative tests (expect 400/401/404).
2. **`params` instead of string concatenation.** Playwright URL-encodes query params for you, and `BaseClient` drops `undefined` so `?cursor=undefined` is never sent.
3. **`encodeURIComponent` on path segments** (`seg()`). The test `ID with URL-special characters is handled safely` proves why: `../jokes?x=1` stays one segment.
4. **Loose input types where negative tests need them.** `vote(id, body: unknown)` lets tests send `{ value: 2 }` or `[1]`. `voteRaw()` sends a non-JSON string.

---

## 5. Contract testing with schemas (zod)

[`src/schemas/index.ts`](../src/schemas/index.ts)

Checking `body.jokes[0].id` is a string, field by field, gets long. Instead, describe the object **once**:

```ts
export const JokeSchema = z.object({
  id: z.string().min(1).max(200),
  status: z.enum(['approved', 'pending']),
  isBot: z.literal(false),
  category: z.enum(CATEGORIES).nullable(),
  myVote: z.union([z.literal(1), z.literal(-1), z.null()]).optional(),
  // ...
}).strict();
```

Then `expect(body).toMatchSchema(JokePageSchema)` validates every joke on the page.

Two important details:

- **`.strict()`** rejects **unknown fields**. The docs promise *"No response ever includes an email address or vote counts."* If a developer accidentally adds `email` to the response, the schema test fails. That makes it a privacy test as well as a shape test.
- **`z.infer<typeof JokeSchema>`** gives you the TypeScript type for free. Types and runtime checks can't drift apart.

Note: `res.json()` returns `any`. I always write `const body: unknown = await res.json()`, because a response is untrusted until validated. Playwright also only offers custom matchers on values that aren't `any`, so the `unknown` annotation is required for `toMatchSchema` to typecheck.

---

## 6. Fixtures: Playwright's superpower

[`src/fixtures/index.ts`](../src/fixtures/index.ts)

A fixture is an object Playwright builds for a test that asks for it by name, and tears down afterwards:

```ts
export const test = base.extend<ApiFixtures>({
  jokes: async ({ request }, use) => use(new JokesClient(request)),

  sampleJoke: async ({ jokes }, use) => {
    const page = JokePageSchema.parse(await (await jokes.list()).json());
    base.skip(page.jokes.length === 0, 'No public jokes on this environment');
    await use(page.jokes[0]!);
  },
});
```

A test then just says:

```ts
test('...', async ({ users, sampleJoke }) => { ... });
```

Why this beats `beforeEach`:

- **Lazy**: a fixture only runs if the test uses it.
- **Composable**: `sampleJoke` depends on `jokes`, which depends on `request`. Playwright resolves the chain.
- **Teardown built in**: code after `await use(...)` runs afterwards, even when the test fails.
- **No hard-coded IDs**: `sampleJoke` pulls real data from the live API, so tests survive data changes.

Tests import `test` and `expect` from `@fixtures`, a path alias in `tsconfig.json`, instead of from `@playwright/test`.

---

## 7. Custom matchers

[`src/helpers/matchers.ts`](../src/helpers/matchers.ts)

Every negative test needs: status is X, content type is JSON, body is exactly `{ "error": "code" }`. `expect.extend` turns that into one line:

```ts
await expect(res).toBeApiError(404, 'not_found');
```

On failure, it prints the actual status and body, which is what you need when debugging. `toHaveStatus(200)` does the same for success cases. A plain `expect(res.status()).toBe(200)` only tells you "got 500" with no body.

---

## 8. Writing assertions well

[`tests/jokes/list-jokes.spec.ts`](../tests/jokes/list-jokes.spec.ts)

- **`expect.soft`** keeps going after a failure. When checking 20 jokes in a loop, you see **every** bad joke in one run, not just the first.
- **Custom messages**: `expect.soft(joke.status, \`joke ${joke.id}\`)` says which item failed.
- **`test.step`** (in the vote state-machine test) names each phase in the report and trace.
- **Data-driven tests**: a `for` loop around `test()` creates one test per input (`invalid cursor "garbage"`, …), each reported on its own.
- **Test the rules, not just the shape.** Sorted newest-first, unique IDs across pages, 10–500 *graphemes* ([`text.ts`](../src/helpers/text.ts) explains why `"👍🏽".length` is 4 in JS but one character to a person).

---

## 9. Authentication: multiple request contexts

The vote endpoint needs a session cookie from Google sign-in. A robot shouldn't automate Google's login page, so the project takes an existing session token from an env var.

```ts
memberRequest: async ({ playwright, baseURL }, use) => {
  base.skip(!process.env.LM_SESSION_TOKEN, 'Set LM_SESSION_TOKEN …');
  const ctx = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Cookie: `__Secure-authjs.session-token=${token}` },
  });
  await use(ctx);
  await ctx.dispose();
},
```

Key lessons:

- `playwright.request.newContext()` creates an **independent HTTP client**. One test can hold an anonymous client (`request`) *and* a signed-in one (`memberRequest`). That's how you test "user A vs user B" or "anonymous vs signed in".
- **Skip, don't fail, when a credential is missing.** Contributors without a token still get a green run. The 13 `@auth` tests show as skipped.
- For token-based APIs, the same pattern applies with `Authorization: Bearer <token>` instead.
- Larger suites often sign in once in a **global setup** project and save `storageState` to a file that all tests reuse.

---

## 10. Tests that write data: isolation and cleanup

[`tests/vote/vote-member.spec.ts`](../tests/vote/vote-member.spec.ts)

Voting changes real data on a shared site. Two rules:

1. **`test.describe.configure({ mode: 'serial' })`**: these tests vote on the same joke, so they must not race each other in parallel workers.
2. **Restore state in fixture teardown.** `votableJoke` records your original vote, hands the joke to the test, then drives the vote back to the original value after `use()`. It does this even when the test fails.

The vote state-machine test is the API docs' table translated directly into code: each row is a `test.step`. When a spec has a table, turn it into data-driven steps.

> In a real company you'd run write tests against a **staging** environment or a freshly seeded local database, not production. `BASE_URL` makes that a one-line change.

---

## 11. Negative and security testing

Most bugs live here. From the suite:

| Test | What it protects |
|---|---|
| unknown joke → **401** (not 404) when anonymous | stops anonymous callers probing which IDs exist |
| forged session cookie → 401 | the server really verifies the signature |
| `GET` on the vote endpoint → 405 | only the documented method works |
| unknown joke card → still `200 image/png`, identical bytes | "never reveals whether a hidden joke exists" |
| strict schemas / no `email` anywhere | privacy promise |
| `../jokes?x=1` as an ID → clean 404 | no path traversal or route confusion |

### Documenting a real bug: `test.fail()`

The suite found a mismatch: the docs say the sign-in check comes first, but an anonymous POST with a malformed body or a 201-char ID gets `400`, not `401`.

```ts
test('malformed JSON body without a session → 401', async ({ jokes, sampleJoke }) => {
  test.fail(true, 'Live API returns 400 bad_request: validation runs before the sign-in check');
  ...
});
```

- `test.fail()` means *"this is expected to fail."* The run stays green, and the report shows ✘ as expected.
- When someone fixes the API, the test **passes**, Playwright reports *"expected to fail, but passed"*, and you remove the annotation. The bug can't be silently forgotten.
- Compare with `test.skip()` (don't run), `test.fixme()` (don't run, needs work) and `test.slow()` (triple the timeout).

---

## 12. Non-JSON responses

[`tests/share-card/share-card.spec.ts`](../tests/share-card/share-card.spec.ts)

`res.body()` returns a `Buffer`. The test checks the PNG "magic bytes" and reads width and height straight from the PNG header (bytes 16–23) to confirm 1200×630. No image library is needed. The same approach works for PDFs, CSVs and other binary or text downloads.

---

## 13. Running and debugging

```bash
npx playwright test                              # everything
npx playwright test tests/jokes                  # one folder
npx playwright test -g "invalid cursor"          # by title
npx playwright test --grep @smoke                # by tag
npx playwright test --ui                         # UI mode: watch, filter, re-run
npx playwright test --debug                      # step through with the inspector
npx playwright show-report                       # HTML report
npx playwright show-trace test-results/**/trace.zip   # trace of a failed test
```

The **trace** (kept on failure) records every request and response, with headers and bodies. It's the first place to look when a CI run fails.

---

## 14. CI

[`.github/workflows/api-tests.yml`](../.github/workflows/api-tests.yml) runs on every push and PR, and **daily**. The API can change without your repo changing ("Endpoints may change without notice"), so a scheduled run catches that. The HTML report is uploaded as a build artifact. Add `LM_SESSION_TOKEN` as a repository secret to include the `@auth` tests.

---

## Best-practice checklist

- [ ] `baseURL` + env vars; no hard-coded hosts or secrets
- [ ] API client classes that return responses and never assert
- [ ] Schema validation with `.strict()` for contracts and privacy
- [ ] Fixtures for setup and teardown, no shared mutable state
- [ ] Dynamic test data from the API, not hard-coded IDs
- [ ] Negative, edge and security cases at least as thorough as happy paths
- [ ] Write tests restore state; serial when they share data
- [ ] `expect.soft`, `test.step` and custom messages for readable failures
- [ ] Tags (`@smoke`, `@regression`) to run the right subset
- [ ] Known bugs pinned with `test.fail()` and a reason
- [ ] Typecheck plus tests in CI, report uploaded, scheduled run

---

## Exercises (do these to learn)

1. **Break a schema on purpose:** remove `'Tech'` from `CATEGORIES` and run `npm test`. Read the failure output from `toMatchSchema`.
2. **Add a header test** to `list-member-jokes.spec.ts` checking that `content-type` is JSON for a 404 too.
3. **Write a pagination test with a mocked second page:** use `request.get` with a real `nextCursor` once the site has more than 20 jokes. What should page 2's first joke's `createdAt` be compared to?
4. **Measure response time:** record `Date.now()` before and after `jokes.list()` and assert it's under 2 seconds. Should this be a hard assertion on a shared site? (Hint: `expect.soft`, or an annotation.)
5. **Get a session token**, put it in `.env`, and run `npm run test:auth`. Watch the vote state machine in `--ui` mode.
6. **Run against a local copy:** clone LaughterMaster, start it on port 3000, and run `npm run test:local`.
