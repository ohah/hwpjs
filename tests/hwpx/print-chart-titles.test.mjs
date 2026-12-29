import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { paintChartPreview } from '../../web/preview/chart-preview-paint.mjs';
import { printChartResourceSupported } from '../../web/preview/print-charts.mjs';
import { supportedPrintCombo } from '../../web/preview/print-chart-combo.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));

function draw(primitives, titleWidth) {
  const calls = [];
  const ctx = new Proxy(
    {
      measureText(text) {
        return { width: text === primitives.title.lines[0] ? titleWidth : 20 };
      },
      fillText(...args) {
        calls.push(args);
      },
    },
    { get: (target, key) => (key in target ? target[key] : () => {}) },
  );
  const frame = { x: 10, y: 30, width: 288, height: 192, primitives };
  const ok = paintChartPreview(ctx, frame, 10, undefined, { requireTitleFit: true });
  return { ok, calls };
}

for (const [format, name, title] of [
  ['hwp5', 'hwp5-editable-chart-title.hwp', '  조합 제목 😀 <&>  '],
  ['hwpx', 'hwpx-editable-chart-title.hwpx', '  제목 😀  _x0041_ & <끝>  '],
]) {
  test(
    format + ' combo print uses the current literal title once with no truncation or squeezing',
    async () => {
      const reader = createReaderRuntime({ wasmModule });
      try {
        const bytes = await readFile(new URL('fixtures/' + name, root));
        const load = await reader.request({ kind: 'load', format, bytes });
        assert.equal(load.kind, 'load', load.error);
        const h5 = format === 'hwp5';
        if (h5) {
          assert.equal(load.content.hwp5ChartTargets.length, 1);
          assert.equal(load.content.hwp5ChartTargets[0].section, 0);
        }
        const { chart, error } = await reader.request(
          h5
            ? {
                kind: 'hwp5-chart-display',
                section: 0,
                controlNode: load.content.hwp5ChartTargets[0].controlNode,
              }
            : { kind: 'chart-display', section: 0, wrapper: 12 },
        );
        assert.equal(error, undefined);
        const source = h5 ? chart.data : chart;
        const primitives = chartPreviewPrimitives(source);
        assert.deepEqual(primitives.title.lines, [title]);
        assert.equal(printChartResourceSupported(source), true);
        assert.equal(supportedPrintCombo(primitives, source), true);
        assert.equal(Boolean(primitives.right_value_axis), h5);
        const { ok, calls } = draw(primitives, 272);
        assert.equal(ok, true);
        const drawn = calls.filter(([s]) => s === title);
        assert.deepEqual(
          drawn.map(([, x, , room]) => [x, room]),
          [[154, 272]],
        );
        assert.ok(drawn[0][2] > 20 && drawn[0][2] < 60);
        assert.deepEqual(draw(primitives, 272.1), { ok: false, calls: [] });
        const [run] = source.rich_text;
        for (const text of ['', '   ', '줄\n바꿈', 'a'.repeat(129), '\ud800', '가\t나']) {
          assert.equal(
            printChartResourceSupported({ ...source, rich_text: [{ ...run, text }] }),
            false,
            text,
          );
        }
        for (const rich_text of [
          [{ ...run, plain_text_complete: false }],
          [run, { ...run, owner_node: 3 }],
          [run, run],
        ]) {
          assert.equal(printChartResourceSupported({ ...source, rich_text }), false);
        }
        const changed = { ...source, rich_text: [{ ...run, text: '새 제목 😀' }] };
        assert.equal(supportedPrintCombo(primitives, changed), false);
        assert.equal(supportedPrintCombo(chartPreviewPrimitives(changed), changed), true);
        const untitled = { ...source, rich_text: [] };
        assert.equal(printChartResourceSupported(untitled), true);
        assert.equal(supportedPrintCombo(primitives, untitled), false);
      } finally {
        await reader.dispose();
      }
    },
  );
}
