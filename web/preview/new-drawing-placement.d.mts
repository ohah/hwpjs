import type { DrawingInsertKind } from '@hwpjs/core';
import type {
  BodyPlace,
  NewDrawingBox,
  NewDrawingKind,
  PageAreaKind,
  PageAreaPlace,
  ParagraphPlace,
} from '../../packages/vanilla/src/new-drawing.ts';

type Point = Readonly<{ x: number; y: number }>;
type Rectangle = Readonly<{ x: number; y: number; width: number; height: number }>;
type DrawnRectangle = Rectangle &
  Readonly<{
    rising: boolean;
    reversed: boolean;
    quadrant: NonNullable<NewDrawingBox['quadrant']>;
  }>;
export interface LayoutPage {
  readonly ordinal: number;
  readonly paper: Rectangle;
}
export const NEW_DRAWING_SIZE: Readonly<{ width: number; height: number }>;
export const NEW_DRAWING_CORNER: number;
export function newDrawingShape(kind: NewDrawingKind): {
  readonly kind: DrawingInsertKind;
  readonly box: Pick<NewDrawingBox, 'arrow' | 'corner'>;
};
export function pageAtPoint(layout: unknown, x: number, y: number): LayoutPage | null;
export function drawnRectangle(
  kind: NewDrawingKind,
  paper: Rectangle,
  start: Point,
  end: Point,
  even?: boolean,
): DrawnRectangle;
export function newDrawingBox(
  kind: NewDrawingKind,
  paper: Rectangle,
  rectangle: DrawnRectangle,
): NewDrawingBox;
export function drawnPolygon(
  paper: Rectangle,
  trail: readonly Point[],
  options?: Readonly<{ exact?: boolean }>,
): NewDrawingBox | null;
export function drawingCenter(
  page: LayoutPage,
  box: Rectangle & Pick<NewDrawingBox, 'quadrant' | 'points'>,
): { x: number; y: number };
export function drawingAnchor(
  content: unknown,
  layout: unknown,
  page: LayoutPage,
  y: number,
): BodyPlace | null;
export function pageOpening(
  content: unknown,
  layout: unknown,
  caret: (ParagraphPlace & { readonly startUnit: number }) | null | undefined,
  fallback: number,
): BodyPlace | null;
export function pageAreaPlace(
  content: unknown,
  layout: unknown,
  caret: (ParagraphPlace & { readonly startUnit: number }) | null | undefined,
  fallback: number,
  kind: PageAreaKind,
): PageAreaPlace | null;
