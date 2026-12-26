import { createDragFeedback } from './drag-feedback.ts';

type Caret = Readonly<{ x: number; y: number; height: number }>;
type Place = Pick<MouseEvent, 'clientX' | 'clientY'>;

type Press = {
  id: number;
  x: number;
  y: number;
  kind: 'text' | 'object' | 'held';
  long: boolean;
  moved: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

/** A finger that rests this long opens the menu, one that moves this far does something else. */
const LONG = 500,
  SLIP = 10,
  AGAIN = { time: 450, reach: 24 };

/**
 * What a finger does on the page. The browser scrolls with it, so a press on the text only counts
 * once the finger has left where it came down. A long press selects a word and opens the menu, and
 * the ends of the selection get handles. A finger on the selected object moves or resizes it.
 */
export function createTouchGestures(options: {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  readonly container: HTMLElement;
  readonly window: Window & typeof globalThis;
  scale(): number;
  /** Whether the finger takes hold of the selected object. */
  holds(event: PointerEvent): boolean;
  overObject(event: PointerEvent): boolean;
  overSelection(event: PointerEvent): boolean;
  /** Whether a menu can open now: the screen is up to date and a pressed object is selected. */
  settled(object: boolean): boolean;
  selectionEnds(): { from: Caret; to: Caret } | null;
  /** The other end stays when the selection goes on to a new place. */
  takeEnd(last: boolean): boolean;
  extend(event: Place): void;
}) {
  const { canvas, viewport, window } = options;
  const events = new AbortController();
  const feedback = createDragFeedback(options);
  let press: Press | undefined;
  let tapped: { x: number; y: number; time: number } | undefined;
  let touching = false,
    touchedAt = -Infinity,
    pulled: { id: number; last: boolean; dy: number; at: Place } | undefined;

  const forget = () => {
    clearTimeout(press?.timer);
    press = undefined;
    feedback.reset();
  };
  const take = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const replay = (type: string, from: PointerEvent, at: { x: number; y: number }) =>
    canvas.dispatchEvent(
      new window.PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: from.pointerId,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
        buttons: type === 'pointerdown' ? 1 : 0,
        clientX: at.x,
        clientY: at.y,
      }),
    );
  const tap = (event: PointerEvent, at: { x: number; y: number }) => {
    replay('pointerdown', event, at);
    replay('pointerup', event, at);
  };
  const openMenu = (object: boolean, x: number, y: number, tries = 30) => {
    if (events.signal.aborted) return;
    if (!options.settled(object)) {
      if (tries) setTimeout(() => openMenu(object, x, y, tries - 1), 16);
      return;
    }
    canvas.dispatchEvent(
      new window.MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 2,
        clientX: x,
        clientY: y,
      }),
    );
  };

  const handles = (['from', 'to'] as const).map((end) => {
    const handle = canvas.ownerDocument.createElement('div'),
      knob = canvas.ownerDocument.createElement('div');
    handle.dataset.role = `selection-${end}-handle`;
    handle.setAttribute('aria-hidden', 'true');
    // Wide enough for a finger. The knob hangs below the line, off the end of the text.
    handle.style.cssText =
      'position:absolute;z-index:19;width:40px;height:40px;margin-left:-20px;touch-action:none;' +
      '-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;';
    knob.style.cssText =
      'width:16px;height:16px;margin:0 12px;background:#1a5fb4;border:1px solid #fff;' +
      `box-sizing:border-box;border-radius:${end === 'from' ? '8px 0 8px 8px' : '0 8px 8px 8px'};` +
      `transform:translateX(${end === 'from' ? -8 : 8}px);`;
    handle.append(knob);
    handle.hidden = true;
    const last = end === 'to';
    const on = (type: string, handler: (event: PointerEvent) => void) =>
      handle.addEventListener(type, handler as EventListener, { signal: events.signal });
    on('pointerdown', (event) => {
      take(event);
      const caret = options.selectionEnds()?.[end];
      if (!caret || pulled || !options.takeEnd(last)) return;
      const box = canvas.getBoundingClientRect();
      const middle = box.top - viewport.scrollTop + (caret.y + caret.height / 2) * options.scale();
      pulled = { id: event.pointerId, last, dy: middle - event.clientY, at: event };
      handle.setPointerCapture(event.pointerId);
    });
    const follow = () => {
      if (!pulled) return;
      const { clientX, clientY } = pulled.at;
      options.extend({ clientX, clientY: clientY + pulled.dy });
      paint();
    };
    on('pointermove', (event) => {
      if (pulled?.id !== event.pointerId) return;
      take(event);
      pulled.at = event;
      follow();
      feedback.scrollAtEdge(() => pulled?.at.clientY ?? NaN, follow);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(type, (event) => {
        if (pulled?.id !== event.pointerId) return;
        pulled = undefined;
        feedback.reset();
        paint();
      });
    return handle;
  });
  function paint() {
    const ends = touching ? options.selectionEnds() : null;
    const box = ends && viewport.getBoundingClientRect(),
      base = ends && canvas.getBoundingClientRect(),
      scale = options.scale();
    handles.forEach((handle, index) => {
      // The handle that is pulled stays under the finger even where the ends have changed places.
      const caret = ends && (index ? ends.to : ends.from);
      const x = caret ? base!.left - viewport.scrollLeft + caret.x * scale : NaN,
        y = caret ? base!.top - viewport.scrollTop + (caret.y + caret.height) * scale : NaN;
      const seen =
        box !== null && x >= box.left - 1 && x <= box.right + 1 && y >= box.top && y <= box.bottom;
      handle.hidden = !seen;
      if (!seen) return;
      if (!handle.isConnected) options.container.append(handle);
      const origin = (handle.offsetParent ?? options.container).getBoundingClientRect();
      handle.style.left = `${x - origin.left}px`;
      handle.style.top = `${y - origin.top}px`;
    });
  }

  const listen = (
    type: string,
    handler: (event: PointerEvent) => void,
    on: EventTarget = window,
    passive = true,
  ) =>
    on.addEventListener(type, handler as EventListener, {
      capture: true,
      passive: type.startsWith('touch') ? passive : false,
      signal: events.signal,
    });
  listen(
    'pointerdown',
    (event) => {
      if (!event.isTrusted) return;
      const onPage = event.target === canvas || (event.target as Node).contains(canvas);
      if (event.pointerType !== 'touch') {
        if (onPage) touching = false;
        return;
      }
      touchedAt = event.timeStamp;
      if (!onPage) return;
      if (!event.isPrimary || press) {
        // A second finger is the start of something else.
        take(event);
        if (press?.kind === 'text') forget();
        return;
      }
      touching = true;
      const kind = options.holds(event) ? 'held' : options.overObject(event) ? 'object' : 'text';
      const own: Press = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        kind,
        long: false,
        moved: false,
      };
      press = own;
      own.timer = setTimeout(() => {
        if (press !== own || own.moved) return;
        own.long = true;
        if (own.kind !== 'text' || options.overSelection(event)) return;
        // Twice for the word.
        tap(event, own);
        tap(event, own);
        paint();
      }, LONG);
      if (kind === 'text') take(event);
    },
    viewport,
  );
  listen('pointermove', (event) => {
    if (press?.id !== event.pointerId || !event.isTrusted) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLIP) press.moved = true;
    if (press.kind !== 'text') return;
    event.stopImmediatePropagation();
    if (!press.moved) return;
    if (!press.long) return forget();
    const at = event;
    const follow = () => {
      options.extend(at);
      paint();
    };
    follow();
    feedback.scrollAtEdge(() => (press ? at.clientY : NaN), follow);
  });
  listen('pointerup', (event) => {
    touchedAt = event.pointerType === 'touch' ? event.timeStamp : touchedAt;
    if (press?.id !== event.pointerId || !event.isTrusted) return;
    const own = press;
    forget();
    if (own.kind === 'text') {
      take(event);
      if (!own.long) {
        const again =
          tapped &&
          event.timeStamp - tapped.time < AGAIN.time &&
          Math.hypot(own.x - tapped.x, own.y - tapped.y) < AGAIN.reach;
        // A finger never comes down twice on the same spot.
        const at = again ? tapped! : own;
        tapped = { x: at.x, y: at.y, time: event.timeStamp };
        tap(event, at);
      }
    }
    if (own.long && !own.moved) openMenu(own.kind !== 'text', own.x, own.y);
    paint();
  });
  listen('pointercancel', (event) => {
    if (press?.id !== event.pointerId) return;
    if (press.kind === 'text') event.stopImmediatePropagation();
    forget();
  });
  // The page stays where it is while the finger moves something on it.
  listen(
    'touchmove',
    (event) => {
      if (event.cancelable && press && (press.kind === 'held' || press.long))
        event.preventDefault();
    },
    viewport,
    false,
  );
  // Some browsers send the menu of a long press themselves, and before the finger is up.
  listen(
    'contextmenu',
    (event) => {
      if (event.isTrusted && (press || event.timeStamp - touchedAt < 1000)) take(event);
    },
    viewport,
  );
  viewport.addEventListener('scroll', () => touching && paint(), {
    passive: true,
    signal: events.signal,
  });
  return {
    /** The screen has been drawn again. */
    paint: () => void (touching && paint()),
    close() {
      forget();
      pulled = undefined;
      events.abort();
      feedback.close();
      for (const handle of handles) handle.remove();
    },
  };
}
