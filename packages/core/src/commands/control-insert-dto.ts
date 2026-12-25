import type { InlineObjectOwnedAddress } from './inline-object-placement-dto.ts';

export type DrawingInsertKind = 'rectangle' | 'ellipse' | 'line' | 'textbox';
export type PageAreaInsertKind = 'header' | 'footer';
export type ControlInsertKind =
  | DrawingInsertKind
  | PageAreaInsertKind
  | 'memo'
  | 'page-number'
  | 'columns';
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
/** A memo is about the text that begins at the target. */
export interface MemoInsertValues {
  /** Units of the paragraph text in `content.paragraphs`. */
  readonly length: number;
  /** At most 80 letters without `/`, `;` and `\`. */
  readonly author?: string;
  /** Milliseconds since 1970. Now by default. */
  readonly created?: number;
  /** How far the clock of the author is ahead of UTC. The local one by default. */
  readonly offsetMinutes?: number;
}
/** The number of this page and of the pages after it, until another one follows. */
export interface PageNumberInsertValues {
  /** `none` ends the number here. Outside and inside are the edges of facing pages. */
  readonly position:
    | 'none'
    | 'top-left'
    | 'top-center'
    | 'top-right'
    | 'bottom-left'
    | 'bottom-center'
    | 'bottom-right'
    | 'outside-top'
    | 'outside-bottom'
    | 'inside-top'
    | 'inside-bottom';
  readonly format?:
    | 'digit'
    | 'circled-digit'
    | 'roman-capital'
    | 'roman-small'
    | 'latin-capital'
    | 'latin-small'
    | 'hangul-syllable'
    | 'ideograph';
  /** A dash on both sides of the number. True by default. */
  readonly dashes?: boolean;
}
/** Columns of one width. They replace the definition that holds at the target, up to the next one. */
export interface ColumnsInsertValues {
  /** 1 to 255. */
  readonly count: number;
  /** HWPUNIT between two columns. 8 mm by default. */
  readonly gap?: number;
  /** The line between two columns. */
  readonly line?: 'none' | 'solid';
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
    }
  | {
      readonly kind: 'memo';
      readonly memo: MemoInsertValues;
      readonly resources?: ControlInsertResources;
    }
  | { readonly kind: 'page-number'; readonly pageNumber: PageNumberInsertValues }
  | { readonly kind: 'columns'; readonly columns: ColumnsInsertValues };
export interface CheckedControlInsertOptions {
  readonly kind: ControlInsertKind;
  readonly box?: Required<DrawingInsertBox>;
  readonly area?: Required<PageAreaInsertArea>;
  readonly memo?: Required<MemoInsertValues>;
  readonly pageNumber?: Required<PageNumberInsertValues>;
  readonly columns?: Required<ColumnsInsertValues>;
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
