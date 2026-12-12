type NoFill = Readonly<{ state: 'none' }>;
type UnavailableFill = Readonly<{ state: 'unavailable'; error: string }>;
type SolidFill = Readonly<{ state: 'solid'; color: string }>;
type BrushRow = Readonly<{ direct_children: number; other_attributes: number }>;
type BrushNode = Readonly<{
  kind: string;
  direct_children: number;
  other_attributes: number;
  unknown_enums: number;
  raw: readonly (string | null)[];
}>;
type SelectedBrush = Readonly<{
  state: 'selected';
  brush: BrushRow;
  nodes: readonly BrushNode[];
  report: Readonly<{ brushes: readonly BrushRow[]; nodes: readonly BrushNode[] }>;
}>;
type BrushSelection = SelectedBrush | NoFill | UnavailableFill;
type DrawingSource = Readonly<{ section?: number; drawingNode?: number; source?: unknown }>;

export function selectDrawingBrush(content: unknown, drawing: DrawingSource): BrushSelection;
export function drawingSolidFill(
  content: unknown,
  drawing: DrawingSource,
): SolidFill | NoFill | UnavailableFill;
export function selectedSolidFill(selected: BrushSelection): SolidFill | NoFill | UnavailableFill;
export function paintedBareDrawingSolidFill(
  content: unknown,
  frames: unknown,
  target: unknown,
): SolidFill | null;

export function groupedBareDrawingSolidFill(
  content: unknown,
  target: unknown,
): Readonly<{ drawing: DrawingSource; fill: SolidFill }> | null;
