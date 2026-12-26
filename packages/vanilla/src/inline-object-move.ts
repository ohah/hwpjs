// @ts-ignore Canonical Canvas projection.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';
// @ts-ignore Pure place rules shared with their tests.
import { staysInPlace } from '../../../web/preview/object-drop-place.mjs';

export type TextPlace = Readonly<{ section: number; paragraph: number; unit: number }>;
export type DropPlace = TextPlace & Readonly<{ caret: { x: number; y: number; height: number } }>;
type Press = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;

/** An object that stands in a line like a letter goes to the place in the text where it is dropped. */
export function createInlineObjectMove(options: {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  readonly container: HTMLElement;
  readonly window: Window;
  scale(): number;
  /** Where the selected object stands in the text. Null for a floating one. */
  selected(): TextPlace | null;
  selectedBox(): { x: number; y: number; width: number; height: number } | null;
  dropPlace(event: Press): DropPlace | null;
  /** The drag is through the text, not over the page. */
  take(): void;
  move(from: TextPlace, to: TextPlace): void;
}) {
  const { canvas, viewport } = options;
  const events = new AbortController();
  type Point = { x: number; y: number };
  let drag:
    | { id: number; at: Point; from: TextPlace | null; last: Press; to: DropPlace | null }
    | undefined;
  let scrolling: ReturnType<typeof setInterval> | undefined;
  let dropped = false;
  const line = canvas.ownerDocument.createElement('div');
  line.dataset.role = 'object-drop-caret';
  line.setAttribute('aria-hidden', 'true');
  line.style.cssText =
    'position:absolute;z-index:20;width:2px;background:#1a5fb4;pointer-events:none;';
  line.hidden = true;
  const same = (a: TextPlace, b: TextPlace | null) =>
    b?.section === a.section && b.paragraph === a.paragraph && b.unit === a.unit;

  const point = (event: Press): Point =>
    canvasDocumentPoint(
      event,
      canvas.getBoundingClientRect(),
      viewport.scrollTop,
      options.scale(),
      viewport.scrollLeft,
    );
  /** The object under a point, once it is selected. */
  function objectAt({ x, y }: Point) {
    const box = options.selected() && options.selectedBox();
    return box && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height
      ? options.selected()
      : null;
  }
  function paint() {
    const caret = drag?.to?.caret;
    line.hidden = !caret;
    if (!caret) return;
    if (!line.isConnected) options.container.append(line);
    const origin = (line.offsetParent ?? options.container).getBoundingClientRect(),
      base = canvas.getBoundingClientRect(),
      scale = options.scale();
    line.style.left = `${base.left - origin.left - viewport.scrollLeft + caret.x * scale - 1}px`;
    line.style.top = `${base.top - origin.top - viewport.scrollTop + caret.y * scale}px`;
    line.style.height = `${caret.height * scale}px`;
  }
  function reset() {
    const id = drag?.id;
    drag = undefined;
    clearInterval(scrolling);
    scrolling = undefined;
    paint();
    if (id === undefined) return;
    canvas.style.cursor = '';
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function follow() {
    if (!drag) return;
    // The press selects the object a little later than the pointer moves on.
    if (!drag.from) {
      drag.from = objectAt(drag.at);
      if (!drag.from) return;
      options.take();
      dropped = true;
      try {
        canvas.setPointerCapture(drag.id);
      } catch {
        // The button is up already.
      }
    }
    if (!same(drag.from, options.selected())) return reset();
    canvas.style.cursor = 'move';
    const place = options.dropPlace(drag.last);
    drag.to = place && !staysInPlace(drag.from, place) ? place : null;
    paint();
  }
  /** Near the upper and the lower edge the page goes on under a pointer that rests. */
  function scrollAtEdge() {
    const box = viewport.getBoundingClientRect();
    const step = () => {
      const y = drag?.last.clientY ?? NaN;
      return y < box.top + 24 ? -24 : y > box.top + viewport.clientHeight - 24 ? 24 : 0;
    };
    if (!step()) {
      clearInterval(scrolling);
      scrolling = undefined;
    } else
      scrolling ??= setInterval(() => {
        const top = viewport.scrollTop;
        viewport.scrollTop += step();
        if (viewport.scrollTop !== top) follow();
      }, 50);
  }
  const listen = (type: string, handler: (event: any) => void, on: EventTarget = canvas) =>
    on.addEventListener(type, handler, { capture: true, signal: events.signal });
  /** Whether the event belongs to an object that goes through the text. */
  const taken = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId || !event.isTrusted) return false;
    drag.last = event;
    follow();
    if (!drag?.from) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  };
  listen('pointermove', (event) => taken(event) && scrollAtEdge(), options.window);
  listen(
    'pointerup',
    (event) => {
      if (taken(event)) finish();
      else if (drag && drag.id === event.pointerId && event.isTrusted) void finishLater(drag);
    },
    options.window,
  );
  function finish() {
    const { from, to } = drag!;
    reset();
    if (from && to) options.move(from, to);
  }
  /** A short drag ends before the press has selected its object. */
  async function finishLater(own: NonNullable<typeof drag>) {
    for (const end = Date.now() + 1000; drag === own && Date.now() < end;) {
      follow();
      if (drag?.from) return finish();
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    if (drag === own) reset();
  }
  // Behind the handles of a selected object.
  listen('pointermove', (event: PointerEvent) => {
    if (drag || event.buttons || !objectAt(point(event))) return;
    canvas.style.cursor = 'move';
    event.stopImmediatePropagation();
  });
  for (const type of ['pointercancel', 'lostpointercapture'])
    listen(type, (event: PointerEvent) => {
      if (drag?.id === event.pointerId && (drag.from || type === 'pointercancel')) reset();
    });
  // The click that ends a drag places no caret. A new press gives up a drag that still waits.
  listen(
    'pointerdown',
    () => {
      dropped = false;
      if (drag) reset();
    },
    options.window,
  );
  for (const type of ['click', 'dblclick'])
    listen(type, (event: MouseEvent) => {
      if (!dropped || !event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    });
  options.window.addEventListener('blur', reset, { signal: events.signal });
  options.window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !drag) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      reset();
    },
    { capture: true, signal: events.signal },
  );

  return {
    /** The pointer pressed an object and moved on without letting go. */
    begin(press: Press, event: Press) {
      if (drag) return;
      drag = { id: press.pointerId, at: point(press), from: null, last: event, to: null };
    },
    close() {
      reset();
      events.abort();
      line.remove();
    },
  };
}
