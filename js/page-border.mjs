import { CELL_HATCH_STYLES } from './cell-fill-command.mjs';
import { BORDER_LINE_STYLES, BORDER_WIDTHS_HUNDREDTH_MM } from './border-fill-values.mjs';
import { copyFileTransformInput } from './file-transform-input.mjs';

// The border and the background of the pages of a section, in the same shape for both formats.
export const PAGE_BORDER_SIDES = Object.freeze(['left', 'right', 'top', 'bottom']);
const PAGES = ['all', 'not_first', 'first_only'];
/** No element has this number. The reader of table backgrounds gives the picture behind the pages. */
export const PAGE_BACKGROUND_NODE = 0xffffffff;

/** The ways in which a picture lies behind the pages. Only HWPX has `ZOOM`. */
export const BACKGROUND_IMAGE_MODES = Object.freeze([
  'TOTAL',
  'ZOOM',
  'TILE',
  'TILE_HORZ_TOP',
  'TILE_HORZ_BOTTOM',
  'TILE_VERT_LEFT',
  'TILE_VERT_RIGHT',
  'CENTER',
  'CENTER_TOP',
  'CENTER_BOTTOM',
  'LEFT_CENTER',
  'LEFT_TOP',
  'LEFT_BOTTOM',
  'RIGHT_CENTER',
  'RIGHT_TOP',
  'RIGHT_BOTTOM',
]);
const maxImageBytes = 8 * 1024 * 1024;

/** What the engine reads. A line or a background that it does not know is null. */
export function decodePageBorder(bytes) {
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const known = (list, item) => list.includes(item);
  if (
    !Number.isInteger(value?.section) ||
    !known(['page', 'paper'], value.basis) ||
    !known(['paper', 'page', 'border'], value.fill_area) ||
    !known(PAGES, value.border_pages) ||
    !known(PAGES, value.fill_pages) ||
    value.edges?.length !== 4 ||
    value.offsets?.length !== 4 ||
    !value.offsets.every(Number.isInteger)
  )
    throw Error('InvalidPageBorder');
  const line = ({ style, width_hundredth_mm: width, color }) => {
    // The rest of a line that is not there means nothing, and files leave odd values in it.
    if (style === 'NONE') return { style, width: width ?? 10, color: color ?? 0 };
    return known(BORDER_LINE_STYLES, style) &&
      known(BORDER_WIDTHS_HUNDREDTH_MM, width) &&
      color !== null
      ? { style, width, color }
      : null;
  };
  const sides = (read) => Object.fromEntries(PAGE_BORDER_SIDES.map((side, i) => [side, read(i)]));
  return {
    section: value.section,
    lines: sides((i) => line(value.edges[i])),
    background: value.background,
    image: value.image ?? null,
    basis: value.basis,
    offsets: sides((i) => value.offsets[i]),
    header: value.header === true,
    footer: value.footer === true,
    fillArea: value.fill_area,
    borderPages: value.border_pages,
    fillPages: value.fill_pages,
  };
}

/** Reads the values of one section from a session. Null without an engine that knows them. */
export function readPageBorder(wasm, memory, name, section) {
  if (typeof wasm[`${name}_page_border`] !== 'function') return null;
  try {
    if (!wasm[`${name}_page_border`](section)) throw memory.error();
    return decodePageBorder(
      memory.copy(wasm[`${name}_output_ptr`](), wasm[`${name}_output_len`]()),
    );
  } finally {
    wasm[`${name}_output_free`]();
  }
}

/** Checks a picture behind the pages or a cell. Null takes the present one away. */
export function checkedBackgroundImage(input, { record }) {
  if (input === null) return null;
  const { mode, data } = record(input, ['mode'], ['data']);
  if (!BACKGROUND_IMAGE_MODES.includes(mode)) throw Error('InvalidControlInsertRequest');
  return {
    mode,
    ...(data !== undefined && {
      data: copyFileTransformInput(data, maxImageBytes, 'BackgroundImage'),
    }),
  };
}

/** One color, lines on a color, or a gradient from one color to another. */
function checkedBackground(input, { record, integer }) {
  if (input === null) return null;
  const color = (value) => integer(value, 0, 0xffffff);
  if (typeof input !== 'object') return color(input);
  if ('hatch' in input) {
    const { hatch, face, color: lines } = record(input, ['hatch', 'face', 'color']);
    if (!CELL_HATCH_STYLES.includes(hatch)) throw Error('InvalidControlInsertRequest');
    return { hatch, face: color(face), color: color(lines) };
  }
  const { angle, from, to } = record(input, ['angle', 'from', 'to']);
  return { angle: integer(angle, 0, 359), from: color(from), to: color(to) };
}

/** Checks the values of a change with the helpers of the insertion transport. */
export function checkedPageBorder(input, { record, integer, flag }) {
  const p = record(
    input,
    [],
    ['lines', 'background', 'image', 'basis', 'offsets', 'header', 'footer', 'fillArea', 'pages'],
  );
  const refuse = () => {
    throw Error('InvalidControlInsertRequest');
  };
  const one = (list, value) => (list.includes(value) ? value : refuse());
  const lines = record(p.lines ?? {}, [], PAGE_BORDER_SIDES);
  const checked = {};
  for (const side of PAGE_BORDER_SIDES) {
    if (lines[side] === undefined) continue;
    const { style, width, color } = record(lines[side], ['style', 'width', 'color']);
    checked[side] = {
      style: one(BORDER_LINE_STYLES, style),
      width: one(BORDER_WIDTHS_HUNDREDTH_MM, width),
      color: integer(color, 0, 0xffffff),
    };
  }
  const offsets = record(p.offsets ?? {}, [], PAGE_BORDER_SIDES);
  return {
    lines: checked,
    ...(p.background !== undefined && {
      background: checkedBackground(p.background, { record, integer }),
    }),
    ...(p.image !== undefined && { image: checkedBackgroundImage(p.image, { record }) }),
    basis: one(['page', 'paper'], p.basis ?? 'page'),
    offsets: Object.fromEntries(
      PAGE_BORDER_SIDES.map((side) => [side, integer(offsets[side] ?? 1417, 0, 0x7fff)]),
    ),
    header: flag(p.header),
    footer: flag(p.footer),
    fillArea: one(['paper', 'page', 'border'], p.fillArea ?? 'paper'),
    pages: one(['all', 'not-first', 'first-only'], p.pages ?? 'all'),
  };
}

export function base64(bytes) {
  const parts = [];
  for (let at = 0; at < bytes.length; at += 0x8000)
    parts.push(String.fromCharCode(...bytes.subarray(at, at + 0x8000)));
  return btoa(parts.join(''));
}

export function backgroundImageWire(image) {
  if (image === undefined) return { keep: {} };
  if (image === null) return { none: {} };
  const { mode, data } = image;
  return data ? { file: { mode, data: base64(data) } } : { mode };
}

function backgroundWire(background) {
  if (background === undefined) return { keep: {} };
  if (background === null) return { none: {} };
  if (typeof background === 'number') return { color: background };
  const { hatch, face, color, angle, from, to } = background;
  if (hatch) return { hatch: { style: hatch, face, hatch: color } };
  const middle = { center_x: 50, center_y: 50, step: 100, step_center: 50 };
  return { linear: { colors: [from, to], angle, ...middle } };
}
export function pageBorderWire({ lines, background, image, fillArea, pages, ...rest }) {
  return {
    ...rest,
    image: backgroundImageWire(image),
    edges: PAGE_BORDER_SIDES.map((side) => {
      if (!lines[side]) return null;
      const { width, ...line } = lines[side];
      return { ...line, width_hundredth_mm: width };
    }),
    background: backgroundWire(background),
    fill_area: fillArea,
    pages: pages.replace('-', '_'),
  };
}
