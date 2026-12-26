import { createDragFeedback } from './drag-feedback.ts';
import type { DropPlace } from './inline-object-move.ts';

/** Selected text that is pressed and dragged goes where it is dropped. */
export function createTextDrag(options: {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  readonly container: HTMLElement;
  readonly window: Window;
  scale(): number;
  over(event: PointerEvent): boolean;
  /** Keeps the selection under a press. */
  hold(event: PointerEvent): boolean;
  text(): string;
  dropPlace(event: PointerEvent): DropPlace | null;
  /** Whether a drop there would change anything. */
  lands(place: DropPlace, copy: boolean): boolean;
  /** The press ended where it began. */
  release(event: PointerEvent): void;
  drop(place: DropPlace, copy: boolean): void;
  status(message: string): void;
}) {
  const { canvas } = options;
  const events = new AbortController();
  const feedback = createDragFeedback(options);
  const mac = /Mac|iP(hone|ad|od)/.test(options.window.navigator?.platform ?? '');
  let drag:
    | { id: number; x: number; y: number; last: PointerEvent; copy: boolean; to: DropPlace | null }
    | undefined;
  let moving = false,
    dropped = false;
  // The text itself, pale beside the pointer.
  const ghost = canvas.ownerDocument.createElement('div');
  ghost.dataset.role = 'text-drag-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.cssText =
    'position:absolute;z-index:21;pointer-events:none;opacity:.65;max-width:320px;overflow:hidden;' +
    'padding:1px 4px;border:1px solid #9bb4cc;background:#eef4fb;color:#172b3b;font:13px/1.5 sans-serif;' +
    'white-space:pre;text-overflow:ellipsis;';
  ghost.hidden = true;

  function showGhost() {
    if (!ghost.isConnected) options.container.append(ghost);
    ghost.hidden = false;
    const origin = (ghost.offsetParent ?? options.container).getBoundingClientRect();
    ghost.style.left = `${drag!.last.clientX - origin.left + 14}px`;
    ghost.style.top = `${drag!.last.clientY - origin.top + 16}px`;
  }
  function reset() {
    const id = drag?.id;
    drag = undefined;
    moving = false;
    feedback.reset();
    ghost.hidden = true;
    if (id === undefined) return;
    canvas.style.cursor = '';
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function follow() {
    if (!drag || !moving) return;
    const place = options.dropPlace(drag.last);
    drag.to = place && options.lands(place, drag.copy) ? place : null;
    canvas.style.cursor = drag.copy ? 'copy' : drag.to ? 'move' : 'default';
    feedback.show(drag.to?.caret);
    showGhost();
  }
  const listen = (type: string, handler: (event: any) => void, on: EventTarget = canvas) =>
    on.addEventListener(type, handler, { capture: true, signal: events.signal });
  const take = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  // The key that copies files copies text as well.
  const copies = (event: PointerEvent | KeyboardEvent) => (mac ? event.altKey : event.ctrlKey);

  listen('pointerdown', (event: PointerEvent) => {
    dropped = false;
    if (drag || !event.isTrusted || event.button || !event.isPrimary) return;
    if (event.pointerType === 'touch' || (mac && event.ctrlKey) || !options.hold(event)) return;
    take(event);
    const { clientX: x, clientY: y } = event;
    drag = { id: event.pointerId, x, y, last: event, copy: copies(event), to: null };
    canvas.setPointerCapture(event.pointerId);
  });
  listen('pointermove', (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    take(event);
    drag.last = event;
    drag.copy = copies(event);
    if (!moving && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 4) {
      moving = dropped = true;
      const lines = options.text().replaceAll('\ufffc', '').split('\n');
      ghost.textContent = lines.slice(0, 3).join('\n') + (lines.length > 3 ? '\n…' : '');
    }
    follow();
    if (moving) feedback.scrollAtEdge(() => drag?.last.clientY ?? NaN, follow);
  });
  listen('pointerup', (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    take(event);
    drag.last = event;
    drag.copy = copies(event);
    follow();
    const { to, copy } = drag,
      moved = moving;
    reset();
    if (!moved) options.release(event);
    else if (to) options.drop(to, copy);
  });
  for (const type of ['pointercancel', 'lostpointercapture'])
    listen(type, (event: PointerEvent) => drag?.id === event.pointerId && reset());
  for (const type of ['click', 'dblclick'])
    listen(type, (event: MouseEvent) => dropped && event.isTrusted && take(event));
  // After the editor, which shows a text cursor everywhere in the text.
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!drag && !event.buttons && options.over(event)) canvas.style.cursor = 'default';
    },
    { signal: events.signal },
  );
  options.window.addEventListener('blur', reset, { signal: events.signal });
  for (const type of ['keydown', 'keyup'])
    listen(
      type,
      (event: KeyboardEvent) => {
        if (!drag) return;
        if (event.key === 'Escape') {
          take(event);
          if (type === 'keydown' && moving) options.status('글 옮기기를 취소했습니다.');
          return reset();
        }
        if (!['Alt', 'Control'].includes(event.key)) return;
        take(event);
        drag.copy = copies(event);
        follow();
      },
      options.window,
    );
  return {
    close() {
      reset();
      events.abort();
      feedback.close();
      ghost.remove();
    },
  };
}
