import {
  drawingAnchor,
  NEW_DRAWING_CORNER,
  drawnPolygon,
  drawnRectangle,
  newDrawingBox,
  pageAtPoint,
  type LayoutPage,
} from '../../../web/preview/new-drawing-placement.mjs';
import type { DrawingGestureEnd, NewDrawingKind } from './new-drawing.ts';
// @ts-ignore Canonical Canvas projection.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';

const svg = 'http://www.w3.org/2000/svg';
type Frame = { readonly content: unknown; readonly layout: unknown };

/** A quarter of an ellipse around the corner of its box that the quadrant points away from. */
function arcPath(quadrant: string, x: number, y: number, width: number, height: number) {
  const right = quadrant.endsWith('right'),
    down = quadrant.startsWith('bottom');
  const center = [right ? x : x + width, down ? y : y + height];
  const end = [right ? x + width : x, down ? y + height : y];
  return `M${center[0]} ${end[1]}A${width} ${height} 0 0 ${right === down ? 0 : 1} ${end[0]} ${center[1]}`;
}

/** One press and drag on a page. The cover keeps the press from moving the caret. */
export function createDrawingGesture(options: {
  document: Document;
  window: Window;
  container: HTMLElement;
  viewport: HTMLElement;
  canvas: HTMLCanvasElement;
  scale(): number;
  frame(): Frame | null;
}) {
  const { document: doc, viewport, canvas } = options;
  let active: { stop(end: DrawingGestureEnd): void } | undefined;

  function start(kind: NewDrawingKind, done: (end: DrawingGestureEnd) => void): boolean {
    active?.stop({ kind: 'cancelled' });
    if (!options.frame()) return false;
    const events = new AbortController();
    const listen = { signal: events.signal, capture: true };
    const cover = doc.createElement('div');
    cover.dataset.role = 'drawing-gesture';
    cover.style.cssText =
      'position:absolute;left:0;top:0;z-index:20;cursor:crosshair;touch-action:none;';
    const picture = doc.createElementNS(svg, 'svg');
    picture.setAttribute('aria-hidden', 'true');
    picture.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    const line = kind === 'line' || kind === 'arrow';
    const polygon = kind === 'triangle' || kind === 'diamond';
    const arc = kind === 'arc';
    const byHand = kind === 'polygon';
    const shape = doc.createElementNS(
      svg,
      line
        ? 'line'
        : polygon
          ? 'polygon'
          : byHand
            ? 'polyline'
            : arc
              ? 'path'
              : kind === 'ellipse'
                ? 'ellipse'
                : 'rect',
    );
    for (const [name, value] of Object.entries({
      fill: arc || byHand ? 'none' : 'rgba(26,95,180,.08)',
      stroke: '#1a5fb4',
      'stroke-width': '1',
    }))
      shape.setAttribute(name, value);
    picture.append(shape);
    cover.append(picture);
    // The scroll bars stay free.
    const fit = () => {
      cover.style.width = `${viewport.clientWidth}px`;
      cover.style.height = `${viewport.clientHeight}px`;
    };
    const point = (event: PointerEvent) =>
      canvasDocumentPoint(
        event,
        canvas.getBoundingClientRect(),
        viewport.scrollTop,
        options.scale(),
        viewport.scrollLeft,
      ) as { x: number; y: number };
    let drag:
      | {
          id: number;
          page: LayoutPage;
          frame: Frame;
          from: { x: number; y: number };
          trail: { x: number; y: number }[];
        }
      | undefined;
    let last: PointerEvent | undefined;
    const stop = (end: DrawingGestureEnd) => {
      if (events.signal.aborted) return;
      events.abort();
      cover.remove();
      active = undefined;
      done(end);
    };
    const rectangle = (event: PointerEvent) =>
      drawnRectangle(kind, drag!.page.paper, drag!.from, point(event), event.shiftKey);
    const paint = () => {
      if (!drag || !last) return;
      const box = rectangle(last);
      // Document pixels to the pixels of the cover.
      const origin = cover.getBoundingClientRect(),
        base = canvas.getBoundingClientRect(),
        scale = options.scale();
      const left = base.left - origin.left - viewport.scrollLeft,
        top = base.top - origin.top - viewport.scrollTop;
      if (byHand) {
        const points = drag.trail.map((at) => `${at.x * scale + left},${at.y * scale + top}`);
        shape.setAttribute('points', points.join(' '));
        return;
      }
      const x = box.x * scale + left,
        y = box.y * scale + top,
        width = box.width * scale,
        height = box.height * scale;
      const middle = [x + width / 2, y + height / 2] as const;
      const values = line
        ? {
            x1: x,
            y1: box.rising ? y + height : y,
            x2: x + width,
            y2: box.rising ? y : y + height,
          }
        : polygon
          ? {
              points: (kind === 'triangle'
                ? [middle[0], y, x + width, y + height, x, y + height]
                : [middle[0], y, x + width, middle[1], middle[0], y + height, x, middle[1]]
              ).join(' '),
            }
          : arc
            ? { d: arcPath(box.quadrant, x, y, width, height) }
            : kind === 'ellipse'
              ? { cx: middle[0], cy: middle[1], rx: width / 2, ry: height / 2 }
              : {
                  x,
                  y,
                  width,
                  height,
                  rx:
                    kind === 'rounded-rectangle'
                      ? (Math.min(width, height) * NEW_DRAWING_CORNER) / 100
                      : 0,
                };
      for (const [name, value] of Object.entries(values)) shape.setAttribute(name, String(value));
    };
    cover.addEventListener(
      'pointerdown',
      (event) => {
        event.preventDefault();
        if (event.button !== 0 || drag) return;
        const frame = options.frame();
        const from = point(event);
        const page = frame && pageAtPoint(frame.layout, from.x, from.y);
        // A press beside the paper draws nothing and keeps the tool.
        if (!page) return;
        drag = { id: event.pointerId, page, frame, from, trail: [from] };
        last = event;
        cover.setPointerCapture(event.pointerId);
        paint();
      },
      listen,
    );
    cover.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== drag?.id) return;
        last = event;
        // A fast pointer has been in more places than the one of this event.
        const passed = byHand ? (event.getCoalescedEvents?.() ?? []) : [];
        if (byHand) drag.trail.push(...(passed.length ? passed : [event]).map(point));
        paint();
      },
      listen,
    );
    cover.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerId !== drag?.id) return;
        event.preventDefault();
        const { page, frame } = drag;
        // An edit or a new page view since the press moves what is below the pointer.
        if (options.frame()?.layout !== frame.layout) return stop({ kind: 'cancelled' });
        const drawn = rectangle(event);
        const box = byHand
          ? drawnPolygon(page.paper, [...drag.trail, point(event)])
          : newDrawingBox(kind, page.paper, drawn);
        // A press draws no line.
        if (!box) return stop({ kind: 'cancelled' });
        const top = byHand ? Math.min(...drag.trail.map(({ y }) => y)) : drawn.y;
        const place = drawingAnchor(frame.content, frame.layout, page, top);
        stop(
          place
            ? {
                kind: 'drawn',
                shape: {
                  kind,
                  page: page.ordinal,
                  box,
                  place,
                },
              }
            : { kind: 'no-place' },
        );
      },
      listen,
    );
    cover.addEventListener('pointercancel', () => stop({ kind: 'cancelled' }), listen);
    cover.addEventListener(
      'contextmenu',
      (event) => {
        event.preventDefault();
        stop({ kind: 'cancelled' });
      },
      listen,
    );
    cover.addEventListener(
      'wheel',
      (event) => {
        viewport.scrollBy(event.deltaX, event.deltaY);
      },
      { ...listen, passive: true },
    );
    viewport.addEventListener('scroll', paint, { signal: events.signal });
    options.window.addEventListener('resize', fit, { signal: events.signal });
    options.window.addEventListener('blur', () => stop({ kind: 'cancelled' }), {
      signal: events.signal,
    });
    options.window.addEventListener(
      'keydown',
      (event) => {
        if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
        if (event.key === 'Escape' || event.key === 'Enter') {
          event.preventDefault();
          event.stopImmediatePropagation();
          stop({ kind: event.key === 'Enter' && !drag ? 'caret' : 'cancelled' });
          return;
        }
        // Writing on goes back to writing.
        stop({ kind: 'cancelled' });
      },
      listen,
    );
    active = { stop };
    options.container.append(cover);
    fit();
    return true;
  }
  return {
    start,
    cancel: () => active?.stop({ kind: 'cancelled' }),
    active: () => active !== undefined,
  };
}
