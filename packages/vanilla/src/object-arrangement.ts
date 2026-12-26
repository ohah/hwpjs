import {
  EDIT_OBJECTS_COMMAND,
  type CommandResult,
  type HeadlessEditor,
  type ObjectEdit,
  type ObjectGeometrySelector,
  type ObjectOrderPlace,
} from '@hwpjs/core';
// @ts-ignore Canonical Canvas projection.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';
// @ts-ignore Pure rules shared with their tests.
import * as rules from '../../../web/preview/object-arrangement.mjs';
// @ts-ignore Pure unit rules shared with the plain preview.
import { sourceTextChange } from '../../../web/preview/text-offsets.mjs';
import { placeEdit, resizeEdit, rewrittenFrame } from '../../../web/preview/object-frame.mjs';
import { objectLocked } from '../../../web/preview/object-details.mjs';
import type { CanvasObjectTarget } from './object-activation.ts';
import type { ObjectShift } from './object-clipboard.ts';
import {
  equalTarget,
  followObject,
  inlineObjectPlace,
  objectPlace,
  type CanvasSelectedObject,
} from './object-selection.ts';

type Box = Readonly<{ x: number; y: number; width: number; height: number }>;
type Point = Readonly<{ x: number; y: number }>;
type Place = Readonly<{ section: number; paragraph: number; unit: number }>;
type Press = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;
export type ObjectChange =
  | 'turn-by'
  | 'turn-to'
  | 'flip-horizontal'
  | 'flip-vertical'
  | 'group'
  | 'ungroup'
  /** Shows the points of a polygon or a curve. */
  | 'edit-points';
/** Selected objects that a dialog shows and changes. */
export interface HeldObjects {
  readonly targets: readonly CanvasObjectTarget[];
  /** The chosen object of the group that is the only target. */
  readonly part?: number;
  /** Selects them again. False when the document has changed meanwhile. */
  again(): Promise<boolean>;
  /** Selects them again and changes them. Undo takes the edits together. */
  edit(edits: readonly ObjectEdit[], done: string): Promise<boolean>;
}
/** Lines objects up, or gives all of them a side of the one that was selected first. */
export type ObjectAlignment =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom'
  | 'same-width'
  | 'same-height'
  | 'same-size';
type Size = Readonly<{ width: number; height: number }>;
/** Steps of one pixel, and of ten with Ctrl or Command. */
const STEP = 1,
  LONG_STEP = 10;
/** Presses that follow each other this soon are one step for undo. */
const PAUSE = 1000;
const arrows = new Map<string, readonly [number, number]>([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
]);
const refusals: Readonly<Record<string, string>> = {
  UnsupportedTurnObject: '이 개체는 돌리거나 뒤집을 수 없습니다.',
  UnsupportedGroupCaption: '캡션이 있는 개체는 묶거나 풀 수 없습니다.',
  UnsupportedGroupObject: '차트와 수식, 필드가 달린 개체는 묶을 수 없습니다.',
  UnsupportedInlineGroup: '글자처럼 취급하는 개체는 묶거나 풀 수 없습니다.',
  UnsupportedObjectTransform: '이 모양으로 바뀐 개체는 다시 돌리거나 풀 수 없습니다.',
  ObjectOrderReadOnly: '보호된 개체이거나 읽기 전용 문서입니다.',
};
const nodeOf = (target: CanvasObjectTarget): number =>
  target.kind === 'picture'
    ? target.pictureNode
    : target.kind === 'drawing'
      ? target.drawingNode
      : target.kind === 'chart'
        ? target.wrapper
        : target.kind === 'hwp5-chart'
          ? target.controlNode
          : target.equationNode;

/**
 * Moves, orders, lines up and removes the selected floating object, together with others that were
 * added to it. Every change is one step for undo and keeps the objects selected.
 */
export function createObjectArrangement(options: {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  readonly container: HTMLElement;
  readonly window: Window;
  readonly editor: Pick<HeadlessEditor, 'getEditorState' | 'dispatchCommand'>;
  scale(): number;
  writable(): boolean;
  /** The selected object. */
  held(): CanvasSelectedObject | null;
  /** The Canvas has the focus, so that keys and presses on it are meant for its objects. */
  focused(): boolean;
  hit(x: number, y: number): CanvasObjectTarget | null;
  /** Whether the press takes hold of a handle of the selected object. */
  onHandle(event: PointerEvent): boolean;
  box(target: CanvasObjectTarget): Box | null;
  /** What the offsets of a floating object are measured from. Null for one in a line of text. */
  placement(target: CanvasObjectTarget): object | null;
  selector(target: CanvasObjectTarget): ObjectGeometrySelector | null;
  /** The stored size of the selected object, once it is known. */
  geometry(): {
    frame: { width: number; height: number };
    editable: { size: boolean; position: boolean };
  } | null;
  track(task: Promise<CommandResult>): Promise<CommandResult>;
  resume(selection: CanvasSelectedObject): Promise<boolean>;
  /** Selects an object that was not there before. */
  adopt(target: CanvasObjectTarget): Promise<boolean>;
  placeCaret(place: { section: number; paragraph: number; unit: number }): void;
  changed(): void;
  status(message: string): void;
}) {
  const { canvas, viewport, editor, status } = options;
  const events = new AbortController();
  /** Objects beside the selected one. */
  let others: CanvasObjectTarget[] = [],
    source: unknown;
  let busy = false,
    closed = false;
  let waiting: { dx: number; dy: number; resize: boolean; fresh: boolean } | null = null;
  let lastPress = 0,
    lastRun: { revision: number | undefined } | null = null;
  let drag: { id: number; from: Point; by: Point; client: readonly [number, number] } | null = null;
  let suppressClick = false;

  const layer = canvas.ownerDocument.createElement('div');
  layer.dataset.role = 'object-set';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:19;';
  const members = () => {
    const held = options.held();
    return held ? [held.target, ...others] : [];
  };
  const point = (event: Press): Point =>
    canvasDocumentPoint(
      event,
      canvas.getBoundingClientRect(),
      viewport.scrollTop,
      options.scale(),
      viewport.scrollLeft,
    );
  function paint() {
    const boxes = (drag ? members() : others)
      .map((target) => options.box(target))
      .filter((box): box is Box => box !== null);
    if (!boxes.length) {
      layer.remove();
      return;
    }
    if (!layer.isConnected) options.container.append(layer);
    const origin = layer.getBoundingClientRect(),
      base = canvas.getBoundingClientRect(),
      scale = options.scale();
    const left = base.left - origin.left - viewport.scrollLeft,
      top = base.top - origin.top - viewport.scrollTop;
    layer.replaceChildren(
      ...boxes.map((box) => {
        const mark = canvas.ownerDocument.createElement('div');
        mark.style.cssText = 'position:absolute;box-sizing:border-box;border:1.5px dashed #145b96;';
        mark.style.left = `${left + (box.x + (drag?.by.x ?? 0)) * scale}px`;
        mark.style.top = `${top + (box.y + (drag?.by.y ?? 0)) * scale}px`;
        mark.style.width = `${box.width * scale}px`;
        mark.style.height = `${box.height * scale}px`;
        return mark;
      }),
    );
  }
  function setOthers(next: CanvasObjectTarget[]) {
    if (!next.length && !others.length) return;
    others = next;
    source = editor.getEditorState().content;
    paint();
    options.changed();
  }
  const floating = (target: CanvasObjectTarget) =>
    inlineObjectPlace(editor.getEditorState().content, target) === null;
  const ownFrame = (target: CanvasObjectTarget) =>
    rewrittenFrame(editor.getEditorState().content, target);

  /** Runs edits of the selected objects and keeps them selected. False when they were refused. */
  async function edit(edits: ObjectEdit[], joined = false): Promise<boolean> {
    const selection = options.held(),
      before = editor.getEditorState();
    if (!selection || !edits.length) return false;
    const kept = others;
    const result = await options.track(
      Promise.resolve().then(() =>
        editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
          token: before.token,
          edits,
          ...(joined && { undoWithPrevious: true as const }),
        }),
      ),
    );
    if (closed) return false;
    if (!result.status.startsWith('committed')) {
      // The document stays, but there can be a new observation of it.
      if (editor.getEditorState() !== before) await options.resume(selection);
      if (result.status === 'known-no-op') return true;
      status(
        refusals[String(result.error)] ??
          `개체를 바꾸지 못했습니다. (${result.error ?? result.status})`,
      );
      return false;
    }
    const after = editor.getEditorState();
    // These objects are no longer there.
    if (
      edits.some(
        (edit) =>
          edit.action === 'remove' ||
          (edit.action === 'rewrite' && (edit.change === 'group' || edit.change === 'ungroup')),
      )
    )
      return true;
    const followed = kept.map((target) => followObject(before.content, after.content, target));
    const resumed = await options.resume(selection);
    if (closed) return false;
    setOthers(
      resumed && followed.every((target) => target !== null)
        ? (followed as CanvasObjectTarget[])
        : [],
    );
    return resumed;
  }
  /** One change at a time. Keys that come in meanwhile wait. */
  async function run(change: () => Promise<void>) {
    if (busy || closed) return;
    busy = true;
    try {
      await change();
    } catch (error) {
      waiting = null;
      if (!closed)
        status(`개체를 바꾸지 못했습니다. (${error instanceof Error ? error.message : error})`);
    } finally {
      busy = false;
      if (!closed) {
        observe();
        paint();
        options.changed();
      }
    }
  }
  /** Tells that a protected object stays as it is. */
  function guarded(targets = members()): boolean {
    const { content } = editor.getEditorState();
    if (!targets.some((target) => objectLocked(content, target))) return false;
    status('보호된 개체입니다. 개체 속성에서 개체 보호를 해제하세요.');
    return true;
  }
  function moves(steps: readonly Readonly<{ dx: number; dy: number }>[]): ObjectEdit[] {
    return guarded()
      ? []
      : members().flatMap((target, index): ObjectEdit[] => {
          const patch = rules.objectOffsetPatch(
            options.placement(target),
            steps[index].dx,
            steps[index].dy,
          );
          if (!patch) return [];
          const own = ownFrame(target);
          if (own) return [placeEdit(own, patch)];
          const selector = options.selector(target);
          return selector ? [{ action: 'geometry' as const, selector, patch }] : [];
        });
  }
  const moveBy = (dx: number, dy: number) => moves(members().map(() => ({ dx, dy })));

  function resizeBy(dx: number, dy: number): ObjectEdit[] {
    const target = options.held()?.target;
    if (!target || objectLocked(editor.getEditorState().content, target)) return [];
    const grown = (size: number, distance: number) =>
      Math.max(75, Math.round(size + distance * 75));
    const own = ownFrame(target);
    if (own) {
      const { width, height } = own.frame;
      return own.editable.size
        ? [resizeEdit(own, { width: grown(width, dx), height: grown(height, dy) })]
        : [];
    }
    if (target.kind === 'picture') {
      const content = editor.getEditorState().content as { pictures?: any[] } | undefined;
      const row = content?.pictures?.find(
        (item) => item.section === target.section && item.pictureNode === target.pictureNode,
      );
      const { width, height } = row?.resizeGeometry ?? row?.geometry ?? {};
      if (!width || !height || row.sizeProtected === true) return [];
      return [
        {
          action: 'picture-size',
          section: target.section,
          // HWP keeps the size in a record of its own.
          node: row.resizeRecordNode ?? target.pictureNode,
          width: grown(width, dx),
          height: grown(height, dy),
        },
      ];
    }
    const selector = options.selector(target),
      stored = options.geometry();
    if (!selector || !stored?.editable.size) return [];
    const { width, height } = stored.frame;
    const patch = {
      ...(dx && width && { width: grown(width, dx) }),
      ...(dy && height && { height: grown(height, dy) }),
    };
    return Object.keys(patch).length ? [{ action: 'geometry', selector, patch }] : [];
  }
  const sizeOf = (target: CanvasObjectTarget) =>
    rules.objectSize(editor.getEditorState().content, target) as Size | null;
  /** Gives each object its new size. A side that a line does not have stays away. */
  function sizeEdits(
    targets: readonly CanvasObjectTarget[],
    next: (size: Size) => Partial<Size>,
  ): ObjectEdit[] {
    const content = editor.getEditorState().content as { pictures?: any[] } | undefined;
    return targets.flatMap((target): ObjectEdit[] => {
      const old = sizeOf(target);
      if (!old) return [];
      const asked = { ...old, ...next(old) };
      const side = (name: 'width' | 'height') =>
        old[name] ? Math.max(75, Math.round(asked[name])) : 0;
      const size = { width: side('width'), height: side('height') };
      if (size.width === old.width && size.height === old.height) return [];
      if (target.kind === 'picture') {
        const row = content?.pictures?.find(
          (item) => item.section === target.section && item.pictureNode === target.pictureNode,
        );
        const node = row?.resizeRecordNode ?? target.pictureNode;
        return row?.sizeProtected === true
          ? []
          : [{ action: 'picture-size', section: target.section, node, ...size }];
      }
      const selector = options.selector(target);
      const patch = {
        ...(size.width !== old.width && { width: size.width }),
        ...(size.height !== old.height && { height: size.height }),
      };
      return selector ? [{ action: 'geometry', selector, patch }] : [];
    });
  }
  /** The stored size arrives a little after the selection. */
  async function sizeKnown() {
    const kind = options.held()?.target.kind;
    for (let round = 0; kind !== 'picture' && !options.geometry() && round < 60; round++) {
      await new Promise((resolve) => setTimeout(resolve, 16));
      if (closed || !options.held()) return;
    }
  }
  const flush = () =>
    run(async () => {
      while (waiting && !closed) {
        const { dx, dy, resize, fresh } = waiting;
        waiting = null;
        if (resize && !others.length) await sizeKnown();
        const edits = !resize
          ? moveBy(dx, dy)
          : others.length
            ? sizeEdits(members(), ({ width, height }) => ({
                width: width + dx * 75,
                height: height + dy * 75,
              }))
            : resizeBy(dx, dy);
        if (!edits.length) {
          if (resize) status('크기를 바꿀 수 없는 개체입니다.');
          continue;
        }
        const joined =
          !fresh &&
          lastRun !== null &&
          lastRun.revision === editor.getEditorState().nativeHistoryRevision;
        if (!(await edit(edits, joined))) {
          waiting = null;
          return;
        }
        lastRun = { revision: editor.getEditorState().nativeHistoryRevision };
      }
    });

  /** Selects the floating object before or after one, in reading order, and shows it. */
  async function goPast(from: CanvasObjectTarget, way: 1 | -1) {
    const known = rules
      .floatingObjects(editor.getEditorState().content, from.section)
      .map(({ target }: { target: CanvasObjectTarget }) => target);
    if (!known.some((target: CanvasObjectTarget) => equalTarget(target, from))) known.push(from);
    const placed = known
      .map((target: CanvasObjectTarget) => ({ target, box: options.box(target) }))
      .filter(({ box }: { box: Box | null }) => box !== null)
      .sort((a: { box: Box }, b: { box: Box }) => a.box.y - b.box.y || a.box.x - b.box.x);
    const at = placed.findIndex((item: { target: CanvasObjectTarget }) =>
      equalTarget(item.target, from),
    );
    const next = placed[(at + way + placed.length) % placed.length];
    if (at < 0 || placed.length < 2) return status('다른 떠 있는 개체가 없습니다.');
    setOthers([]);
    if (!(await options.adopt(next.target))) return;
    const scale = options.scale(),
      top = next.box.y * scale,
      bottom = top + next.box.height * scale;
    if (top < viewport.scrollTop || bottom > viewport.scrollTop + viewport.clientHeight)
      viewport.scrollTop = Math.max(0, top - viewport.clientHeight / 4);
  }

  const listen = (type: string, handler: (event: any) => void) =>
    options.window.addEventListener(type, handler, { capture: true, signal: events.signal });
  const onCanvas = (event: Event) => (event.composedPath?.()[0] ?? event.target) === canvas;
  const take = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  listen('keydown', (event: KeyboardEvent) => {
    if (!event.isTrusted || !onCanvas(event) || event.isComposing || event.altKey) return;
    if (drag && event.key === 'Escape') {
      take(event);
      endDrag();
      return;
    }
    if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey) {
      const selection = options.focused() ? options.held() : null;
      if (!selection) return;
      // The next object in reading order. Escape goes back to the text.
      take(event);
      if (!busy && !event.repeat) void goPast(selection.target, event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (others.length) {
        take(event);
        if (!event.repeat) remove();
      } else if (options.focused() && options.held() && guarded()) take(event);
      return;
    }
    const step = arrows.get(event.key);
    if (!step) return;
    const length = event.ctrlKey || event.metaKey ? LONG_STEP : STEP;
    const now = Date.now();
    if (!busy) {
      const selection = options.focused() && options.writable() ? options.held() : null;
      if (!selection || !members().every((target) => options.placement(target))) return;
      // A protected object leaves the keys to the text.
      if (!others.length && options.geometry()?.editable.position === false) return;
    }
    take(event);
    const fresh = now - lastPress > PAUSE || waiting?.fresh === true;
    lastPress = now;
    waiting =
      waiting && waiting.resize === event.shiftKey
        ? { ...waiting, dx: waiting.dx + step[0] * length, dy: waiting.dy + step[1] * length }
        : { dx: step[0] * length, dy: step[1] * length, resize: event.shiftKey, fresh };
    void flush();
  });

  const inside = (box: Box | null, { x, y }: Point) =>
    box !== null && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
  function endDrag() {
    const id = drag?.id;
    drag = null;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.style.cursor = '';
    paint();
  }
  listen('pointerdown', (event: PointerEvent) => {
    suppressClick = false;
    if (!event.isTrusted || !event.isPrimary || !onCanvas(event) || busy) return;
    const selection = options.focused() ? options.held() : null;
    if (!selection) return setOthers([]);
    const at = point(event);
    const target = options.hit(at.x, at.y);
    const known = members();
    const index = target ? known.findIndex((own) => equalTarget(own, target)) : -1;
    // The menu of one of several objects is for all of them.
    if (event.button === 2 && others.length && index >= 0) return take(event);
    if (event.button !== 0) return;
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      if (!target) return;
      take(event);
      suppressClick = true;
      if (index === 0) return;
      if (index > 0) return setOthers(others.filter((own) => !equalTarget(own, target)));
      if (!floating(target) || !floating(selection.target))
        return status('떠 있는 개체만 여러 개 고를 수 있습니다.');
      if (target.section !== selection.target.section)
        return status('같은 구역의 개체만 함께 고를 수 있습니다.');
      setOthers([...others, target]);
      status(`개체 ${others.length + 1}개를 골랐습니다.`);
      return;
    }
    // Its handles size the selected object, and the others follow.
    if (!others.length || options.onHandle(event)) return;
    if ((index < 0 && !known.some((own) => inside(options.box(own), at))) || !options.writable())
      return setOthers([]);
    take(event);
    suppressClick = true;
    drag = {
      id: event.pointerId,
      from: at,
      by: { x: 0, y: 0 },
      client: [event.clientX, event.clientY],
    };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      endDrag();
    }
  });
  listen('pointermove', (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    take(event);
    const near = Math.hypot(event.clientX - drag.client[0], event.clientY - drag.client[1]) <= 4;
    if (near && !drag.by.x && !drag.by.y) return;
    const at = point(event);
    drag.by = { x: at.x - drag.from.x, y: at.y - drag.from.y };
    canvas.style.cursor = 'move';
    paint();
  });
  listen('pointerup', (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    take(event);
    const { by } = drag;
    endDrag();
    if (by.x || by.y) void run(async () => void (await edit(moveBy(by.x, by.y))));
  });
  listen('pointercancel', (event: PointerEvent) => {
    if (drag?.id === event.pointerId) endDrag();
  });
  for (const type of ['click', 'dblclick'])
    listen(type, (event: MouseEvent) => {
      if (suppressClick && event.isTrusted && onCanvas(event)) take(event);
    });
  viewport.addEventListener('scroll', paint, { signal: events.signal, passive: true });

  /** The others go when the selected object or the document has changed. */
  function observe() {
    if (busy || !others.length) return;
    if (editor.getEditorState().content !== source || !options.held()) setOthers([]);
  }
  const marksOf = () =>
    members().map((target) => objectPlace(editor.getEditorState().content, target));
  const canRemove = () =>
    others.length > 0 && !busy && options.writable() && marksOf().every((mark) => mark);
  function remove(): boolean {
    const state = editor.getEditorState();
    const marks = marksOf();
    if (!canRemove()) return false;
    if (guarded()) return true;
    const rows = (state.content as { paragraphs?: any[] }).paragraphs ?? [];
    const places = (marks as NonNullable<(typeof marks)[number]>[]).sort(
      (a, b) => b.paragraph - a.paragraph || b.unit - a.unit,
    );
    const edits = places.map(({ section, paragraph, unit }) => {
      const row = rows.find((item) => item.section === section && item.paragraph === paragraph);
      const { startUnit, endUnit } = sourceTextChange(
        { startUnit: unit, endUnit: unit + 1 },
        row?.sourceOffsets,
      );
      return { action: 'remove' as const, section, paragraph, startUnit, endUnit };
    });
    void run(async () => {
      if (!(await edit(edits))) return;
      setOthers([]);
      options.placeCaret(places.at(-1)!);
      status(`개체 ${places.length}개를 지웠습니다. 실행 취소로 되돌릴 수 있습니다.`);
    });
    return true;
  }
  return {
    /**
     * The selected object gets another size from its handles. The others grow or shrink by the same
     * share in that step of undo. `keep` selects them again beside it.
     */
    follow(
      selection: CanvasSelectedObject,
      task: Promise<CommandResult>,
    ): { result: Promise<CommandResult>; keep(): void } {
      let kept = others;
      const before = editor.getEditorState().content,
        old = sizeOf(selection.target);
      if (!kept.length || !old || busy)
        return { result: task, keep: () => kept.length && setOthers([]) };
      busy = true;
      const result = (async () => {
        try {
          const first = await task;
          const after = editor.getEditorState();
          const target = followObject(before, after.content, selection.target);
          const size = target && sizeOf(target);
          const next = kept.map((one) => followObject(before, after.content, one));
          const found = next.filter((one) => one !== null);
          if (!size || first.status !== 'committed-with-snapshot' || found.length < next.length)
            return first;
          kept = found;
          const share = (name: 'width' | 'height') => (old[name] ? size[name] / old[name] : 1);
          const edits = sizeEdits(found, ({ width, height }) => ({
            width: width * share('width'),
            height: height * share('height'),
          }));
          if (!edits.length) return first;
          const sized = await editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
            token: after.token,
            edits,
            undoWithPrevious: true,
          });
          const last = editor.getEditorState().content;
          kept = found
            .map((one) => followObject(after.content, last, one))
            .filter((one) => one !== null);
          if (!sized.status.startsWith('committed'))
            status('함께 고른 개체의 크기는 바꾸지 못했습니다.');
          return first;
        } finally {
          busy = false;
        }
      })();
      return { result, keep: () => !closed && options.held() && setOthers(kept) };
    },
    count: () => (options.held() ? others.length + 1 : 0),
    paint,
    observe,
    canRemove,
    remove,
    /** Changes the selected objects, which stay selected. */
    async apply(edits: readonly ObjectEdit[], done: string): Promise<boolean> {
      let changed = false;
      if (options.writable())
        await run(async () => {
          changed = await edit([...edits]);
          if (changed) status(done);
        });
      return changed;
    },
    /** The same objects for a dialog, which takes the selection away while it is open. */
    hold(selection: CanvasSelectedObject | null = options.held()): HeldObjects | null {
      if (!selection) return null;
      const kept = others,
        { content } = editor.getEditorState();
      const again = async () => {
        if (closed || editor.getEditorState().content !== content) return false;
        if (!(await options.resume(selection))) return false;
        if (kept.length) setOthers(kept);
        return true;
      };
      return {
        targets: [selection.target, ...kept],
        again,
        async edit(edits, done) {
          if (!(await again()) || !options.writable()) return false;
          let changed = false;
          await run(async () => {
            changed = await edit([...edits]);
            if (changed) status(done);
          });
          return changed;
        },
      };
    },
    /** The selected objects for the clipboard, from the lowest to the highest. */
    copies(): { place: Place; shift: ObjectShift }[] | null {
      const { content } = editor.getEditorState(),
        chosen = members();
      const all = rules.floatingObjects(content, chosen[0]?.section) as { node: number }[];
      const height = (target: CanvasObjectTarget) =>
        all.findIndex(({ node }) => node === nodeOf(target));
      const own = chosen
        .toSorted((a, b) => height(a) - height(b))
        .map((target) => ({
          place: objectPlace(content, target),
          box: options.box(target),
          placement: options.placement(target),
        }));
      if (!own.length || own.some(({ place }) => !place)) return null;
      const shifts = rules.sharedAnchorShifts(own) as ObjectShift[];
      return own.map(({ place }, index) => ({ place: place!, shift: shifts[index] }));
    },
    /** Moves objects that have just been pasted. Undo takes this and the paste together. */
    async shift(places: readonly Place[], shifts: readonly ObjectShift[]): Promise<void> {
      const same = (a: Place | null, b: Place) =>
        a?.section === b.section && a.paragraph === b.paragraph && a.unit === b.unit;
      // A chart shows what it is measured from once it is painted.
      for (let round = 0; round < 60 && !closed; round++) {
        const state = editor.getEditorState();
        const all = rules.floatingObjects(state.content, places[0].section) as {
          target: CanvasObjectTarget;
        }[];
        const found = places.map(
          (place) =>
            all.find(({ target }) => same(objectPlace(state.content, target), place))?.target,
        );
        // In a cell or a text box they have become letters of the text.
        if (found.some((target) => !target)) return;
        const placements = found.map((target) => options.placement(target!));
        const boxes = found.map((target) => options.box(target!));
        // An object beyond the page in view is not painted, however long this waits.
        const seen = boxes.every((box) => box) || round >= 30;
        if (seen && placements.every((placement) => placement)) {
          // A copy right on top of its original would look as if nothing had come in.
          const aside = rules.stepAside(
            boxes.map((box, index) => ({ box, shift: shifts[index] })),
            all
              .filter(({ target }) => !found.includes(target))
              .map(({ target }) => options.box(target)),
          ) as number;
          const edits = found.flatMap((target, index): ObjectEdit[] => {
            const { x, y } = shifts[index];
            const patch =
              (x || y || aside) &&
              rules.objectOffsetPatch(placements[index], x / 75 + aside, y / 75 + aside);
            const selector = patch && options.selector(target!);
            return selector ? [{ action: 'geometry', selector, patch }] : [];
          });
          if (!edits.length) return;
          const moved = await options.track(
            editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
              token: state.token,
              edits,
              undoWithPrevious: true,
            }),
          );
          // The page was still putting its caret behind the objects.
          if (moved.status === 'rejected-unapplied' && String(moved.error).startsWith('Stale'))
            continue;
          const last = places.at(-1)!;
          if (!closed) options.placeCaret({ ...last, unit: last.unit + 1 });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
    },
    canOrder(): boolean {
      const held = options.held();
      return held !== null && options.writable() && floating(held.target);
    },
    /** Changes which objects cover the selected ones. */
    order(place: ObjectOrderPlace): boolean {
      if (!this.canOrder()) return false;
      const chosen = members(),
        { section } = chosen[0];
      const nodes = new Set(chosen.map(nodeOf));
      const all = rules.objectsInOrder(editor.getEditorState().content, section) as {
        node: number;
      }[];
      const own = all.filter(({ node }) => nodes.has(node));
      // The one that goes first must not end up on the wrong side of the next.
      if (place === 'back' || place === 'forward') own.reverse();
      const forward = place === 'front' || place === 'forward';
      const ends = forward ? all.slice(-own.length) : all.slice(0, own.length);
      const ahead = ends.some(({ node }) => !nodes.has(node));
      const edits = own.flatMap(({ node }): ObjectEdit[] => {
        const past = rules.neighbourInOrder(
          all.filter((object) => object.node === node || !nodes.has(object.node)),
          node,
          forward,
          options.box,
        ) as number | null;
        if (place === 'front' || place === 'back')
          return ahead ? [{ action: 'order', section, node, place }] : [];
        return past === null ? [] : [{ action: 'order', section, node, place, past }];
      });
      if (!edits.length) {
        status(forward ? '더 앞에 놓인 개체가 없습니다.' : '더 뒤에 놓인 개체가 없습니다.');
        return true;
      }
      void run(async () => {
        if (await edit(edits)) status('개체의 앞뒤 순서를 바꿨습니다.');
      });
      return true;
    },
    canChange(change: Exclude<ObjectChange, 'edit-points'>): boolean {
      const held = options.held();
      if (!held || !options.writable()) return false;
      const chosen = members();
      if (change === 'group') return others.length > 0;
      const { content } = editor.getEditorState();
      if (change === 'ungroup')
        return (
          !others.length && rules.groupAround(content, held.target.section, nodeOf(held.target))
        );
      return chosen.every(
        (target) =>
          (target.kind === 'picture' || target.kind === 'drawing') &&
          !rules.insideGroup(content, target.section, nodeOf(target)),
      );
    },
    /** Turns or mirrors the selected objects, makes one object of them, or takes a group apart. */
    change(change: Exclude<ObjectChange, 'edit-points'>, value = 0): boolean {
      if (!this.canChange(change)) return false;
      const chosen = members(),
        { section } = chosen[0];
      const rewrite = { action: 'rewrite', change, section } as const;
      if (change !== 'group' && change !== 'ungroup') {
        const turn = change === 'turn-by' || change === 'turn-to' ? { value } : {};
        const edits = chosen.map((target) => ({ ...rewrite, node: nodeOf(target), ...turn }));
        void run(async () => {
          if (await edit(edits))
            status(change.startsWith('flip') ? '개체를 뒤집었습니다.' : '개체를 돌렸습니다.');
        });
        return true;
      }
      const place = objectPlace(editor.getEditorState().content, chosen[0]);
      const boxes = chosen.map((target) => options.box(target));
      if (change === 'group' && boxes.some((box) => !box)) {
        status('화면에 모두 보이는 개체만 묶을 수 있습니다.');
        return true;
      }
      const left = Math.min(...boxes.map((box) => box?.x ?? 0)),
        top = Math.min(...boxes.map((box) => box?.y ?? 0));
      const node = nodeOf(chosen[0]);
      const nodes = new Set(chosen.map(nodeOf));
      const orders = () =>
        (
          rules.floatingObjects(editor.getEditorState().content, section) as {
            node: number;
            order: number;
          }[]
        ).flatMap((object) => (nodes.has(object.node) ? [object.order] : []));
      const edits: ObjectEdit[] = [
        change === 'ungroup'
          ? { ...rewrite, node }
          : {
              ...rewrite,
              node,
              members: chosen.map((target, index) => ({
                node: nodeOf(target),
                x: Math.round((boxes[index]!.x - left) * 75),
                y: Math.round((boxes[index]!.y - top) * 75),
              })),
            },
      ];
      void run(async () => {
        const highest = Math.max(...orders());
        if (!(await edit(edits))) return;
        setOthers([]);
        // The new group stands in the order where its highest member stood.
        const state = editor.getEditorState();
        const made =
          change === 'group' &&
          (
            rules.floatingObjects(state.content, section) as {
              target: CanvasObjectTarget;
              node: number;
              order: number;
            }[]
          ).find(
            ({ node: own, order }) =>
              order === highest && rules.groupAround(state.content, section, own),
          );
        const selected = made && (await options.adopt(made.target));
        if (!selected && place) options.placeCaret(place);
        status(
          change === 'group' ? `개체 ${chosen.length}개를 묶었습니다.` : '묶인 개체를 풀었습니다.',
        );
      });
      return true;
    },
    canAlign: (): boolean => others.length > 0 && options.held() !== null && options.writable(),
    /** Lines the selected objects up within the room they take together. */
    align(alignment: ObjectAlignment): boolean {
      if (!this.canAlign()) return false;
      if (alignment.startsWith('same-')) {
        const [first, ...rest] = members();
        const size = sizeOf(first);
        const edits = size
          ? sizeEdits(rest, () => ({
              ...(alignment !== 'same-height' && size.width && { width: size.width }),
              ...(alignment !== 'same-width' && size.height && { height: size.height }),
            }))
          : [];
        if (!edits.length) status('이미 크기가 같거나 크기를 바꿀 수 없는 개체입니다.');
        else
          void run(async () => {
            if (await edit(edits)) status('개체의 크기를 같게 했습니다.');
          });
        return true;
      }
      const boxes = members().map((target) => options.box(target));
      if (boxes.some((box) => !box)) {
        status('화면에 모두 보이는 개체만 맞출 수 있습니다.');
        return true;
      }
      const edits = moves(rules.alignedMoves(boxes, alignment) as { dx: number; dy: number }[]);
      if (!edits.length) status('이미 맞춰져 있습니다.');
      else
        void run(async () => {
          if (await edit(edits)) status('개체를 맞췄습니다.');
        });
      return true;
    },
    close() {
      closed = true;
      events.abort();
      layer.remove();
    },
  };
}
