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
type Handle = NonNullable<ReturnType<typeof chartResizeHit>>;

export function createChartResizeControls(options: {
  canvas: HTMLCanvasElement;
  viewport: HTMLElement;
  window: Window;
  scale(): number;
  repaint(): void;
  scope(): Scope | null;
  editor: Pick<HeadlessEditor, 'getObjectGeometry' | 'dispatchCommand'>;
  track(task: ReturnType<HeadlessEditor['dispatchCommand']>): void;
}) {
  const { canvas, viewport, editor } = options;
  const events = new AbortController();
  type Capture = { scope: Scope; read?: Read };
  let capture: Capture | undefined;
  let painted: { capture: Capture; basis: Basis } | undefined;
  let drag:
    | {
        id: number;
        painted: NonNullable<typeof painted>;
        handle: Handle;
        point: number[];
        scale: number;
        patch?: ObjectGeometryPatch;
      }
    | undefined;
  let closed = false;
  let committing = false;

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
  function patch(event: PointerEvent, active: NonNullable<typeof drag>) {
    const next = point(event);
    return chartResizePatch(
      active.painted.basis,
      active.handle,
      active.handle.point.map(
        (value: number, axis: number) => value + next[axis] - active.point[axis],
      ),
    );
  }
  const listen = (type: keyof HTMLElementEventMap, fn: (event: PointerEvent) => void) =>
    canvas.addEventListener(type, fn as EventListener, { capture: true, signal: events.signal });
  listen('pointerdown', (event) => {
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
    const handle = chartResizeHit(painted.basis, position);
    if (!handle) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    drag = { id: event.pointerId, painted, handle, point: position, scale: options.scale() };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      reset();
    }
  });
  listen('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (drag.scale !== options.scale() || !samePaint(drag.painted)) return reset();
    drag.patch = patch(event, drag) ?? undefined;
    options.repaint();
  });
  listen('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const active = drag;
    const read = active.painted.capture.read;
    const change =
      read && active.scale === options.scale() && samePaint(active.painted)
        ? patch(event, active)
        : null;
    reset();
    if (!read || !change) return;
    committing = true;
    const task = Promise.resolve().then(() => {
      if (closed || !current(active.painted.capture.scope))
        throw Error('StaleObjectGeometryTarget');
      return editor.dispatchCommand(SET_OBJECT_GEOMETRY_COMMAND, {
        target: read.target,
        patch: change,
      });
    });
    options.track(
      task.finally(() => {
        committing = false;
      }),
    );
  });
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    listen(type, (event) => {
      if (drag?.id === event.pointerId) reset();
    });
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
            if (read.state !== 'available' || !read.observation.editable.size) return;
            waiting.read = read;
            options.repaint();
          })
          .catch(() => {});
      }
      if (!capture.read) return null;
      const basis = chartResizeBasis(rectangle, capture.read.observation.frame);
      if (!basis) return null;
      painted = { basis, capture };
      return { basis, patch: drag && samePaint(drag.painted) ? drag.patch : undefined };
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
