export type HwpxChartCategoryTarget = Readonly<{ section: number; wrapper: number }>;

export type HwpxChartCategoryStructureCapture = Readonly<{
  schemaVersion: 1;
  target: HwpxChartCategoryTarget;
  categories: readonly string[];
  series: readonly Readonly<{ idx: number; name: string }>[];
  canAdd: boolean;
  canRemove: boolean;
}>;

export type HwpxChartCategoryStructureChange =
  | Readonly<{
      add: Readonly<{ label: string; values: readonly Readonly<{ idx: number; value: string }>[] }>;
    }>
  | Readonly<{ remove: Readonly<{ ordinal: number; expectedLabel: string }> }>;
