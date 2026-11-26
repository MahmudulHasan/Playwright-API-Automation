import type { APIResponse } from '@playwright/test';
import { BaseClient } from './BaseClient';

/** `/api/users/{userId}/jokes` */
export class UsersClient extends BaseClient {
  listJokes(userId: string, cursor?: string): Promise<APIResponse> {
    return this.get(`/api/users/${this.seg(userId)}/jokes`, { cursor });
  }
}
