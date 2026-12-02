import type { CommandResult } from '@hwpjs/core';
import { checkedHwpxChartRightAxisBounds } from '../../../js/hwpx-chart-right-axis-bounds.mjs';
import type { ChartTarget } from './chart-data-port.ts';
import type { RightAxisBoundsViewValue } from './chart-right-value-axis-bounds-view.ts';

type Bounds = Readonly<{ minimum: string; maximum: string }>;

export interface HwpxChartRightAxisUiCapture extends Bounds {
  readonly schemaVersion: 1;
  readonly target: ChartTarget;
}

export interface HwpxChartRightAxisUiPort {
  available(): boolean;
  capture(target: ChartTarget): Promise<HwpxChartRightAxisUiCapture>;
  current(capture: HwpxChartRightAxisUiCapture): boolean;
  apply(
    capture: HwpxChartRightAxisUiCapture,
    change: { readonly expected: Bounds; readonly value: Bounds },
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartRightAxisUiCapture): void | Promise<unknown>;
}

export const projectRightAxisBounds = ({ minimum, maximum }: Bounds): RightAxisBoundsViewValue => ({
  min: minimum,
  max: maximum,
});

export const checkedRightAxisBoundsDraft = ({ min, max }: RightAxisBoundsViewValue): Bounds =>
  checkedHwpxChartRightAxisBounds({ minimum: min, maximum: max });

export const invalidRightAxisBounds =
  '오른쪽 값 축의 최솟값과 최댓값을 오름차순의 유한한 숫자로 입력하세요.';
