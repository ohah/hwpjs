import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvasKitHwp5ChartCanvasProvider } from '../src/hwp5-chart-canvaskit.ts';

const fontBytes = Uint8Array.of(2);
const loadFont = async () => fontBytes;

test('CanvasKit provider loads explicit assets, reuses initialization and releases each canvas once', async () => {
  const context = {};
  let allocations = 0;
  let disposals = 0;
  let fontLoads = 0;
  const provider = await createCanvasKitHwp5ChartCanvasProvider({
    loadFont,
    async initialize() {
      return {
        MakeCanvas(width, height) {
          assert.deepEqual([width, height], [350, 200]);
          allocations++;
          return {
            loadFont(bytes, descriptors) {
              assert.equal(bytes, fontBytes);
              assert.deepEqual(descriptors, { family: 'sans-serif' });
              fontLoads++;
            },
            getContext: () => context,
            toDataURL: () => 'data:image/png;base64,AQID',
            dispose: () => {
              disposals++;
            },
          };
        },
      };
    },
  });
  for (let index = 0; index < 2; index++) {
    const canvas = provider.createCanvas(350, 200);
    assert('convertToBlob' in canvas);
    assert.equal(canvas.getContext('2d'), context);
    assert.throws(() => {
      canvas.width = 351;
    }, /UnsupportedChartCanvasKitResize/u);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    assert.equal(blob.type, 'image/png');
    assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), Uint8Array.of(1, 2, 3));
    canvas.width = canvas.height = 0;
    assert.deepEqual([canvas.width, canvas.height], [0, 0]);
    assert.equal(canvas.getContext('2d'), null);
    await assert.rejects(
      canvas.convertToBlob({ type: 'image/png' }),
      /DisposedChartCanvasKitCanvas/u,
    );
  }
  assert.deepEqual([allocations, disposals, fontLoads], [2, 2, 2]);
});

test('CanvasKit provider disposes the surface when font registration throws', async () => {
  let disposals = 0;
  const provider = await createCanvasKitHwp5ChartCanvasProvider({
    loadFont,
    async initialize() {
      return {
        MakeCanvas: () => ({
          getContext: () => ({}),
          toDataURL: () => '',
          loadFont() {
            throw new Error('InvalidFont');
          },
          dispose() {
            disposals++;
          },
        }),
      };
    },
  });
  assert.throws(() => provider.createCanvas(350, 200), /InvalidFont/u);
  assert.equal(disposals, 1);
});
