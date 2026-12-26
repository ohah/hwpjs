// @ts-ignore Canonical HWP units.
import { hwpUnitPixels } from '../../../web/preview/hwp-units.mjs';
// @ts-ignore The definition as the lines are measured with it.
import { resolveTabDefinition } from '../../../web/preview/tab-definition-geometry.mjs';

export interface CanvasRulerTabs {
  /** From left to right, in HWPUNIT from the edge that `left` tells. */
  readonly stops: readonly Readonly<{
    position: number;
    align: 'left' | 'right' | 'center' | 'decimal';
    leader: 'none' | 'solid' | 'dash';
  }>[];
  readonly autoLeft: boolean;
  readonly autoRight: boolean;
}

/** Where the lines of the caret's paragraph begin and end, for a ruler above the page. */
export interface CanvasParagraphRuler {
  /** From the edge of the paper to the room of the text, in CSS pixels at scale 1. */
  readonly left: number;
  /** The room between the edges of the column or the cell. */
  readonly width: number;
  /** In HWPUNIT. A negative indent hangs the lines after the first. */
  readonly margins: Readonly<{ left: number; right: number; indent: number }>;
  /** Null for a definition that a ruler cannot give back as it is. */
  readonly tabs?: CanvasRulerTabs | null;
}

export function rulerTabs(
  paragraph: Readonly<{ tabDefinition?: any; tabDefinitionId?: number }> | null | undefined,
): CanvasRulerTabs | null {
  if (!paragraph?.tabDefinition) return null;
  const found = resolveTabDefinition(paragraph.tabDefinition, paragraph.tabDefinitionId);
  if (found.state !== 'resolved') return null;
  const stops = found.stops
    .map((stop: any) => ({
      position: Math.round(stop.position * 75),
      align: stop.type.toLowerCase(),
      leader: (stop.leader ?? 'NONE').toLowerCase(),
    }))
    .sort((a: any, b: any) => a.position - b.position);
  // The lines of the other kinds would be lost.
  if (stops.some((stop: any) => !['none', 'solid', 'dash'].includes(stop.leader))) return null;
  return Object.freeze({
    stops: Object.freeze(stops),
    autoLeft: found.autoLeft,
    autoRight: found.autoRight,
  });
}

/** Null for text that a ruler cannot measure, such as lines that run down. */
export function paragraphRuler(
  rows: readonly any[] | undefined,
  at: Readonly<{ section?: number; paragraph?: number; startUnit?: number }> | null | undefined,
): CanvasParagraphRuler | null {
  if (!at || !Number.isInteger(at.paragraph)) return null;
  const row = rows?.find(
    (item) =>
      item.kind === 'text' &&
      item.section === at.section &&
      item.paragraph === at.paragraph &&
      at.startUnit! >= item.startUnit &&
      at.startUnit! <= item.endUnit,
  );
  const { paper, column } = row?.referenceBoxes ?? {};
  const shape = row?.paragraphShape;
  if (!paper || !shape || row.transform || row.vertical) return null;
  // The stored margins count in halves of a unit.
  const [left, right, indent] = [shape.left, shape.right, shape.indent].map((value) => value / 2);
  if (![left, right, indent, row.x, row.width].every(Number.isFinite)) return null;
  const body = row.tableNode === undefined && row.drawingNode === undefined && column;
  const first = row.startUnit === 0;
  const start = left + (indent < 0 === first ? 0 : Math.abs(indent));
  return Object.freeze({
    left: (body ? column.x : row.x) - paper.x,
    width: body ? column.width : row.width + hwpUnitPixels(start + Math.max(0, right)),
    margins: Object.freeze({ left, right, indent }),
  });
}
