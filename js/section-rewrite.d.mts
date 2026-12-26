export type SectionRewriteAction =
  | 'table-divide'
  | 'table-join'
  | 'turn-by'
  | 'turn-to'
  | 'flip-horizontal'
  | 'flip-vertical'
  | 'group'
  | 'ungroup';
export interface SectionRewrite {
  readonly section: number;
  readonly action: SectionRewriteAction;
  /** The table or the object in the current source. */
  readonly node: number;
  readonly historyRevision: number;
  /** The first row of the second table, or degrees clockwise. */
  readonly value?: number;
  /** The objects of a new group and their places in it, in HWPUNIT. */
  readonly members?: readonly { readonly node: number; readonly x: number; readonly y: number }[];
}
export const SECTION_REWRITES: readonly SectionRewriteAction[];
export function checkedSectionRewrite(input: unknown): Readonly<Record<string, unknown>>;
