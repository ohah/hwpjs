import {
  matchesHwp5DrawingDeletionProjection,
  type Hwp5DrawingProjectionRow,
  type Hwp5DrawingRootRow,
} from './hwpx-drawing-deletion.ts';
import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { HwpxDrawingDeletionTarget } from './hwpx-drawing-deletion.ts';

export type HwpxTextboxInnerInsetsTarget = HwpxDrawingDeletionTarget;
export type HwpxTextboxInnerInsetsMargins = Readonly<{
  left: number;
  right: number;
  top: number;
  bottom: number;
}>;
export type HwpxTextboxInnerInsetsChange = Readonly<{
  expected: HwpxTextboxInnerInsetsMargins;
  margins: HwpxTextboxInnerInsetsMargins;
}>;
declare const textboxInnerInsetsCapture: unique symbol;
export type HwpxTextboxInnerInsetsCapture = Readonly<{
  [textboxInnerInsetsCapture]: true;
  margins: HwpxTextboxInnerInsetsMargins;
  width: number;
  height: number;
}>;

export function isTextboxInnerInsetsAvailable(
  state: EditorState,
  format: 'hwpx' | 'hwp5',
): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + 'TextboxInnerInsetsAvailable'] === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}

type TextboxProjectionRow = {
  section?: number;
  drawingNode?: number;
  hostParagraph?: number;
  anchorUnit?: number;
  plainUnlinkedGroupText?: boolean;
  source?: {
    group_context?: { root_anchor?: number; parent_container?: number; depth?: number } | null;
    drawing_node?: number;
    text?: { node?: number; list_node?: number } | null;
  };
};
export interface HwpxTextboxInnerInsetsProjection {
  readonly rectangles?: readonly (TextboxProjectionRow & { anchorNode?: number })[];
  readonly drawings?: readonly TextboxProjectionRow[];
  readonly paragraphs?: readonly {
    section?: number;
    paragraph?: number;
    clipped?: boolean;
    text?: string;
    drawingText?: { drawingNode?: number; listNode?: number; textNode?: number };
  }[];
}
export function matchesHwpxTextboxInnerInsetsProjection(
  content: HwpxTextboxInnerInsetsProjection | undefined,
  target: HwpxTextboxInnerInsetsTarget,
): boolean {
  if (!Array.isArray(content?.rectangles) || !Array.isArray(content.drawings)) return false;
  const matches = (row: TextboxProjectionRow) =>
    row?.section === target.section && row.drawingNode === target.drawingNode;
  const rectangles = content.rectangles.filter(matches);
  const drawings = content.drawings.filter(matches);
  if (rectangles.length !== 1 || drawings.length !== 1) return false;
  const [rectangle] = rectangles;
  const [drawing] = drawings;
  const group = drawing.source?.group_context;
  if (group) {
    const { text } = drawing.source!;
    const body = content.paragraphs?.filter(
      (row) =>
        row.section === target.section && row.drawingText?.drawingNode === target.drawingNode,
    );
    const host = content.paragraphs?.filter(
      (row) => row.section === target.section && row.paragraph === drawing.hostParagraph,
    );
    return (
      drawing.plainUnlinkedGroupText === true &&
      group.depth === 2 &&
      group.root_anchor === rectangle.anchorNode &&
      rectangle.hostParagraph === drawing.hostParagraph &&
      rectangle.anchorUnit === drawing.anchorUnit &&
      drawing.source?.drawing_node === target.drawingNode &&
      typeof drawing.anchorUnit === 'number' &&
      host?.length === 1 &&
      host[0].clipped !== true &&
      host[0].text?.[drawing.anchorUnit] === '\ufffc' &&
      body?.length === 1 &&
      body[0].clipped !== true &&
      !!text &&
      body[0].drawingText?.listNode === text.list_node &&
      body[0].drawingText?.textNode === text.node
    );
  }
  return (
    rectangle.anchorNode === target.drawingNode &&
    rectangle.source?.group_context === null &&
    drawing.source?.drawing_node === target.drawingNode &&
    drawing.source.group_context === null &&
    drawing.source.text !== null &&
    typeof drawing.source.text === 'object' &&
    Number.isSafeInteger(rectangle.hostParagraph) &&
    rectangle.hostParagraph >= 0 &&
    rectangle.hostParagraph === drawing.hostParagraph &&
    Number.isSafeInteger(rectangle.anchorUnit) &&
    rectangle.anchorUnit >= 0 &&
    rectangle.anchorUnit === drawing.anchorUnit
  );
}

type Hwp5TextboxRow = Hwp5DrawingProjectionRow & {
  hostParagraph?: number;
  anchorUnit?: number;
  groupedTextboxInsetsSource?: boolean;
  source?: {
    group_context?: { root_anchor?: number; parent_container?: number; depth?: number } | null;
    text?: { list_node?: number } | null;
  };
};
export interface Hwp5TextboxInnerInsetsProjection {
  readonly drawings?: readonly Hwp5TextboxRow[];
  readonly hwp5Drawings?: readonly Hwp5DrawingRootRow[];
  readonly hwp5DrawingBodies?: readonly {
    section?: number;
    kind?: string;
    ownerNode?: number;
    controlNode?: number;
    listNode?: number;
    groupTextPrintProof?: {
      control_node?: number;
      root_node?: number;
      parent_container_node?: number;
      owner_node?: number;
      list_node?: number;
      plain_unlinked_group_text?: boolean;
    };
    source?: { kind?: string; owner_node?: number; control_node?: number; list_node?: number };
  }[];
}
export function matchesHwp5TextboxInnerInsetsProjection(
  content: Hwp5TextboxInnerInsetsProjection | undefined,
  target: HwpxTextboxInnerInsetsTarget,
): boolean {
  if (
    !Array.isArray(content?.hwp5Drawings) ||
    !Array.isArray(content.drawings) ||
    !Array.isArray(content.hwp5DrawingBodies)
  )
    return false;
  const { drawings, hwp5Drawings, hwp5DrawingBodies } = content;
  const { section, drawingNode } = target;
  const matches = drawings.filter(
    (row) => row?.section === section && row.drawingNode === drawingNode,
  );
  if (matches.length !== 1) return false;
  const [drawing] = matches;
  const group = drawing.source?.group_context;
  const roots = hwp5Drawings.filter(
    (row) => row?.section === section && row.componentNode === (group?.root_anchor ?? drawingNode),
  );
  if (roots.length !== 1) return false;
  const [root] = roots;
  if (group) {
    if (
      drawing.groupedTextboxInsetsSource !== true ||
      group.depth !== 2 ||
      root.source?.kind_id !== 0x24636f6e
    )
      return false;
  } else if (
    root.source?.kind_id !== 0x24726563 ||
    !matchesHwp5DrawingDeletionProjection(drawings, hwp5Drawings, target)
  )
    return false;
  const list = drawing?.source?.text?.list_node;
  if (
    !Number.isSafeInteger(list) ||
    list < 0 ||
    !Number.isSafeInteger(drawing.hostParagraph) ||
    drawing.hostParagraph < 0 ||
    !Number.isSafeInteger(drawing.anchorUnit) ||
    drawing.anchorUnit < 0 ||
    drawing.hostParagraph !== root.hostParagraph ||
    drawing.anchorUnit !== root.anchorUnit
  )
    return false;
  const bodies = hwp5DrawingBodies.filter(
    (row) => row?.section === section && row.ownerNode === drawingNode && row.kind === 'body',
  );
  const body = bodies[0];
  const proof = body?.groupTextPrintProof;
  if (
    group &&
    (proof?.plain_unlinked_group_text !== true ||
      proof.control_node !== root.controlNode ||
      proof.root_node !== root.componentNode ||
      proof.parent_container_node !== group.parent_container ||
      proof.owner_node !== drawingNode ||
      proof.list_node !== list)
  )
    return false;
  return (
    bodies.length === 1 &&
    body.controlNode === root.controlNode &&
    body.listNode === list &&
    body.source?.kind === 'body' &&
    body.source.owner_node === drawingNode &&
    body.source.control_node === root.controlNode &&
    body.source.list_node === list
  );
}

export function createHwpxTextboxInnerInsetsEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxTextboxInnerInsets'
    | 'isHwpxTextboxInnerInsetsCurrent'
    | 'applyHwpxTextboxInnerInsets'
    | 'releaseHwpxTextboxInnerInsets'
  >,
) {
  return {
    available: () => isTextboxInnerInsetsAvailable(editor.getEditorState(), 'hwpx'),
    capture: editor.captureHwpxTextboxInnerInsets,
    current: editor.isHwpxTextboxInnerInsetsCurrent,
    apply: editor.applyHwpxTextboxInnerInsets,
    release: editor.releaseHwpxTextboxInnerInsets,
  };
}

export function createHwp5TextboxInnerInsetsEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5TextboxInnerInsets'
    | 'isHwp5TextboxInnerInsetsCurrent'
    | 'applyHwp5TextboxInnerInsets'
    | 'releaseHwp5TextboxInnerInsets'
  >,
) {
  return {
    available: () => isTextboxInnerInsetsAvailable(editor.getEditorState(), 'hwp5'),
    capture: editor.captureHwp5TextboxInnerInsets,
    current: editor.isHwp5TextboxInnerInsetsCurrent,
    apply: editor.applyHwp5TextboxInnerInsets,
    release: editor.releaseHwp5TextboxInnerInsets,
  };
}

export type Hwp5TextboxInnerInsetsTarget = HwpxTextboxInnerInsetsTarget;
export type Hwp5TextboxInnerInsetsCapture = HwpxTextboxInnerInsetsCapture;
export type Hwp5TextboxInnerInsetsChange = HwpxTextboxInnerInsetsChange;
export type Hwp5TextboxInnerInsetsMargins = HwpxTextboxInnerInsetsMargins;
