import type { ChartDataPort } from './chart-data-port.ts';
import type { ChartPropertiesCapture } from './chart-properties-port.ts';

export interface ChartTitleCapture {
  readonly title: string;
  readonly maxBytes: number;
}

/** The adapter owns the captured chart title and its write authority by identity. */
export interface HwpxChartTitlePort {
  capture(chart: ChartPropertiesCapture): Promise<ChartTitleCapture | null>;
  current(capture: ChartTitleCapture): boolean;
  apply(
    capture: ChartTitleCapture,
    change: { expected: string; value: string },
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
