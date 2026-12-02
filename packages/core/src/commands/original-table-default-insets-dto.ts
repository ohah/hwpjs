export interface OriginalTableDefaultInsetsSelector {
  readonly section: number;
  readonly paragraph: number;
  readonly tableNode: number;
  readonly rows: number;
  readonly columns: number;
}
export type OriginalTableDefaultInsetsPatch = readonly [
  number | null,
  number | null,
  number | null,
  number | null,
];
export interface OriginalTableDefaultInsetsValue {
  readonly margins: readonly [number, number, number, number];
  readonly readOnly: boolean;
}
