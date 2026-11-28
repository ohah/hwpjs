import { Buffer } from 'node:buffer';
import type { Hwp5ChartCanvasProvider } from './types/native-document.ts';

interface CanvasKitCanvas {
  getContext(kind: '2d'): unknown;
  loadFont(bytes: Uint8Array, descriptors: { family: string }): void;
  toDataURL(type: 'image/png'): string;
  dispose(): void;
}

interface CanvasKitProviderOptions {
  initialize(): Promise<{
    MakeCanvas(width: number, height: number): CanvasKitCanvas | null;
  }>;
  loadFont(): Promise<Uint8Array>;
}

const pngDataUrlPrefix = 'data:image/png;base64,';

/** Initialize once per host, then inject the synchronous factory into the existing painter. */
export async function createCanvasKitHwp5ChartCanvasProvider({
  initialize,
  loadFont,
}: CanvasKitProviderOptions): Promise<Hwp5ChartCanvasProvider> {
  const fontBytes = await loadFont();
  if (!fontBytes.byteLength) throw new Error('MissingChartCanvasKitAsset');
  const kit = await initialize();
  return {
    createCanvas(width, height) {
      let canvas = kit.MakeCanvas(width, height);
      if (!canvas) throw new Error('Hwp5ChartCanvasAllocationFailed');
      try {
        // The shared painter requests sans-serif. CanvasKit has no system-font fallback here.
        canvas.loadFont(fontBytes, { family: 'sans-serif' });
      } catch (error) {
        canvas.dispose();
        throw error;
      }

      function resize(value: number, original: number) {
        if (value === 0) {
          // The shared preview resets both dimensions in its finally block.
          const released = canvas;
          canvas = null;
          released?.dispose();
        } else if (!canvas || value !== original) {
          throw new Error('UnsupportedChartCanvasKitResize');
        }
      }

      return {
        get width() {
          return canvas ? width : 0;
        },
        set width(value) {
          resize(value, width);
        },
        get height() {
          return canvas ? height : 0;
        },
        set height(value) {
          resize(value, height);
        },
        getContext: (kind) => canvas?.getContext(kind) ?? null,
        async convertToBlob({ type }) {
          if (!canvas) throw new Error('DisposedChartCanvasKitCanvas');
          const url = canvas.toDataURL(type);
          if (!url.startsWith(pngDataUrlPrefix)) throw new Error('InvalidChartCanvasKitDataUrl');
          // The shared preview validates PNG size, signature and dimensions after encoding.
          return new Blob([Buffer.from(url.slice(pngDataUrlPrefix.length), 'base64')], { type });
        },
      };
    },
  };
}
