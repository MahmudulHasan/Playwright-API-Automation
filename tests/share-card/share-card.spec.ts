import { test, expect } from '@fixtures';
import { TestData } from '@data/testData';

/**
 * GET /joke/{jokeId}/opengraph-image — a binary (PNG) endpoint.
 * Shows how to test non-JSON responses: read `res.body()` as a Buffer and
 * check the bytes yourself.
 */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG width/height live in the IHDR chunk at byte offsets 16 and 20 (big-endian). */
function pngSize(buf: Buffer): { width: number; height: number } {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test.describe('GET /joke/{jokeId}/opengraph-image', () => {
  test('returns a 1200×630 PNG for a public joke @smoke', async ({ shareCard, sampleJoke }) => {
    const res = await shareCard.image(sampleJoke.id);

    await expect(res).toHaveStatus(200);
    expect(res.headers()['content-type']).toBe('image/png');

    const buf = await res.body();
    expect(buf.subarray(0, 8).equals(PNG_SIGNATURE), 'starts with PNG magic bytes').toBe(true);
    expect(pngSize(buf)).toEqual({ width: 1200, height: 630 });
  });

  test('unknown joke still returns 200 image/png (no existence leak) @regression', async ({ shareCard }) => {
    const res = await shareCard.image(TestData.nonExistentId());

    await expect(res).toHaveStatus(200);
    expect(res.headers()['content-type']).toBe('image/png');
    expect(pngSize(await res.body())).toEqual({ width: 1200, height: 630 });
  });

  test('unknown jokes all get the same generic card @regression', async ({ shareCard }) => {
    const [a, b] = await Promise.all([
      shareCard.image(TestData.nonExistentId() + 'a'),
      shareCard.image(TestData.nonExistentId() + 'b'),
    ]);
    expect((await a.body()).equals(await b.body())).toBe(true);
  });

  test('a public joke card differs from the generic card @regression', async ({ shareCard, sampleJoke }) => {
    const [real, generic] = await Promise.all([
      shareCard.image(sampleJoke.id),
      shareCard.image(TestData.nonExistentId()),
    ]);
    expect((await real.body()).equals(await generic.body())).toBe(false);
  });
});
