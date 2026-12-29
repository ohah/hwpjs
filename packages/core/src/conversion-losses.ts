/** Warnings and omissions during document conversion. */
export type ConversionLossKind =
  | 'linked_picture'
  | 'missing_binary'
  | 'video'
  | 'unknown_object'
  | 'unknown_control'
  | 'unknown_field'
  | 'unknown_form'
  | 'damaged_object'
  | 'damaged_control'
  | 'picture_effect'
  | 'word_layout'
  | 'tracked_change'
  | 'history'
  | 'script'
  | 'xml_template'
  | 'gradient_position'
  | 'formatting'
  | 'chart';

/** How many there are, and the section and paragraph of the first one when it stands in the text. */
export interface ConversionLoss {
  readonly kind: ConversionLossKind;
  readonly count: number;
  readonly section?: number;
  readonly paragraph?: number;
  /** Source-only warning. Verified by reading the exported HWP back. */
  readonly preservedEmptyPicture?: true;
  /** The equation frame was verified. No equation payload was present. */
  readonly preservedEmptyEquation?: true;
  /** Verified external path and picture frame. The image file is still external. */
  readonly preservedPictureLink?: true;
  /** A click field start and its paragraph round-tripped. Its range remains unknown. */
  readonly preservedUnclosedClick?: true;
  /** Start controls retained without a corresponding end in the source. */
  readonly unclosedClickStarts?: number;
  /** Links whose commands were excluded. Each contributes two field markers to count. */
  readonly blockedLinkCount?: number;
  /** Out-of-range line positions removed after the valid prefix of one paragraph. */
  readonly discardedLineStarts?: number;
}
