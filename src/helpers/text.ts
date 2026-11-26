/**
 * Count user-perceived characters (grapheme clusters), as the API does.
 *
 * "👍🏽".length === 4 in JavaScript (UTF-16 code units), but a user sees ONE
 * character. Bangla "কি" is 2 code points but one grapheme. The API's 10–500
 * limit counts graphemes, so our assertion must too.
 */
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function graphemeLength(text: string): number {
  let n = 0;
  for (const _ of segmenter.segment(text)) n++;
  return n;
}
