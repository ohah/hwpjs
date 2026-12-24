import { decodeCharacterSnapshot } from './character-snapshot-json.mjs';

/** Only the letters with a shadow: how far it falls, in percent of the letter, and 0xRRGGBB. */
export function decodeCharacterShadows(bytes) {
  const rows = decodeCharacterSnapshot(
    bytes,
    ['id', 'kind', 'offsetX', 'offsetY', 'color'],
    'InvalidCharacterShadows',
  );
  const offset = (value) => Number.isInteger(value) && Math.abs(value) <= 0x7fffffff;
  for (const row of rows)
    if (
      !['drop', 'continuous'].includes(row.kind) ||
      !offset(row.offsetX) ||
      !offset(row.offsetY) ||
      !Number.isInteger(row.color) ||
      row.color < 0 ||
      row.color > 0xffffff
    )
      throw new Error('InvalidCharacterShadows');
  return rows;
}
