import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import {
  HWP5_CHART_LITERAL_BAR_PROFILE,
  HWP5_CHART_LITERAL_COMBO_PROFILE,
} from '../../js/hwp5-chart-literal-profiles.mjs';
import { createCanvasKitHwp5ChartCanvasProvider } from '../../packages/cli/src/hwp5-chart-canvaskit.ts';
import {
  renderHwp5ChartLiteralEditPreview,
  renderHwp5ChartSeriesStructurePreview,
} from '../../web/preview/hwp5-chart-create-preview.mjs';

// The shared chart data comes from the real checked-in OOXML reader. The outer
// literal-edit envelope is synthetic here. Native HWP5 lease tests own its origin.
const gallery = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasm = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', gallery)));
const assets = new URL('../../packages/cli/vendor/chart-canvas/', import.meta.url);
const initialize = createRequire(import.meta.url)(
  fileURLToPath(new URL('chart-canvas.cjs', assets)),
);
const host = await createCanvasKitHwp5ChartCanvasProvider({
  initialize: () =>
    initialize({ locateFile: () => fileURLToPath(new URL('chart-canvas.wasm', assets)) }),
  loadFont: async () => gunzipSync(await readFile(new URL('chart-sans-kr.otf.gz', assets))),
});

async function preview(dual) {
  const document = await createHwpxEditor(wasm);
  const id = dual ? 'hwpx-dual-axis-combo' : 'hwpx-same-axis-combo';
  try {
    document.open(await readFile(new URL(`fixtures/${id}.hwpx`, gallery)));
    const [wrapper] = document.chartNodes(0);
    const { kind: _kind, pair: _pair, host: _host, ...data } = document.chartDisplay(0, wrapper);
    return {
      schemaVersion: 1,
      scope: 'hwp5-chart-literal-edit-preview',
      executionAuthority: false,
      changed: true,
      profile: HWP5_CHART_LITERAL_COMBO_PROFILE,
      xml_sha256: Array.from({ length: 32 }, (_, i) => i),
      pixel_width: 320,
      pixel_height: 240,
      data,
    };
  } finally {
    document.close();
  }
}

const wire = (packet) => new TextEncoder().encode(JSON.stringify(packet));

for (const dual of [false, true]) {
  test(`HWP5 combo literal painter emits a PNG for ${dual ? 'right' : 'shared'} value axes`, async () => {
    const packet = await preview(dual);
    assert.equal(
      packet.data[dual ? 'combo_distinct_value_axes' : 'combo_between_category_axes'],
      true,
    );
    const rendered = await renderHwp5ChartLiteralEditPreview(
      wire(packet),
      { ...host, current: () => true },
      packet.profile,
    );
    assert.equal(rendered.scope, 'hwp5-chart-literal-edit-preview-payload');
    assert.equal(rendered.executionAuthority, false);
    assert.deepEqual(rendered.source_xml_sha256, packet.xml_sha256);
    assert.deepEqual([rendered.pixel_width, rendered.pixel_height], [320, 240]);
    assert.ok(rendered.bytes.length > 1000);
    if (process.env.HWPJS_COMBO_LITERAL_EVIDENCE_DIR)
      await writeFile(
        join(process.env.HWPJS_COMBO_LITERAL_EVIDENCE_DIR, dual ? 'right.png' : 'shared.png'),
        rendered.bytes,
        { flag: 'wx' },
      );
  });
}

test('combo literal painter refuses wrong profile, no-op, conflicting or mistyped axis claims before Canvas', async () => {
  const packet = await preview(true);
  const noCanvas = {
    current: () => true,
    createCanvas: () => assert.fail('Unexpected canvas allocation'),
  };
  const render = (input, requested = HWP5_CHART_LITERAL_COMBO_PROFILE) =>
    renderHwp5ChartLiteralEditPreview(wire(input), noCanvas, requested);
  assert.throws(() => render(packet, HWP5_CHART_LITERAL_BAR_PROFILE), /InvalidChartLiteralPreview/);
  assert.throws(() => render({ ...packet, changed: false }), /InvalidChartLiteralPreview/);
  await assert.rejects(
    render({ ...packet, profile: HWP5_CHART_LITERAL_BAR_PROFILE }, HWP5_CHART_LITERAL_BAR_PROFILE),
    /UnsupportedChartCreatePreviewKind/,
  );
  const noFlags = { ...packet.data };
  delete noFlags.combo_distinct_value_axes;
  for (const data of [
    noFlags,
    { ...packet.data, combo_between_category_axes: true },
    { ...packet.data, combo_between_category_axes: false },
    { ...noFlags, combo_distinct_value_axes: 'true' },
  ])
    await assert.rejects(render({ ...packet, data }), /UnsupportedChartCreatePreviewKind/);
});

test('combination series preview requires its own scope and captured raster dimensions', async () => {
  const packet = await preview(true);
  const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
  const size = { width: packet.pixel_width, height: packet.pixel_height };
  const canvas = { current: () => true, createCanvas: host.createCanvas };
  await assert.rejects(
    renderHwp5ChartSeriesStructurePreview(encode(packet), size, canvas),
    /InvalidChartCreatePreview/u,
  );
  packet.scope = 'hwp5-chart-series-structure-preview';
  await assert.rejects(
    renderHwp5ChartSeriesStructurePreview(
      encode(packet),
      { ...size, width: size.width + 1 },
      canvas,
    ),
    /InvalidChartCreatePreview/u,
  );
  const rendered = await renderHwp5ChartSeriesStructurePreview(encode(packet), size, canvas);
  assert.equal(rendered.scope, 'hwp5-chart-series-structure-preview-payload');
  assert.deepEqual(rendered.source_xml_sha256, packet.xml_sha256);
  assert.equal(rendered.pixel_width, size.width);
  assert.equal(rendered.pixel_height, size.height);
});
