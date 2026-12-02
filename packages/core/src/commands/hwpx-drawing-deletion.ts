import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

export type HwpxDrawingDeletionTarget = Readonly<{
  kind: 'drawing';
  section: number;
  drawingNode: number;
}>;
declare const drawingDeletionCapture: unique symbol;
export type HwpxDrawingDeletionCapture = Readonly<{ [drawingDeletionCapture]: true }>;

export type Hwp5DrawingDeletionTarget = HwpxDrawingDeletionTarget;
export type Hwp5DrawingDeletionCapture = HwpxDrawingDeletionCapture;

function isDrawingDeletionAvailable(state: EditorState, format: 'hwp5' | 'hwpx'): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + 'DrawingDeletionAvailable'] === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}

export function isHwpxDrawingDeletionAvailable(state: EditorState): boolean {
  return isDrawingDeletionAvailable(state, 'hwpx');
}

export function isHwp5DrawingDeletionAvailable(state: EditorState): boolean {
  return isDrawingDeletionAvailable(state, 'hwp5');
}

export type Hwp5DrawingProjectionRow = Readonly<{
  section?: number;
  drawingNode?: number;
  controlNode?: number;
  source?: { group_context?: unknown };
}>;

export type Hwp5DrawingRootRow = Readonly<{
  section?: number;
  componentNode?: number;
  controlNode?: number;
  source?: { kind_id?: number; component_node?: number; control_node?: number };
  anchor?: { component_node?: number; control_node?: number };
}>;

export function matchesHwp5DrawingDeletionProjection(
  drawings: readonly Hwp5DrawingProjectionRow[],
  roots: readonly Hwp5DrawingRootRow[],
  target: Hwp5DrawingDeletionTarget,
): boolean {
  const candidates = drawings.filter(
    (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
  );
  const rootCandidates = roots.filter(
    (row) => row?.section === target.section && row.componentNode === target.drawingNode,
  );
  if (candidates.length !== 1 || rootCandidates.length !== 1) return false;
  const [drawing] = candidates;
  const [root] = rootCandidates;
  return (
    drawing.source?.group_context === null &&
    root.source?.kind_id === 0x24726563 &&
    typeof root.controlNode === 'number' &&
    Number.isInteger(root.controlNode) &&
    root.controlNode >= 0 &&
    root.controlNode <= 0xffffffff &&
    root.controlNode !== target.drawingNode &&
    drawing.controlNode === root.controlNode &&
    root.source.component_node === target.drawingNode &&
    root.source.control_node === root.controlNode &&
    root.anchor?.component_node === target.drawingNode &&
    root.anchor.control_node === root.controlNode
  );
}

export interface HwpxDrawingDeletionProjection {
  readonly rectangles?: readonly {
    section?: number;
    drawingNode?: number;
    anchorNode?: number;
    source?: { group_context?: unknown };
  }[];
  readonly lines?: readonly {
    section?: number;
    lineNode?: number;
    anchorNode?: number | null;
    state?: string;
    groupContext?: unknown;
  }[];
  readonly ellipses?: readonly {
    section?: number;
    source?: {
      node?: number;
      owner?: { anchor_node?: number };
      common?: { group_context?: unknown };
      geometry?: { has_arc_properties?: string | null; arc_type?: string | null };
    };
  }[];
}

export function matchesHwpxDrawingDeletionProjection(
  content: HwpxDrawingDeletionProjection | undefined,
  target: HwpxDrawingDeletionTarget,
): boolean {
  const { rectangles = [], lines = [], ellipses = [] } = content ?? {};
  if (!Array.isArray(rectangles) || !Array.isArray(lines) || !Array.isArray(ellipses)) return false;
  const rects = rectangles.filter(
    (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
  );
  const segments = lines.filter(
    (row) => row?.section === target.section && row.lineNode === target.drawingNode,
  );
  const ovals = ellipses.filter(
    (row) => row?.section === target.section && row.source?.node === target.drawingNode,
  );
  if (rects.length + segments.length + ovals.length !== 1) return false;

  const [rect] = rects;
  if (rect) return rect.anchorNode === target.drawingNode && rect.source?.group_context === null;

  const [line] = segments;
  if (line)
    return (
      line.anchorNode === target.drawingNode &&
      line.groupContext == null &&
      (line.state === 'located' || line.state === 'reference_located')
    );

  const source = ovals[0]?.source;
  return (
    source?.owner?.anchor_node === target.drawingNode &&
    source.common?.group_context === null &&
    source.geometry?.has_arc_properties === '0' &&
    source.geometry.arc_type === 'NORMAL'
  );
}

export function createHwpxDrawingDeletionEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxDrawingDeletion'
    | 'isHwpxDrawingDeletionCurrent'
    | 'applyHwpxDrawingDeletion'
    | 'releaseHwpxDrawingDeletion'
  >,
) {
  return {
    available: () => isHwpxDrawingDeletionAvailable(editor.getEditorState()),
    capture: editor.captureHwpxDrawingDeletion,
    current: editor.isHwpxDrawingDeletionCurrent,
    apply: editor.applyHwpxDrawingDeletion,
    release: editor.releaseHwpxDrawingDeletion,
  };
}

export function createHwp5DrawingDeletionEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5DrawingDeletion'
    | 'isHwp5DrawingDeletionCurrent'
    | 'applyHwp5DrawingDeletion'
    | 'releaseHwp5DrawingDeletion'
  >,
) {
  return {
    available: () => isHwp5DrawingDeletionAvailable(editor.getEditorState()),
    capture: editor.captureHwp5DrawingDeletion,
    current: editor.isHwp5DrawingDeletionCurrent,
    apply: editor.applyHwp5DrawingDeletion,
    release: editor.releaseHwp5DrawingDeletion,
  };
}
