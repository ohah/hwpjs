import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedHwpxDrawingDeletionTarget } from './hwpx-drawing-deletion.mjs';
import { checkedHwpxPictureDeletionLease } from './hwpx-picture-deletion.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const unsigned = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max && !Object.is(n, -0);
const rgb = (n) => unsigned(n, 0xffffff);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const leaseOf = (schemaVersion, lease) =>
  checkedHwpxPictureDeletionLease({ schemaVersion, leaseKey: lease }).leaseKey;
const body = (input) => encoder.encode(JSON.stringify(input));

export function checkedHwpxDrawingOutlineColorCapture(input) {
  const value = record(input, [
    'schemaVersion',
    'lease',
    'section',
    'drawingNode',
    'historyRevision',
    'colorRgb',
  ]);
  const { schemaVersion, lease, section, drawingNode, historyRevision, colorRgb } = value;
  leaseOf(schemaVersion, lease);
  checkedHwpxDrawingDeletionTarget({ kind: 'drawing', section, drawingNode });
  if (!unsigned(historyRevision, 0xfffffffe) || !rgb(colorRgb))
    throw Error('InvalidHwpxDrawingOutlineColorCapture');
  return Object.freeze(value);
}
export function checkedHwpxDrawingOutlineColorChange(input, capture, fill = false) {
  const { expectedColorRgb, colorRgb } = record(input, ['expectedColorRgb', 'colorRgb']);
  if (!rgb(expectedColorRgb) || !rgb(colorRgb))
    throw Error(fill ? 'InvalidHwpxDrawingFillColor' : 'InvalidHwpxDrawingOutlineColor');
  if (expectedColorRgb !== capture.colorRgb)
    throw Error(fill ? 'StaleHwpxDrawingFillColorValue' : 'StaleHwpxDrawingOutlineColorValue');
  return Object.freeze({ expectedColorRgb, colorRgb });
}

export function checkedDrawingOutlineWidthCapture(input) {
  const value = record(input, [
    'schemaVersion',
    'lease',
    'section',
    'drawingNode',
    'historyRevision',
    'width',
    'maxWidth',
  ]);
  const { schemaVersion, lease, section, drawingNode, historyRevision, width, maxWidth } = value;
  leaseOf(schemaVersion, lease);
  checkedHwpxDrawingDeletionTarget({ kind: 'drawing', section, drawingNode });
  if (
    !unsigned(historyRevision, 0xfffffffe) ||
    !unsigned(maxWidth, 0xffffffff) ||
    !unsigned(width, maxWidth) ||
    width === 0
  )
    throw Error('InvalidDrawingOutlineWidthCapture');
  return Object.freeze(value);
}

export function checkedDrawingOutlineWidthChange(input, capture) {
  const { expectedWidth, width } = record(input, ['expectedWidth', 'width']);
  if (
    !unsigned(expectedWidth, capture.maxWidth) ||
    expectedWidth === 0 ||
    !unsigned(width, capture.maxWidth) ||
    width === 0
  )
    throw Error('InvalidDrawingOutlineWidth');
  if (expectedWidth !== capture.width) throw Error('StaleDrawingOutlineWidthValue');
  return Object.freeze({ expectedWidth, width });
}

// Display stroke IDs are NONE, SOLID, DOT, DASH, DASH_DOT, DASH_DOT_DOT.
const outlineStyleValues = [null, 'solid', 'dot', 'dash', 'dash-dot', 'dash-dot-dot'];

export function drawingOutlineStyleForDisplayId(id) {
  return Number.isInteger(id) && id >= 1 && id <= 5 ? outlineStyleValues[id] : null;
}

export function checkedDrawingOutlineStyleCapture(input) {
  const value = record(input, [
    'schemaVersion',
    'lease',
    'section',
    'drawingNode',
    'historyRevision',
    'style',
  ]);
  const { schemaVersion, lease, section, drawingNode, historyRevision, style } = value;
  leaseOf(schemaVersion, lease);
  checkedHwpxDrawingDeletionTarget({ kind: 'drawing', section, drawingNode });
  if (
    !unsigned(historyRevision, 0xfffffffe) ||
    typeof style !== 'string' ||
    !outlineStyleValues.includes(style)
  )
    throw Error('InvalidDrawingOutlineStyleCapture');
  return Object.freeze(value);
}

export function checkedDrawingOutlineStyleChange(input, capture) {
  const { expectedStyle, style } = record(input, ['expectedStyle', 'style']);
  if (
    typeof expectedStyle !== 'string' ||
    !outlineStyleValues.includes(expectedStyle) ||
    typeof style !== 'string' ||
    !outlineStyleValues.includes(style)
  )
    throw Error('InvalidDrawingOutlineStyle');
  if (expectedStyle !== capture.style) throw Error('StaleDrawingOutlineStyleValue');
  return Object.freeze({ expectedStyle, style });
}

function createDrawingOutlineColorApi({ wasm, memory, check }, format, part = 'outline-color') {
  const prefix = format + '_edit_';
  const scope = prefix + 'drawing_' + part.replace('-', '_') + '_';
  const width = part === 'outline-width';
  const style = part === 'outline-style';
  const fill = part === 'fill-color';
  const label =
    (format === 'hwp5' ? 'Hwp5' : 'Hwpx') +
    (style
      ? 'DrawingOutlineStyle'
      : width
        ? 'DrawingOutlineWidth'
        : fill
          ? 'DrawingFillColor'
          : 'DrawingOutlineColor');
  const version = wasm[scope + 'version'],
    capture = wasm[scope + 'capture'],
    apply = wasm[scope + 'apply'],
    release = wasm[scope + 'release'];
  let active;
  function available() {
    check();
    return (
      [version, capture, apply, release].every((fn) => typeof fn === 'function') &&
      version.length === 0 &&
      capture.length === 2 &&
      apply.length === 2 &&
      release.length === 2 &&
      version() === 1
    );
  }
  function requireAbi() {
    if (!available()) throw Error(label + 'Unavailable');
  }
  const releaseKey = (lease) => memory.withBytes(body({ schemaVersion: 1, lease }), release) === 1;
  return {
    version: () => (available() ? 1 : 0),
    capture(input) {
      requireAbi();
      const { section, drawingNode } = checkedHwpxDrawingDeletionTarget(input);
      if (active) {
        const { lease } = active;
        active = undefined;
        releaseKey(lease);
      }
      let lease;
      try {
        try {
          if (capture(section, drawingNode) !== 1) throw memory.error();
          const len = wasm[prefix + 'output_len']();
          if (!Number.isSafeInteger(len) || len < 1 || len > 4096)
            throw Error('Invalid' + label + 'Capture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm[prefix + 'output_ptr'](), len)));
          lease = leaseOf(raw?.schemaVersion, raw?.lease);
          const observed = style
            ? checkedDrawingOutlineStyleCapture(raw)
            : width
              ? checkedDrawingOutlineWidthCapture(raw)
              : checkedHwpxDrawingOutlineColorCapture(raw);
          if (observed.section !== section || observed.drawingNode !== drawingNode)
            throw Error(label + 'BindingMismatch');
          active = observed;
        } finally {
          wasm[prefix + 'output_free']();
        }
      } catch (error) {
        active = undefined;
        if (lease !== undefined) {
          try {
            releaseKey(lease);
          } catch {
            /* Preserve capture error. */
          }
        }
        throw error;
      }
      return active;
    },
    apply(lease, input) {
      requireAbi();
      if (!active || active.lease !== lease) throw Error('Stale' + label + 'Capture');
      const change = style
        ? checkedDrawingOutlineStyleChange(input, active)
        : width
          ? checkedDrawingOutlineWidthChange(input, active)
          : checkedHwpxDrawingOutlineColorChange(input, active, fill);
      return applyNativeEdit(
        memory,
        body({ schemaVersion: 1, lease, ...change }),
        (ptr, len) => {
          active = undefined;
          return apply(ptr, len);
        },
        'Invalid' + label + 'Outcome',
      );
    },
    release(lease) {
      requireAbi();
      if (!active || active.lease !== lease) return false;
      active = undefined;
      return releaseKey(lease);
    },
  };
}

export function createHwpxDrawingOutlineColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwpx');
  return {
    hwpxDrawingOutlineColorVersion: api.version,
    captureHwpxDrawingOutlineColor: api.capture,
    applyHwpxDrawingOutlineColor: api.apply,
    releaseHwpxDrawingOutlineColor: api.release,
  };
}

export function createHwp5DrawingOutlineColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwp5');
  return {
    hwp5DrawingOutlineColorVersion: api.version,
    captureHwp5DrawingOutlineColor: api.capture,
    applyHwp5DrawingOutlineColor: api.apply,
    releaseHwp5DrawingOutlineColor: api.release,
  };
}

export function createHwpxDrawingFillColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwpx', 'fill-color');
  return {
    hwpxDrawingFillColorVersion: api.version,
    captureHwpxDrawingFillColor: api.capture,
    applyHwpxDrawingFillColor: api.apply,
    releaseHwpxDrawingFillColor: api.release,
  };
}

export function createHwp5DrawingFillColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwp5', 'fill-color');
  return {
    hwp5DrawingFillColorVersion: api.version,
    captureHwp5DrawingFillColor: api.capture,
    applyHwp5DrawingFillColor: api.apply,
    releaseHwp5DrawingFillColor: api.release,
  };
}

export function createHwpxDrawingOutlineWidthApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwpx', 'outline-width');
  return {
    hwpxDrawingOutlineWidthVersion: api.version,
    captureHwpxDrawingOutlineWidth: api.capture,
    applyHwpxDrawingOutlineWidth: api.apply,
    releaseHwpxDrawingOutlineWidth: api.release,
  };
}

export function createHwp5DrawingOutlineWidthApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwp5', 'outline-width');
  return {
    hwp5DrawingOutlineWidthVersion: api.version,
    captureHwp5DrawingOutlineWidth: api.capture,
    applyHwp5DrawingOutlineWidth: api.apply,
    releaseHwp5DrawingOutlineWidth: api.release,
  };
}

export function createHwpxDrawingOutlineStyleApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwpx', 'outline-style');
  return {
    hwpxDrawingOutlineStyleVersion: api.version,
    captureHwpxDrawingOutlineStyle: api.capture,
    applyHwpxDrawingOutlineStyle: api.apply,
    releaseHwpxDrawingOutlineStyle: api.release,
  };
}

export function createHwp5DrawingOutlineStyleApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwp5', 'outline-style');
  return {
    hwp5DrawingOutlineStyleVersion: api.version,
    captureHwp5DrawingOutlineStyle: api.capture,
    applyHwp5DrawingOutlineStyle: api.apply,
    releaseHwp5DrawingOutlineStyle: api.release,
  };
}
