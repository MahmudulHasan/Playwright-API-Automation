/**
 * Static test data in one place. Tests import from here instead of hard-coding
 * magic strings, so the intent ("an ID that can't exist") is visible by name.
 */
export const TestData = {
  /** Well-formed but random: guaranteed not to exist. */
  nonExistentId: () => `00000000-0000-4000-8000-${Date.now().toString().padStart(12, '0').slice(-12)}`,

  /** 201 chars — one over the documented 200-char ID limit. */
  tooLongId: 'a'.repeat(201),

  /** Cursors the API never issued. */
  invalidCursors: [
    'garbage',
    'not-base64-!!!',
    Buffer.from('{"createdAt":"nope","id":"x"}').toString('base64url'),
    Buffer.from('{}').toString('base64url'),
  ],

  /** Bodies that are NOT `{ "value": 1 }` or `{ "value": -1 }`. */
  invalidVoteBodies: [
    { name: 'value 0', body: { value: 0 } },
    { name: 'value 2', body: { value: 2 } },
    { name: 'value as string', body: { value: '1' } },
    { name: 'value null', body: { value: null } },
    { name: 'missing value', body: {} },
    { name: 'array body', body: [1] },
  ],

  pageSize: 20,
  maxIdLength: 200,
  jokeTextMin: 10,
  jokeTextMax: 500,
} as const;
