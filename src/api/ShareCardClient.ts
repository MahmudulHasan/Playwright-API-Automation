import type { APIResponse } from '@playwright/test';
import { BaseClient } from './BaseClient';

/** `/joke/{jokeId}/opengraph-image` — returns a PNG, not JSON. */
export class ShareCardClient extends BaseClient {
  image(jokeId: string): Promise<APIResponse> {
    // Override the default `Accept: application/json` from the config.
    return this.request.get(`/joke/${this.seg(jokeId)}/opengraph-image`, {
      headers: { Accept: 'image/png,image/*' },
    });
  }
}
