import { z } from 'zod';

/**
 * Response schemas (contract tests).
 *
 * Each schema is a machine-readable copy of the "Objects" section of docs/API.md.
 * `.strict()` means an UNKNOWN extra field fails validation. That is deliberate:
 * the API promises "No response ever includes an email address or vote counts",
 * so if a field like `email` or `likes` ever leaks into a response, the test fails.
 *
 * We also derive TypeScript types from the schemas with `z.infer`, so types and
 * runtime checks can never drift apart.
 */

export const CATEGORIES = [
  'Puns',
  'Dad jokes',
  'One-liners',
  'Tech',
  'Animals',
  'Wordplay',
  'Knock-knock',
  'Other',
] as const;

/** ISO 8601 in UTC, e.g. 2026-11-24T16:41:16.660Z */
const isoUtc = z.string().datetime({ offset: false, precision: undefined });

/** Opaque ID: non-empty, at most 200 chars. */
const id = z.string().min(1).max(200);

export const MemberSchema = z
  .object({
    id,
    displayName: z.string().min(1),
    avatarUrl: z.string().url().nullable(),
  })
  .strict();

export const JokeSchema = z
  .object({
    id,
    // 10–500 user-perceived characters; checked precisely in a helper (graphemes),
    // here we only make sure it's a non-empty string.
    text: z.string().min(1),
    status: z.enum(['approved', 'pending']),
    author: MemberSchema,
    createdAt: isoUtc,
    isBot: z.literal(false),
    category: z.enum(CATEGORIES).nullable(),
    // Present only for signed-in callers.
    myVote: z.union([z.literal(1), z.literal(-1), z.null()]).optional(),
  })
  .strict();

export const JokePageSchema = z
  .object({
    jokes: z.array(JokeSchema).max(20),
    nextCursor: z.string().min(1).nullable(),
  })
  .strict();

export const ErrorSchema = z.object({ error: z.string() }).strict();

export const VoteResultSchema = z
  .object({ myVote: z.union([z.literal(1), z.literal(-1), z.null()]) })
  .strict();

export const SessionSchema = z
  .object({
    user: z
      .object({
        id,
        name: z.string().nullable().optional(),
        image: z.string().nullable().optional(),
      })
      .strict(), // .strict() → an `email` field here would fail the test
    expires: isoUtc,
  })
  .strict();

export const ProvidersSchema = z.record(
  z.object({
    id: z.string(),
    name: z.string(),
    type: z.string(),
    signinUrl: z.string().url(),
    callbackUrl: z.string().url(),
  }),
);

export const CsrfSchema = z.object({ csrfToken: z.string().min(16) }).strict();

export type Member = z.infer<typeof MemberSchema>;
export type Joke = z.infer<typeof JokeSchema>;
export type JokePage = z.infer<typeof JokePageSchema>;
export type ApiError = z.infer<typeof ErrorSchema>;
export type VoteResult = z.infer<typeof VoteResultSchema>;
export type Session = z.infer<typeof SessionSchema>;
export type VoteValue = 1 | -1;
