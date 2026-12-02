import { checkedHwpxChartCreateTitle } from '../../../js/hwpx-inline-object-insert.mjs';
import type { ChartDataPort } from './chart-data-port.ts';
import type { ChartPropertiesCapture } from './chart-properties-port.ts';

export interface ChartTitleCapture {
  readonly title: string | null;
  readonly titleCanChangePresence?: true;
  readonly maxBytes: number;
}

/** The adapter owns the captured chart title and its write authority by identity. */
export interface HwpxChartTitlePort {
  capture(chart: ChartPropertiesCapture): Promise<ChartTitleCapture | null>;
  current(capture: ChartTitleCapture): boolean;
  apply(
    capture: ChartTitleCapture,
    change: { expected: string | null; value: string | null },
  ): ReturnType<ChartDataPort['apply']>;
  release?(capture: ChartTitleCapture): void | Promise<void>;
}

export function isChartTitleValue(value: string, maxBytes: number) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || value.length > maxBytes) return false;
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (
      (code < 32 && code !== 9 && code !== 10) ||
      (code >= 0xd800 && code <= 0xdfff) ||
      code === 0xfffe ||
      code === 0xffff
    )
      return false;
  }
  return new TextEncoder().encode(value).length <= maxBytes;
}

export function isChartTitleChangeValue(capture: ChartTitleCapture, value: string | null) {
  if (value === null)
    return typeof capture.title === 'string' && capture.titleCanChangePresence === true;
  if (!isChartTitleValue(value, capture.maxBytes)) return false;
  if (capture.title !== null) return true;
  if (capture.titleCanChangePresence !== true) return false;
  try {
    return checkedHwpxChartCreateTitle(value) === value;
  } catch {
    return false;
  }
}
