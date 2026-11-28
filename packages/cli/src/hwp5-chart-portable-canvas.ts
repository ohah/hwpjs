import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createCanvasKitHwp5ChartCanvasProvider } from './hwp5-chart-canvaskit.ts';
import { PORTABLE_CHART_ASSETS } from './hwp5-chart-portable-pins.ts';

const moduleName = 'chart-canvas.cjs';
const assetUrl = (name: keyof typeof PORTABLE_CHART_ASSETS) => new URL(name, import.meta.url);
const requireCanvas = createRequire(import.meta.url);

async function readAsset(name: keyof typeof PORTABLE_CHART_ASSETS) {
  const expected = PORTABLE_CHART_ASSETS[name];
  let file;
  try {
    file = await open(assetUrl(name), constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (cause) {
    throw new Error('Hwp5ChartCanvasBackendUnavailable', { cause });
  }
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size !== expected.bytes)
      throw new Error('Hwp5ChartCanvasAssetIntegrityMismatch');
    const bytes = Buffer.alloc(expected.bytes);
    let offset = 0;
    while (offset < bytes.length) {
      const chunk = await file.read(bytes, offset, bytes.length - offset, offset);
      if (chunk.bytesRead === 0) throw new Error('Hwp5ChartCanvasAssetIntegrityMismatch');
      offset += chunk.bytesRead;
    }
    if (createHash('sha256').update(bytes).digest('hex') !== expected.sha256)
      throw new Error('Hwp5ChartCanvasAssetIntegrityMismatch');
    if (!('expandedBytes' in expected)) return bytes;
    const expanded = gunzipSync(bytes, { maxOutputLength: expected.expandedBytes });
    if (expanded.byteLength !== expected.expandedBytes)
      throw new Error('Hwp5ChartCanvasAssetIntegrityMismatch');
    return expanded;
  } finally {
    await file.close();
  }
}

export async function loadPortableHwp5ChartCanvasProvider() {
  const [, , fontBytes] = await Promise.all([
    readAsset(moduleName),
    readAsset('chart-canvas.wasm'),
    readAsset('chart-sans-kr.otf.gz'),
  ]);
  const initialize: (options: {
    locateFile(name: string): string;
  }) => ReturnType<Parameters<typeof createCanvasKitHwp5ChartCanvasProvider>[0]['initialize']> =
    requireCanvas(fileURLToPath(assetUrl(moduleName)));
  return createCanvasKitHwp5ChartCanvasProvider({
    initialize: () =>
      initialize({
        locateFile(name) {
          if (name !== 'canvaskit.wasm') throw new Error('UnexpectedChartCanvasResource');
          return fileURLToPath(assetUrl('chart-canvas.wasm'));
        },
      }),
    async loadFont() {
      return fontBytes;
    },
  });
}
