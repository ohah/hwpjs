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

// @ts-ignore Shared smooth line of the painted curves.
import { catmullRomCommands } from '../../../web/preview/catmull-rom-commands.mjs';

const svg = 'http://www.w3.org/2000/svg';
/** Presses this close to each other, in document pixels, are on one place. */
const SAME = 3,
  MEET = 8;
type Frame = { readonly content: unknown; readonly layout: unknown };

/** A quarter of an ellipse around the corner of its box that the quadrant points away from. */
function arcPath(quadrant: string, x: number, y: number, width: number, height: number) {
  const right = quadrant.endsWith('right'),
    down = quadrant.startsWith('bottom');
  const center = [right ? x : x + width, down ? y : y + height];
  const end = [right ? x + width : x, down ? y + height : y];
  return `M${center[0]} ${end[1]}A${width} ${height} 0 0 ${right === down ? 0 : 1} ${end[0]} ${center[1]}`;
}

/** The smooth line that the document will have through these points. */
function curvePath(points: readonly (readonly number[])[]) {
  const line = catmullRomCommands(points) as {
    state: string;
    commands: { kind: string; [key: string]: unknown }[];
  };
  if (line.state !== 'ready') return '';
  return line.commands
    .map((c) =>
      c.kind === 'moveTo'
        ? `M${c.x} ${c.y}`
        : `C${c.cp1x} ${c.cp1y} ${c.cp2x} ${c.cp2y} ${c.x} ${c.y}`,
    )
    .join('');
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
    /** A press for every point. */
    const byPresses = kind === 'corners' || kind === 'curve';
    const byHand = kind === 'polygon' || kind === 'corners';
    const shape = doc.createElementNS(
      svg,
      line
        ? 'line'
        : polygon
          ? 'polygon'
          : byHand
            ? 'polyline'
            : arc || kind === 'curve'
              ? 'path'
              : kind === 'ellipse'
                ? 'ellipse'
                : 'rect',
    );
    for (const [name, value] of Object.entries({
      fill: arc || byHand || byPresses ? 'none' : 'rgba(26,95,180,.08)',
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
      if (byPresses) {
        const own = [...drag.trail, point(last)].map((at) => [
          at.x * scale + left,
          at.y * scale + top,
        ]);
        if (kind === 'curve') shape.setAttribute('d', curvePath(own));
        else shape.setAttribute('points', own.map((at) => at.join(',')).join(' '));
        return;
      }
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
    const drawn = (trail: { x: number; y: number }[]): DrawingGestureEnd => {
      const { page, frame } = drag!;
      // An edit or a new page view since the press moves what is below the pointer.
      if (options.frame()?.layout !== frame.layout) return { kind: 'cancelled' };
      const box = drawnPolygon(page.paper, trail, { exact: byPresses });
      if (!box) return { kind: 'cancelled' };
      const top = Math.min(...trail.map(({ y }) => y));
      const place = drawingAnchor(frame.content, frame.layout, page, top);
      return place
        ? { kind: 'drawn', shape: { kind, page: page.ordinal, box, place } }
        : { kind: 'no-place' };
    };
    const finishPresses = () => {
      if (!drag) return;
      stop(drag.trail.length > 1 ? drawn(drag.trail) : { kind: 'cancelled' });
    };
    cover.addEventListener(
      'dblclick',
      (event) => {
        event.preventDefault();
        if (byPresses) finishPresses();
      },
      listen,
    );
    cover.addEventListener(
      'pointerdown',
      (event) => {
        event.preventDefault();
        if (byPresses && drag && event.button === 0) {
          const at = point(event),
            { trail } = drag;
          const far = (from: { x: number; y: number }) => Math.hypot(at.x - from.x, at.y - from.y);
          last = event;
          if (trail.length > 2 && far(trail[0]) <= MEET) {
            trail.push({ ...trail[0] });
            return finishPresses();
          }
          if (far(trail.at(-1)!) > SAME) trail.push(at);
          paint();
          return;
        }
        if (event.button !== 0 || drag) return;
        const frame = options.frame();
        const from = point(event);
        const page = frame && pageAtPoint(frame.layout, from.x, from.y);
        // A press beside the paper draws nothing and keeps the tool.
        if (!page) return;
        drag = { id: event.pointerId, page, frame, from, trail: [from] };
        last = event;
        if (!byPresses) cover.setPointerCapture(event.pointerId);
        paint();
      },
      listen,
    );
    cover.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== drag?.id) return;
        last = event;
        if (byPresses) return paint();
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
        if (byPresses) return;
        if (byHand) return stop(drawn([...drag.trail, point(event)]));
        const { page, frame } = drag;
        // An edit or a new page view since the press moves what is below the pointer.
        if (options.frame()?.layout !== frame.layout) return stop({ kind: 'cancelled' });
        const own = rectangle(event);
        const box = newDrawingBox(kind, page.paper, own);
        // A press draws no line.
        if (!box) return stop({ kind: 'cancelled' });
        const place = drawingAnchor(frame.content, frame.layout, page, own.y);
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
        if (byPresses && drag && (event.key === 'Enter' || event.key === 'Backspace')) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (event.key === 'Enter') return finishPresses();
          // The last place goes back.
          if (drag.trail.length > 1) drag.trail.pop();
          paint();
          return;
        }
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
