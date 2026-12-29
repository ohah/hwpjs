// 공개 Core는 CLI·파일 호스트 없이 공통 문서 계층을 재사용한다.
// @ts-ignore The conversion wrapper owns the WASM memory and its own instance.
import { convertHwp5ToHwpx, convertHwpxToHwp5 } from '../../../js/hwpx-convert.mjs';
import type { ConversionLoss } from './conversion-losses.ts';
export { toHtml } from '../../document/src/public-html.mjs';
export type { HTMLConversionOptions } from '../../document/src/public-html.mjs';
export type { ConversionLoss, ConversionLossKind } from './conversion-losses.ts';

export interface HwpxConversionOptions {
  /** The bytes of `hwpjs.wasm`, or the `WebAssembly.Module` compiled from them. */
  readonly wasm: object;
}
export interface HwpxConversionResult {
  readonly bytes: Uint8Array;
  /** Empty when everything of the document went along. */
  readonly losses: readonly ConversionLoss[];
}
/** The bytes of an HWP file as an HWPX file. */
export function toHwpx(
  bytes: Uint8Array,
  options: HwpxConversionOptions,
): Promise<HwpxConversionResult> {
  return convertHwp5ToHwpx(options.wasm, bytes) as Promise<HwpxConversionResult>;
}

export interface Hwp5ConversionOptions extends HwpxConversionOptions {
  /** Keep XML RGB values when an older Hangul build used reversed color channels. */
  readonly hwpxColors?: 'xml-rgb';
}
export type Hwp5ConversionResult = HwpxConversionResult;
/** Convert an HWPX package into an HWP 5.0 document with a loss report. */
export function toHwp5(
  bytes: Uint8Array,
  options: Hwp5ConversionOptions,
): Promise<Hwp5ConversionResult> {
  return convertHwpxToHwp5(
    options.wasm,
    bytes,
    options.hwpxColors,
  ) as Promise<Hwp5ConversionResult>;
}
