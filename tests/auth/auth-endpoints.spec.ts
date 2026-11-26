import { test, expect } from '@fixtures';
import { CsrfSchema, ProvidersSchema, SessionSchema } from '@schemas';

/** Auth.js endpoints under /api/auth/* */
test.describe('Auth endpoints', () => {
  test('GET /api/auth/session is null when signed out @smoke', async ({ auth }) => {
    const res = await auth.session();
    await expect(res).toHaveStatus(200);
    expect(await res.json()).toBeNull();
  });

  test('GET /api/auth/providers offers only Google in production @regression', async ({ auth, baseURL }) => {
    test.skip(!baseURL?.includes('laughter-master.vercel.app'), 'Production-only rule');

    const res = await auth.providers();
    await expect(res).toHaveStatus(200);
    const body: unknown = await res.json();
    expect(body).toMatchSchema(ProvidersSchema);

    // After validation, parse() gives us a fully typed object to assert on.
    const providers = ProvidersSchema.parse(body);
    expect(Object.keys(providers)).toEqual(['google']);
    expect(providers.google).toMatchObject({ id: 'google', type: 'oidc' });
  });

  test('GET /api/auth/csrf returns a token @regression', async ({ auth }) => {
    const res = await auth.csrf();
    await expect(res).toHaveStatus(200);
    const body: unknown = await res.json();
    expect(body).toMatchSchema(CsrfSchema);
  });

  test('signed-in session has user id and never an email @auth', async ({ memberAuth }) => {
    const res = await memberAuth.session();
    await expect(res).toHaveStatus(200);
    const body: unknown = await res.json();
    expect(body, 'session is null — is LM_SESSION_TOKEN expired?').not.toBeNull();
    expect(body).toMatchSchema(SessionSchema); // .strict() → fails if `email` is present
    expect(Date.parse(SessionSchema.parse(body).expires)).toBeGreaterThan(Date.now());
  });
});
