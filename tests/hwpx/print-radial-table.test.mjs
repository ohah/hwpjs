import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import {
  tableBorderPaintIndex,
  tableBorderPaintPlan,
  tableBorderPlanForBox,
} from '../../web/preview/table-border-plan.mjs';
import { paintTableBorder } from '../../web/preview/table-border-paint.mjs';

import { hwp5TableBorderPaintPlan } from '../../web/preview/hwp5-table-border-plan.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
async function load(format, fixture) {
  const reader = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(new URL('fixtures/' + fixture, root));
    const result = await reader.request({ kind: 'load', format, bytes });
    assert.equal(result.kind, 'load', result.error);
    return result.content;
  } finally {
    await reader.dispose();
  }
}
function observe() {
  const commands = [],
    stops = [];
  const gradient = {
    addColorStop(at, color) {
      stops.push([at, color]);
    },
  };
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    setLineDash() {},
    moveTo() {},
    lineTo() {},
    createRadialGradient(...args) {
      commands.push(['circle', ...args]);
      return gradient;
    },
    fillRect(...rect) {
      assert.equal(this.fillStyle, gradient);
      commands.push(['fill', ...rect]);
    },
    stroke() {
      commands.push(['stroke']);
    },
  };
  return { commands, stops, ctx };
}

for (const format of ['hwp5', 'hwpx']) {
  const h5 = format === 'hwp5';
  const name = h5 ? 'sample-5017.hwp' : 'sample-5017.hwpx';
  const c = await load(format, name);
  const layout = (h5 ? layoutHwp5PageContent : layoutPageContent)(
    c,
    (t) => ({ width: t.length * 9, height: 40 / 3 }),
    20000,
    { documentOutput: true },
  );
  const index = tableBorderPaintIndex(c);
  const box = layout.boxes.find(
    (b) => b.tableNode === (h5 ? 31 : 69) && b.listNode === (h5 ? 42 : 99),
  );
  const plan = tableBorderPlanForBox(index, box);
  const style = (h5 ? c.hwp5BorderFillSources : c.tableBorderSources[0].styles).find(
    (s) => s.id === 7,
  );
  const qualify = h5 ? hwp5TableBorderPaintPlan : tableBorderPaintPlan;
  test(name + ' resolves a single opaque radial cell using its complete placed extent', () => {
    const cells = [...index.cells.values()];
    assert.equal(cells.length, 9);
    assert.equal(cells.filter((s) => s.fill?.state === 'radial_gradient').length, 1);
    assert.equal(
      cells.some((s) => s.state === 'unavailable'),
      false,
    );
    assert.deepEqual(qualify(style), plan);
    assert.deepEqual(plan.fill, {
      state: 'radial_gradient',
      start: 63,
      end: 127,
      rasterParity: 'unverified',
    });
    assert.ok(box.height > 282 / 75);
    const { commands, stops, ctx } = observe();
    const top = layout.pages[box.pageOrdinal].paper.y;
    assert.equal(paintTableBorder(ctx, box, plan, top), true);
    const { x, y, width: w, height: h } = box;
    assert.deepEqual(commands, [
      ['circle', x + w, y - top, 0, x + w, y - top, Math.hypot(w, h)],
      ['fill', x, y - top, w, h],
      ...Array.from({ length: 4 }, () => ['stroke']),
    ]);
    assert.equal(stops.length, 100);
    for (let i = 0; i < 50; i++) {
      const color = '#' + (63 + Math.trunc((64 * i) / 49)).toString(16).repeat(3);
      assert.deepEqual(stops.slice(i * 2, i * 2 + 2), [
        [Math.max(0, (i - 0.5) / 49), color],
        [Math.min(1, (i + 0.5) / 49), color],
      ]);
    }
  });
  const raw =
    ([index, value]) =>
    (s) =>
      (s.fill_report.nodes[0].raw[index] = value);
  test(name + ' gives other centers, steps and colors the common radial rule', () => {
    const changes = h5
      ? [
          (s) => (s.gradient.center_x = 90),
          (s) => (s.gradient.center_y = 10),
          (s) => (s.gradient.angle = 90),
          (s) => (s.gradient.blur = 51),
          (s) => (s.gradient.blur_center = 0),
          (s) => (s.gradient.colors[1] = 0x7f7ffe),
          (s) => s.gradient.colors.reverse(),
          (s) => (s.alpha = null),
        ]
      : [
          [6, '90'],
          [7, '10'],
          [5, '90'],
          [8, '51'],
          [10, '0'],
        ].map(raw);
    for (const [index, change] of changes.entries()) {
      const v = structuredClone(style);
      change(v);
      const { fill } = qualify(v);
      assert.equal(fill?.state, 'center_gradient', String(change));
      assert.deepEqual(fill.center, [index === 0 ? 0.9 : 1, index === 1 ? 0.1 : 0]);
      const { ctx, commands } = observe();
      assert.equal(paintTableBorder(ctx, box, { ...plan, fill }, box.y), true);
      const [, x, y, , , , radius] = commands[0];
      assert.deepEqual([x, y], [box.x + box.width * fill.center[0], box.height * fill.center[1]]);
      // The last color reaches the corner that is farthest from the center.
      const [atX, atY] = fill.center;
      assert.equal(radius, Math.hypot(box.width * atX, box.height * (1 - atY)));
    }
  });
  test(name + ' refuses alpha, unknown parts, or incomplete color ownership', () => {
    const changes = h5
      ? [
          (s) => (s.gradient.positions = [1]),
          (s) => (s.gradient.center_x = 101),
          (s) => (s.alpha.gradient = 1),
          (s) => (s.additional_bytes = 2),
          (s) => (s.pattern = {}),
          (s) => (s.extra_bytes = 1),
        ]
      : [
          ...[
            [6, '101'],
            [7, null],
            [11, '1'],
            [9, '3'],
          ].map(raw),
          (s) => s.semantic_fill_colors.pop(),
          (s) => (s.fill_report.nodes[2].parent_node_index = 1),
        ];
    for (const change of changes) {
      const v = structuredClone(style);
      change(v);
      assert.equal(qualify(v).state, 'unavailable', String(change));
    }
  });
  test(
    name + ' refuses a partial cell or missing gradient allocation before painting any border',
    () => {
      for (const change of [
        { cellFragment: 0 },
        { pageClip: {} },
        { transform: {} },
        { continuesAfter: true },
        { continuesBefore: true },
        { createdCell: true },
      ]) {
        const { ctx, commands } = observe();
        assert.equal(paintTableBorder(ctx, { ...box, ...change }, plan, 0), false);
        assert.deepEqual(commands, []);
      }
      for (const createRadialGradient of [undefined, () => null, () => ({})]) {
        const { ctx, commands } = observe();
        assert.equal(paintTableBorder({ ...ctx, createRadialGradient }, box, plan, 0), false);
        assert.deepEqual(commands, []);
      }
    },
  );
}
