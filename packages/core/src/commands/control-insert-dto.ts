import type { InlineObjectOwnedAddress } from './inline-object-placement-dto.ts';

export type DrawingInsertKind =
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'triangle'
  | 'diamond'
  | 'arc'
  | 'polygon'
  /** A smooth line through its points. */
  | 'curve'
  | 'textbox';
export type PageAreaInsertKind = 'header' | 'footer';
export type ControlInsertKind =
  | DrawingInsertKind
  | PageAreaInsertKind
  | 'memo'
  | 'page-number'
  | 'new-number'
  | 'page-hiding'
  | 'caption'
  | 'click-field'
  | 'bookmark'
  | 'columns'
  | 'page-border'
  | 'page-area-pages'
  | 'paragraph-style'
  | 'numbering'
  | 'cell-picture'
  | 'tab-stop'
  | 'document-info'
  | 'section-settings'
  | 'section-break'
  | 'cross-reference'
  | 'result-field'
  | 'dutmal'
  | 'overlap'
  | 'field-texts'
  | 'recalculate'
  | 'master-page';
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
  /** The ends of a line with an arrow head. A line starts at its left end, or else at the top. */
  readonly arrow?: 'none' | 'start' | 'end' | 'both';
  /** Radius of the corners of a rectangle in percent of its shorter side, up to 50. */
  readonly corner?: number;
  /** Where an arc lies, seen from the center of its ellipse. At the bottom right by default. */
  readonly quadrant?: 'top-right' | 'bottom-right' | 'bottom-left' | 'top-left';
  /**
   * 3 to 1024 points of a polygon, measured from the upper left corner of its box. They reach every
   * side of it. One that ends where it began is filled.
   */
  readonly points?: readonly (readonly [number, number])[];
  readonly look?: DrawingInsertLook;
}
/** Colors are RGB numbers. A new drawing has a thin black line and is white inside. */
export interface DrawingInsertLook {
  readonly lineColor?: number;
  /** HWPUNIT, 7200 per inch. */
  readonly lineWidth?: number;
  readonly lineStyle?: 'none' | 'solid' | 'dash' | 'dot' | 'dash-dot' | 'dash-dot-dot';
  /** Null leaves the inside empty. */
  readonly fill?: number | null;
  readonly wrap?: 'square' | 'top-and-bottom' | 'behind-text' | 'in-front-of-text';
  /** What `y` and `x` of a floating drawing are measured from. The paper by default. */
  readonly down?: 'paper' | 'page' | 'para';
  readonly across?: 'paper' | 'page' | 'column' | 'para';
  readonly downFrom?: 'top' | 'center' | 'bottom';
  readonly acrossFrom?: 'left' | 'center' | 'right';
}
type CheckedDrawingInsertBox = Required<
  Omit<DrawingInsertBox, 'arrow' | 'corner' | 'quadrant' | 'points' | 'look'>
> &
  Pick<DrawingInsertBox, 'arrow' | 'corner' | 'quadrant' | 'points' | 'look'>;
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
/** The number of the page where the paragraph of the target begins. Later pages count on. */
export interface NewNumberInsertValues {
  /** 1 to 65535. */
  readonly number: number;
}
/** What the page where the paragraph of the target begins does not show. At least one is true. */
export interface PageHidingInsertValues {
  readonly header?: boolean;
  readonly footer?: boolean;
  readonly masterPage?: boolean;
  readonly border?: boolean;
  readonly fill?: boolean;
  readonly pageNumber?: boolean;
}
/**
 * A caption for the object at the target: its label, the next number of its kind, and one paragraph
 * for text. The target unit is that of the object in its paragraph.
 */
export interface CaptionInsertValues {
  /** Below the object by default. */
  readonly side?: 'left' | 'right' | 'top' | 'bottom';
}
/** A field that asks for its text. */
export interface ClickFieldInsertValues {
  /** What to write here. It stands in the field when the field takes in no text. */
  readonly guide: string;
  /** Units of the paragraph text behind the target that go into the field. None by default. */
  readonly length?: number;
  /** Help that Hangul shows with the field. */
  readonly help?: string;
  /** The name that programs find the field by. */
  readonly name?: string;
}
/** A field whose text is the result of a calculation or a date. */
export interface ResultFieldInsertValues {
  readonly field: 'formula' | 'doc-date';
  /** `=SUM(A1:B3)` for a calculation, `YYYY-MM-DD` for a date. HWP5 takes no date. */
  readonly expression: string;
  /** How the result of a calculation is written. `%g,` by default. */
  readonly format?: string;
  /** The text that stands in the field now. */
  readonly text: string;
}
/** A word with small letters above or below it. */
export interface DutmalInsertValues {
  readonly main: string;
  readonly sub: string;
  readonly position?: 'top' | 'bottom';
  readonly alignment?: 'justify' | 'left' | 'right' | 'center' | 'distribute' | 'distribute-space';
}
/** Up to nine letters in one place or in one frame. */
export interface OverlapInsertValues {
  readonly text: string;
  /** The number of the frame in HWP5. 0 draws none. */
  readonly frame?: number;
  /** Steps of a tenth by which the letters are smaller or larger, from -9 to 9. */
  readonly size?: number;
  /** The letters lie on each other. Without it they stand side by side. */
  readonly stacked?: boolean;
}
/** A name for the place. The document has no other bookmark with it. */
export interface BookmarkInsertValues {
  readonly name: string;
}
/** The pages that show a header or a footer. The target is any body paragraph of its section. */
export interface PageAreaPagesInsertValues {
  /** A paragraph of the header or the footer in `content.paragraphs`. */
  readonly paragraph: number;
  readonly pages: 'both' | 'even' | 'odd';
}
export interface PageBorderLine {
  /** The name that the format gives the line, such as `SOLID`, or `NONE`. */
  readonly style: string;
  /** 1/100 mm: 10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 100, 150, 200, 300, 400 or 500. */
  readonly width: number;
  /** 0xRRGGBB. */
  readonly color: number;
}
interface PageBorderSides<Value> {
  readonly left: Value;
  readonly right: Value;
  readonly top: Value;
  readonly bottom: Value;
}
export interface BackgroundImage {
  /** `TOTAL` fits the size, `TILE` repeats, and the others name a place. HWP5 has no `ZOOM`. */
  readonly mode:
    | 'TOTAL'
    | 'ZOOM'
    | 'TILE'
    | `TILE_${'HORZ_TOP' | 'HORZ_BOTTOM' | 'VERT_LEFT' | 'VERT_RIGHT'}`
    | `CENTER${'' | '_TOP' | '_BOTTOM'}`
    | `${'LEFT' | 'RIGHT'}_${'CENTER' | 'TOP' | 'BOTTOM'}`;
  /** A PNG or JPEG file of at most 8 MiB. */
  readonly data?: Uint8Array;
}
/** The border and the background of the pages of the section that holds the target. */
/** 0xRRGGBB, lines of one color on another one, or a gradient at an angle in degrees. */
export type PageBackground =
  | number
  | Readonly<{
      hatch: 'HORIZONTAL' | 'VERTICAL' | 'BACK_SLASH' | 'SLASH' | 'CROSS' | 'CROSS_DIAGONAL';
      face: number;
      color: number;
    }>
  | Readonly<{ angle: number; from: number; to: number }>;
export interface PageBorderInsertValues {
  /** A side that is left out keeps its line. */
  readonly lines?: Partial<PageBorderSides<PageBorderLine>>;
  /** The present one stays when this is left out. Only one color goes with a picture. */
  readonly background?: PageBackground | null;
  /**
   * The picture behind the pages, or null for none. Without `data` the present picture lies in
   * another way. It stays as it is when this is left out.
   */
  readonly image?: BackgroundImage | null;
  /** Outwards from the text area, or inwards from the edges of the paper. */
  readonly basis?: 'page' | 'paper';
  /** HWPUNIT. 5 mm by default. */
  readonly offsets?: Partial<PageBorderSides<number>>;
  /** The border around the text area goes around the header or the footer too. */
  readonly header?: boolean;
  readonly footer?: boolean;
  /** What the background fills. */
  readonly fillArea?: 'paper' | 'page' | 'border';
  /** The pages of the section that show both. */
  readonly pages?: 'all' | 'not-first' | 'first-only';
}
/** Columns of one width. They replace the definition that holds at the target, up to the next one. */
export interface ColumnsInsertValues {
  /** 1 to 255. */
  readonly count: number;
  /** HWPUNIT between two columns. 8 mm by default. */
  readonly gap?: number;
  /** The line between two columns. */
  readonly line?: 'none' | 'solid';
  /**
   * One entry for each column, when their widths differ. Together they fill the width of the text,
   * so any unit will do. The gap of an entry stands behind its column.
   */
  readonly widths?: readonly ColumnWidth[];
}
export interface ColumnWidth {
  readonly width: number;
  readonly gap?: number;
}
/**
 * A style with the paragraph and character shape that the target paragraph has. The paragraph takes
 * the style. A changed style goes on to its other paragraphs that were not formatted by hand.
 * Another name and the removal of a style do not depend on the target.
 */
export type ParagraphStyleInsertValues =
  | {
      /** Makes a style. No other style of the document has this name. */
      readonly name: string;
      readonly id?: undefined;
      readonly remove?: undefined;
    }
  | {
      /**
       * Changes the style with this number in `getFormattingCapabilities().styles`. With a name it
       * only gets that name.
       */
      readonly id: number;
      readonly name?: string;
      readonly remove?: undefined;
    }
  | {
      /**
       * Takes the style away. Its paragraphs take the first style of the document, which stays. The
       * numbers of the styles behind it go down by one.
       */
      readonly id: number;
      readonly remove: true;
      readonly name?: undefined;
    };
export type NumberingFormat =
  | NonNullable<PageNumberInsertValues['format']>
  | 'circled-latin-capital'
  | 'circled-latin-small'
  | 'circled-hangul-syllable'
  | 'hangul-jamo'
  | 'circled-hangul-jamo'
  | 'hangul-phonetic'
  | 'circled-ideograph'
  | 'decagon-circle';
export interface NumberingLevel {
  readonly format: NumberingFormat;
  /** `^1` in the text of the first level is its number, `^2` that of the second. */
  readonly text: string;
  /** The first number. One by default. */
  readonly start?: number;
}
export type NumberingInsertValues =
  | {
      /** A numbering of seven levels for the target paragraph and those behind it. */
      readonly levels: readonly NumberingLevel[];
      /** How many paragraphs take a number of the first level. One by default. */
      readonly paragraphs?: number;
      /**
       * Changes this numbering for every paragraph that has it, instead of adding one. The numbers
       * are those of `getFormattingCapabilities().numberings`.
       */
      readonly id?: number;
      /** The new numbering counts the outline of the section instead of paragraphs. */
      readonly outline?: true;
      readonly restart?: undefined;
      readonly picture?: undefined;
    }
  | {
      /** A BMP, GIF, JPEG or PNG file that stands before the paragraphs in place of a number. */
      readonly picture: Uint8Array;
      /** How many paragraphs take the picture. One by default. */
      readonly paragraphs?: number;
      /** The picture bullet that shows this file from now on. No paragraph takes another one. */
      readonly id?: number;
      readonly restart?: undefined;
      readonly levels?: undefined;
    }
  | {
      /** The paragraphs take an empty box to tick in place of a number. */
      readonly check: true;
      readonly paragraphs?: number;
      readonly picture?: undefined;
      readonly restart?: undefined;
      readonly levels?: undefined;
      readonly id?: undefined;
    }
  | {
      /** The boxes of the paragraphs are ticked, or empty again. */
      readonly ticked: boolean;
      readonly paragraphs?: number;
      readonly picture?: undefined;
      readonly restart?: undefined;
      readonly levels?: undefined;
      readonly id?: undefined;
    }
  | {
      /** The number that the target paragraph takes. Those behind it count on. */
      readonly restart: number;
      readonly picture?: undefined;
      readonly levels?: undefined;
      readonly paragraphs?: undefined;
      readonly id?: undefined;
    };
export interface TabStopPlace {
  /** HWPUNIT from the left edge of the text. */
  readonly position: number;
  /** `right` for a stop on its own, and `left` for one of several. */
  readonly align?: 'left' | 'right' | 'center' | 'decimal';
  /** What fills the room of the tab. `dash` is a row of dots, as in a table of contents. */
  readonly leader?: 'none' | 'solid' | 'dash';
}
/** Tab stops for the paragraph of the target and those behind it. They replace their stops. */
export type TabStopInsertValues = {
  readonly paragraphs?: number;
  /** Takes their numbers and side margins away, so the stop is as far as it says. */
  readonly plain?: boolean;
} & (
  | (TabStopPlace & { readonly stops?: undefined })
  | {
      /** All stops from left to right. An empty list takes them away. */
      readonly stops: readonly TabStopPlace[];
      /** Stops of their own accord at the indent of the lines and at the right edge. */
      readonly autoLeft?: boolean;
      readonly autoRight?: boolean;
      readonly position?: undefined;
    }
);
/** What the file says about itself. What is left out stays, and an empty text takes it away. */
export interface DocumentInfoValues {
  readonly title?: string;
  readonly subject?: string;
  readonly author?: string;
  readonly keywords?: string;
  /** This one may have several lines. */
  readonly description?: string;
  /** Milliseconds since 1970. */
  readonly created?: number;
}
/** Settings of the section that holds the target. What is left out stays. */
export interface SectionSettingsValues {
  /** The number of the first page, or 0 to count on from the page before the section. */
  readonly pageStart?: number;
  /** What the first page of the section does not show. A part that is left out is shown. */
  readonly hideFirst?: PageHidingInsertValues;
  /** Empty lines at the top of a page take no room. */
  readonly hideEmptyLine?: boolean;
  /** The numbering definition that the outline of the section counts with. */
  readonly outline?: number;
}
/** The place of a cross reference in `ReferenceSources`, and the text that it shows from now on. */
export interface FieldText {
  readonly section: number;
  readonly paragraph: number;
  readonly start: number;
  readonly end: number;
  readonly text: string;
}
export type MasterPageSide = 'both' | 'odd' | 'even';
export type MasterPageValues = { readonly pages: MasterPageSide } & (
  | { readonly remove: true }
  | {
      /** One paragraph each, in place of everything there. U+FFFC stands for the page number. */
      readonly lines: readonly string[];
      readonly alignment?: 'left' | 'center' | 'right';
      /** Above the header, in the middle of the paper or below the footer. */
      readonly position?: 'top' | 'center' | 'bottom';
    }
  | {
      /** New words for paragraphs that are there, by the `index` of `MasterPageProperties`. */
      readonly texts: readonly MasterPageText[];
    }
);
export interface MasterPageText {
  readonly index: number;
  readonly text: string;
}
/** A master page that a section has. */
export interface MasterPageProperties {
  readonly pages: MasterPageSide;
  /** Null for one that holds more than lines of text. */
  readonly lines: readonly string[] | null;
  readonly alignment: 'left' | 'center' | 'right';
  readonly position: 'top' | 'center' | 'bottom';
  readonly texts: readonly MasterPageText[];
}
/** What the `document-properties` read answers. */
export interface DocumentProperties {
  readonly info:
    | (Required<Omit<DocumentInfoValues, 'created'>> & {
        readonly created: number | null;
        readonly modified: number | null;
        readonly savedBy: string;
      })
    | null;
  readonly sections: readonly (
    | (Required<Omit<SectionSettingsValues, 'hideFirst'>> & {
        readonly section: number;
        readonly hideFirst: Required<PageHidingInsertValues>;
      })
    | null
  )[];
  /** The master pages of each section, or null in a document whose master pages cannot change. */
  readonly masterPages: readonly (readonly MasterPageProperties[])[] | null;
}
/** What the `reference-sources` read answers, by the paragraphs of `content.paragraphs`. */
export interface ReferenceSources {
  readonly targets: readonly {
    readonly kind: 'table' | 'picture' | 'equation' | 'footnote' | 'endnote';
    /** The instance number of an object with a caption, or that of a note among its kind. */
    readonly id: number;
    readonly section: number;
    /** The first paragraph of the caption or the note. */
    readonly paragraph: number;
  }[];
  /** Cross references and what they show from `start` to `end`. */
  readonly references: readonly {
    readonly section: number;
    readonly paragraph: number;
    readonly start: number;
    readonly end: number;
    readonly command: string;
  }[];
  readonly styles: readonly {
    readonly section: number;
    readonly paragraph: number;
    readonly styleId: number;
    /** The number by which a reference finds the paragraph. Many files give several the same. */
    readonly id: number;
  }[];
  /** The sections whose tables hold calculations. */
  readonly formulas: readonly number[];
}
/** A field at the target that shows something else of the document. */
export interface CrossReferenceInsertValues {
  readonly object:
    | 'table'
    | 'picture'
    | 'equation'
    | 'footnote'
    | 'endnote'
    | 'outline'
    | 'bookmark';
  readonly content?: 'page' | 'number' | 'text' | 'position';
  /** What the field shows until Hangul or the editor works it out again. */
  readonly text: string;
  /** The `id` of a target in `ReferenceSources`. Every object but a bookmark has one. */
  readonly id?: number;
  /** The name of a bookmark. */
  readonly name?: string;
  /** A heading by its place, in place of an `id`. It gets one of its own when it has none. */
  readonly paragraph?: { readonly section: number; readonly paragraph: number };
  /** A press goes there. */
  readonly link?: boolean;
}
/** Without them, new text takes the style Hancom Office gives it. */
export interface ControlInsertResources {
  readonly paragraph: number;
  readonly character: number;
  readonly style: number;
}
export type ControlInsertOptions =
  | { readonly kind: Exclude<DrawingInsertKind, 'textbox'>; readonly box: DrawingInsertBox }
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
  | { readonly kind: 'new-number'; readonly newNumber: NewNumberInsertValues }
  | { readonly kind: 'page-hiding'; readonly pageHiding: PageHidingInsertValues }
  | {
      readonly kind: 'caption';
      readonly caption: CaptionInsertValues;
      readonly resources?: ControlInsertResources;
    }
  | { readonly kind: 'click-field'; readonly clickField: ClickFieldInsertValues }
  | { readonly kind: 'bookmark'; readonly bookmark: BookmarkInsertValues }
  | { readonly kind: 'columns'; readonly columns: ColumnsInsertValues }
  | { readonly kind: 'page-border'; readonly pageBorder: PageBorderInsertValues }
  | { readonly kind: 'page-area-pages'; readonly pageAreaPages: PageAreaPagesInsertValues }
  | { readonly kind: 'tab-stop'; readonly tabStop: TabStopInsertValues }
  | { readonly kind: 'document-info'; readonly documentInfo: DocumentInfoValues }
  | { readonly kind: 'section-settings'; readonly sectionSettings: SectionSettingsValues }
  /** The paragraph of the target begins a new section. */
  | { readonly kind: 'section-break' }
  /** Works the calculations in the tables of the section out again. Refused when all are right. */
  | { readonly kind: 'recalculate' }
  | { readonly kind: 'cross-reference'; readonly crossReference: CrossReferenceInsertValues }
  /** Changes what cross references in the section of the target show. */
  | { readonly kind: 'field-texts'; readonly fieldTexts: readonly FieldText[] }
  /** What stands behind the pages of the section of the target. HWPX only. */
  | { readonly kind: 'master-page'; readonly masterPage: MasterPageValues }
  | { readonly kind: 'paragraph-style'; readonly paragraphStyle: ParagraphStyleInsertValues }
  | { readonly kind: 'numbering'; readonly numbering: NumberingInsertValues }
  /** The picture behind the cell that holds the target, in place of its color. Null takes it away. */
  | { readonly kind: 'cell-picture'; readonly cellPicture: BackgroundImage | null }
  | { readonly kind: 'result-field'; readonly resultField: ResultFieldInsertValues }
  | { readonly kind: 'dutmal'; readonly dutmal: DutmalInsertValues }
  | { readonly kind: 'overlap'; readonly overlap: OverlapInsertValues };
export interface CheckedControlInsertOptions {
  readonly kind: ControlInsertKind;
  readonly box?: CheckedDrawingInsertBox;
  readonly area?: Required<PageAreaInsertArea>;
  readonly memo?: Required<MemoInsertValues>;
  readonly pageNumber?: Required<PageNumberInsertValues>;
  readonly newNumber?: NewNumberInsertValues;
  readonly pageHiding?: Required<PageHidingInsertValues>;
  readonly caption?: Required<CaptionInsertValues>;
  readonly clickField?: Required<ClickFieldInsertValues>;
  readonly bookmark?: BookmarkInsertValues;
  readonly columns?: Required<Omit<ColumnsInsertValues, 'widths'>> &
    Pick<ColumnsInsertValues, 'widths'>;
  readonly pageBorder?: PageBorderInsertValues;
  readonly pageAreaPages?: PageAreaPagesInsertValues;
  readonly paragraphStyle?: ParagraphStyleInsertValues;
  readonly numbering?: NumberingInsertValues;
  readonly cellPicture?: BackgroundImage | null;
  readonly tabStop?: TabStopInsertValues;
  readonly documentInfo?: DocumentInfoValues;
  readonly sectionSettings?: SectionSettingsValues;
  readonly crossReference?: CrossReferenceInsertValues;
  readonly resultField?: Required<ResultFieldInsertValues>;
  readonly dutmal?: Required<DutmalInsertValues>;
  readonly overlap?: Required<OverlapInsertValues>;
  readonly fieldTexts?: readonly FieldText[];
  readonly masterPage?: MasterPageValues;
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
