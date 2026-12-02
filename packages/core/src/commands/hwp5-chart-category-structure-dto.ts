export type Hwp5ChartCategoryChange =
  | Readonly<{
      kind: 'append_category';
      label: string;
      values: readonly Readonly<{ seriesNode: number; value: string }>[];
    }>
  | Readonly<{ kind: 'remove_category'; categoryIndex: number; expectedLabel: string }>;

export type Hwp5ChartCategoryCapture = Readonly<{
  profile: string;
  categories: readonly string[];
  series: readonly Readonly<{ seriesNode: number; plotNode: number; name: string }>[];
  minCategories: number;
  maxCategories: number;
}>;
