import type { APIResponse } from '@playwright/test';
import { BaseClient } from './BaseClient';

/** Auth.js endpoints under `/api/auth/*` (read-only ones; sign-in needs Google). */
export class AuthClient extends BaseClient {
  session(): Promise<APIResponse> {
    return this.get('/api/auth/session');
  }

  providers(): Promise<APIResponse> {
    return this.get('/api/auth/providers');
  }

  csrf(): Promise<APIResponse> {
    return this.get('/api/auth/csrf');
  }
}
