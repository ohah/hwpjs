const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
const caption = (value) =>
  value === null ||
  ([0, 1, 2, 3].includes(value?.side) &&
    Number.isInteger(value.gap) &&
    uint(value.width) &&
    typeof value.whole === 'boolean');

/** The protection, the caption and the numbers of the objects of a section. */
export function decodeObjectDetails(bytes) {
  const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (
    !Array.isArray(rows) ||
    !rows.every(
      (row) =>
        Array.isArray(row?.nodes) &&
        row.nodes.every(uint) &&
        typeof row.locked === 'boolean' &&
        (row.number === null || [0, 1, 2, 3].includes(row.number)) &&
        [0, 1, 2, 3].includes(row.drop) &&
        caption(row.caption) &&
        (row.sides === null || (row.sides?.length === 2 && row.sides.every(Number.isFinite))) &&
        Number.isInteger(row.angle ?? 0) &&
        (row.group === null || (uint(row.group) && uint(row.parent))) &&
        (row.corners === null ||
          (row.corners?.length === 4 &&
            row.corners.every((point) => point?.length === 2 && point.every(Number.isFinite)))),
    )
  )
    throw new Error('InvalidObjectDetails');
  return rows;
}
