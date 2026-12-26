/** What of an HWP document has no place in an HWPX file. */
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
  | 'gradient_position';

/** How many there are, and the section and paragraph of the first one when it stands in the text. */
export interface ConversionLoss {
  readonly kind: ConversionLossKind;
  readonly count: number;
  readonly section?: number;
  readonly paragraph?: number;
}
