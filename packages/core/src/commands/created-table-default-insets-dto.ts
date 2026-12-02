export type {
  OriginalTableDefaultInsetsPatch as CreatedTableDefaultInsetsPatch,
  OriginalTableDefaultInsetsValue as CreatedTableDefaultInsetsValue,
} from './original-table-default-insets-dto.ts';

export interface CreatedTableDefaultInsetsTable {
  readonly section: number;
  readonly identity: string;
  readonly rows: number;
  readonly columns: number;
}
