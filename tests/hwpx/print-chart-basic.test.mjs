import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { basicChart } from './print-chart-model.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { supportedPrintBasicChart } from '../../web/preview/print-chart-basic.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';

const literal = ' 새 차트 😀 <&> _x0041_ ';
function titled(kind, text = literal) {
  const source = basicChart(kind, [[10, 20, 30]]);
  source.rich_text.push({
    owner_node: 20,
    owner_role: 'chart_title',
    text_node: 21,
    rich_node: 22,
    paragraph_node: 23,
    run_node: 24,
    value_node: 25,
    text,
    plain_text_complete: true,
  });
  source.print_title_source.owner_node = 20;
  return source;
}

for (const kind of ['barChart', 'lineChart', 'pieChart']) {
  test(kind + ' prints one intact title only on the corresponding source geometry', () => {
    const source = titled(kind);
    const projected = chartPreviewPrimitives(source);
    assert.deepEqual(projected.title.lines, [literal]);
    for (const h5 of [false, true]) {
      const ok = (p, s = source) => supportedPrintBasicChart(p, s, h5);
      assert.equal(ok(projected), true);
      const untitled = basicChart(kind, [[10, 20, 30]]);
      const plain = chartPreviewPrimitives(untitled);
      assert.equal(ok(plain, untitled), true);
      assert.equal(ok(plain), false);
      assert.equal(ok(projected, untitled), false);
      assert.equal(ok(plain, { ...untitled, print_title_source: undefined }), false);
      assert.equal(ok(plain, { ...untitled, print_title_source: { owner_node: 20 } }), false);
      assert.equal(ok(projected, { ...source, print_title_source: { owner_node: 19 } }), false);
      for (const text of ['', ' ', 'a'.repeat(129), 'a\tb', '줄\n바꿈', '줄\u2028바꿈', '\ud800']) {
        const invalid = titled(kind, text);
        assert.equal(ok(chartPreviewPrimitives(invalid), invalid), false);
      }
      const changed = structuredClone(projected);
      changed.title.lines[0] = literal.trim();
      assert.equal(ok(changed), false);
      const forged = structuredClone(projected);
      if (kind === 'barChart') forged.bars[0].rectangle.height /= 2;
      else if (kind === 'lineChart') forged.lines[0].paths[0][1].y /= 2;
      else forged.pie.slices[1].end_fraction -= 0.01;
      assert.equal(ok(forged), false);
    }
  });
}

test('clustered bars retain distinct series placement, signs and zero slots', () => {
  for (const direction of ['bar', 'col']) {
    const source = basicChart(
      'barChart',
      [
        [10, -2, 0],
        [0, 20, 30],
      ],
      direction,
    );
    const p = chartPreviewPrimitives(source);
    assert.equal(supportedPrintBasicChart(p, source, false), true);
    assert.equal(p.bars.length, 6);
    const axis = direction === 'bar' ? 'y' : 'x';
    assert.notEqual(p.bars[0].rectangle[axis], p.bars[3].rectangle[axis]);
    const noSpacing = structuredClone(source);
    noSpacing.plot_settings[0].overlap = null;
    assert.equal(
      supportedPrintBasicChart(chartPreviewPrimitives(noSpacing), noSpacing, false),
      false,
    );
    const zero = basicChart('barChart', [[0, 0, 0]], direction);
    assert.equal(supportedPrintBasicChart(chartPreviewPrimitives(zero), zero, false), false);
  }
});

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
test('chart SDK retains its default data shape and exposes title evidence only on request', async () => {
  const wasmModule = await WebAssembly.compile(
    await readFile(process.env.HWPJS_TEST_WASM || new URL('hwpjs/hwpjs.wasm', root)),
  );
  for (const [name, node, hasTitle] of [
    ['hwp5-chart-create.hwp', 9, false],
    ['chart-create-barChart.hwpx', 12, false],
    ['chart-data-edit.hwpx', 17, true],
  ]) {
    const h5 = name.endsWith('.hwp');
    const original = new Uint8Array(await readFile(new URL('fixtures/' + name, root)));
    const editor = h5
      ? await createExperimentalHwp5Editor(wasmModule, original)
      : await createHwpxEditor(wasmModule);
    try {
      if (!h5) editor.open(original);
      const read = (options) =>
        h5 ? editor.hwp5ChartDisplay(0, node, options).data : editor.chartDisplay(0, node, options);
      const base = read();
      assert.ok(!Object.hasOwn(base, 'print_title_source'));
      const data = read({ includePrintTitleSource: true });
      assert.equal(supportedPrintBasicChart(chartPreviewPrimitives(data), data, h5), true);
      const { print_title_source: proof, ...legacy } = data;
      assert.equal(proof.owner_node, hasTitle ? base.rich_text[0].owner_node : null);
      assert.deepEqual(legacy, base);
      assert.deepEqual(h5 ? editor.save().bytes : editor.save(), original);
    } finally {
      editor.close();
    }
  }
});
