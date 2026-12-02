export type Hwp5ChartPoint = Readonly<{ x: string; y: string; size?: string }>;
export type Hwp5ChartPointCapture = Readonly<{
  profile: string;
  series: readonly Readonly<{
    seriesNode: number;
    name: string;
    points: readonly Hwp5ChartPoint[];
    minPoints: number;
    maxPoints: number;
  }>[];
}>;
export type Hwp5ChartPointChange =
  | Readonly<{ kind: 'append_point'; seriesNode: number; point: Hwp5ChartPoint }>
  | Readonly<{
      kind: 'remove_point';
      seriesNode: number;
      pointIndex: number;
      expected: Hwp5ChartPoint;
    }>;
