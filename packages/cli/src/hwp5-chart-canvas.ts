import { createRequire } from 'node:module';
import type { Hwp5ChartCanvasProvider } from './types/native-document.ts';

interface NodeCanvas {
  width: number;
  height: number;
  getContext(kind: '2d'): unknown;
  encode(format: 'png'): Promise<Uint8Array>;
}

const requireCanvas = createRequire(import.meta.url);
let createNodeCanvas: ((width: number, height: number) => NodeCanvas) | undefined;

function loadNodeCanvas() {
  if (createNodeCanvas) return createNodeCanvas;
  try {
    const backend: { createCanvas?: typeof createNodeCanvas } = requireCanvas('@napi-rs/canvas');
    if (typeof backend.createCanvas !== 'function') throw new Error('InvalidNodeCanvasBackend');
    createNodeCanvas = backend.createCanvas;
    return createNodeCanvas;
  } catch (cause) {
    throw new Error('Hwp5ChartCanvasBackendUnavailable', { cause });
  }
}

export const nodeHwp5ChartCanvasProvider: Hwp5ChartCanvasProvider = {
  createCanvas(width, height) {
    const canvas = loadNodeCanvas()(width, height);
    return {
      get width() {
        return canvas.width;
      },
      set width(value) {
        canvas.width = value;
      },
      get height() {
        return canvas.height;
      },
      set height(value) {
        canvas.height = value;
      },
      getContext: (kind) => canvas.getContext(kind),
      async convertToBlob({ type }) {
        const bytes = await canvas.encode('png');
        return new Blob([new Uint8Array(bytes)], { type });
      },
    };
  },
};
