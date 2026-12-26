import type { DrawingInsertBox, DrawingInsertKind, PageAreaInsertKind } from '@hwpjs/core';

/**
 * What a user draws. An arrow is a line and a rounded rectangle a rectangle in the document. A
 * polygon goes where the pointer went, and `corners` make one with a press for each of them. A curve
 * goes smoothly through the places that were pressed.
 */
export type NewDrawingKind = DrawingInsertKind | 'arrow' | 'rounded-rectangle' | 'corners';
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
  /** The end of an arrow that the drag ended at. */
  readonly arrow?: 'start' | 'end';
  readonly corner?: number;
  /** Where an arc lies, seen from the point where the drag began. */
  readonly quadrant?: DrawingInsertBox['quadrant'];
  /** A line drawn by hand, from the upper left corner of its box. */
  readonly points?: DrawingInsertBox['points'];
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
  /** Whether this page counts as odd or even. */
  readonly side: 'odd' | 'even';
  /** Its first paragraph and the pages that show it, when the page has one already. */
  readonly shown: (ParagraphPlace & { readonly pages: 'both' | 'even' | 'odd' | null }) | null;
  /** Where a new one is attached. Null when the page has no body paragraph. */
  readonly anchor: BodyPlace | null;
}
