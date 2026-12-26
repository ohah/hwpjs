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
  hostParagraph?: number;
  anchorUnit?: number;
  source?: { kind_id?: number; component_node?: number; control_node?: number };
  anchor?: { component_node?: number; control_node?: number };
}>;

export interface Hwp5DrawingDeletionProjection {
  readonly polygons?: readonly {
    section?: number;
    drawingNode?: number;
    controlNode?: number;
    hostParagraph?: number;
    anchorUnit?: number;
    anchorNode?: number;
    source?: { group_context?: unknown; hwp5Polygon?: boolean };
  }[];
  readonly containers?: readonly {
    section?: number;
    containerNode?: number;
    hostParagraph?: number;
    anchorUnit?: number;
    source?: {
      container_node?: number;
      group_context?: unknown;
      component?: {
        component_node?: number;
        owner_node?: number;
        kind_id?: number;
        second_id?: number | null;
      };
    };
  }[];
  readonly lines?: readonly {
    section?: number;
    anchorNode?: number;
    lineNode?: number;
    state?: string;
    groupContext?: unknown;
    rawSource?: { component_node?: number; owner_node?: number; line_node?: number };
  }[];
  readonly hwp5DrawingComponents?: readonly {
    section?: number;
    component_node?: number;
    owner_node?: number;
    kind_id?: number;
    second_id?: number | null;
  }[];
}

export function matchesHwp5DrawingDeletionProjection(
  drawings: readonly Hwp5DrawingProjectionRow[] | undefined,
  roots: readonly Hwp5DrawingRootRow[],
  target: Hwp5DrawingDeletionTarget,
  content?: Hwp5DrawingDeletionProjection,
): boolean {
  const rootCandidates = roots.filter(
    (row) => row?.section === target.section && row.componentNode === target.drawingNode,
  );
  if (rootCandidates.length !== 1) return false;
  const [root] = rootCandidates;
  const control = root.controlNode;
  if (
    typeof control !== 'number' ||
    !Number.isInteger(control) ||
    control < 0 ||
    control > 0xffffffff ||
    control === target.drawingNode ||
    root.source?.component_node !== target.drawingNode ||
    root.source.control_node !== control ||
    root.anchor?.component_node !== target.drawingNode ||
    root.anchor.control_node !== control
  )
    return false;

  switch (root.source.kind_id) {
    case 0x24726563: {
      if (!Array.isArray(drawings)) return false;
      const candidates = drawings.filter(
        (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
      );
      return (
        candidates.length === 1 &&
        candidates[0].source?.group_context === null &&
        candidates[0].controlNode === control
      );
    }
    case 0x246c696e: {
      const lines = content?.lines;
      if (!Array.isArray(lines)) return false;
      const candidates = lines.filter(
        (row) => row?.section === target.section && row.anchorNode === target.drawingNode,
      );
      const line = candidates[0];
      return (
        candidates.length === 1 &&
        line.state === 'located' &&
        line.groupContext == null &&
        Number.isInteger(line.lineNode) &&
        line.lineNode > target.drawingNode &&
        line.lineNode <= 0xffffffff &&
        line.rawSource?.line_node === line.lineNode &&
        line.rawSource.component_node === target.drawingNode &&
        line.rawSource.owner_node === control
      );
    }
    case 0x24636f6e: {
      const containers = content?.containers;
      if (!Array.isArray(containers)) return false;
      const candidates = containers.filter(
        (row) => row?.section === target.section && row.containerNode === target.drawingNode,
      );
      const group = candidates[0];
      const component = group?.source?.component;
      return (
        candidates.length === 1 &&
        group.source?.container_node === target.drawingNode &&
        group.source.group_context === null &&
        Number.isSafeInteger(group.hostParagraph) &&
        group.hostParagraph >= 0 &&
        group.hostParagraph === root.hostParagraph &&
        Number.isSafeInteger(group.anchorUnit) &&
        group.anchorUnit >= 0 &&
        group.anchorUnit === root.anchorUnit &&
        component?.component_node === target.drawingNode &&
        component.owner_node === control &&
        component.kind_id === root.source.kind_id &&
        component.second_id === root.source.kind_id
      );
    }
    case 0x24656c6c:
    // An arc and a curve are shown as the polygon of the points on their lines.
    case 0x24617263:
    case 0x24637572:
    case 0x24706f6c: {
      if (root.source.kind_id !== 0x24656c6c) {
        const polygons = content?.polygons?.filter(
          (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
        );
        const polygon = polygons?.[0];
        if (
          polygons?.length !== 1 ||
          polygon?.source?.hwp5Polygon !== true ||
          polygon.source.group_context !== null ||
          polygon.anchorNode !== target.drawingNode ||
          polygon.controlNode !== control ||
          polygon.hostParagraph !== root.hostParagraph ||
          polygon.anchorUnit !== root.anchorUnit
        )
          return false;
      }
      const components = content?.hwp5DrawingComponents;
      if (!Array.isArray(components)) return false;
      const candidates = components.filter(
        (row) => row?.section === target.section && row.component_node === target.drawingNode,
      );
      // Native checks the ellipse leaf and rejects arcs and unsupported payloads.
      return (
        candidates.length === 1 &&
        candidates[0].owner_node === control &&
        candidates[0].kind_id === root.source.kind_id &&
        candidates[0].second_id === root.source.kind_id
      );
    }
    default:
      return false;
  }
}

export interface HwpxDrawingDeletionProjection {
  readonly polygons?: readonly {
    section?: number;
    drawingNode?: number;
    anchorNode?: number;
    source?: { group_context?: unknown; hwpxPolygon?: boolean };
  }[];
  readonly containers?: readonly {
    section?: number;
    containerNode?: number;
    hostParagraph?: number;
    anchorUnit?: number;
    source?: { container_node?: number; group_context?: unknown };
  }[];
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
  const {
    rectangles = [],
    lines = [],
    ellipses = [],
    containers = [],
    polygons = [],
  } = content ?? {};
  if (
    !Array.isArray(rectangles) ||
    !Array.isArray(lines) ||
    !Array.isArray(ellipses) ||
    !Array.isArray(containers) ||
    !Array.isArray(polygons)
  )
    return false;
  const rects = rectangles.filter(
    (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
  );
  const segments = lines.filter(
    (row) => row?.section === target.section && row.lineNode === target.drawingNode,
  );
  const ovals = ellipses.filter(
    (row) => row?.section === target.section && row.source?.node === target.drawingNode,
  );
  const groups = containers.filter(
    (row) => row?.section === target.section && row.containerNode === target.drawingNode,
  );
  const paths = polygons.filter(
    (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
  );
  if (rects.length + segments.length + ovals.length + groups.length + paths.length !== 1)
    return false;

  const [polygon] = paths;
  if (polygon)
    return (
      polygon.anchorNode === target.drawingNode &&
      polygon.source?.hwpxPolygon === true &&
      polygon.source.group_context === null
    );

  const [group] = groups;
  if (group)
    return (
      group.source?.container_node === target.drawingNode &&
      group.source.group_context === null &&
      Number.isSafeInteger(group.hostParagraph) &&
      group.hostParagraph >= 0 &&
      Number.isSafeInteger(group.anchorUnit) &&
      group.anchorUnit >= 0
    );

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
