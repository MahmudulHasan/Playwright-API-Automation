# LaughterMaster API Tests

Automated API tests for the [LaughterMaster API](https://github.com/MahmudulHasan/LaughterMaster/blob/main/docs/API.md), built with **Playwright** and **TypeScript**.

> New to Playwright API testing? Read **[docs/LEARNING_GUIDE.md](docs/LEARNING_GUIDE.md)**. It explains every part of this project.

## Quick start

```bash
npm install
npm test                 # all tests against production
npm run test:smoke       # only @smoke tests (fast health check)
npm run report           # open the HTML report of the last run
```

No browser install is needed: API tests use Playwright's HTTP client only.

## Configuration

Copy `.env.example` to `.env`:

| Variable | Default | Purpose |
|---|---|---|
| `BASE_URL` | `https://laughter-master.vercel.app` | Environment under test (`npm run test:local` uses `http://localhost:3000`). |
| `LM_SESSION_TOKEN` | *(empty)* | Session cookie of a signed-in member. Without it, the `@auth` tests are **skipped**. |

**Getting a session token:** sign in on the site with Google → DevTools → Application → Cookies → copy the value of `__Secure-authjs.session-token`. Treat it like a password: it goes in `.env` (git-ignored) or a CI secret, never in code.

> ⚠️ The `@auth` vote tests **write real votes**. They vote on one joke and restore your original vote when they finish, even if a test fails.

## What's covered

| Endpoint | Spec | Highlights |
|---|---|---|
| `GET /api/jokes` | `tests/jokes/list-jokes.spec.ts` | schema, ordering, cursor pagination, invalid cursors, privacy (no email / vote counts), caching headers |
| `GET /api/users/{id}/jokes` | `tests/users/list-member-jokes.spec.ts` | author filtering, 404, path-injection safety |
| `POST /api/jokes/{id}/vote` | `tests/vote/vote-anonymous.spec.ts` | 401 rules, forged cookie, wrong method, **2 known doc/API mismatches** |
| `POST /api/jokes/{id}/vote` | `tests/vote/vote-member.spec.ts` | full vote state machine, 403 own joke, 404, 400 bad bodies *(needs token)* |
| `/api/auth/*` | `tests/auth/auth-endpoints.spec.ts` | session, providers, CSRF |
| `GET /joke/{id}/opengraph-image` | `tests/share-card/share-card.spec.ts` | PNG bytes, 1200×630, no existence leak |

### Findings

The suite found that the live API checks the request body and ID length **before** the session, while the docs say the sign-in check comes first. An anonymous caller sending a malformed body gets `400 bad_request` instead of `401 not_signed_in`. Those two tests are marked `test.fail()` so the suite stays green. They will flag themselves when the behavior changes.

## Project layout

```
├── playwright.config.ts      baseURL, headers, reporters, retries
├── src/
│   ├── api/                  API clients (one class per resource)
│   ├── schemas/              zod schemas = the API contract + TS types
│   ├── fixtures/             custom fixtures (clients, signed-in context, test data)
│   ├── helpers/              custom expect matchers, grapheme counting
│   └── data/                 static test data
├── tests/                    spec files, grouped by endpoint
└── .github/workflows/        CI: runs on push, PR and daily
```

## Tags

`@smoke` fast health check · `@regression` full behavior · `@auth` needs `LM_SESSION_TOKEN`

```bash
npx playwright test --grep @smoke
npx playwright test --grep-invert @auth
```
