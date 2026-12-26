// @ts-ignore Canonical painted equation ownership shared with Canvas.
import { currentEquationObjectOwner } from '../../../web/preview/equation-object-selection.mjs';
import { createDrawingSelectionObservationQuery } from '../../../web/preview/drawing-observation.mjs';
// @ts-ignore Shared values of a shape in a line of the text.
import { standsInLine } from '../../../web/preview/inline-shape-host.mjs';
import { floatingEquationSource } from '../../../web/preview/floating-equation.mjs';
// @ts-ignore The group inventory also drives the painted group selection.
import { directGroupOwner } from '../../../web/preview/group-selection.mjs';
// @ts-ignore Shared structural group membership.
import { groupedDescendants } from '../../../web/preview/grouped-descendants.mjs';
import type { StateToken } from '@hwpjs/core';
import type { CanvasObjectTarget } from './object-activation.ts';
// @ts-ignore Shared current Native read-only membership.
import { currentHwp5ChartSelectionTarget } from '../../../web/preview/hwp5-chart-resources.mjs';

export interface ObjectSelectionState {
  readonly token: StateToken;
  readonly stateVersion: number;
  readonly selection?: unknown;
}
/** Private host witness. Never exposed as edit, resize, save or Native authority. */
export interface ObjectSelectionScene<State extends ObjectSelectionState> {
  readonly state: State;
  readonly lease: object;
  readonly frame: object;
  readonly source: object;
  readonly modalRevision: number;
}
export interface CanvasSelectedObject {
  readonly target: CanvasObjectTarget;
  readonly token: StateToken;
}
export interface CanvasObjectPropertiesRequest extends CanvasSelectedObject {
  readonly type: 'properties-shortcut' | 'properties-command';
  /** The part of the properties that the key asks for. */
  readonly tab?: 'line' | 'fill';
}
export interface ObjectSelectionPointer {
  readonly trusted: boolean;
  readonly onCanvas: boolean;
  readonly pointerId: number;
  readonly pointerType?: string;
  readonly button: number;
  readonly primary: boolean;
  readonly defaultPrevented?: boolean;
  readonly x: number;
  readonly y: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
}
export interface ObjectPropertiesKey {
  readonly trusted: boolean;
  readonly onCanvas: boolean;
  readonly key: string;
  readonly keyCode?: number;
  readonly repeat?: boolean;
  readonly isComposing?: boolean;
  readonly defaultPrevented?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly altGraph?: boolean;
}
const keys = ['editorId', 'documentId', 'generation', 'operationRevision', 'viewRevision'] as const;
const propertyTabs = new Map([
  ['p', undefined],
  ['l', 'line'],
  ['c', 'fill'],
] as const);
type PropertyKey = 'p' | 'l' | 'c';
const objectKeys = new Set([...propertyTabs.keys(), 'delete', 'backspace']);
/** Keys that go back to the text, and whether to the side after the object. */
const leavingKeys = new Map([
  ['escape', false],
  ['arrowleft', false],
  ['arrowup', false],
  ['arrowright', true],
  ['arrowdown', true],
]);
const uint = (n: unknown): n is number =>
  Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= 0xffffffff;
export const equalTarget = (a: CanvasObjectTarget | null, b: CanvasObjectTarget | null) =>
  !!a &&
  !!b &&
  a.kind === b.kind &&
  a.section === b.section &&
  (a.kind === 'chart' && b.kind === 'chart'
    ? a.wrapper === b.wrapper
    : a.kind === 'hwp5-chart' && b.kind === 'hwp5-chart'
      ? a.controlNode === b.controlNode
      : a.kind === 'picture' && b.kind === 'picture'
        ? a.pictureNode === b.pictureNode
        : a.kind === 'equation' && b.kind === 'equation'
          ? a.equationNode === b.equationNode
          : a.kind === 'drawing' && b.kind === 'drawing' && a.drawingNode === b.drawingNode);
function ownTarget(value: CanvasObjectTarget | null): CanvasObjectTarget | null {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
  const d = Object.getOwnPropertyDescriptors(value);
  if (
    Reflect.ownKeys(d).length !== 3 ||
    !d.kind ||
    !('value' in d.kind) ||
    !d.section ||
    !('value' in d.section) ||
    !uint(d.section.value)
  )
    return null;
  const field =
    d.kind.value === 'chart'
      ? 'wrapper'
      : d.kind.value === 'hwp5-chart'
        ? 'controlNode'
        : d.kind.value === 'picture'
          ? 'pictureNode'
          : d.kind.value === 'drawing'
            ? 'drawingNode'
            : d.kind.value === 'equation'
              ? 'equationNode'
              : null;
  if (!field || !d[field] || !('value' in d[field]) || !uint(d[field].value)) return null;
  return Object.freeze({
    kind: d.kind.value,
    section: d.section.value,
    [field]: d[field].value,
  }) as CanvasObjectTarget;
}
/** Native metadata membership only; this deliberately issues no editable target. */
export function objectSelectionOwner(source: any, target: CanvasObjectTarget): boolean {
  if (target.kind === 'hwp5-chart') return currentHwp5ChartSelectionTarget(source, target) !== null;
  if (target.kind === 'equation') return currentEquationObjectOwner(source, target) !== null;
  if (target.kind === 'drawing') {
    const observed = createDrawingSelectionObservationQuery(source).get(
      target.section,
      target.drawingNode,
    );
    const row = observed?.row as any;
    return (
      !!row &&
      !row.error &&
      !row.error_name &&
      !row.sourceError &&
      observed?.activationSafe === true
    );
  }
  const [rows, field] =
    target.kind === 'chart' ? [source?.chartTargets, 'wrapper'] : [source?.pictures, 'pictureNode'];
  if (!Array.isArray(rows)) return false;
  const matches = rows.filter(
    (r: any) => r?.section === target.section && r?.[field] === (target as any)[field],
  );
  if (matches.length !== 1 || matches[0].error || matches[0].error_name || matches[0].sourceError)
    return false;
  const row = matches[0];
  if (target.kind === 'picture') {
    if (row.state === 'located' || row.state === 'reference_located') return true;
    if (source.format !== 'hwpx' || row.state !== 'unsupported_anchor' || row.anchorUnit !== null)
      return false;
    const owner = row.owner;
    const root = directGroupOwner(source, target.section, owner?.anchorNode);
    return (
      !!root &&
      root.hostParagraph === row.paragraph &&
      root.hostParagraph === owner.paragraph &&
      root.anchorUnit === owner.anchorUnit &&
      groupedDescendants(root, source.containers)?.filter(
        (child: { node: number; kind: string; parent: number }) =>
          child.node === target.pictureNode &&
          child.kind === 'picture' &&
          child.parent === owner.anchorNode,
      ).length === 1
    );
  }
  const oles = (Array.isArray(source.oles) ? source.oles : []).filter(
    (r: any) => r?.section === target.section && r?.chartWrapper === target.wrapper,
  );
  const paragraphs = (Array.isArray(source.paragraphs) ? source.paragraphs : []).filter(
    (r: any) => r?.section === target.section && r?.paragraph === row.paragraph,
  );
  return (
    uint(row.paragraph) &&
    uint(row.anchorUnit) &&
    paragraphs.length === 1 &&
    !paragraphs[0].clipped &&
    paragraphs[0].text?.[row.anchorUnit] === '\ufffc' &&
    oles.length === 1 &&
    oles[0].state === 'located' &&
    !oles[0].error &&
    !oles[0].sourceError &&
    oles[0].representation === 'chart-alternative' &&
    row.paragraph === oles[0].paragraph &&
    row.anchorUnit === oles[0].anchorUnit
  );
}

function equationPlaces(source: any, target: { section: number; equationNode: number }) {
  const owner = currentEquationObjectOwner(source, target);
  return owner ? [{ ...target, paragraph: owner.paragraph.paragraph, anchorUnit: owner.unit }] : [];
}

/** Where the text places an object. Null when the source does not say. */
export function objectPlace(
  source: any,
  target: CanvasObjectTarget,
): { section: number; paragraph: number; unit: number } | null {
  const [rows, field] =
    target.kind === 'picture'
      ? [source?.pictures, 'pictureNode']
      : target.kind === 'chart'
        ? [source?.chartTargets, 'wrapper']
        : target.kind === 'hwp5-chart'
          ? [source?.hwp5ChartTargets, 'controlNode']
          : target.kind === 'drawing'
            ? // Lines, ellipses and other shapes without text stand in lists of their own.
              [
                [
                  createDrawingSelectionObservationQuery(source).get(
                    target.section,
                    target.drawingNode,
                  )?.row,
                ].filter(Boolean),
                'drawingNode',
              ]
            : target.kind === 'equation'
              ? [equationPlaces(source, target), 'equationNode']
              : [];
  if (!Array.isArray(rows)) return null;
  // The row of a group has the node of its container.
  const node = (r: any) =>
    r?.[field as string] ?? (target.kind === 'drawing' ? r?.containerNode : undefined);
  const matches = rows.filter(
    (r: any) => r?.section === target.section && node(r) === (target as any)[field!],
  );
  if (matches.length !== 1) return null;
  const row = matches[0],
    owner = row.owner;
  const paragraph = row.hostParagraph ?? row.paragraph ?? owner?.paragraph;
  const unit = row.anchorUnit ?? owner?.anchorUnit;
  return uint(paragraph) && uint(unit) ? { section: target.section, paragraph, unit } : null;
}

export type SelectedObjectMark = { section: number; paragraph: number; unit: number };

/** The mark of an object that stands in a line like a letter. Null for a floating one. */
export function selectedObjectMark(
  source: any,
  target: CanvasObjectTarget,
): SelectedObjectMark | null {
  const place = objectPlace(source, target);
  if (!place) return null;
  if (target.kind === 'picture' || target.kind === 'drawing') {
    const row =
      target.kind === 'picture'
        ? source.pictures?.find(
            (r: any) => r?.section === target.section && r.pictureNode === target.pictureNode,
          )
        : createDrawingSelectionObservationQuery(source).get(target.section, target.drawingNode)
            ?.row;
    // An ellipse and a line keep the values of their place apart from those of their form.
    const values = (row as any)?.source;
    if (
      ![row as any, values, values?.common, values?.placement].some((part) =>
        standsInLine(part?.geometry),
      )
    )
      return null;
  } else if (target.kind !== 'equation' || floatingEquationSource(source, target)) return null;
  const text = source.paragraphs?.find(
    (row: any) => row?.section === place.section && row.paragraph === place.paragraph,
  )?.text;
  return text?.[place.unit] === '\ufffc' ? place : null;
}

/** The place of an object that a line of the text holds, for dragging it through the text. */
export function inlineObjectPlace(
  source: any,
  target: CanvasObjectTarget,
): SelectedObjectMark | null {
  if (target.kind !== 'chart' && target.kind !== 'hwp5-chart')
    return selectedObjectMark(source, target);
  const place = objectPlace(source, target);
  const inLine = source?.oles?.some(
    (row: any) =>
      row?.section === place?.section &&
      row.paragraph === place?.paragraph &&
      row.anchorUnit === place?.unit &&
      standsInLine(row.source?.geometry),
  );
  return place && inLine ? place : null;
}

const inventories = {
  picture: [['pictures', 'pictureNode']],
  chart: [['chartTargets', 'wrapper']],
  'hwp5-chart': [['hwp5ChartTargets', 'controlNode']],
  drawing: [
    ['drawings', 'drawingNode'],
    ['rectangles', 'drawingNode'],
    ['polygons', 'drawingNode'],
    ['lines', 'anchorNode'],
    ['ellipses', 'source'],
    ['containers', 'containerNode'],
  ],
  equation: [],
} as const;

/**
 * The object at the same place of the text in an edited source. An edit of an HWPX part can
 * number its nodes anew.
 */
export function followObject(
  before: any,
  after: any,
  target: CanvasObjectTarget,
): CanvasObjectTarget | null {
  const place = objectPlace(before, target);
  if (!place) return null;
  const same = (found: ReturnType<typeof objectPlace>) =>
    found?.section === place.section &&
    found.paragraph === place.paragraph &&
    found.unit === place.unit;
  if (same(objectPlace(after, target))) return target;
  const nodes = new Set<number>();
  if (target.kind === 'equation')
    for (const row of after?.paragraphs ?? [])
      if (row?.section === place.section && row.paragraph === place.paragraph)
        for (const { node, unit } of row.equations ?? []) if (unit === place.unit) nodes.add(node);
  for (const [name, field] of inventories[target.kind])
    for (const row of after?.[name] ?? [])
      if (row?.section === place.section)
        nodes.add(field === 'source' ? row.source?.node : row[field]);
  const key = {
    picture: 'pictureNode',
    chart: 'wrapper',
    'hwp5-chart': 'controlNode',
    drawing: 'drawingNode',
    equation: 'equationNode',
  }[target.kind];
  const found = [...nodes]
    .map((node) =>
      ownTarget({ kind: target.kind, section: place.section, [key]: node } as CanvasObjectTarget),
    )
    .filter((next) => next !== null && same(objectPlace(after, next)));
  return found.length === 1 ? found[0]! : null;
}

function objectAnchor(source: any, target: CanvasObjectTarget): string | null {
  const place = objectPlace(source, target);
  return place && `${place.paragraph}:${place.unit}`;
}

/** Completed pointer gesture -> host commit receipt -> object mode -> focused P.
 * A hit, token-shaped object, external selection or programmatic focus cannot select.
 */
export function createObjectSelection<State extends ObjectSelectionState>(options: {
  capture(): ObjectSelectionScene<State> | null;
  /** Ends the selection for the text before or after the object, or for all of the text. */
  leave?(forward: boolean | 'all'): boolean;
  canStartObjectContext?(): boolean;
  hit(scene: ObjectSelectionScene<State>, x: number, y: number): CanvasObjectTarget | null;
  /** Explicit one-shot behind-text selection only; default text hit preference is unchanged. */
  behindTextHit?(
    scene: ObjectSelectionScene<State>,
    x: number,
    y: number,
  ): CanvasObjectTarget | null;
  groupHit?(scene: ObjectSelectionScene<State>, x: number, y: number): CanvasObjectTarget | null;
  pendingGroupHit?(
    scene: ObjectSelectionScene<State>,
    x: number,
    y: number,
  ): CanvasObjectTarget | null;
  pendingBehindTextHit?(
    scene: ObjectSelectionScene<State>,
    x: number,
    y: number,
  ): CanvasObjectTarget | null;
  /** Original-frame query for a pending second gesture; intent only, never confirmation. */
  pendingHit?(scene: ObjectSelectionScene<State>, x: number, y: number): CanvasObjectTarget | null;
  /** Mode intent only: accept a completed repaint certified to preserve the same scene. */
  acknowledgeArmedPaint?(
    previous: ObjectSelectionScene<State>,
    next: ObjectSelectionScene<State>,
  ): boolean;
  /** Private completed-paint acknowledgement; never used for pointer intent or commit confirmation. */
  acknowledgePaint?(
    previous: ObjectSelectionScene<State>,
    next: ObjectSelectionScene<State>,
    target: CanvasObjectTarget,
  ): boolean;
  hostFocused(): boolean;
  selectionFocused?(): boolean;
  commit(request: {
    readonly scene: ObjectSelectionScene<State>;
    readonly target: CanvasObjectTarget;
    readonly x: number;
    readonly y: number;
    readonly behindTextOnly: boolean;
    readonly groupOnly?: true;
    current(): boolean;
    confirm(scene: ObjectSelectionScene<State>): object | null;
  }): Promise<object | null>;
  canDeleteSelectedChart?(value: CanvasSelectedObject): boolean;
  deleteSelectedChart?(value: CanvasSelectedObject): boolean;
  canDeleteQualifiedObject?(value: CanvasSelectedObject): boolean;
  deleteQualifiedObject?(value: CanvasSelectedObject): boolean;
  onClear?(): void;
  /** Presentation notification only; observers receive no selection or mutation authority. */
  onChange?(): void;
  onError(error: unknown): void;
}) {
  type SelectionMode = 'normal' | 'behind' | 'group';
  type Selected = { scene: ObjectSelectionScene<State>; value: CanvasSelectedObject };
  type Candidate = {
    scene: ObjectSelectionScene<State>;
    token: StateToken;
    target: CanvasObjectTarget;
    pointer: ObjectSelectionPointer;
    mode: SelectionMode;
    reuse: Selected | null;
  };
  type ObjectContextGesture = {
    candidate: Candidate;
    done: Promise<Selected | null>;
    resolve(value: Selected | null): void;
    captured: boolean;
  };
  let objectContext: ObjectContextGesture | null = null;
  let armedMode: {
    scene: ObjectSelectionScene<State>;
    token: StateToken;
    mode: Exclude<SelectionMode, 'normal'>;
  } | null = null;
  let closed = false,
    epoch = 0,
    down: Candidate | null = null,
    committing: Candidate | null = null,
    commitBusy = false;
  let pendingDone: Promise<void> | null = null,
    finishPending: (() => void) | null = null,
    continuation: ObjectSelectionPointer | null = null;
  let observed: State | null = null,
    selected: Selected | null = null;
  // Selections the user completed here, with the source each was confirmed against.
  const issued = new WeakMap<CanvasSelectedObject, object>();
  const issue = (
    scene: ObjectSelectionScene<State>,
    target: CanvasObjectTarget,
    token: StateToken,
  ) => {
    const value: CanvasSelectedObject = Object.freeze({ target, token });
    issued.set(value, scene.source);
    return { scene, value };
  };
  let owner: { callback: (event: CanvasObjectPropertiesRequest) => void | Promise<void> } | null =
      null,
    dispatching = false;
  const sameToken = (a: StateToken, b: StateToken) => keys.every((k) => a[k] === b[k]);
  const sceneEqual = (a: ObjectSelectionScene<State>, b: ObjectSelectionScene<State>) =>
    a.state === b.state &&
    a.lease === b.lease &&
    a.frame === b.frame &&
    a.source === b.source &&
    a.modalRevision === b.modalRevision;
  const safeCapture = () => {
    try {
      return closed ? null : options.capture();
    } catch {
      return null;
    }
  };
  const exactCurrent = (scene: ObjectSelectionScene<State>, token: StateToken) => {
    const now = safeCapture();
    return !!now && sceneEqual(scene, now) && sameToken(now.state.token, token);
  };
  /** The marks of an earlier selection can go away between the press and the release. */
  const repainted = (candidate: Candidate): Candidate => {
    const next = safeCapture(),
      { scene, token } = candidate;
    return candidate.mode === 'normal' &&
      next &&
      next.frame !== scene.frame &&
      sceneEqual({ ...scene, frame: next.frame }, next) &&
      sameToken(next.state.token, token) &&
      options.acknowledgeArmedPaint?.(scene, next) === true
      ? { ...candidate, scene: Object.freeze({ ...next }) }
      : candidate;
  };
  const clear = (_reason?: string) => {
    const changed = selected !== null;
    epoch++;
    down = committing = observed = selected = null;
    armedMode = null;
    continuation = null;
    objectContext?.resolve(null);
    objectContext = null;
    finishPending?.();
    if (_reason !== 'pointerdown') options.onClear?.();
    if (changed) options.onChange?.();
  };
  const failure = (error: unknown) => {
    try {
      options.onError(error);
    } catch {
      /* Reporting is not selection admission. */
    }
  };
  const validPointer = (e: ObjectSelectionPointer) =>
    e.trusted &&
    e.onCanvas &&
    e.primary &&
    !e.defaultPrevented &&
    e.button === 0 &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.shiftKey &&
    [e.x, e.y, e.clientX, e.clientY].every(Number.isFinite) &&
    Number.isInteger(e.pointerId);
  const hit = (
    scene: ObjectSelectionScene<State>,
    x: number,
    y: number,
    mode: SelectionMode = 'normal',
  ) => {
    try {
      const target = ownTarget(
        mode === 'group'
          ? (options.groupHit?.(scene, x, y) ?? null)
          : mode === 'behind'
            ? (options.behindTextHit?.(scene, x, y) ?? null)
            : options.hit(scene, x, y),
      );
      if (mode === 'group' && target?.kind !== 'drawing') return null;
      if (mode === 'behind') {
        const source = scene.source as any;
        if (target?.kind !== 'drawing') return null;
        const observed = createDrawingSelectionObservationQuery(source).get(
          target.section,
          target.drawingNode,
        );
        const row = observed?.row as any;
        if (
          !observed?.activationSafe ||
          row?.source?.flow?.text_wrap !== 2 ||
          (source?.format !== 'hwpx' &&
            !(source?.format === 'hwp5' && row.source.hwp5Polygon === true))
        )
          return null;
      }
      return target && objectSelectionOwner(scene.source, target) ? target : null;
    } catch {
      return null;
    }
  };
  const pendingHit = (candidate: Candidate, event: ObjectSelectionPointer) => {
    const ticket = epoch;
    try {
      const pending =
        candidate.mode === 'group'
          ? options.pendingGroupHit
          : candidate.mode === 'behind'
            ? options.pendingBehindTextHit
            : options.pendingHit;
      const target = pending
        ? ownTarget(pending(candidate.scene, event.x, event.y))
        : event.x === candidate.pointer.x && event.y === candidate.pointer.y
          ? candidate.target
          : null;
      return ticket === epoch && committing === candidate && equalTarget(target, candidate.target);
    } catch {
      return false;
    }
  };
  function current(): CanvasSelectedObject | null {
    const saved = selected,
      ticket = epoch;
    if (!saved) return null;
    try {
      const next = safeCapture();
      // The page is painted again after a scroll or in a window of another size.
      if (!next && selected === saved && ticket === epoch && !closed) return null;
      const sameContext =
        !!next &&
        saved.scene.state === next.state &&
        saved.scene.lease === next.lease &&
        saved.scene.source === next.source &&
        saved.scene.modalRevision === next.modalRevision &&
        sameToken(next.state.token, saved.value.token);
      if (
        !sameContext ||
        !objectSelectionOwner(next.source, saved.value.target) ||
        selected !== saved ||
        ticket !== epoch
      ) {
        clear('scene');
        return null;
      }
      const sameRawFrame = saved.scene.frame === next.frame;
      if (!sameRawFrame && !options.acknowledgePaint) {
        clear('frame');
        return null;
      }
      if (
        options.acknowledgePaint &&
        (!(options.selectionFocused ?? options.hostFocused)() ||
          !options.acknowledgePaint(saved.scene, next, saved.value.target) ||
          ticket !== epoch ||
          selected !== saved ||
          !exactCurrent(next, saved.value.token) ||
          !(options.selectionFocused ?? options.hostFocused)() ||
          ticket !== epoch)
      ) {
        clear('paint');
        return null;
      }
      if (!sameRawFrame) saved.scene = Object.freeze({ ...next });
      return selected === saved && ticket === epoch ? saved.value : null;
    } catch {
      clear('scene');
      return null;
    }
  }

  function requestProperties(
    type: CanvasObjectPropertiesRequest['type'],
    tab?: CanvasObjectPropertiesRequest['tab'],
  ): boolean {
    if (closed || dispatching || !owner || down || committing || continuation) return false;
    const value = current(),
      saved = selected,
      callback = owner;
    if (closed || dispatching || !callback) return false;
    if (!value || !saved || !options.hostFocused()) {
      clear('focus');
      return false;
    }
    if (value.target.kind === 'equation') return false;
    clear('properties');
    const propertiesTicket = epoch,
      focused = options.hostFocused();
    const nativeCurrent = exactCurrent(saved.scene, value.token);
    if (!focused || !nativeCurrent || closed || epoch !== propertiesTicket || owner !== callback)
      return false;
    const request = Object.freeze({ type, ...(tab && { tab }), ...value });
    issued.set(request, saved.scene.source);
    dispatching = true;
    try {
      const result = callback.callback(request);
      if (result && typeof result.then === 'function') {
        void result
          .catch((error) => {
            if (!closed && exactCurrent(saved.scene, value.token)) failure(error);
          })
          .finally(() => {
            dispatching = false;
          });
      } else dispatching = false;
    } catch (error) {
      dispatching = false;
      if (!closed && exactCurrent(saved.scene, value.token)) failure(error);
    }
    return true;
  }

  function chartToDelete() {
    if (!options.deleteSelectedChart || down || committing || continuation || dispatching)
      return null;
    const value = current();
    if (!value || (value.target.kind !== 'chart' && value.target.kind !== 'hwp5-chart'))
      return null;
    return options.canDeleteSelectedChart?.(value) === false ? null : value;
  }

  function requestChartDeletion() {
    if (!options.hostFocused()) return false;
    const value = chartToDelete();
    if (!value || options.deleteSelectedChart?.(value) !== true) return false;
    clear('delete');
    return true;
  }

  type QualifiedObjectKind = 'picture' | 'drawing' | 'equation';
  function objectToDelete(kind?: QualifiedObjectKind) {
    if (!options.deleteQualifiedObject || down || committing || continuation || dispatching)
      return null;
    const value = current();
    if (
      !value ||
      (value.target.kind !== 'picture' &&
        value.target.kind !== 'drawing' &&
        value.target.kind !== 'equation') ||
      (kind !== undefined && value.target.kind !== kind)
    )
      return null;
    return options.canDeleteQualifiedObject?.(value) === true ? value : null;
  }

  function requestQualifiedObjectDeletion(kind?: QualifiedObjectKind) {
    if (!options.hostFocused()) return false;
    const value = objectToDelete(kind);
    // Keep the painted selection alive until Core consumes its scoped witness.
    return !!value && options.deleteQualifiedObject?.(value) === true;
  }

  function armSelection(mode: 'behind' | 'group') {
    if (
      closed ||
      commitBusy ||
      down ||
      dispatching ||
      typeof (mode === 'group' ? options.groupHit : options.behindTextHit) !== 'function'
    )
      return false;
    const scene = safeCapture();
    const source = scene?.source as any;
    if (
      !scene ||
      !options.hostFocused() ||
      (source?.format !== 'hwpx' &&
        !(
          source?.format === 'hwp5' &&
          (mode === 'group' ||
            source.polygons?.some(
              (row: any) => row?.source?.hwp5Polygon === true && row.source.flow?.text_wrap === 2,
            ))
        )) ||
      source.readOnly === true
    )
      return false;
    const token = Object.freeze({ ...scene.state.token });
    if (!exactCurrent(scene, token)) return false;
    if (mode === 'group') clear('arm-group');
    armedMode = { scene: Object.freeze({ ...scene }), token, mode };
    return true;
  }
  const controller = {
    armBehindTextSelection: () => armSelection('behind'),
    armGroupSelection: () => armSelection('group'),
    quarantinePendingKey(event: ObjectPropertiesKey): boolean {
      // Pending intent is not selected-object mode. Quarantine only its own
      // unmodified printable P, L and C before direct input can type into the old caret.
      return (
        !closed &&
        !!(down || committing || continuation) &&
        event.trusted &&
        !event.defaultPrevented &&
        propertyTabs.has(event.key.toLowerCase() as PropertyKey) &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey
      );
    },
    pendingInput: () => !closed && !!(down || committing || continuation),
    prepareDoubleClick(event: { trusted: boolean; x: number; y: number }):
      | Promise<Readonly<{
          target: CanvasObjectTarget;
          state: State;
          current(state: State): boolean;
        }> | null>
      | undefined {
      if (!event.trusted || ![event.x, event.y].every(Number.isFinite)) return undefined;
      const candidate = committing;
      const value = candidate ? null : current();
      if (!candidate && !value) return undefined;
      const ticket = epoch,
        wait = pendingDone;
      const target = candidate?.target ?? value!.target;
      return Promise.resolve(wait).then(() => {
        const value = current(),
          scene = safeCapture();
        if (
          ticket !== epoch ||
          !value ||
          !scene ||
          !options.hostFocused() ||
          !equalTarget(target, value.target) ||
          !equalTarget(hit(scene, event.x, event.y), target)
        )
          return null;
        return Object.freeze({
          target: value.target,
          state: scene.state,
          current(state: State) {
            return (
              ticket === epoch &&
              state === scene.state &&
              selected?.value === value &&
              current() === value &&
              options.hostFocused() &&
              ticket === epoch
            );
          },
        });
      });
    },
    prepareObjectContext(
      event: Pick<ObjectSelectionPointer, 'clientX' | 'clientY'> & { pointerId?: number },
    ): Promise<(() => boolean) | null> | undefined {
      const gesture = objectContext;
      if (
        !gesture ||
        gesture.captured ||
        ![event.clientX, event.clientY].every(Number.isFinite) ||
        (event.pointerId !== undefined &&
          event.pointerId !== gesture.candidate.pointer.pointerId) ||
        Math.hypot(
          event.clientX - gesture.candidate.pointer.clientX,
          event.clientY - gesture.candidate.pointer.clientY,
        ) > 4
      )
        return undefined;
      gesture.captured = true;
      return gesture.done.then((value) => {
        const live = () =>
          value !== null &&
          objectContext === gesture &&
          selected === value &&
          current() === value.value;
        return live() ? live : null;
      });
    },
    pointerDown(event: ObjectSelectionPointer): boolean {
      if (
        commitBusy &&
        committing &&
        validPointer(event) &&
        Math.hypot(
          event.clientX - committing.pointer.clientX,
          event.clientY - committing.pointer.clientY,
        ) <= 4 &&
        pendingHit(committing, event)
      ) {
        // Own the second gesture only; it cannot commit or grant selection. The original
        // receipt and a fresh post-settle hit still decide dblclick admission.
        continuation = { ...event };
        return true;
      }
      const armed = armedMode;
      const existing = current();
      if (
        existing &&
        event.button === 2 &&
        options.hostFocused() &&
        validPointer({ ...event, button: 0 })
      ) {
        const scene = safeCapture();
        if (
          scene &&
          [hit(scene, event.x, event.y), hit(scene, event.x, event.y, 'group')].some(
            (target) => target && equalTarget(target, existing.target),
          )
        )
          return false;
      }
      const reusable = existing ? selected : null,
        blocked = commitBusy;
      clear('pointerdown');
      const right =
        event.button === 2 &&
        event.pointerType !== 'touch' &&
        !armed &&
        options.canStartObjectContext?.() === true;
      if (
        closed ||
        blocked ||
        dispatching ||
        !validPointer(right ? { ...event, button: 0 } : event)
      )
        return false;
      const scene = safeCapture();
      if (
        !scene ||
        (armed &&
          (!options.hostFocused() ||
            armed.scene.state !== scene.state ||
            armed.scene.lease !== scene.lease ||
            armed.scene.source !== scene.source ||
            armed.scene.modalRevision !== scene.modalRevision ||
            (armed.scene.frame !== scene.frame &&
              options.acknowledgeArmedPaint?.(armed.scene, scene) !== true) ||
            !sameToken(armed.token, scene.state.token)))
      )
        return false;
      const token = Object.freeze({ ...scene.state.token }),
        target = hit(scene, event.x, event.y, armed?.mode);
      if (!target || !exactCurrent(scene, token)) return false;
      down = {
        scene: Object.freeze({ ...scene }),
        token,
        target,
        pointer: { ...event },
        mode: armed?.mode ?? 'normal',
        reuse:
          reusable &&
          sceneEqual(scene, reusable.scene) &&
          equalTarget(target, reusable.value.target)
            ? reusable
            : null,
      };
      if (right) {
        let resolve!: ObjectContextGesture['resolve'];
        const done = new Promise<Selected | null>((finish) => {
          resolve = finish;
        });
        objectContext = { candidate: down, done, resolve, captured: false };
      }
      return true; // Intent captured only. Surface consumes this gesture, no selection yet.
    },
    /** Returns the press when the pointer drags the object it pressed, which is then selected. */
    pointerMove(
      event: Pick<ObjectSelectionPointer, 'pointerId' | 'clientX' | 'clientY'>,
    ): ObjectSelectionPointer | null {
      if (
        continuation &&
        (event.pointerId !== continuation.pointerId ||
          Math.hypot(event.clientX - continuation.clientX, event.clientY - continuation.clientY) >
            4)
      )
        clear('drag');
      if (!down) return null;
      const { pointer, reuse } = down;
      if (
        event.pointerId !== pointer.pointerId ||
        ![event.clientX, event.clientY].every(Number.isFinite)
      ) {
        clear('drag');
        return null;
      }
      if (Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) <= 4)
        return null;
      // A right press opens a menu, and a finger scrolls the page unless the object is selected.
      if (objectContext || (pointer.pointerType === 'touch' && !reuse)) {
        clear('drag');
        return null;
      }
      if (reuse && options.hostFocused() && exactCurrent(reuse.scene, reuse.value.token) && down) {
        // Trying to drag a selected object must not drop its selection.
        down = null;
        selected = reuse;
        options.onChange?.();
      } else void controller.pointerUp(pointer);
      return pointer;
    },
    async pointerUp(event: ObjectSelectionPointer): Promise<void> {
      if (continuation) {
        const second = continuation;
        continuation = null;
        if (
          !validPointer(event) ||
          second.pointerId !== event.pointerId ||
          Math.hypot(event.clientX - second.clientX, event.clientY - second.clientY) > 4
        )
          clear('second-up');
        return;
      }
      const pressed = down,
        candidate = pressed && repainted(pressed);
      const context = objectContext;
      const right = context !== null && context.candidate === pressed;
      down = null;
      if (
        !candidate ||
        closed ||
        event.button !== candidate.pointer.button ||
        !validPointer(right ? { ...event, button: 0 } : event) ||
        candidate.pointer.pointerId !== event.pointerId ||
        Math.hypot(
          event.clientX - candidate.pointer.clientX,
          event.clientY - candidate.pointer.clientY,
        ) > 4 ||
        !exactCurrent(candidate.scene, candidate.token) ||
        !equalTarget(hit(candidate.scene, event.x, event.y, candidate.mode), candidate.target)
      ) {
        clear('pointerup');
        return;
      }
      const reuse = candidate.reuse,
        reuseEpoch = epoch;
      if (
        !right &&
        reuse &&
        options.hostFocused() &&
        reuseEpoch === epoch &&
        exactCurrent(reuse.scene, reuse.value.token)
      ) {
        // Re-clicking an already certified object does not clear/repaint again.
        // In particular the second click must not create a new Core clear before dblclick.
        if (reuseEpoch === epoch) {
          selected = reuse;
          options.onChange?.();
        }
        return;
      }
      const ticket = ++epoch,
        receipts = new WeakMap<object, ObjectSelectionScene<State>>();
      committing = candidate;
      observed = null;
      commitBusy = true;
      pendingDone = new Promise<void>((resolve) => {
        finishPending = resolve;
      });
      try {
        const receipt = await options.commit({
          scene: candidate.scene,
          target: candidate.target,
          x: event.x,
          y: event.y,
          behindTextOnly: candidate.mode === 'behind',
          ...(candidate.mode === 'group' ? { groupOnly: true as const } : {}),
          current: () =>
            !closed && ticket === epoch && exactCurrent(candidate.scene, candidate.token),
          confirm(scene) {
            if (
              closed ||
              ticket !== epoch ||
              committing !== candidate ||
              observed !== scene.state ||
              scene.state.stateVersion !== candidate.scene.state.stateVersion + 1 ||
              scene.state.selection !== null ||
              scene.lease !== candidate.scene.lease ||
              scene.source !== candidate.scene.source ||
              scene.modalRevision !== candidate.scene.modalRevision ||
              scene.frame === candidate.scene.frame ||
              !sameToken(scene.state.token, candidate.token) ||
              !exactCurrent(scene, candidate.token) ||
              !equalTarget(hit(scene, event.x, event.y, candidate.mode), candidate.target)
            )
              return null;
            const result = Object.freeze({});
            receipts.set(result, Object.freeze({ ...scene }));
            return result;
          },
        });
        const scene = receipt && receipts.get(receipt);
        if (
          !scene ||
          closed ||
          ticket !== epoch ||
          !exactCurrent(scene, candidate.token) ||
          !options.hostFocused() ||
          closed ||
          ticket !== epoch ||
          !exactCurrent(scene, candidate.token)
        )
          return;
        selected = issue(scene, candidate.target, candidate.token);
        options.onChange?.();
      } catch (error) {
        if (!closed && ticket === epoch) failure(error);
      } finally {
        commitBusy = false;
        if (right && objectContext === context) context.resolve(ticket === epoch ? selected : null);
        finishPending?.();
        finishPending = null;
        pendingDone = null;
        if (!selected) options.onClear?.();
        if (ticket === epoch) {
          committing = null;
          observed = null;
        }
      }
    },
    observeState(state: State) {
      if (closed) return;
      if (armedMode && state !== armedMode.scene.state) clear('armed-state');
      if (committing && observed && state === committing.scene.state) {
        clear('rollback');
        return;
      }
      if (committing && state !== committing.scene.state) {
        if (observed && observed !== state) {
          clear('extra-state');
          return;
        }
        if (
          state.stateVersion !== committing.scene.state.stateVersion + 1 ||
          state.selection !== null ||
          !sameToken(state.token, committing.token)
        ) {
          clear('state');
          return;
        }
        observed = state;
        return; // Only the exact returned lease.publishSelection(null) receipt may confirm this one state.
      }
      if ((selected && state !== selected.scene.state) || (down && state !== down.scene.state))
        clear('state');
    },
    current,
    clear,
    /** Moving the page under it ends a press, but no finished selection. */
    scrolled() {
      if (!selected || down || committing || armedMode) clear('scroll');
    },
    /**
     * Continues a selection the user completed here after an edit of that object.
     * The same object must still sit at the same place in the text of the current source.
     */
    async resume(
      previous: CanvasSelectedObject,
      painted: (target: CanvasObjectTarget) => Promise<boolean>,
      /** The edited source, when its nodes can have other numbers now. */
      edited: unknown = issued.get(previous),
    ): Promise<boolean> {
      const source = issued.get(previous),
        { token } = previous;
      const free = () => !closed && !selected && !down && !committing && !armedMode;
      const target = source && free() ? followObject(source, edited, previous.target) : null;
      if (!source || !target) return false;
      const anchor = objectAnchor(source, previous.target),
        ticket = epoch;
      if (!(await painted(target)) || ticket !== epoch || !free()) return false;
      const scene = safeCapture(),
        next = scene && Object.freeze({ ...scene.state.token });
      if (
        !next ||
        scene.state.selection != null ||
        next.editorId !== token.editorId ||
        next.documentId !== token.documentId ||
        next.generation !== token.generation ||
        !objectSelectionOwner(scene.source, target) ||
        objectAnchor(scene.source, target) !== anchor ||
        !options.hostFocused() ||
        !exactCurrent(scene, next) ||
        ticket !== epoch ||
        !free()
      )
        return false;
      selected = issue(Object.freeze({ ...scene }), target, next);
      options.onChange?.();
      return true;
    },
    /** Selects the object the user has just drawn here, once it is painted as selected. */
    async adopt(
      find: () => CanvasObjectTarget | null,
      painted: (target: CanvasObjectTarget) => Promise<boolean>,
    ): Promise<boolean> {
      const free = () => !closed && !selected && !down && !committing && !armedMode;
      const target = free() && safeCapture() ? find() : null,
        ticket = epoch;
      if (!target || !(await painted(target)) || ticket !== epoch || !free()) return false;
      const scene = safeCapture(),
        token = scene && Object.freeze({ ...scene.state.token });
      if (
        !token ||
        scene.state.selection != null ||
        !objectSelectionOwner(scene.source, target) ||
        !options.hostFocused() ||
        !exactCurrent(scene, token)
      )
        return false;
      selected = issue(Object.freeze({ ...scene }), target, token);
      options.onChange?.();
      return true;
    },
    keyDown(event: ObjectPropertiesKey): boolean {
      const key = event.key.toLowerCase();
      if (event.isComposing || event.keyCode === 229) {
        clear('composition');
        return false;
      }
      if (event.trusted && event.onCanvas && current()) {
        const command = event.ctrlKey || event.metaKey;
        const forward = leavingKeys.get(key);
        if (!event.altKey && !event.shiftKey) {
          if (!command && forward !== undefined && options.leave?.(forward)) return true;
          if (command && key === 'a' && options.leave?.('all')) return true;
        }
        // A key with nothing to do here must not end the selection that Delete and P act on.
        if (key !== 'escape' && !objectKeys.has(key)) return false;
      }
      if (!objectKeys.has(key)) {
        clear('key');
        return false;
      }
      if (
        closed ||
        !event.trusted ||
        !event.onCanvas ||
        event.defaultPrevented ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.altGraph === true ||
        event.shiftKey ||
        dispatching
      )
        return false;
      return propertyTabs.has(key as PropertyKey)
        ? requestProperties('properties-shortcut', propertyTabs.get(key as PropertyKey))
        : requestChartDeletion() || requestQualifiedObjectDeletion();
    },
    canRequestChartDeletion: () => chartToDelete() !== null,
    requestChartDeletion,
    canRequestPictureDeletion: () => objectToDelete('picture') !== null,
    requestPictureDeletion: () => requestQualifiedObjectDeletion('picture'),
    canRequestEquationDeletion: () => objectToDelete('equation') !== null,
    requestEquationDeletion: () => requestQualifiedObjectDeletion('equation'),
    canRequestDrawingDeletion: () => objectToDelete('drawing') !== null,
    requestDrawingDeletion: () => requestQualifiedObjectDeletion('drawing'),
    requestProperties: () => requestProperties('properties-command'),
    registerPropertiesRequest(
      callback: (event: CanvasObjectPropertiesRequest) => void | Promise<void>,
    ) {
      if (closed) return () => {};
      if (owner) throw Error('ObjectPropertiesOwnerAlreadyAttached');
      const record = { callback };
      owner = record;
      return () => {
        if (owner === record) owner = null;
      };
    },
    dispose() {
      if (closed) return;
      closed = true;
      clear('dispose');
      owner = null;
    },
  };
  return controller;
}

/** Thin DOM transport. All decisions remain in the private selection owner. */
export function bindObjectSelectionEvents<State extends ObjectSelectionState>(options: {
  canvas: HTMLCanvasElement;
  input: HTMLInputElement | HTMLTextAreaElement;
  viewport: HTMLElement;
  document: Document;
  selection: ReturnType<typeof createObjectSelection<State>>;
  point(event: PointerEvent): { x: number; y: number };
  retainPropertiesControl?(event: PointerEvent): boolean;
  retainContextMenu?(event: Event): boolean;
  /** The pointer selected an object and is still moving. */
  drag?(press: ObjectSelectionPointer, event: PointerEvent): void;
}) {
  const removals: (() => void)[] = [];
  let claimed: number | null = null;
  const listen = (node: EventTarget, type: string, handler: (event: any) => void) => {
    node.addEventListener(type, handler, true);
    removals.push(() => node.removeEventListener(type, handler, true));
  };
  const clear = (reason: string) => {
    claimed = null;
    options.selection.clear(reason);
  };
  const origin = (event: Event) => event.composedPath?.()[0] ?? event.target;
  const pointer = (event: PointerEvent): ObjectSelectionPointer => ({
    ...options.point(event),
    trusted: event.isTrusted,
    onCanvas: origin(event) === options.canvas,
    primary: event.isPrimary,
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    button: event.button,
    defaultPrevented: event.defaultPrevented,
    clientX: event.clientX,
    clientY: event.clientY,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
  });
  listen(options.document, 'pointerdown', (event: PointerEvent) => {
    if (origin(event) !== options.canvas) {
      if (options.retainPropertiesControl?.(event) || options.retainContextMenu?.(event)) return;
      clear('outside-pointer');
    }
  });
  listen(options.canvas, 'pointerdown', (event: PointerEvent) => {
    claimed = options.selection.pointerDown(pointer(event)) ? event.pointerId : null;
    if (claimed !== null) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });
  listen(options.document, 'pointermove', (event: PointerEvent) => {
    const press = options.selection.pointerMove(event);
    if (!press) return;
    claimed = null;
    options.drag?.(press, event);
  });
  listen(options.document, 'pointerup', (event: PointerEvent) => {
    if (claimed === null) return;
    const ours = claimed === event.pointerId && origin(event) === options.canvas;
    claimed = null;
    if (!ours) {
      clear('outside-up');
      return;
    }
    const input = pointer(event);
    event.preventDefault();
    event.stopImmediatePropagation();
    // Preserve earlier cancellation; only our own preventDefault is excluded.
    void options.selection.pointerUp(input);
  });
  listen(options.document, 'pointercancel', () => clear('pointer-cancel'));
  listen(options.document, 'focusin', (event: FocusEvent) => {
    if (origin(event) !== options.canvas && !options.retainContextMenu?.(event)) clear('focus');
  });
  const keydown = (event: KeyboardEvent) => {
    const onCanvas = origin(event) === options.canvas;
    const ours = onCanvas || origin(event) === options.input;
    const key = {
      ...event,
      trusted: event.isTrusted,
      onCanvas,
      key: event.key,
      keyCode: event.keyCode,
      defaultPrevented: event.defaultPrevented,
      repeat: event.repeat,
      isComposing: event.isComposing,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
    };
    if (ours && options.selection.quarantinePendingKey(key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (
      options.selection.keyDown({
        trusted: event.isTrusted,
        onCanvas: origin(event) === options.canvas,
        key: event.key,
        keyCode: event.keyCode,
        repeat: event.repeat,
        isComposing: event.isComposing,
        defaultPrevented: event.defaultPrevented,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        altGraph: event.getModifierState?.('AltGraph') === true,
        shiftKey: event.shiftKey,
      })
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  listen(options.canvas, 'keydown', keydown);
  listen(options.input, 'keydown', keydown);
  // The old textarea can retain focus between down and the asynchronous clear.
  // Its beforeinput is never admitted while this host owns an unresolved intent.
  listen(options.document, 'beforeinput', (event: InputEvent) => {
    if (origin(event) === options.input && options.selection.pendingInput()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      clear('pending-beforeinput');
    }
  });
  for (const type of ['beforeinput', 'input', 'compositionstart', 'compositionend', 'paste', 'cut'])
    listen(options.document, type, () => clear(type));
  listen(options.document, 'selectionchange', () => {
    const value = options.document.getSelection?.();
    if (value && !value.isCollapsed) clear('dom-text-selection');
  });
  listen(options.document, 'beforetoggle', (event: Event) => {
    if ((event.target as Element)?.tagName === 'DIALOG') clear('modal');
  });
  listen(options.viewport, 'scroll', (event: Event) => {
    // The hidden input can scroll itself while its committed text is reset.
    if (event.target !== options.viewport) return;
    claimed = null;
    options.selection.scrolled();
  });
  const view = options.document.defaultView;
  if (view)
    listen(view, 'blur', (event: FocusEvent) => {
      // Capture also sees descendant blur during our own input-to-canvas handoff.
      if (event.target === view) clear('window-blur');
    });
  return () => {
    clear('detach');
    for (const remove of removals.splice(0)) remove();
  };
}
