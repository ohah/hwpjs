import { createDrawingPropertiesObservationQuery } from '../../../../web/preview/drawing-observation.mjs';
import {
  drawingSolidFill,
  groupedBareDrawingSolidFill,
} from '../../../../web/preview/drawing-solid-fill.mjs';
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

export type DrawingOutlineWidthTarget = HwpxDrawingOutlineColorTarget;
export type DrawingOutlineWidthChange = Readonly<{ expectedWidth: number; width: number }>;
declare const drawingOutlineWidthCapture: unique symbol;
export type DrawingOutlineWidthCapture = Readonly<{
  [drawingOutlineWidthCapture]: true;
  width: number;
  maxWidth: number;
}>;

export type DrawingOutlineStyleTarget = HwpxDrawingOutlineColorTarget;
export type DrawingOutlineStyleValue = 'solid' | 'dash' | 'dot' | 'dash-dot' | 'dash-dot-dot';
export type DrawingOutlineStyleChange = Readonly<{
  expectedStyle: DrawingOutlineStyleValue;
  style: DrawingOutlineStyleValue;
}>;
declare const drawingOutlineStyleCapture: unique symbol;
export type DrawingOutlineStyleCapture = Readonly<{
  [drawingOutlineStyleCapture]: true;
  style: DrawingOutlineStyleValue;
}>;

export type DrawingStrokePart = 'outline-color' | 'fill-color' | 'outline-width' | 'outline-style';
export function isDrawingStrokeEditAvailable(
  state: EditorState,
  format: 'hwpx' | 'hwp5',
  part: DrawingStrokePart,
): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  const capability = {
    'outline-color': 'DrawingOutlineColorAvailable',
    'fill-color': 'DrawingFillColorAvailable',
    'outline-width': 'DrawingOutlineWidthAvailable',
    'outline-style': 'DrawingOutlineStyleAvailable',
  }[part];
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + capability] === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}
type Stroke = { color?: number | null; width?: number | null; style?: number | null };
type OutlineStroke = { stroke?: Stroke };
type RectangleOutlineProjection = Omit<Hwp5DrawingProjectionRow, 'source'> & {
  source?: NonNullable<Hwp5DrawingProjectionRow['source']> & OutlineStroke;
};
export type HwpxDrawingOutlineColorProjection = Omit<
  HwpxDrawingDeletionProjection,
  'lines' | 'rectangles'
> & {
  rectangles?: readonly (NonNullable<HwpxDrawingDeletionProjection['rectangles']>[number] &
    RectangleOutlineProjection)[];
  lines?: readonly (NonNullable<HwpxDrawingDeletionProjection['lines']>[number] & OutlineStroke)[];
};
export type Hwp5DrawingOutlineColorProjection = Omit<Hwp5DrawingDeletionProjection, 'lines'> & {
  drawings?: readonly RectangleOutlineProjection[];
  hwp5Drawings?: readonly Hwp5DrawingRootRow[];
  lines?: readonly (NonNullable<Hwp5DrawingDeletionProjection['lines']>[number] & OutlineStroke)[];
};
export function projectedHwp5DrawingOutlineColor(
  content: Hwp5DrawingOutlineColorProjection | undefined,
  target: HwpxDrawingOutlineColorTarget,
  channel: 'color' | 'width' | 'style' = 'color',
): number | null {
  if (
    !Array.isArray(content?.hwp5Drawings) ||
    !matchesHwp5DrawingDeletionProjection(content.drawings, content.hwp5Drawings, target, content)
  )
    return null;
  const root = content.hwp5Drawings.find(
    (row) => row?.section === target.section && row.componentNode === target.drawingNode,
  );
  if (root?.source?.kind_id === 0x24726563 && channel === 'color') {
    const rectangle = content.drawings?.find(
      (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
    );
    return projectedBareRectangleOutlineColor(content, target, rectangle);
  }
  if (root?.source?.kind_id !== 0x246c696e) return null;
  const line = content.lines?.find(
    (row) => row?.section === target.section && row.anchorNode === target.drawingNode,
  );
  return line?.state === 'located' ? visibleStrokeValue(line.stroke, channel) : null;
}
export function projectedHwpxDrawingOutlineColor(
  content: HwpxDrawingOutlineColorProjection | undefined,
  target: HwpxDrawingOutlineColorTarget,
  channel: 'color' | 'width' | 'style' = 'color',
): number | null {
  if (!content || !matchesHwpxDrawingDeletionProjection(content, target)) return null;
  const rectangle = content.rectangles?.find(
    (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
  );
  if (rectangle)
    return channel === 'color'
      ? projectedBareRectangleOutlineColor(content, target, rectangle)
      : null;
  const line = content.lines?.find(
    (row) => row?.section === target.section && row.lineNode === target.drawingNode,
  );
  return line?.state === 'located' ? visibleStrokeValue(line.stroke, channel) : null;
}
function projectedBareRectangleOutlineColor(
  content: HwpxDrawingOutlineColorProjection | Hwp5DrawingOutlineColorProjection,
  { section, drawingNode }: HwpxDrawingOutlineColorTarget,
  rectangle: RectangleOutlineProjection | undefined,
): number | null {
  if (!rectangle) return null;
  const observation = createDrawingPropertiesObservationQuery(content).get(section, drawingNode);
  if (observation?.geometryOnly !== true || observation.row !== rectangle) return null;
  return visibleStrokeValue(rectangle.source?.stroke, 'color');
}

function visibleStrokeValue(
  stroke: Stroke | undefined,
  channel: 'color' | 'width' | 'style',
): number | null {
  const { color, width, style } = stroke ?? {};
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
    ? { color, width, style }[channel]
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
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwpx', 'outline-color'),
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
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwp5', 'outline-color'),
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
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwpx', 'fill-color'),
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
  const grouped = groupedBareDrawingSolidFill(content, target);
  if (grouped) return Number.parseInt(grouped.fill.color.slice(1), 16);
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
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwp5', 'fill-color'),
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
  const grouped = groupedBareDrawingSolidFill(content, target);
  if (grouped) return Number.parseInt(grouped.fill.color.slice(1), 16);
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

export function createHwpxDrawingOutlineWidthEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxDrawingOutlineWidth'
    | 'isHwpxDrawingOutlineWidthCurrent'
    | 'applyHwpxDrawingOutlineWidth'
    | 'releaseHwpxDrawingOutlineWidth'
  >,
) {
  return {
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwpx', 'outline-width'),
    capture: editor.captureHwpxDrawingOutlineWidth,
    current: editor.isHwpxDrawingOutlineWidthCurrent,
    apply: editor.applyHwpxDrawingOutlineWidth,
    release: editor.releaseHwpxDrawingOutlineWidth,
  };
}

export function createHwp5DrawingOutlineWidthEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5DrawingOutlineWidth'
    | 'isHwp5DrawingOutlineWidthCurrent'
    | 'applyHwp5DrawingOutlineWidth'
    | 'releaseHwp5DrawingOutlineWidth'
  >,
) {
  return {
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwp5', 'outline-width'),
    capture: editor.captureHwp5DrawingOutlineWidth,
    current: editor.isHwp5DrawingOutlineWidthCurrent,
    apply: editor.applyHwp5DrawingOutlineWidth,
    release: editor.releaseHwp5DrawingOutlineWidth,
  };
}

export type HwpxDrawingOutlineWidthTarget = DrawingOutlineWidthTarget;
export type Hwp5DrawingOutlineWidthTarget = DrawingOutlineWidthTarget;
export type HwpxDrawingOutlineWidthCapture = DrawingOutlineWidthCapture;
export type Hwp5DrawingOutlineWidthCapture = DrawingOutlineWidthCapture;
export type HwpxDrawingOutlineWidthChange = DrawingOutlineWidthChange;
export type Hwp5DrawingOutlineWidthChange = DrawingOutlineWidthChange;

export function createHwpxDrawingOutlineStyleEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxDrawingOutlineStyle'
    | 'isHwpxDrawingOutlineStyleCurrent'
    | 'applyHwpxDrawingOutlineStyle'
    | 'releaseHwpxDrawingOutlineStyle'
  >,
) {
  return {
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwpx', 'outline-style'),
    capture: editor.captureHwpxDrawingOutlineStyle,
    current: editor.isHwpxDrawingOutlineStyleCurrent,
    apply: editor.applyHwpxDrawingOutlineStyle,
    release: editor.releaseHwpxDrawingOutlineStyle,
  };
}

export function createHwp5DrawingOutlineStyleEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5DrawingOutlineStyle'
    | 'isHwp5DrawingOutlineStyleCurrent'
    | 'applyHwp5DrawingOutlineStyle'
    | 'releaseHwp5DrawingOutlineStyle'
  >,
) {
  return {
    available: () => isDrawingStrokeEditAvailable(editor.getEditorState(), 'hwp5', 'outline-style'),
    capture: editor.captureHwp5DrawingOutlineStyle,
    current: editor.isHwp5DrawingOutlineStyleCurrent,
    apply: editor.applyHwp5DrawingOutlineStyle,
    release: editor.releaseHwp5DrawingOutlineStyle,
  };
}

export type HwpxDrawingOutlineStyleTarget = DrawingOutlineStyleTarget;
export type Hwp5DrawingOutlineStyleTarget = DrawingOutlineStyleTarget;
export type HwpxDrawingOutlineStyleCapture = DrawingOutlineStyleCapture;
export type Hwp5DrawingOutlineStyleCapture = DrawingOutlineStyleCapture;
export type HwpxDrawingOutlineStyleChange = DrawingOutlineStyleChange;
export type Hwp5DrawingOutlineStyleChange = DrawingOutlineStyleChange;
