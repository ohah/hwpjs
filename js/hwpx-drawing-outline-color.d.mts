import type {
  HwpxDrawingOutlineColorCapture,
  DrawingOutlineWidthChange,
  DrawingOutlineStyleChange,
  DrawingOutlineStyleValue,
  HwpxDrawingOutlineColorChange,
  HwpxDrawingOutlineColorTarget,
} from '../packages/core/src/commands/hwpx-drawing-outline-color.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type NativeCapture = Readonly<{
  schemaVersion: 1;
  lease: string;
  section: number;
  drawingNode: number;
  historyRevision: number;
  colorRgb: number;
}>;
export function checkedHwpxDrawingOutlineColorCapture(input: unknown): NativeCapture;
export function checkedHwpxDrawingOutlineColorChange(
  input: unknown,
  capture: Pick<HwpxDrawingOutlineColorCapture, 'colorRgb'>,
  fill?: boolean,
): HwpxDrawingOutlineColorChange;
export function createHwpxDrawingOutlineColorApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxDrawingOutlineColorVersion(): 0 | 1;
  captureHwpxDrawingOutlineColor(target: HwpxDrawingOutlineColorTarget): NativeCapture;
  applyHwpxDrawingOutlineColor(
    lease: string,
    change: HwpxDrawingOutlineColorChange,
  ): NativeEditOutcome;
  releaseHwpxDrawingOutlineColor(lease: string): boolean;
};

export function createHwp5DrawingOutlineColorApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwp5DrawingOutlineColorVersion(): 0 | 1;
  captureHwp5DrawingOutlineColor(target: HwpxDrawingOutlineColorTarget): NativeCapture;
  applyHwp5DrawingOutlineColor(
    lease: string,
    change: HwpxDrawingOutlineColorChange,
  ): NativeEditOutcome;
  releaseHwp5DrawingOutlineColor(lease: string): boolean;
};

export function createHwpxDrawingFillColorApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxDrawingFillColorVersion(): 0 | 1;
  captureHwpxDrawingFillColor(target: HwpxDrawingOutlineColorTarget): NativeCapture;
  applyHwpxDrawingFillColor(
    lease: string,
    change: HwpxDrawingOutlineColorChange,
  ): NativeEditOutcome;
  releaseHwpxDrawingFillColor(lease: string): boolean;
};

export function createHwp5DrawingFillColorApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwp5DrawingFillColorVersion(): 0 | 1;
  captureHwp5DrawingFillColor(target: HwpxDrawingOutlineColorTarget): NativeCapture;
  applyHwp5DrawingFillColor(
    lease: string,
    change: HwpxDrawingOutlineColorChange,
  ): NativeEditOutcome;
  releaseHwp5DrawingFillColor(lease: string): boolean;
};

type NativeWidthCapture = Readonly<
  Omit<NativeCapture, 'colorRgb'> & {
    width: number;
    maxWidth: number;
  }
>;
type Options = Parameters<typeof createHwpxDrawingOutlineColorApi>[0];
export function checkedDrawingOutlineWidthCapture(input: unknown): NativeWidthCapture;
export function checkedDrawingOutlineWidthChange(
  input: unknown,
  capture: Pick<NativeWidthCapture, 'width' | 'maxWidth'>,
): DrawingOutlineWidthChange;

export function createHwpxDrawingOutlineWidthApi(options: Options): {
  hwpxDrawingOutlineWidthVersion(): 0 | 1;
  captureHwpxDrawingOutlineWidth(target: HwpxDrawingOutlineColorTarget): NativeWidthCapture;
  applyHwpxDrawingOutlineWidth(lease: string, change: DrawingOutlineWidthChange): NativeEditOutcome;
  releaseHwpxDrawingOutlineWidth(lease: string): boolean;
};

export function createHwp5DrawingOutlineWidthApi(options: Options): {
  hwp5DrawingOutlineWidthVersion(): 0 | 1;
  captureHwp5DrawingOutlineWidth(target: HwpxDrawingOutlineColorTarget): NativeWidthCapture;
  applyHwp5DrawingOutlineWidth(lease: string, change: DrawingOutlineWidthChange): NativeEditOutcome;
  releaseHwp5DrawingOutlineWidth(lease: string): boolean;
};

type NativeStyleCapture = Readonly<
  Omit<NativeCapture, 'colorRgb'> & { style: DrawingOutlineStyleValue }
>;
export function drawingOutlineStyleForDisplayId(id: number | null): DrawingOutlineStyleValue | null;
export function checkedDrawingOutlineStyleCapture(input: unknown): NativeStyleCapture;
export function checkedDrawingOutlineStyleChange(
  input: unknown,
  capture: Pick<NativeStyleCapture, 'style'>,
): DrawingOutlineStyleChange;

export function createHwpxDrawingOutlineStyleApi(options: Options): {
  hwpxDrawingOutlineStyleVersion(): 0 | 1;
  captureHwpxDrawingOutlineStyle(target: HwpxDrawingOutlineColorTarget): NativeStyleCapture;
  applyHwpxDrawingOutlineStyle(lease: string, change: DrawingOutlineStyleChange): NativeEditOutcome;
  releaseHwpxDrawingOutlineStyle(lease: string): boolean;
};

export function createHwp5DrawingOutlineStyleApi(options: Options): {
  hwp5DrawingOutlineStyleVersion(): 0 | 1;
  captureHwp5DrawingOutlineStyle(target: HwpxDrawingOutlineColorTarget): NativeStyleCapture;
  applyHwp5DrawingOutlineStyle(lease: string, change: DrawingOutlineStyleChange): NativeEditOutcome;
  releaseHwp5DrawingOutlineStyle(lease: string): boolean;
};
