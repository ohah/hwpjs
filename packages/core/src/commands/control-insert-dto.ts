import type { InlineObjectOwnedAddress } from './inline-object-placement-dto.ts';

export type DrawingInsertKind = 'rectangle' | 'ellipse' | 'line' | 'textbox';
export type PageAreaInsertKind = 'header' | 'footer';
export type ControlInsertKind = DrawingInsertKind | PageAreaInsertKind;
/** HWPUNIT, 7200 per inch. */
export interface DrawingInsertBox {
  readonly width: number;
  readonly height: number;
  /** Distance from the left edge of the paper. Omit for a drawing in the text line. */
  readonly x?: number;
  /** Distance from the top edge of the paper. Omit for a drawing in the text line. */
  readonly y?: number;
  /** Place the drawing in the text line, as a character. */
  readonly inLine?: boolean;
  /** Draw a line from the lower left to the upper right. */
  readonly rising?: boolean;
}
export interface PageAreaInsertArea {
  readonly width: number;
  readonly height: number;
  readonly pages?: 'both' | 'even' | 'odd';
}
/** Without them, new text takes the style Hancom Office gives it. */
export interface ControlInsertResources {
  readonly paragraph: number;
  readonly character: number;
  readonly style: number;
}
export type ControlInsertOptions =
  | { readonly kind: 'rectangle' | 'ellipse' | 'line'; readonly box: DrawingInsertBox }
  | {
      readonly kind: 'textbox';
      readonly box: DrawingInsertBox;
      readonly resources?: ControlInsertResources;
    }
  | {
      readonly kind: PageAreaInsertKind;
      readonly area: PageAreaInsertArea;
      readonly resources?: ControlInsertResources;
    };
export interface CheckedControlInsertOptions {
  readonly kind: ControlInsertKind;
  readonly box?: Required<DrawingInsertBox>;
  readonly area?: Required<PageAreaInsertArea>;
  readonly resources?: ControlInsertResources;
}
/** The new empty paragraph in `content.paragraphs`. */
export interface ControlCaret {
  readonly section: number;
  readonly paragraph: number;
}
export type ControlInsertMessage = {
  readonly kind: 'insert-control';
  readonly request: CheckedControlInsertOptions &
    (
      | {
          readonly target: InlineObjectOwnedAddress & {
            readonly unit: number;
            readonly expected_text: string;
          };
        }
      | { readonly reference: unknown; readonly start: number }
    );
};
