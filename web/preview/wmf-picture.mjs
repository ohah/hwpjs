// Plays a Windows Metafile (MS-WMF) on a canvas. Records that draw nothing are skipped.
import { quoteCssFontFamily } from './character-font-display.mjs';
import { createMetafileLabels } from './wmf-visible-labels.mjs';

// Labels use the original bitmap coordinates, including when sampled at half size.
const diagrams = new WeakMap();
export const metafileLabels = (bitmap) => diagrams.get(bitmap)?.runs;

// A single bilinear sample can miss a thin line completely. Halve each
// dimension until each output pixel covers at most two source pixels.
// Keep each level with its original, so zooming in never blurs the source.
export function sampleMetafile(bitmap, ctx, width, height) {
  const drawing = diagrams.get(bitmap);
  // Repeated box filtering averages a tiny brush tile into a flat colour.
  if (drawing?.finePattern) return bitmap;
  const matrix = drawing && ctx.getTransform?.();
  if (!matrix || ctx.imageSmoothingEnabled === false) return bitmap;
  const targetWidth = width * Math.hypot(matrix.a, matrix.b);
  const targetHeight = height * Math.hypot(matrix.c, matrix.d);
  if (!(targetWidth > 0 && targetHeight > 0)) return bitmap;
  let image = bitmap;
  let level = 0;
  while (
    image.width > 2 * targetWidth &&
    image.height > 2 * targetHeight &&
    image.width >= 2 &&
    image.height >= 2
  ) {
    if (!drawing.levels[level]) {
      const surface = drawing.createSurface(
        Math.round(image.width / 2),
        Math.round(image.height / 2),
      );
      const paint = surface.getContext('2d');
      if (!paint) break;
      paint.drawImage(image, 0, 0, surface.width, surface.height);
      drawing.levels.push(surface);
    }
    image = drawing.levels[level++];
  }
  return image;
}

const PLACEABLE = 0x9ac6cdd7;
const LONG_SIDE = 1600;
const RECORD_LIMIT = 200_000;
const clipReference = Symbol.for('hwpjs.pictureClipReference');
const physicalSize = new WeakMap();
export const metafilePhysicalSize = (bitmap) => physicalSize.get(bitmap);

// Tone conversion replaces the pixels without changing the coordinate space.
// Rebuild any cached downscales from the new pixels.
export function retainMetafileGeometry(source, result) {
  if (source?.[clipReference]) result[clipReference] = source[clipReference];
  if (physicalSize.has(source)) physicalSize.set(result, physicalSize.get(source));
  const diagram = diagrams.get(source);
  if (diagram) diagrams.set(result, { ...diagram, levels: [] });
  return result;
}

/** Hangul crops a metafile on a square of 15000 units, whatever its real size is. */
export const metafileClipReference = (bitmap) => bitmap?.[clipReference] ?? null;

export function isWmf(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 18) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) === PLACEABLE) return bytes.length >= 40;
  const type = view.getUint16(0, true);
  return (type === 1 || type === 2) && view.getUint16(2, true) === 9;
}

const css = (color) => {
  const hex = (shift) => ((color >>> shift) & 255).toString(16).padStart(2, '0');
  return `#${hex(0)}${hex(8)}${hex(16)}`;
};
/** One of the 256 ternary raster operations: pattern, source and what is already there. */
function combine(code, pattern, source, below) {
  let result = 0;
  for (let term = 0; term < 8; term++)
    if ((code >> term) & 1)
      result |=
        (term & 4 ? pattern : ~pattern) &
        (term & 2 ? source : ~source) &
        (term & 1 ? below : ~below);
  return result;
}
const DASHES = [[], [18, 6], [3, 3], [9, 6, 3, 6], [9, 3, 3, 3, 3, 3]];

function decodeText(bytes, charset) {
  // 129 is Hangul. Korean files also store Hangul under the default character sets.
  const label = { 128: 'shift_jis', 134: 'gbk', 136: 'big5' }[charset] ?? 'euc-kr';
  try {
    return new TextDecoder(label, { fatal: true }).decode(bytes);
  } catch {
    // Western quotation marks and dashes are single bytes.
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Puts the BMP file header in front of a DIB so that the browser can decode it. */
function bitmapFile(dib) {
  if (dib.length < 12) return null;
  const view = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
  const header = view.getUint32(0, true);
  if (header !== 12 && (header < 40 || header > dib.length)) return null;
  const core = header === 12;
  const depth = view.getUint16(core ? 10 : 14, true);
  const compression = core ? 0 : view.getUint32(16, true);
  const used = core ? 0 : view.getUint32(32, true);
  const colors = depth <= 8 ? used || 1 << depth : used;
  const masks = header === 40 && compression === 3 ? 12 : 0;
  const offset = 14 + header + masks + colors * (core ? 3 : 4);
  if (offset - 14 > dib.length) return null;
  const file = new Uint8Array(14 + dib.length);
  const out = new DataView(file.buffer);
  out.setUint16(0, 0x4d42, true);
  out.setUint32(2, file.length, true);
  out.setUint32(10, offset, true);
  file.set(dib, 14);
  const height = core ? view.getUint16(6, true) : view.getInt32(8, true);
  return { file, bottomUp: height > 0 };
}

function initialState() {
  return {
    window: { x: 0, y: 0, width: 0, height: 0 },
    pen: { style: 0, width: 0, color: 0 },
    brush: { style: 0, color: 0xffffff, hatch: 0 },
    font: { height: 0, width: 0, angle: 0, weight: 400, charset: 1, face: '' },
    textColor: 0,
    background: 0xffffff,
    opaque: true,
    winding: false,
    align: 0,
    at: [0, 0],
    clip: null,
  };
}

function* records(bytes, view, start) {
  let at = start;
  for (let count = 0; at + 6 <= bytes.length; count++) {
    if (count >= RECORD_LIMIT) throw new Error('WmfRecordLimitExceeded');
    const words = view.getUint32(at, true);
    const type = view.getUint16(at + 4, true);
    if (type === 0) return;
    const end = at + words * 2;
    if (words < 3 || end > bytes.length) throw new Error('InvalidWmfRecord');
    yield { type, words, at: at + 6, end };
    at = end;
  }
}

/** The frame that the picture shows: the placeable box, or the first window. */
function frameOf(bytes, view, start) {
  if (start > 18) {
    const [left, top, right, bottom] = [6, 8, 10, 12].map((at) => view.getInt16(at, true));
    if (right !== left && bottom !== top)
      return { x: left, y: top, width: right - left, height: bottom - top };
  }
  const frame = { x: 0, y: 0, width: 0, height: 0 };
  for (const { type, at, words } of records(bytes, view, start)) {
    if (words !== 5 || (type !== 0x020b && type !== 0x020c)) continue;
    const [y, x] = [view.getInt16(at, true), view.getInt16(at + 2, true)];
    if (type === 0x020b) Object.assign(frame, { x, y });
    else if (x !== 0 && y !== 0) return Object.assign(frame, { width: x, height: y });
  }
  throw new Error('WmfWithoutFrame');
}

export async function decodeWmf(bytes, { createSurface, decodeBitmap }) {
  if (!isWmf(bytes)) throw new Error('InvalidWmf');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = (view.getUint32(0, true) === PLACEABLE ? 22 : 0) + 18;
  const frame = frameOf(bytes, view, start);
  const [spanX, spanY] = [Math.abs(frame.width), Math.abs(frame.height)];
  const zoom = LONG_SIDE / Math.max(spanX, spanY);
  const width = Math.max(1, Math.round(spanX * zoom));
  const height = Math.max(1, Math.round(spanY * zoom));
  const surface = createSurface(width, height);
  const ctx = surface.getContext('2d');
  if (!ctx) throw new Error('CanvasUnavailable');

  const labels = createMetafileLabels();
  let state = initialState();
  state.window = { ...frame };
  const saved = [];
  const objects = [];
  const s16 = (at) => view.getInt16(at, true);
  const u16 = (at) => view.getUint16(at, true);
  const u32 = (at) => view.getUint32(at, true);
  const px = (x) => ((x - state.window.x) * width) / state.window.width;
  const py = (y) => ((y - state.window.y) * height) / state.window.height;
  const lengthX = (value) => Math.abs((value * width) / state.window.width);
  const lengthY = (value) => Math.abs((value * height) / state.window.height);
  const box = (left, top, right, bottom) => {
    const [x0, x1] = [px(left), px(right)];
    const [y0, y1] = [py(top), py(bottom)];
    return {
      x: Math.min(x0, x1),
      y: Math.min(y0, y1),
      width: Math.abs(x1 - x0),
      height: Math.abs(y1 - y0),
    };
  };
  const boxAt = (at) => box(s16(at + 6), s16(at + 4), s16(at + 2), s16(at));
  const store = (object) => {
    const free = objects.indexOf(undefined);
    if (free < 0) objects.push(object);
    else objects[free] = object;
  };
  const draw = (paint) => {
    ctx.save();
    if (state.clip) {
      ctx.beginPath();
      ctx.rect(state.clip.x, state.clip.y, state.clip.width, state.clip.height);
      ctx.clip();
    }
    paint();
    ctx.restore();
  };
  const hatch = (brush) => {
    const tile = createSurface(8, 8);
    const pen = tile.getContext('2d');
    if (state.opaque) {
      pen.fillStyle = css(state.background);
      pen.fillRect(0, 0, 8, 8);
    }
    pen.strokeStyle = css(brush.color);
    pen.beginPath();
    const line = (...points) => {
      pen.moveTo(points[0], points[1]);
      pen.lineTo(points[2], points[3]);
    };
    if (brush.hatch === 0 || brush.hatch === 4) line(0, 4.5, 8, 4.5);
    if (brush.hatch === 1 || brush.hatch === 4) line(4.5, 0, 4.5, 8);
    if (brush.hatch === 2 || brush.hatch === 5) line(0, 0, 8, 8);
    if (brush.hatch === 3 || brush.hatch === 5) line(0, 8, 8, 0);
    pen.stroke();
    return ctx.createPattern(tile, 'repeat');
  };
  let finePattern = false;
  const fillStyle = (brush) => {
    if (brush.style === 0) return css(brush.color);
    if (brush.style === 2) return hatch(brush);
    if (!brush.image) return null;
    const tile = ctx.createPattern(brush.image, 'repeat');
    if (tile && brush.image.width <= 8 && brush.image.height <= 8) finePattern = true;
    return tile;
  };
  const fillPath = () => {
    const style = fillStyle(state.brush);
    if (!style) return;
    ctx.fillStyle = style;
    ctx.fill(state.winding ? 'nonzero' : 'evenodd');
  };
  const strokePath = () => {
    const { style, width: thickness, color } = state.pen;
    const kind = style & 15;
    if (kind === 5) return;
    ctx.strokeStyle = css(color);
    // A pen of width zero or one is one screen pixel at the usual size of a picture.
    ctx.lineWidth = Math.max(lengthX(thickness), 1.5);
    ctx.lineCap = { 0x100: 'square', 0x200: 'butt' }[style & 0xf00] ?? 'round';
    ctx.lineJoin = { 0x1000: 'bevel', 0x2000: 'miter' }[style & 0xf000] ?? 'round';
    const dash = DASHES[kind] ?? [];
    if (dash.length) {
      ctx.lineCap = 'butt';
      ctx.setLineDash(dash.map((part) => part * ctx.lineWidth));
    }
    ctx.stroke();
  };
  const trace = (at, count, close) => {
    for (let index = 0; index < count; index++) {
      const x = px(s16(at + index * 4));
      const y = py(s16(at + index * 4 + 2));
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    if (close && count) ctx.closePath();
  };
  const shape = (path, { fill = true, stroke = true } = {}) =>
    draw(() => {
      labels.barrier();
      ctx.beginPath();
      path();
      if (fill) fillPath();
      if (stroke) strokePath();
    });
  const curve = (at, kind) => {
    const frameBox = boxAt(at + 8);
    if (!frameBox.width || !frameBox.height) return;
    const cx = frameBox.x + frameBox.width / 2;
    const cy = frameBox.y + frameBox.height / 2;
    const angle = (yAt) =>
      Math.atan2((py(s16(yAt)) - cy) / frameBox.height, (px(s16(yAt + 2)) - cx) / frameBox.width);
    const [from, to] = [angle(at + 4), angle(at)];
    shape(
      () => {
        if (kind === 'pie') ctx.moveTo(cx, cy);
        ctx.ellipse(cx, cy, frameBox.width / 2, frameBox.height / 2, 0, from, to, true);
        if (kind !== 'arc') ctx.closePath();
      },
      { fill: kind !== 'arc' },
    );
  };
  const image = async (dib) => {
    const made = bitmapFile(dib);
    if (!made) return null;
    const bitmap = await decodeBitmap(new Blob([made.file], { type: 'image/bmp' }));
    return { bitmap, bottomUp: made.bottomUp };
  };
  /** Paints a target with a raster operation. `source` draws the source over a whole target. */
  const operate = (operation, target, source = null) => {
    labels.barrier();
    const code = (operation >>> 16) & 255;
    // These copy one input, so the canvas keeps their edges smooth.
    if (code === 0xcc) return source && draw(() => source(ctx, target));
    const style = code === 0 ? '#000000' : code === 255 ? '#ffffff' : fillStyle(state.brush);
    if (code === 0 || code === 255 || code === 0xf0) {
      if (style)
        draw(() => {
          ctx.fillStyle = style;
          ctx.fillRect(target.x, target.y, target.width, target.height);
        });
      return;
    }
    const clip = state.clip ?? { x: 0, y: 0, width, height };
    const x = Math.max(0, Math.round(Math.max(target.x, clip.x)));
    const y = Math.max(0, Math.round(Math.max(target.y, clip.y)));
    const right = Math.min(
      width,
      Math.round(Math.min(target.x + target.width, clip.x + clip.width)),
    );
    const bottom = Math.min(
      height,
      Math.round(Math.min(target.y + target.height, clip.y + clip.height)),
    );
    const [wide, tall] = [right - x, bottom - y];
    if (wide < 1 || tall < 1) return;
    const layer = (paint) => {
      const pen = createSurface(wide, tall).getContext('2d');
      pen.imageSmoothingEnabled = false;
      pen.translate(-x, -y);
      paint(pen);
      return new Uint32Array(pen.getImageData(0, 0, wide, tall).data.buffer);
    };
    const pattern = layer((pen) => {
      pen.fillStyle = style ?? '#000000';
      pen.fillRect(x, y, wide, tall);
    });
    const pixels = source && layer((pen) => source(pen, target));
    // An empty canvas is white paper to an operation that reads it.
    const below = layer((pen) => {
      pen.fillStyle = '#ffffff';
      pen.fillRect(x, y, wide, tall);
      pen.drawImage(surface, 0, 0);
    });
    for (let index = 0; index < below.length; index++)
      below[index] =
        combine(code, pattern[index], pixels ? pixels[index] : 0, below[index]) | 0xff000000;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(below.buffer), wide, tall), x, y);
  };
  const paintImage = async (operation, dib, source, target, fromBottom) => {
    const decoded = target.width && target.height ? await image(dib) : null;
    if (!decoded) return;
    const { bitmap, bottomUp } = decoded;
    const top = fromBottom && bottomUp ? bitmap.height - source.y - source.height : source.y;
    operate(operation, target, (pen) =>
      pen.drawImage(
        bitmap,
        source.x,
        top,
        source.width,
        source.height,
        target.x,
        target.y,
        target.width,
        target.height,
      ),
    );
    bitmap.close?.();
  };
  const text = (raw, x, y, advances, rectangle, options) => {
    const { font } = state;
    const cell = lengthY(font.height || 12);
    // A positive height is that of the whole cell, a negative one that of the letters.
    const size = font.height > 0 ? cell / 1.15 : cell;
    // Some Korean drawings use the default Windows character set even
    // for double-byte text. Only recognize unambiguous single-byte labels.
    const western =
      font.charset === 0 && ['Arial', 'Calibri', 'Times New Roman'].includes(font.face);
    const quote = western && raw.length === 1 && (raw[0] === 0x91 || raw[0] === 0x92);
    const content = quote ? (raw[0] === 0x91 ? '‘' : '’') : decodeText(raw, font.charset);
    const updating = (state.align & 1) !== 0;
    const [left, base] = updating ? state.at : [x, y];
    draw(() => {
      if (rectangle && options & 4) {
        ctx.beginPath();
        ctx.rect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
        ctx.clip();
      }
      if (rectangle && options & 2) {
        ctx.fillStyle = css(state.background);
        ctx.fillRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
      }
      const family = font.face ? `${quoteCssFontFamily(font.face)}, ` : '';
      const serif = /바탕|명조|batang|myungjo|times|serif/iu.test(font.face)
        ? 'serif'
        : 'sans-serif';
      ctx.font = `${font.italic ? 'italic ' : ''}${font.weight >= 600 ? 'bold ' : ''}${size}px ${family}${serif}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const stretch = font.width ? Math.min(3, lengthX(font.width) / (size / 2)) : 1;
      // One advance for each byte, so a two-byte letter uses two of them.
      const letters = [];
      let total = 0;
      let index = 0;
      for (const letter of content) {
        const size2 = !quote && letter.codePointAt(0) > 0x7f && raw[index] > 0x7f ? 2 : 1;
        let step = 0;
        if (advances) for (let i = 0; i < size2; i++) step += advances[index + i] ?? 0;
        index += size2;
        const wide = advances ? lengthX(step) : ctx.measureText(letter).width * stretch;
        letters.push({ letter, x: total, width: wide });
        total += wide;
      }
      const horizontal = state.align & 6;
      const shift = horizontal === 6 ? -total / 2 : horizontal === 2 ? -total : 0;
      const vertical = state.align & 24;
      const drop = vertical === 24 ? 0 : vertical === 8 ? -size * 0.15 : size * 0.86;
      ctx.translate(px(left), py(base));
      if (font.angle) ctx.rotate((-font.angle * Math.PI) / 1800);
      if (state.opaque && !(rectangle && options & 2) && content.trim()) {
        ctx.fillStyle = css(state.background);
        ctx.fillRect(shift, drop - size * 0.86, total, size * 1.15);
      }
      ctx.fillStyle = css(state.textColor);
      for (const item of letters) {
        ctx.save();
        ctx.translate(shift + item.x, drop);
        if (stretch !== 1) ctx.scale(stretch, 1);
        ctx.fillText(item.letter, 0, 0);
        ctx.restore();
      }
      // A second pass can redraw the same label. Never export cropped
      // characters, opaque backgrounds or unsupported character sets.
      if (state.opaque || options & 2) labels.clear();
      const x0 = px(left) + shift;
      const y0 = py(base) + drop - size * 0.86;
      const clip = state.clip;
      if (
        !state.opaque &&
        !options &&
        (!clip ||
          (x0 >= clip.x &&
            y0 >= clip.y &&
            x0 + total <= clip.x + clip.width &&
            y0 + size <= clip.y + clip.height)) &&
        !font.angle &&
        (font.charset === 129 ||
          quote ||
          (western && raw.every((byte) => byte >= 0x20 && byte < 0x7f))) &&
        size > 0 &&
        total > 0 &&
        x0 >= 0 &&
        y0 >= 0 &&
        x0 + total <= width &&
        y0 + size <= height &&
        labels.accepts(letters.length) &&
        letters.every(
          ({ letter, width }) =>
            width > 0 && letter >= ' ' && !/[\u007f\ufffb-\ufffd\ufeff]/u.test(letter),
        )
      ) {
        labels.add(
          {
            matrix: [1, 0, 0, 1, x0, y0],
            height: size,
            width: total,
            letters: letters.map(({ letter, x, width }) => ({ text: letter, x, width })),
          },
          state.textColor,
          ctx.font,
          stretch,
        );
      }
      const rule = Math.max(1, size / 16);
      if (font.underline) ctx.fillRect(shift, drop + size * 0.1, total, rule);
      if (font.strikeout) ctx.fillRect(shift, drop - size * 0.3, total, rule);
      if (updating && !font.angle) state.at = [left + (total * state.window.width) / width, base];
    });
  };

  for (const { type, words, at, end } of records(bytes, view, start)) {
    const size = end - at;
    // The declared parameter count tells a record without its bitmap.
    const plain = words === (type >> 8) + 3;
    switch (type) {
      case 0x001e:
        saved.push({ ...state, window: { ...state.window } });
        break;
      case 0x0127: {
        const wanted = s16(at);
        const index = wanted < 0 ? saved.length + wanted : wanted - 1;
        if (index < 0 || index >= saved.length) break;
        state = saved[index];
        saved.length = index;
        break;
      }
      case 0x020b:
        Object.assign(state.window, { y: s16(at), x: s16(at + 2) });
        break;
      case 0x020c:
        if (s16(at) && s16(at + 2))
          Object.assign(state.window, { height: s16(at), width: s16(at + 2) });
        break;
      case 0x020f:
        state.window.y += s16(at);
        state.window.x += s16(at + 2);
        break;
      case 0x0102:
        state.opaque = u16(at) === 2;
        break;
      case 0x0106:
        state.winding = u16(at) === 2;
        break;
      case 0x012e:
        state.align = u16(at);
        break;
      case 0x0201:
        state.background = u32(at) & 0xffffff;
        break;
      case 0x0209:
        state.textColor = u32(at) & 0xffffff;
        break;
      case 0x02fa:
        store({
          kind: 'pen',
          value: { style: u16(at), width: Math.abs(s16(at + 2)), color: u32(at + 6) & 0xffffff },
        });
        break;
      case 0x02fc:
        store({
          kind: 'brush',
          value: { style: u16(at), color: u32(at + 2) & 0xffffff, hatch: u16(at + 6) },
        });
        break;
      case 0x02fb: {
        const name = bytes.subarray(at + 18, Math.min(end, at + 50));
        const stop = name.indexOf(0);
        store({
          kind: 'font',
          value: {
            height: s16(at),
            width: Math.abs(s16(at + 2)),
            angle: s16(at + 4),
            weight: s16(at + 8),
            italic: bytes[at + 10] !== 0,
            underline: bytes[at + 11] !== 0,
            strikeout: bytes[at + 12] !== 0,
            charset: bytes[at + 13],
            // A name that starts with @ is the font for vertical writing.
            face: decodeText(stop < 0 ? name : name.subarray(0, stop), 129).replace(/^@/u, ''),
          },
        });
        break;
      }
      case 0x0142: {
        const made = await image(bytes.subarray(at + 4, end)).catch(() => null);
        store({ kind: 'brush', value: { style: 5, image: made?.bitmap ?? null } });
        break;
      }
      case 0x06ff:
        store({
          kind: 'region',
          value: [s16(at + 14), s16(at + 16), s16(at + 18), s16(at + 20)],
        });
        break;
      case 0x00f7:
      case 0x01f9:
        store({ kind: 'other' });
        break;
      case 0x01f0:
        objects[u16(at)] = undefined;
        break;
      case 0x012d: {
        const object = objects[u16(at)];
        if (object?.kind === 'pen' || object?.kind === 'brush' || object?.kind === 'font')
          state[object.kind] = object.value;
        else if (object?.kind === 'region') state.clip = box(...object.value);
        break;
      }
      case 0x012c: {
        const object = u16(at) ? objects[u16(at)] : null;
        state.clip = object?.kind === 'region' ? box(...object.value) : null;
        break;
      }
      case 0x0416: {
        const next = boxAt(at);
        const prior = state.clip ?? { x: 0, y: 0, width, height };
        const x = Math.max(next.x, prior.x);
        const y = Math.max(next.y, prior.y);
        state.clip = {
          x,
          y,
          width: Math.max(0, Math.min(next.x + next.width, prior.x + prior.width) - x),
          height: Math.max(0, Math.min(next.y + next.height, prior.y + prior.height) - y),
        };
        break;
      }
      case 0x0214:
        state.at = [s16(at + 2), s16(at)];
        break;
      case 0x0213: {
        const next = [s16(at + 2), s16(at)];
        shape(
          () => {
            ctx.moveTo(px(state.at[0]), py(state.at[1]));
            ctx.lineTo(px(next[0]), py(next[1]));
          },
          { fill: false },
        );
        state.at = next;
        break;
      }
      case 0x0324:
      case 0x0325: {
        const count = u16(at);
        if (size < 2 + count * 4) throw new Error('InvalidWmfRecord');
        const closed = type === 0x0324;
        shape(() => trace(at + 2, count, closed), { fill: closed });
        break;
      }
      case 0x0538: {
        const polygons = u16(at);
        let points = at + 2 + polygons * 2;
        let total = 0;
        for (let i = 0; i < polygons && at + 4 + i * 2 <= end; i++) total += u16(at + 2 + i * 2);
        if (points + total * 4 > end) throw new Error('InvalidWmfRecord');
        shape(() => {
          for (let i = 0; i < polygons; i++) {
            const count = u16(at + 2 + i * 2);
            trace(points, count, true);
            points += count * 4;
          }
        });
        break;
      }
      case 0x041b: {
        const frameBox = boxAt(at);
        shape(() => ctx.rect(frameBox.x, frameBox.y, frameBox.width, frameBox.height));
        break;
      }
      case 0x0418: {
        const frameBox = boxAt(at);
        const [rx, ry] = [frameBox.width / 2, frameBox.height / 2];
        shape(() => ctx.ellipse(frameBox.x + rx, frameBox.y + ry, rx, ry, 0, 0, Math.PI * 2));
        break;
      }
      case 0x061c: {
        const frameBox = boxAt(at + 4);
        const radii = { x: lengthX(s16(at + 2)) / 2, y: lengthY(s16(at)) / 2 };
        shape(() =>
          ctx.roundRect(frameBox.x, frameBox.y, frameBox.width, frameBox.height, [radii]),
        );
        break;
      }
      case 0x0817:
        curve(at, 'arc');
        break;
      case 0x081a:
        curve(at, 'pie');
        break;
      case 0x0830:
        curve(at, 'chord');
        break;
      case 0x0521: {
        const count = u16(at);
        const after = at + 2 + count + (count & 1);
        if (after + 4 > end) throw new Error('InvalidWmfRecord');
        text(bytes.subarray(at + 2, at + 2 + count), s16(after + 2), s16(after), null, null, 0);
        break;
      }
      case 0x0a32: {
        const count = u16(at + 4);
        const options = u16(at + 6);
        let next = at + 8;
        let rectangle = null;
        if (options & 6) {
          rectangle = box(s16(next), s16(next + 2), s16(next + 4), s16(next + 6));
          next += 8;
        }
        if (next + count > end) throw new Error('InvalidWmfRecord');
        const raw = bytes.subarray(next, next + count);
        next += count + (count & 1);
        const advances =
          count && next + count * 2 <= end
            ? Array.from({ length: count }, (_, index) => s16(next + index * 2))
            : null;
        text(raw, s16(at + 2), s16(at), advances, rectangle, options);
        break;
      }
      case 0x061d:
        operate(
          u32(at),
          box(s16(at + 10), s16(at + 8), s16(at + 10) + s16(at + 6), s16(at + 8) + s16(at + 4)),
        );
        break;
      case 0x0940:
      case 0x0b41:
      case 0x0f43: {
        const stretch = type !== 0x0940;
        const base = at + (type === 0x0f43 ? 6 : 4);
        if (plain) {
          // Without a bitmap, one unused word comes before the target.
          const target = at + (stretch ? 14 : 10);
          const [tall, wide, y, x] = [0, 2, 4, 6].map((offset) => s16(target + offset));
          operate(u32(at), box(x, y, x + wide, y + tall));
          break;
        }
        const values = Array.from({ length: stretch ? 8 : 6 }, (_, index) => s16(base + index * 2));
        const [sourceHeight, sourceWidth, sourceY, sourceX, tall, wide, y, x] = stretch
          ? values
          : [values[2], values[3], values[0], values[1], ...values.slice(2)];
        await paintImage(
          u32(at),
          bytes.subarray(base + values.length * 2, end),
          { x: sourceX, y: sourceY, width: sourceWidth, height: sourceHeight },
          box(x, y, x + wide, y + tall),
          type === 0x0f43,
        );
        break;
      }
      case 0x0d33: {
        const [sourceY, sourceX, tall, wide, y, x] = [6, 8, 10, 12, 14, 16].map((offset) =>
          s16(at + offset),
        );
        await paintImage(
          0x00cc0020,
          bytes.subarray(at + 18, end),
          { x: sourceX, y: sourceY, width: wide, height: tall },
          box(x, y, x + wide, y + tall),
          true,
        );
        break;
      }
    }
  }
  for (const object of objects) object?.value?.image?.close?.();
  const bitmap = surface.transferToImageBitmap();
  const runs = labels.finish(bitmap, createSurface);
  if (runs.length) diagrams.set(bitmap, { runs, createSurface, levels: [], finePattern });
  bitmap[clipReference] = 15000;
  if (view.getUint32(0, true) === PLACEABLE) {
    const inch = u16(14);
    const spans = [Math.abs(s16(10) - s16(6)), Math.abs(s16(12) - s16(8))];
    if (inch && spans.every((span) => span > 0))
      physicalSize.set(
        bitmap,
        spans.map((span) => (span * 7200) / inch),
      );
  }
  return bitmap;
}
