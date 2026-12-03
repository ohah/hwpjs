import { drawingSolidFill } from '../../../../web/preview/drawing-solid-fill.mjs';
import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import {
  matchesHwpxDrawingDeletionProjection,
  matchesHwp5DrawingDeletionProjection,
  type Hwp5DrawingDeletionProjection,
  type Hwp5DrawingProjectionRow,
  type Hwp5DrawingRootRow,
  type HwpxDrawingDeletionProjection,
  type HwpxDrawingDeletionTarget,
} from './hwpx-drawing-deletion.ts';
export type HwpxDrawingOutlineColorTarget = HwpxDrawingDeletionTarget;
export type HwpxDrawingOutlineColorChange = Readonly<{
  expectedColorRgb: number;
  colorRgb: number;
}>;
declare const drawingOutlineColorCapture: unique symbol;
export type HwpxDrawingOutlineColorCapture = Readonly<{
  [drawingOutlineColorCapture]: true;
  colorRgb: number;
}>;

export function isDrawingOutlineColorAvailable(
  state: EditorState,
  format: 'hwpx' | 'hwp5',
  fill = false,
): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + (fill ? 'DrawingFillColorAvailable' : 'DrawingOutlineColorAvailable')] ===
      true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}
type OutlineStroke = {
  stroke?: { color?: number | null; width?: number | null; style?: number | null };
};
export type HwpxDrawingOutlineColorProjection = HwpxDrawingDeletionProjection & {
  lines?: readonly (NonNullable<HwpxDrawingDeletionProjection['lines']>[number] & OutlineStroke)[];
};
export type Hwp5DrawingOutlineColorProjection = Hwp5DrawingDeletionProjection & {
  drawings?: readonly Hwp5DrawingProjectionRow[];
  hwp5Drawings?: readonly Hwp5DrawingRootRow[];
  lines?: readonly (NonNullable<Hwp5DrawingDeletionProjection['lines']>[number] & OutlineStroke)[];
};
export function projectedHwp5DrawingOutlineColor(
  content: Hwp5DrawingOutlineColorProjection | undefined,
  target: HwpxDrawingOutlineColorTarget,
): number | null {
  if (
    !Array.isArray(content?.hwp5Drawings) ||
    !Array.isArray(content.lines) ||
    !matchesHwp5DrawingDeletionProjection(content.drawings, content.hwp5Drawings, target, content)
  )
    return null;
  const root = content.hwp5Drawings.find(
    (row) => row?.section === target.section && row.componentNode === target.drawingNode,
  );
  if (root?.source?.kind_id !== 0x246c696e) return null;
  const line = content.lines.find(
    (row) => row?.section === target.section && row.anchorNode === target.drawingNode,
  );
  return visibleColor(line);
}
export function projectedHwpxDrawingOutlineColor(
  content: HwpxDrawingOutlineColorProjection | undefined,
  target: HwpxDrawingOutlineColorTarget,
): number | null {
  if (!matchesHwpxDrawingDeletionProjection(content, target) || !Array.isArray(content?.lines))
    return null;
  const line = content.lines.find(
    (row) => row?.section === target.section && row.lineNode === target.drawingNode,
  );
  return visibleColor(line);
}
function visibleColor(line: (OutlineStroke & { state?: string }) | undefined): number | null {
  if (line?.state !== 'located') return null;
  const { color, width, style } = line.stroke ?? {};
  return typeof color === 'number' &&
    Number.isSafeInteger(color) &&
    color >= 0 &&
    color <= 0xffffff &&
    typeof width === 'number' &&
    Number.isSafeInteger(width) &&
    width > 0 &&
    width <= 0xffffffff &&
    typeof style === 'number' &&
    Number.isSafeInteger(style) &&
    style >= 1 &&
    style <= 5
    ? color
    : null;
}
export function createHwpxDrawingOutlineColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxDrawingOutlineColor'
    | 'isHwpxDrawingOutlineColorCurrent'
    | 'applyHwpxDrawingOutlineColor'
    | 'releaseHwpxDrawingOutlineColor'
  >,
) {
  return {
    available: () => isDrawingOutlineColorAvailable(editor.getEditorState(), 'hwpx'),
    capture: editor.captureHwpxDrawingOutlineColor,
    current: editor.isHwpxDrawingOutlineColorCurrent,
    apply: editor.applyHwpxDrawingOutlineColor,
    release: editor.releaseHwpxDrawingOutlineColor,
  };
}

export function createHwp5DrawingOutlineColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5DrawingOutlineColor'
    | 'isHwp5DrawingOutlineColorCurrent'
    | 'applyHwp5DrawingOutlineColor'
    | 'releaseHwp5DrawingOutlineColor'
  >,
) {
  return {
    available: () => isDrawingOutlineColorAvailable(editor.getEditorState(), 'hwp5'),
    capture: editor.captureHwp5DrawingOutlineColor,
    current: editor.isHwp5DrawingOutlineColorCurrent,
    apply: editor.applyHwp5DrawingOutlineColor,
    release: editor.releaseHwp5DrawingOutlineColor,
  };
}

export type Hwp5DrawingOutlineColorTarget = HwpxDrawingOutlineColorTarget;
export type Hwp5DrawingOutlineColorCapture = HwpxDrawingOutlineColorCapture;
export type Hwp5DrawingOutlineColorChange = HwpxDrawingOutlineColorChange;

export function createHwpxDrawingFillColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxDrawingFillColor'
    | 'isHwpxDrawingFillColorCurrent'
    | 'applyHwpxDrawingFillColor'
    | 'releaseHwpxDrawingFillColor'
  >,
) {
  return {
    available: () => isDrawingOutlineColorAvailable(editor.getEditorState(), 'hwpx', true),
    capture: editor.captureHwpxDrawingFillColor,
    current: editor.isHwpxDrawingFillColorCurrent,
    apply: editor.applyHwpxDrawingFillColor,
    release: editor.releaseHwpxDrawingFillColor,
  };
}

export type HwpxDrawingFillColorTarget = HwpxDrawingOutlineColorTarget;
export type HwpxDrawingFillColorCapture = HwpxDrawingOutlineColorCapture;
export type HwpxDrawingFillColorChange = HwpxDrawingOutlineColorChange;

export type HwpxDrawingFillColorProjection = HwpxDrawingDeletionProjection & {
  drawings?: readonly { section?: number; drawingNode?: number }[];
  rectangles?: readonly (NonNullable<HwpxDrawingDeletionProjection['rectangles']>[number] & {
    source?: { group_context?: unknown; paint?: { fill_node?: number | null } };
  })[];
};
export function projectedHwpxDrawingFillColor(
  content: HwpxDrawingFillColorProjection | undefined,
  target: HwpxDrawingFillColorTarget,
): number | null {
  if (
    !matchesHwpxDrawingDeletionProjection(content, target) ||
    !Array.isArray(content?.rectangles) ||
    !Array.isArray(content.drawings)
  )
    return null;
  const same = (row: { section?: number; drawingNode?: number }) =>
    row?.section === target.section && row.drawingNode === target.drawingNode;
  const rectangle = content.rectangles.find(same);
  if (
    !rectangle ||
    !Number.isSafeInteger(rectangle.source?.paint?.fill_node) ||
    content.drawings.some(same)
  )
    return null;
  const fill = drawingSolidFill(content, rectangle);
  return fill.state === 'solid' ? Number.parseInt(fill.color.slice(1), 16) : null;
}

export function createHwp5DrawingFillColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5DrawingFillColor'
    | 'isHwp5DrawingFillColorCurrent'
    | 'applyHwp5DrawingFillColor'
    | 'releaseHwp5DrawingFillColor'
  >,
) {
  return {
    available: () => isDrawingOutlineColorAvailable(editor.getEditorState(), 'hwp5', true),
    capture: editor.captureHwp5DrawingFillColor,
    current: editor.isHwp5DrawingFillColorCurrent,
    apply: editor.applyHwp5DrawingFillColor,
    release: editor.releaseHwp5DrawingFillColor,
  };
}

export type Hwp5DrawingFillColorTarget = HwpxDrawingFillColorTarget;
export type Hwp5DrawingFillColorCapture = HwpxDrawingFillColorCapture;
export type Hwp5DrawingFillColorChange = HwpxDrawingFillColorChange;
export type Hwp5DrawingFillColorProjection = Hwp5DrawingOutlineColorProjection & {
  drawings?: readonly (Hwp5DrawingProjectionRow & {
    source?: { group_context?: unknown; text?: unknown; caption?: unknown };
    fillPlan?: { state?: string; color?: string };
  })[];
};
export function projectedHwp5DrawingFillColor(
  content: Hwp5DrawingFillColorProjection | undefined,
  target: Hwp5DrawingFillColorTarget,
): number | null {
  if (
    !Array.isArray(content?.hwp5Drawings) ||
    !Array.isArray(content.drawings) ||
    !matchesHwp5DrawingDeletionProjection(content.drawings, content.hwp5Drawings, target)
  )
    return null;
  const root = content.hwp5Drawings.find(
    (row) => row?.section === target.section && row.componentNode === target.drawingNode,
  );
  if (root?.source?.kind_id !== 0x24726563) return null;
  const drawing = content.drawings.find(
    (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
  );
  const fill = drawing?.fillPlan;
  return drawing?.source?.text === null &&
    drawing.source.caption === null &&
    fill?.state === 'solid' &&
    typeof fill.color === 'string' &&
    /^#[a-f0-9]{6}$/iu.test(fill.color)
    ? Number.parseInt(fill.color.slice(1), 16)
    : null;
}
