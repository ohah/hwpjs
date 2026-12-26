import type { ObjectEdit } from '@hwpjs/core';
// @ts-ignore Canonical Canvas projection.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';
import { groupMembers, type ObjectDetail } from '../../../web/preview/object-details.mjs';
import {
  editedPoints,
  nearestEdge,
  pagePoints,
  pointsOf,
  type PagePoint,
} from '../../../web/preview/object-points.mjs';
import type { CanvasObjectTarget } from './object-activation.ts';
import type { HeldObjects } from './object-arrangement.ts';
import { equalTarget, type CanvasSelectedObject } from './object-selection.ts';

type Box = Readonly<{ x: number; y: number; width: number; height: number }>;
type Mode = {
  kind: 'member' | 'points';
  target: CanvasObjectTarget;
  /** The chosen object of the group or the chosen point. */
  index: number;
};
type Drag = {
  id: number;
  index: number;
  from: PagePoint;
  by: PagePoint;
  client: PagePoint;
  /** A press on a line puts a point there. */
  points?: PagePoint[];
  /** The side or the corner of an object that goes along: before (-1), after (1) or neither (0). */
  grip?: PagePoint;
};
const SVG = 'http://www.w3.org/2000/svg';
const UNITS = 75;
/** An object of a group stays as large as this, in pixels. */
const LEAST = 4;
const GRIPS: readonly PagePoint[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];
const cursors = ['nwse', 'ns', 'nesw', 'ew'];
const around = (corners: readonly PagePoint[]): Box => {
  const [xs, ys] = [0, 1].map((axis) => corners.map((corner) => corner[axis]));
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};
/** Whether the sides of an object go straight across and down. */
const upright = (corners: readonly PagePoint[]) =>
  corners.every(([x, y], index) => {
    const next = corners[(index + 1) % corners.length];
    return Math.abs(next[0] - x) < 0.5 || Math.abs(next[1] - y) < 0.5;
  });
/** The box after a grip went a way. One that turned keeps its shape. */
function sized(box: Box, grip: PagePoint, by: PagePoint, keep: boolean): Box {
  const old = [box.width, box.height],
    from = [box.x, box.y];
  const next = old.map((side, axis) =>
    grip[axis] && side ? Math.max(LEAST, side + grip[axis] * by[axis]) : side,
  );
  if (keep) {
    const factor = Math.max(...next.map((side, axis) => (old[axis] ? side / old[axis] : 0)));
    old.forEach((side, axis) => (next[axis] = side * factor));
  }
  const [x, y] = from.map((at, axis) => (grip[axis] < 0 ? at + old[axis] - next[axis] : at));
  return { x, y, width: next[0], height: next[1] };
}
const arrows = new Map<string, PagePoint>([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
]);

/**
 * Works on a part of the selected object: on one object of a group, or on the points of a polygon
 * or a curve. The object itself stays selected, and Escape goes back to it.
 */
export function createObjectParts(options: {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  readonly container: HTMLElement;
  readonly window: Window;
  content(): unknown;
  scale(): number;
  writable(): boolean;
  focused(): boolean;
  held(): CanvasSelectedObject | null;
  /** The painted box of an object, in pixels of the document. */
  box(target: CanvasObjectTarget): Box | null;
  hold(selection?: CanvasSelectedObject): HeldObjects | null;
  /** Changes the selected object, which stays selected. */
  apply(edits: readonly ObjectEdit[], done: string): Promise<boolean>;
  /** Opens the window with the properties of the selected object. */
  properties(): void;
  placeCaret(place: { section: number; paragraph: number; unit: number }): void;
  status(message: string): void;
}) {
  const { canvas, viewport, container, status } = options;
  const doc = canvas.ownerDocument;
  const events = new AbortController();
  const layer = doc.createElement('div');
  layer.dataset.role = 'object-parts';
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:21;';
  // Made when something is shown for the first time.
  let svg: Element | null = null;
  const picture = () => {
    if (!svg) {
      const made = doc.createElementNS(SVG, 'svg') as SVGSVGElement;
      made.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
      layer.append(made);
      svg = made;
    }
    return svg;
  };
  let mode: Mode | null = null,
    drag: Drag | null = null,
    busy = false,
    closed = false;

  const point = (event: Pick<MouseEvent, 'clientX' | 'clientY'>): PagePoint => {
    const { x, y } = canvasDocumentPoint(
      event,
      canvas.getBoundingClientRect(),
      viewport.scrollTop,
      options.scale(),
      viewport.scrollLeft,
    );
    return [x, y];
  };
  const members = (target = mode?.target): ObjectDetail[] =>
    target?.kind === 'drawing' ? groupMembers(options.content(), target) : [];
  /** The corners of each object of the group, in pixels of the document. */
  function frames(target = mode?.target): PagePoint[][] {
    const box = target && options.box(target);
    if (!box) return [];
    return members(target).map(({ corners }) =>
      (corners ?? []).map(([x, y]): PagePoint => [box.x + x / UNITS, box.y + y / UNITS]),
    );
  }
  function points(target = mode?.target): PagePoint[] {
    const own = target && pointsOf(options.content(), target),
      box = target && options.box(target);
    return own && box ? pagePoints(own, box) : [];
  }
  /** The highest object of a group at a place. A line has no inside, so what is near counts too. */
  function memberAt(shapes: PagePoint[][], [x, y]: PagePoint): number {
    return shapes.findLastIndex((corners) => {
      const xs = corners.map((corner) => corner[0]),
        ys = corners.map((corner) => corner[1]);
      return (
        corners.length > 0 &&
        x >= Math.min(...xs) - 3 &&
        x <= Math.max(...xs) + 3 &&
        y >= Math.min(...ys) - 3 &&
        y <= Math.max(...ys) + 3
      );
    });
  }

  function paint() {
    if (!mode || closed) return void layer.remove();
    if (!layer.isConnected) container.append(layer);
    const origin = layer.getBoundingClientRect(),
      base = canvas.getBoundingClientRect(),
      scale = options.scale();
    const left = base.left - origin.left - viewport.scrollLeft,
      top = base.top - origin.top - viewport.scrollTop;
    const place = ([x, y]: PagePoint) => `${left + x * scale},${top + y * scale}`;
    const add = (name: string, values: Record<string, string | number>) => {
      const node = doc.createElementNS(SVG, name);
      for (const [key, value] of Object.entries(values)) node.setAttribute(key, String(value));
      return node;
    };
    /** A press and its release count as a click only on one and the same element. */
    const show = (...nodes: Element[]) => {
      const shown = picture(),
        now = [...shown.children];
      if (now.length !== nodes.length || now.some((own, at) => own.tagName !== nodes[at].tagName))
        return shown.replaceChildren(...nodes);
      now.forEach((own, at) => {
        for (const { name, value } of nodes[at].attributes) own.setAttribute(name, value);
      });
    };
    if (mode.kind === 'member') {
      const { index } = mode;
      const all = frames();
      const own = all[index] && going(all[index]);
      show(
        ...all.map((corners, at) => {
          return add('polygon', {
            points: (at === index ? own : corners).map(place).join(' '),
            fill: 'transparent',
            stroke: '#145b96',
            'stroke-width': at === index ? 2 : 1,
            'stroke-dasharray': at === index ? 'none' : '3 3',
            'data-index': at,
            style: `pointer-events:all;cursor:${at === index ? 'move' : 'pointer'};`,
          });
        }),
        ...grips(all[index]).map(([across, down]) => {
          const box = around(own);
          const [x, y] = place([
            box.x + (box.width * (across + 1)) / 2,
            box.y + (box.height * (down + 1)) / 2,
          ])
            .split(',')
            .map(Number);
          return add('rect', {
            x: x - 4,
            y: y - 4,
            width: 8,
            height: 8,
            fill: '#fff',
            stroke: '#145b96',
            'data-index': index,
            'data-grip': `${across},${down}`,
            style: `pointer-events:all;cursor:${cursors[across && down ? (across === down ? 0 : 2) : down ? 1 : 3]}-resize;`,
          });
        }),
      );
      return;
    }
    const all = moved();
    show(
      add('polyline', {
        points: all.map(place).join(' '),
        fill: 'none',
        stroke: '#145b96',
        'stroke-dasharray': '3 3',
        style: 'pointer-events:none;',
      }),
      add('polyline', {
        points: all.map(place).join(' '),
        fill: 'none',
        stroke: 'transparent',
        'stroke-width': 9,
        'data-edge': 1,
        style: 'pointer-events:stroke;cursor:copy;',
      }),
      ...all.map((at, index) => {
        const [x, y] = place(at).split(',').map(Number);
        return add('rect', {
          x: x - 4,
          y: y - 4,
          width: 8,
          height: 8,
          fill: index === mode!.index ? '#145b96' : '#fff',
          stroke: '#145b96',
          'data-index': index,
          style: 'pointer-events:all;cursor:move;',
        });
      }),
    );
  }
  /** The grips of an object: those of its corners when it turned, and none along a side without a length. */
  function grips(corners: readonly PagePoint[] | undefined): readonly PagePoint[] {
    if (!corners?.length) return [];
    const { width, height } = around(corners);
    if (!upright(corners)) return GRIPS.filter(([across, down]) => across && down);
    return GRIPS.filter(([across, down]) => (width || !across) && (height || !down));
  }
  /** The corners of the chosen object as the drag leaves them. */
  function going(corners: readonly PagePoint[]): PagePoint[] {
    const { grip, by } = drag ?? {};
    if (!by) return [...corners];
    if (!grip) return corners.map(([x, y]) => [x + by[0], y + by[1]]);
    const old = around(corners),
      now = sized(old, grip, by, !upright(corners));
    return corners.map(([x, y]) => [
      now.x + (old.width ? ((x - old.x) * now.width) / old.width : 0),
      now.y + (old.height ? ((y - old.y) * now.height) / old.height : 0),
    ]);
  }
  /** The points as they are, or as the drag leaves them. A closed line keeps its two ends together. */
  function moved(): PagePoint[] {
    const all = drag?.points ?? points();
    if (!drag) return all;
    const { index, by } = drag;
    const closing =
      pointsOf(options.content(), mode!.target)?.closed === true &&
      (index === 0 || index === all.length - 1);
    return all.map((at, own) =>
      own === index || (closing && (own === 0 || own === all.length - 1))
        ? [at[0] + by[0], at[1] + by[1]]
        : at,
    );
  }

  function leave(): boolean {
    if (!mode) return false;
    mode = null;
    drag = null;
    paint();
    return true;
  }
  function enter(target: CanvasObjectTarget, index: number): boolean {
    if (index < 0 || index >= members(target).length) return false;
    mode = { kind: 'member', target, index };
    drag = null;
    paint();
    return true;
  }
  async function change(edits: readonly ObjectEdit[], done: string) {
    const kept = mode;
    if (busy || !options.held() || !kept || !edits.length) return paint();
    busy = true;
    try {
      await options.apply(edits, done);
    } finally {
      busy = false;
      const target = options.held()?.target;
      if (mode === kept) {
        if (target) {
          kept.target = target;
          kept.index = Math.min(
            kept.index,
            (kept.kind === 'member' ? members() : points()).length - 1,
          );
        } else mode = null;
      }
      paint();
    }
  }
  const locked = () => {
    if (options.writable()) return false;
    status('읽기 전용 문서입니다.');
    return true;
  };
  /** Moves the chosen object of the group, or its grip. */
  function shift(by: PagePoint, grip?: PagePoint) {
    const own = members()[mode!.index],
      corners = frames()[mode!.index];
    if (!own || !corners || locked()) return paint();
    const old = around(corners),
      now = grip && sized(old, grip, by, !upright(corners));
    const [x, y] = now ? [now.x - old.x, now.y - old.y] : by;
    const side = (key: 'width' | 'height') =>
      now && now[key] !== old[key] ? { [key]: Math.round(now[key] * UNITS) } : {};
    void change(
      [
        {
          action: 'rewrite',
          change: 'shift',
          section: mode!.target.section,
          node: own.group!,
          inside: own.nodes[0],
          // A hair to the left is no negative zero.
          x: Math.round(x * UNITS) + 0,
          y: Math.round(y * UNITS) + 0,
          ...side('width'),
          ...side('height'),
        },
      ],
      grip ? '묶음 안 개체의 크기를 바꿨습니다.' : '묶음 안의 개체를 옮겼습니다.',
    );
  }
  function removeMember() {
    const all = members(),
      own = all[mode!.index];
    if (!own || locked()) return;
    if (all.length < 2)
      return status('묶음에 하나 남은 개체입니다. Esc를 누른 뒤 묶음을 지우세요.');
    void change(
      [
        {
          action: 'rewrite',
          change: 'part-remove',
          section: mode!.target.section,
          node: own.group!,
          inside: own.nodes[0],
        },
      ],
      '묶음 안의 개체를 지웠습니다.',
    );
  }
  function setPoints(next: PagePoint[], done: string, modes?: readonly number[]) {
    const { target } = mode!;
    const own = pointsOf(options.content(), target),
      box = options.box(target);
    if (!own || !box || locked()) return paint();
    const edit = editedPoints(own, box, next, modes);
    if (!edit) {
      status('점은 두 개보다 많아야 하고, 한 줄로 늘어설 수 없습니다.');
      return paint();
    }
    void change([edit], done);
  }
  function removePoint(index: number) {
    const all = points(),
      own = pointsOf(options.content(), mode!.target);
    if (!own) return;
    const least = own.closed ? 4 : 3;
    if (all.length <= least) return status('더 지울 수 있는 점이 없습니다.');
    const next = all.filter((_, at) => at !== index),
      modes = own.modes.filter((_, at) => at !== index);
    // The line stays closed when its first or last point goes.
    if (own.closed && index === 0) next[next.length - 1] = next[0];
    if (own.closed && index === all.length - 1) next[0] = next.at(-1)!;
    setPoints(next, '점을 지웠습니다.', modes);
  }

  const listen = <Name extends keyof WindowEventMap>(
    type: Name,
    handler: (event: WindowEventMap[Name]) => void,
  ) => options.window.addEventListener(type, handler, { capture: true, signal: events.signal });
  const take = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const own = (event: Event) => svg?.contains(event.target as Node) === true;
  const dataOf = (event: Event, name: 'index' | 'edge') => {
    const value = (event.target as SVGElement).dataset?.[name];
    return value === undefined ? null : Number(value);
  };
  listen('pointerdown', (event) => {
    if (!mode || busy) return;
    if (!own(event)) return void (event.target === canvas && leave());
    take(event);
    if (event.button !== 0 || drag) return;
    const from = point(event);
    let index = dataOf(event, 'index');
    let added: PagePoint[] | undefined, grip: PagePoint | undefined;
    if (mode.kind === 'member') {
      const held = (event.target as SVGElement).dataset?.grip?.split(',').map(Number);
      if (held) grip = [held[0], held[1]];
      // A lower object can be larger than the one on it.
      if (index === null) return;
    } else {
      if (index !== null && (event.ctrlKey || event.metaKey)) return removePoint(index);
      if (index === null) {
        added = points();
        index = nearestEdge(added, from) + 1;
        added.splice(index, 0, from);
      }
    }
    mode.index = index;
    drag = {
      id: event.pointerId,
      index,
      from,
      by: [0, 0],
      client: [event.clientX, event.clientY],
      ...(added && { points: added }),
      ...(grip && { grip }),
    };
    paint();
  });
  listen('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    take(event);
    const near = Math.hypot(event.clientX - drag.client[0], event.clientY - drag.client[1]) <= 3;
    if (near && !drag.by[0] && !drag.by[1]) return;
    const at = point(event);
    drag.by = [at[0] - drag.from[0], at[1] - drag.from[1]];
    paint();
  });
  listen('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId || !mode) return;
    take(event);
    const next = mode.kind === 'points' ? moved() : null;
    const { by, points: added, index, grip } = drag;
    drag = null;
    if (!added && !by[0] && !by[1]) return paint();
    if (!next) return shift(by, grip);
    const modes = pointsOf(options.content(), mode.target)?.modes;
    setPoints(
      next,
      added ? '점을 넣었습니다.' : '점을 옮겼습니다.',
      added && modes ? modes.toSpliced(index, 0, modes[index - 1]) : undefined,
    );
  });
  listen('pointercancel', () => {
    drag = null;
    paint();
  });
  listen('click', (event) => {
    if (mode && own(event)) take(event);
  });
  listen('dblclick', (event) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    if (mode && own(event)) {
      take(event);
      if (mode.kind === 'member') options.properties();
      return;
    }
    if (event.target !== canvas || mode || !options.focused()) return;
    const target = options.held()?.target;
    if (target && open(target, point(event))) take(event);
  });
  listen('keydown', (event) => {
    if (!mode || event.isComposing || !options.focused()) return;
    if (event.key === 'Escape') {
      take(event);
      if (drag) {
        drag = null;
        paint();
      } else leave();
      return;
    }
    if (event.altKey) return;
    const count = mode.kind === 'member' ? members().length : points().length;
    if (event.key === 'Tab' && count) {
      take(event);
      mode.index = (mode.index + (event.shiftKey ? count - 1 : 1)) % count;
      paint();
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      take(event);
      if (busy || event.repeat) return;
      if (mode.kind === 'points') removePoint(mode.index);
      else removeMember();
      return;
    }
    const step = arrows.get(event.key);
    if (!step || (event.shiftKey && mode.kind === 'points')) return;
    take(event);
    if (busy) return;
    const length = event.ctrlKey || event.metaKey ? 10 : 1;
    const by: PagePoint = [step[0] * length, step[1] * length];
    // With Shift the right or the lower side goes along, as it does for a whole object.
    if (mode.kind === 'member')
      return shift(by, event.shiftKey ? [Math.abs(step[0]), Math.abs(step[1])] : undefined);
    drag = { id: -1, index: mode.index, from: [0, 0], by, client: [0, 0] };
    const next = moved();
    drag = null;
    setPoints(next, '점을 옮겼습니다.');
  });
  viewport.addEventListener('scroll', paint, { signal: events.signal, passive: true });

  /** Goes into a group: to the text of a text box, or to the object that was pressed. */
  function open(target: CanvasObjectTarget, at: PagePoint): boolean {
    const index = memberAt(frames(target), at);
    if (index < 0) return false;
    const member = members(target)[index];
    if (member.text) {
      const { paragraphs = [] } = options.content() as {
        paragraphs?: {
          section: number;
          paragraph: number;
          text: string;
          drawingText?: { drawingNode?: number };
        }[];
      };
      const row = paragraphs.findLast(
        ({ section, drawingText }) =>
          section === target.section && member.nodes.includes(drawingText?.drawingNode ?? -1),
      );
      if (row) {
        options.placeCaret({
          section: row.section,
          paragraph: row.paragraph,
          unit: row.text.length,
        });
        return true;
      }
    }
    status(
      '묶음 안의 개체를 골랐습니다. 끌어서 옮기고, 조절점으로 크기를 바꾸고, Delete로 지웁니다. 두 번 누르면 속성을 엽니다.',
    );
    return enter(target, index);
  }
  return {
    paint,
    leave,
    /** Goes into a group that is pressed twice. */
    openGroup: (target: CanvasObjectTarget, at: PagePoint): boolean =>
      !closed && !mode && members(target).length > 0 && open(target, at),
    canEditPoints(): boolean {
      const target = options.held()?.target;
      return !!target && options.writable() && pointsOf(options.content(), target) !== null;
    },
    editPoints(): boolean {
      const target = options.held()?.target;
      if (!target || !this.canEditPoints()) return false;
      mode = { kind: 'points', target, index: 0 };
      status('점을 끌어서 옮기세요. 선을 누르면 점이 생기고, Ctrl을 누른 채 점을 누르면 지웁니다.');
      paint();
      return true;
    },
    /** Leaves when another object is selected or the document has changed. */
    observe() {
      if (!mode || busy) return;
      const target = options.held()?.target ?? null;
      if (!equalTarget(target, mode.target)) leave();
    },
    /** The same objects for a dialog, with the one of the group that is chosen. */
    hold(selection?: CanvasSelectedObject): HeldObjects | null {
      const held = options.hold(selection);
      if (!held || mode?.kind !== 'member' || held.targets.length !== 1) return held;
      const { index } = mode,
        part = members()[index]?.nodes[0];
      if (part === undefined) return held;
      const back = (ok: boolean) => {
        const target = options.held()?.target;
        if (ok && target) enter(target, index);
        return ok;
      };
      return {
        targets: held.targets,
        part,
        again: async () => back(await held.again()),
        edit: async (edits, done) => back(await held.edit(edits, done)),
      };
    },
    close() {
      closed = true;
      events.abort();
      layer.remove();
    },
  };
}
