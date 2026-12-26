import type {
  EditorState,
  HeadlessEditor,
  ObjectGeometryPatch,
  ObjectGeometrySelector,
} from '@hwpjs/core';
import { EDIT_OBJECTS_COMMAND, SET_OBJECT_GEOMETRY_COMMAND } from '@hwpjs/core';
// @ts-ignore Canonical Canvas projection and handle geometry.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';
import {
  chartMoveBasis,
  chartMoveHit,
  chartMovePatch,
  chartResizeBasis,
  chartResizeHit,
  chartResizePatch,
  resizeCursor,
} from '../../../web/preview/chart-resize-geometry.mjs';
import {
  objectMoveBasis,
  objectResizeBasis,
  type ObjectMovePlacement,
} from '../../../web/preview/object-move-geometry.mjs';
import {
  placeEdit,
  resizeEdit,
  turnedBasis,
  type RewrittenFrame,
} from '../../../web/preview/object-frame.mjs';
// @ts-ignore Shared corner names of the Canvas geometry.
import { pictureResizeFixedAnchor } from '../../../web/preview/picture-resize-geometry.mjs';

type Scope = {
  state: EditorState;
  selection: object;
  selector: ObjectGeometrySelector | null;
  /** An object that only a rewrite of its section moves or resizes. */
  own?: RewrittenFrame | null;
  /** Where pressing takes hold of this object. Charts are solid over their whole frame. */
  hit?(x: number, y: number): boolean;
};
/** The press that selected an object, handed on when the pointer keeps moving. */
type Press = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;
type Stored = Extract<
  Awaited<ReturnType<HeadlessEditor['getObjectGeometry']>>,
  { state: 'available' }
>;
type Read = {
  observation: Pick<Stored['observation'], 'frame' | 'editable'>;
  target: Stored['target'] | null;
};
type Basis = NonNullable<ReturnType<typeof chartResizeBasis>>;
type MoveBasis = NonNullable<ReturnType<typeof chartMoveBasis>>;
type Handle = NonNullable<ReturnType<typeof chartResizeHit>>;

/** The frame of a turned object as wide and high as the box that is painted around it. */
const upright = (rectangle: unknown, frame: Read['observation']['frame']) => {
  const { width, height } = rectangle as { width: number; height: number };
  return { ...frame, width: Math.round(width * 75) || 1, height: Math.round(height * 75) || 1 };
};

export function createChartResizeControls(options: {
  canvas: HTMLCanvasElement;
  viewport: HTMLElement;
  window: Window;
  scale(): number;
  /** `dragging` keeps the object's picture under the pointer until the edit is painted. */
  repaint(dragging: boolean): void;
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
  // The object stays where it was dropped while the edit runs.
  let dropped: { drag: NonNullable<typeof drag>; patch: ObjectGeometryPatch } | undefined;
  let pending:
    | { press: Press; point: number[]; last: number[]; scale: number; released: boolean }
    | undefined;
  let closed = false;
  let committing = false;
  let suppressDragClick = false;

  const current = (scope: Scope) => {
    const next = options.scope();
    return next?.state === scope.state && next.selection === scope.selection;
  };
  const point = (event: Press) => {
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
    if (previous && !closed) options.repaint(dropped !== undefined);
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
  const movable = (value: NonNullable<typeof painted>, position: number[]) =>
    value.move !== null &&
    // A press selects an object by its line, half of which lies outside of the frame.
    (value.capture.scope.hit?.(position[0], position[1]) ?? chartMoveHit(value.move, position));
  /** A handle on the left or the top moves that side. A chart only knows the other two. */
  const anchorOf = ({ painted: { capture }, handle }: NonNullable<typeof drag>) =>
    handle &&
    (capture.scope.own || (capture.scope.selector?.kind === 'drawing' && handleMoves(handle)))
      ? pictureResizeFixedAnchor(handle)
      : null;
  const handleMoves = ({ xSide, ySide }: Handle) => xSide < 0 || ySide < 0;
  function patch(next: number[], active: NonNullable<typeof drag>) {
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
    pending = undefined;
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
      (!movable(painted, position) ||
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
  function showCursor(event: PointerEvent) {
    if (event.buttons || event.target !== canvas || !painted || committing) return;
    const position = point(event);
    const handle = painted.handles ? chartResizeHit(painted.basis, position) : null;
    if ((!handle && !movable(painted, position)) || !samePaint(painted)) return;
    canvas.style.cursor = handle ? resizeCursor(painted.basis, handle) : 'move';
    event.stopImmediatePropagation();
  }
  /** Waits for the geometry of the object this press selected, then moves it from the start. */
  function startPending() {
    const waiting = pending;
    if (!waiting || !painted || drag || committing) return;
    pending = undefined;
    if (
      waiting.scale !== options.scale() ||
      !samePaint(painted) ||
      !movable(painted, waiting.point)
    )
      return;
    drag = {
      id: waiting.press.pointerId,
      painted,
      handle: null,
      point: waiting.point,
      startClient: [waiting.press.clientX, waiting.press.clientY],
      started: true,
      scale: waiting.scale,
    };
    suppressDragClick = true;
    if (waiting.released) return drop(waiting.last);
    if (!capturePointer(drag.id) || !drag) return;
    canvas.style.cursor = 'move';
    drag.patch = patch(waiting.last, drag) ?? undefined;
    options.repaint(true);
  }
  listen('pointermove', (event) => {
    if (!event.isTrusted || !event.isPrimary) return;
    if (pending?.press.pointerId === event.pointerId && !pending.released) {
      pending.last = point(event);
      event.stopImmediatePropagation();
      return;
    }
    if (!drag) return showCursor(event);
    if (drag.id !== event.pointerId) return;
    if (!currentDrag(drag)) return reset();
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.startClient[0], event.clientY - drag.startClient[1]) <= 4)
        return;
      drag.started = true;
      suppressDragClick = true;
      if (!capturePointer(event.pointerId) || !drag) return;
      canvas.style.cursor = 'move';
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    drag.patch = patch(point(event), drag) ?? undefined;
    options.repaint(true);
  });
  listen('pointerup', (event) => {
    if (!event.isTrusted || !event.isPrimary) return;
    if (pending?.press.pointerId === event.pointerId) {
      pending.last = point(event);
      pending.released = true;
      event.stopImmediatePropagation();
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.started) return reset();
    event.preventDefault();
    event.stopImmediatePropagation();
    drop(point(event));
  });
  function drop(position: number[]) {
    const active = drag;
    if (!active) return;
    const read = active.painted.capture.read;
    const change = read && currentDrag(active) ? patch(position, active) : null;
    if (read && change) dropped = { drag: active, patch: change };
    reset();
    if (!read || !change) return;
    committing = true;
    const task = Promise.resolve().then(() => {
      if (closed || !currentDrag(active)) throw Error('StaleObjectGeometryTarget');
      const { scope } = active.painted.capture;
      const anchor = anchorOf(active);
      if (!scope.own && !anchor && read.target)
        return editor.dispatchCommand(SET_OBJECT_GEOMETRY_COMMAND, {
          target: read.target,
          patch: change,
        });
      const own = scope.own ?? { ...scope.selector!, frame: read.observation.frame };
      return editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
        token: scope.state.token,
        edits: [active.handle ? resizeEdit(own, change, active.handle) : placeEdit(own, change)],
      });
    });
    options.track(
      task.finally(() => {
        committing = false;
        dropped = undefined;
        if (!closed) options.repaint(false);
      }),
      active.painted.capture.scope.selection,
    );
  }
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    listen(type, (event) => {
      if (type === 'pointercancel' && pending?.press.pointerId === event.pointerId)
        pending = undefined;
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
  const cancel = () => {
    pending = undefined;
    reset();
  };
  options.window.addEventListener('blur', cancel, { signal: events.signal });
  options.window.addEventListener(
    'keydown',
    (event) => {
      pending = undefined;
      if (event.key !== 'Escape' || !drag) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      reset();
    },
    { capture: true, signal: events.signal },
  );

  return {
    /** Whether the press takes hold of a handle of the selected object. */
    onHandle: (event: Press) =>
      painted?.handles === true && chartResizeHit(painted.basis, point(event)) !== null,
    /** Whether the press takes hold of the selected object, by a handle or by itself. */
    holds: (event: Press) =>
      painted !== undefined &&
      ((painted.handles && chartResizeHit(painted.basis, point(event)) !== null) ||
        Boolean(movable(painted, point(event)))),
    /** The pointer selected an object and moved on without letting go. */
    begin(press: Press, event: Press) {
      if (closed || drag || committing) return;
      pending = {
        press,
        point: point(press),
        last: point(event),
        scale: options.scale(),
        released: false,
      };
      if (painted) startPending();
    },
    /** The stored frame of the selected object and what an edit can change. Null until it is known. */
    geometry() {
      return capture?.read && current(capture.scope) ? capture.read.observation : null;
    },
    /** The press belongs to an object that goes through the text instead. */
    leave() {
      pending = undefined;
    },
    paint(rectangle: unknown, placement?: ObjectMovePlacement | null) {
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
        const waiting = {
          scope,
          read: scope.own
            ? { observation: scope.own, target: null }
            : (undefined as Read | undefined),
        };
        capture = waiting;
        const { selector } = scope;
        if (selector && !scope.own)
          void Promise.resolve()
            .then(async () => {
              if (closed || capture !== waiting || !current(scope)) return;
              const read = await editor.getObjectGeometry(selector, {
                token: scope.state.token,
              });
              if (closed || capture !== waiting || !current(scope)) return;
              if (
                read.state !== 'available' ||
                (!read.observation.editable.size && !read.observation.editable.position)
              ) {
                pending = undefined;
                return;
              }
              waiting.read = read;
              options.repaint(false);
            })
            .catch(() => {});
      }
      if (!capture.read) return null;
      const { frame, editable } = capture.read.observation;
      const chart = placement === undefined;
      const { own } = capture.scope;
      const size = !editable.size
        ? null
        : own
          ? turnedBasis(rectangle, own)
          : chart
            ? chartResizeBasis(rectangle, frame)
            : objectResizeBasis(rectangle, frame);
      const move = !editable.position
        ? null
        : chart
          ? chartMoveBasis(rectangle, frame)
          : objectMoveBasis(rectangle, own ? upright(rectangle, frame) : frame, placement);
      const basis = size ?? move;
      if (!basis) return null;
      const handles = size !== null;
      painted = { basis, capture, move, handles };
      if (pending) queueMicrotask(startPending);
      const shown = drag ?? dropped?.drag;
      return {
        basis: shown && !shown.handle && move ? move : basis,
        handles,
        anchor: shown ? anchorOf(shown) : null,
        patch: !shown || !currentDrag(shown) ? undefined : drag ? drag.patch : dropped?.patch,
      };
    },
    /** A new state. Selecting an object publishes one, so the waiting press outlives it. */
    invalidate() {
      capture = undefined;
      painted = undefined;
      dropped = undefined;
      reset();
    },
    close() {
      closed = true;
      cancel();
      events.abort();
    },
  };
}
