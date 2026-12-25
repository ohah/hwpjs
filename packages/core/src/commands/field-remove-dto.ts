/** A memo goes with its own text. The text that a field was about always stays. */
export type RemovableFieldKind = 'memo' | 'hyperlink';
export type FieldRemoveRequest =
  | {
      readonly kind: RemovableFieldKind;
      readonly section: number;
      readonly paragraph: number;
      readonly start: number;
      readonly end: number;
    }
  | { readonly kind: RemovableFieldKind; readonly reference: unknown; readonly start: number };
export type FieldRemoveMessage = {
  readonly kind: 'remove-field';
  readonly request: FieldRemoveRequest;
};
/** Where the field began. HWP5 counts a control or a tab in this text as eight units. */
export interface FieldPlace {
  readonly section: number;
  readonly paragraph: number;
  readonly unit: number;
}
