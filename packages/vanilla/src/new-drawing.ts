import type { DrawingInsertKind, PageAreaInsertKind } from '@hwpjs/core';

export type NewDrawingKind = DrawingInsertKind;
export type PageAreaKind = PageAreaInsertKind;
export interface ParagraphPlace {
  readonly section: number;
  readonly paragraph: number;
}
/** A text position in a body paragraph. */
export interface BodyPlace extends ParagraphPlace {
  readonly unit: number;
}
/** HWPUNIT, measured from the paper corner. */
export interface NewDrawingBox {
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly rising?: boolean;
}
export interface DrawnShape {
  readonly kind: NewDrawingKind;
  /** Page order from zero. */
  readonly page: number;
  readonly box: NewDrawingBox;
  /** The body paragraph on the same page that holds the drawing. */
  readonly place: BodyPlace;
}
/** A finished drawing, Enter to use the caret instead, or an ending without a drawing. */
export type DrawingGestureEnd =
  | { readonly kind: 'drawn'; readonly shape: DrawnShape }
  | { readonly kind: 'caret' }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'no-place' };
export interface PageAreaPlace {
  /** Text area of the header or footer in HWPUNIT. */
  readonly area: { readonly width: number; readonly height: number };
  /** Its first paragraph, when the page shows one already. */
  readonly shown: ParagraphPlace | null;
  /** Where a new one is attached. Null when the page has no body paragraph. */
  readonly anchor: BodyPlace | null;
}
