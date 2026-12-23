// Lines by the name of what is drawn. Every length is in line widths and was measured in
// Hancom's own PDF and HTML output; docs/hwpx-line-style-names.md lists the samples.
const frozen = (rows) =>
  Object.freeze(Object.fromEntries(rows.map(([name, value]) => [name, Object.freeze(value)])));
const dashes = frozen([
  ['SOLID', []],
  ['DASH', [7.2, 4.4]],
  ['DOT', [1.42, 2.15]],
  ['DASH_DOT', [15.5, 4.33, 1.42, 4.33]],
  ['DASH_DOT_DOT', [15.5, 4.33, 1.42, 4.33, 1.42, 4.33]],
  ['LONG_DASH', [15.5, 4.33]],
]);
// [offset of the center, width]; a positive offset is to the right or below.
// Only DOUBLE_SLIM is measured. The others share out the same total width.
const compounds = frozen([
  [
    'DOUBLE_SLIM',
    [
      [-0.37, 0.24],
      [0.37, 0.24],
    ],
  ],
  [
    'SLIM_THICK',
    [
      [-0.38, 0.24],
      [0.25, 0.5],
    ],
  ],
  [
    'THICK_SLIM',
    [
      [-0.25, 0.5],
      [0.38, 0.24],
    ],
  ],
  [
    'SLIM_THICK_SLIM',
    [
      [-0.42, 0.16],
      [0, 0.4],
      [0.42, 0.16],
    ],
  ],
]);

/** The dash of a line that is one stroke, or null when it is none. */
export function lineDash(line, width) {
  return Object.hasOwn(dashes, line) && Number.isFinite(width) && width > 0
    ? dashes[line].map((length) => length * width)
    : null;
}

/** The strokes that make up a line, or null for one that cannot be drawn. */
export function lineStrokeParts(line, width) {
  const dash = lineDash(line, width);
  if (dash) return [{ offset: 0, width, dash }];
  if (!Number.isFinite(width) || width <= 0) return null;
  if (line === 'CIRCLE') return [{ offset: 0, width, dash: [0, width * 2], round: true }];
  if (!Object.hasOwn(compounds, line)) return null;
  return compounds[line].map(([offset, part]) => ({
    offset: offset * width,
    width: part * width,
    dash: [],
  }));
}
