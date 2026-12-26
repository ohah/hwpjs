export { createCanvasSurface } from './surface.ts';
export type {
  CanvasSurfaceOptions,
  CanvasSurfaceEnvironment,
  CanvasDisplayOptions,
  CanvasParagraphHeadingResult,
  CanvasPageTextKind,
  CanvasPageTextFilter,
  CanvasPageTextIssue,
  CanvasPageTextResult,
  CanvasPrintAvailability,
  CanvasPrintPreview,
  CanvasPrintPreviewOptions,
  CanvasPrintRasterJob,
  CanvasPrintRasterOptions,
  CanvasPrintRasterPage,
  TableCellPlace,
} from './surface.ts';
export type {
  BlockCalculation,
  CellBlockEdit,
  CellBlockPlace,
  CellBlockReach,
  TableChange,
} from './cell-block-edit.ts';
export type {
  BodyPlace,
  DrawingGestureEnd,
  DrawnShape,
  NewDrawingBox,
  NewDrawingKind,
  PageAreaKind,
  PageAreaPlace,
  ParagraphPlace,
} from './new-drawing.ts';
export { createKeyboardShortcuts } from './shortcuts.ts';
export type { KeyboardShortcutsOptions } from './shortcuts.ts';

export type { CanvasPageGeometry, CanvasPageStatus } from './page-geometry.ts';
export type { CanvasParagraphRuler } from './paragraph-ruler.ts';

export type { CanvasObjectActivation, CanvasObjectTarget } from './object-activation.ts';
export type { CanvasSelectedObject, CanvasObjectPropertiesRequest } from './object-selection.ts';
export type { HeldObjects, ObjectAlignment, ObjectChange } from './object-arrangement.ts';
