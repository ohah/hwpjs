import type {
  EditorState,
  HeadlessEditor,
  ObjectGeometryPatch,
  ObjectGeometrySelector,
} from '@hwpjs/core';
import { SET_OBJECT_GEOMETRY_COMMAND } from '@hwpjs/core';
// @ts-ignore Canonical Canvas projection and handle geometry.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';
import {
  chartMoveBasis,
  chartMoveHit,
  chartMovePatch,
  chartResizeBasis,
  chartResizeHit,
  chartResizePatch,
} from '../../../web/preview/chart-resize-geometry.mjs';

type Scope = {
  state: EditorState;
  selection: object;
  selector: ObjectGeometrySelector;
};
type Read = Extract<
  Awaited<ReturnType<HeadlessEditor['getObjectGeometry']>>,
  { state: 'available' }
>;
type Basis = NonNullable<ReturnType<typeof chartResizeBasis>>;
type MoveBasis = NonNullable<ReturnType<typeof chartMoveBasis>>;
type Handle = NonNullable<ReturnType<typeof chartResizeHit>>;

export function createChartResizeControls(options: {
  canvas: HTMLCanvasElement;
  viewport: HTMLElement;
  window: Window;
  scale(): number;
  repaint(): void;
  scope(): Scope | null;
  editor: Pick<HeadlessEditor, 'getObjectGeometry' | 'dispatchCommand'>;
  track(task: ReturnType<HeadlessEditor['dispatchCommand']>, selection: Scope['selection']): void;
}) {
  const { canvas, viewport, editor } = options;
  const events = new AbortController();
  type Capture = { scope: Scope; read?: Read };
  let capture: Capture | undefined;
  let painted:
    | { capture: Capture; basis: Basis; move: MoveBasis | null; handles: boolean }
    | undefined;
  let drag:
    | {
        id: number;
        painted: NonNullable<typeof painted>;
        handle: Handle | null;
        startClient: [number, number];
        started: boolean;
        point: number[];
        scale: number;
        patch?: ObjectGeometryPatch;
      }
    | undefined;
  let closed = false;
  let committing = false;
  let suppressDragClick = false;

  const current = (scope: Scope) => {
    const next = options.scope();
    return next?.state === scope.state && next.selection === scope.selection;
  };
  const point = (event: PointerEvent) => {
    const value = canvasDocumentPoint(
      event,
      canvas.getBoundingClientRect(),
      viewport.scrollTop,
      options.scale(),
      viewport.scrollLeft,
    );
    return [value.x, value.y];
  };
  function reset() {
    const previous = drag;
    drag = undefined;
    if (previous && canvas.hasPointerCapture(previous.id))
      canvas.releasePointerCapture(previous.id);
    if (previous && !closed) options.repaint();
  }
  function samePaint(previous: NonNullable<typeof painted>) {
    const next = painted;
    return (
      next?.capture === previous.capture &&
      next !== undefined &&
      (['origin', 'x', 'y'] as const).every((key) =>
        next.basis[key].every(
          (value: number, index: number) => value === previous.basis[key][index],
        ),
      ) &&
      current(previous.capture.scope)
    );
  }
  function sameMove(previous: NonNullable<typeof painted>) {
    const a = painted?.move;
    const b = previous.move;
    return (
      a &&
      b &&
      a.horizontalReference === b.horizontalReference &&
      a.verticalReference === b.verticalReference &&
      a.verticalAlignment === b.verticalAlignment &&
      a.horizontalAlignment === b.horizontalAlignment &&
      a.horizontalOffset === b.horizontalOffset &&
      a.verticalOffset === b.verticalOffset &&
      (a.pageClip === b.pageClip ||
        (a.pageClip &&
          b.pageClip &&
          a.pageClip.x === b.pageClip.x &&
          a.pageClip.y === b.pageClip.y &&
          a.pageClip.width === b.pageClip.width &&
          a.pageClip.height === b.pageClip.height))
    );
  }
  const currentDrag = (active: NonNullable<typeof drag>) =>
    active.scale === options.scale() &&
    samePaint(active.painted) &&
    (active.handle !== null || sameMove(active.painted));
  function patch(event: PointerEvent, active: NonNullable<typeof drag>) {
    const next = point(event);
    if (!active.handle)
      return active.painted.move ? chartMovePatch(active.painted.move, active.point, next) : null;
    return chartResizePatch(
      active.painted.basis,
      active.handle,
      active.handle.point.map(
        (value: number, axis: number) => value + next[axis] - active.point[axis],
      ),
    );
  }
  const listen = (type: keyof HTMLElementEventMap, fn: (event: PointerEvent) => void) =>
    (type === 'pointerdown' || type === 'lostpointercapture'
      ? canvas
      : options.window
    ).addEventListener(type, fn as EventListener, { capture: true, signal: events.signal });
  listen('pointerdown', (event) => {
    if (event.isTrusted && event.isPrimary && event.button === 0 && !drag)
      suppressDragClick = false;
    if (
      !event.isTrusted ||
      !event.isPrimary ||
      event.defaultPrevented ||
      event.button !== 0 ||
      !painted ||
      drag ||
      committing
    )
      return;
    if (!samePaint(painted)) return;
    const position = point(event);
    const handle = painted.handles ? chartResizeHit(painted.basis, position) : null;
    if (
      !handle &&
      (!painted.move ||
        !chartMoveHit(painted.move, position) ||
        event.pointerType === 'touch' ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey)
    )
      return;
    // The generic selection handler would clear this receipt on pointerdown.
    // Keep the existing selection during a body click; browser click/dblclick still fire.
    event.stopImmediatePropagation();
    drag = {
      id: event.pointerId,
      painted,
      handle,
      point: position,
      startClient: [event.clientX, event.clientY],
      started: handle !== null,
      scale: options.scale(),
    };
    if (handle) {
      event.preventDefault();
      capturePointer(event.pointerId);
    }
  });
  function capturePointer(id: number) {
    try {
      canvas.setPointerCapture(id);
      return true;
    } catch {
      reset();
      return false;
    }
  }
  listen('pointermove', (event) => {
    if (!event.isTrusted || !event.isPrimary || !drag || drag.id !== event.pointerId) return;
    if (!currentDrag(drag)) return reset();
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.startClient[0], event.clientY - drag.startClient[1]) <= 4)
        return;
      drag.started = true;
      suppressDragClick = true;
      if (!capturePointer(event.pointerId) || !drag) return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    drag.patch = patch(event, drag) ?? undefined;
    options.repaint();
  });
  listen('pointerup', (event) => {
    if (!event.isTrusted || !event.isPrimary || !drag || drag.id !== event.pointerId) return;
    const active = drag;
    if (!active.started) return reset();
    event.preventDefault();
    event.stopImmediatePropagation();
    const read = active.painted.capture.read;
    const change = read && currentDrag(active) ? patch(event, active) : null;
    reset();
    if (!read || !change) return;
    committing = true;
    const task = Promise.resolve().then(() => {
      if (closed || !currentDrag(active)) throw Error('StaleObjectGeometryTarget');
      return editor.dispatchCommand(SET_OBJECT_GEOMETRY_COMMAND, {
        target: read.target,
        patch: change,
      });
    });
    options.track(
      task.finally(() => {
        committing = false;
      }),
      active.painted.capture.scope.selection,
    );
  });
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    listen(type, (event) => {
      if (drag?.id === event.pointerId) reset();
    });
  for (const type of ['click', 'dblclick'] as const)
    canvas.addEventListener(
      type,
      (event) => {
        if (!suppressDragClick || !event.isTrusted) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      { capture: true, signal: events.signal },
    );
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
    paint(rectangle: unknown) {
      painted = undefined;
      if (closed) return null;
      const scope = options.scope();
      if (!scope || !rectangle) {
        capture = undefined;
        return null;
      }
      if (
        !capture ||
        capture.scope.selection !== scope.selection ||
        capture.scope.state !== scope.state
      ) {
        const waiting = { scope, read: undefined as Read | undefined };
        capture = waiting;
        void Promise.resolve()
          .then(async () => {
            if (closed || capture !== waiting || !current(scope)) return;
            const read = await editor.getObjectGeometry(scope.selector, {
              token: scope.state.token,
            });
            if (closed || capture !== waiting || !current(scope)) return;
            if (
              read.state !== 'available' ||
              (!read.observation.editable.size && !read.observation.editable.position)
            )
              return;
            waiting.read = read;
            options.repaint();
          })
          .catch(() => {});
      }
      if (!capture.read) return null;
      const { frame, editable } = capture.read.observation;
      const size = editable.size ? chartResizeBasis(rectangle, frame) : null;
      const move = editable.position ? chartMoveBasis(rectangle, frame) : null;
      const basis = size ?? move;
      if (!basis) return null;
      const handles = size !== null;
      painted = { basis, capture, move, handles };
      return {
        basis: drag && !drag.handle && move ? move : basis,
        handles,
        patch: drag && currentDrag(drag) ? drag.patch : undefined,
      };
    },
    invalidate() {
      capture = undefined;
      painted = undefined;
      reset();
    },
    close() {
      closed = true;
      reset();
      events.abort();
    },
  };
}
