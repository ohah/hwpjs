import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexPrintEquations, printEquationSources } from '../../web/preview/print-equations.mjs';
import { paintEquation } from '../../web/preview/equation-paint.mjs';

const paint = {
  node: 17,
  unit: 0,
  plan: {
    ready: true,
    blockers: [],
    requests: [{ text: 'x', size: 10, style: { italic: false, bold: false } }],
  },
  layout: {
    box: { width: 8, ascent: 10, descent: 2 },
    glyphs: [{ request: 0, x: 1, baseline: 0 }],
    rules: [],
  },
};

test('equation print requires the native source witness and one complete physical text row', () => {
  const paragraph = {
    section: 0,
    paragraph: 2,
    text: '\ufffc',
    equations: [{ node: 17, unit: 0 }],
    equationPaint: [paint],
    inlinePrintEquationNodes: [17],
  };
  const content = {
    format: 'hwpx',
    equationPaintAvailable: true,
    paragraphs: [paragraph],
    paragraphFlows: [{ section: 0, paragraph: 2, host: 'body', top_level: true }],
  };
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 2,
    pageOrdinal: 0,
    startUnit: 0,
    endUnit: 1,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 8 },
    ],
    y: 40,
    x: 40,
    height: 20,
    textHeight: 12,
  };
  const pages = [{ ordinal: 0, section: 0, x: 0, y: 0, width: 100, height: 100 }];
  assert.equal(printEquationSources(content).get('0:2:0').paint, paint);
  assert.equal(indexPrintEquations(pages, content, [row])[0].get('0:2:0').row, row);
  assert.throws(
    () => indexPrintEquations(pages, content, [row, row]),
    /PrintEquationPaintIncomplete/,
  );
  assert.throws(
    () => indexPrintEquations(pages, content, [{ ...row, pageOrdinal: 1 }]),
    /PrintEquationPaintIncomplete/,
  );
  delete paragraph.inlinePrintEquationNodes;
  assert.throws(() => printEquationSources(content), /PrintObjectCoverageUnverified:equations/);
  paragraph.floatingEquationFrames = [
    { node: 17, width: 1500, height: 1500, margins: [75, 0, 0, 0] },
  ];
  const floatingRow = {
    ...row,
    text: '\ufffc',
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 0 },
    ],
  };
  assert.deepEqual(indexPrintEquations(pages, content, [floatingRow])[0].get('0:2:0'), {
    x: 41,
    y: 48,
    bounds: { x: 40, y: 48, width: 21, height: 20 },
    paint,
    row: floatingRow,
    floating: true,
  });
  assert.throws(
    () => indexPrintEquations(pages, content, [{ ...row, text: '\ufffc' }]),
    /PrintEquationPaintIncomplete/,
  );
  assert.throws(
    () => indexPrintEquations(pages, content, [{ ...floatingRow, x: 80 }]),
    /PrintEquationPaintIncomplete/,
  );
});

test('settled Canvas glyph metrics must fit before an equation is painted', () => {
  const glyphs = [];
  const ctx = {
    save() {},
    restore() {},
    measureText: () => ({
      actualBoundingBoxLeft: 1,
      actualBoundingBoxRight: 5,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 2,
    }),
    fillText: (...args) => glyphs.push(args),
  };
  const args = [ctx, paint.plan, paint.layout, 'serif', 10, 20];
  assert.throws(() => paintEquation(...args, () => false), /InvalidEquationPaintPlan/);
  assert.deepEqual(glyphs, []);
  paintEquation(...args, (...bounds) => {
    assert.deepEqual(bounds, [10, 12, 16, 22]);
    return true;
  });
  assert.deepEqual(glyphs, [['x', 11, 20]]);
});
