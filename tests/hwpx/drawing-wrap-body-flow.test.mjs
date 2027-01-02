import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutDrawingWrapBody } from '../../web/preview/drawing-wrap-body-flow.mjs';
import { paginateBodyRows } from '../../web/preview/page-row-flow.mjs';
import { drawingPageReference } from '../../web/preview/drawing-page-reference.mjs';
import { projectFloatingDrawing } from '../../web/preview/drawing-page-projection.mjs';

function fixture() {
  const setting = {
    width: 15000,
    height: 22500,
    orientation: 'widely',
    gutter_type: 'left_only',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
  };
  const paragraphs = [
    { section: 0, paragraph: 0, text: '\ufffc글' },
    { section: 0, paragraph: 1, text: '본문😀' },
  ];
  const flows = paragraphs.map((p) => ({
    section: 0,
    paragraph: p.paragraph,
    top_level: true,
    single_column: true,
    page_break: false,
    column_break: false,
  }));
  const rows = paragraphs.map((p) => ({
    ...p,
    kind: 'text',
    startUnit: 0,
    endUnit: p.text.length,
    width: 200,
    height: 20,
    textHeight: 20,
    textTop: 0,
  }));
  const drawings = [
    {
      section: 0,
      drawingNode: 8,
      hostParagraph: 0,
      anchorUnit: 0,
      source: {
        geometry: {
          width: 1500,
          height: 1500,
          width_relative: 4,
          height_relative: 2,
          treat_as_character: false,
          horizontal_offset: 7500,
          vertical_offset: 0,
        },
        position: { relations: [2, 3, 0, 0] },
        flow: { text_wrap: 1, text_flow: 0, outside_margins: [0, 0, 0, 0] },
        text: null,
        caption: null,
      },
    },
  ];
  return { setting, paragraphs, flows, rows, drawings };
}

test('단 첫머리에 매단 어울림 개체가 일시적으로 넘쳐도 다음 쪽에 고정되지 않는다', () => {
  const run = ({ columnBreak = true, horizontal = 2, unit = 0, fits = true } = {}) => {
    const { drawings, paragraphs, flows } = fixture();
    const drawing = drawings[0];
    drawing.source.position.relations = [2, horizontal, 0, 2];
    drawing.source.flow.text_wrap = 0;
    drawing.anchorUnit = unit;
    if (unit) paragraphs[0].text = '글\ufffc';
    flows[0] = { ...flows[0], single_column: false, column_break: columnBreak };
    const pages = [];
    const result = layoutDrawingWrapBody(
      drawings,
      paragraphs,
      ({ minimumRowPage }) => {
        // The first pass with a reservation sends the last line of the preceding
        // paragraph to the next column. Its final measured width can free that line.
        const natural = pages.length === 1 || (!fits && pages.length > 0) ? 2 : 1;
        const page = Math.max(natural, minimumRowPage?.(paragraphs[0]) ?? 0);
        pages.push(page);
        return { state: 'paginated', rows: [], page };
      },
      {
        measure: () => 10,
        placeholders: true,
        paragraphFlows: flows,
        resolveReservations: ({ page }) => ({
          state: 'reserved',
          reservations: [{ section: 0, hostParagraph: 0, drawingNode: 8, pageOrdinal: page }],
        }),
      },
    );
    assert.equal(result.state, 'paginated', result.error);
    assert.equal(result.drawingWrapReservations[0].pageOrdinal, result.page);
    return pages;
  };
  assert.deepEqual(run(), [1, 2, 1, 1]);
  assert.deepEqual(run({ fits: false }), [1, 2, 2]);
  for (const change of [{ columnBreak: false }, { horizontal: 3 }, { unit: 1 }])
    assert.deepEqual(run(change), [1, 2, 2]);
});

test('drawing top-bottom flow excludes the full line without moving the source anchor', () => {
  const f = fixture(),
    before = structuredClone(f);
  const result = layoutDrawingWrapBody(f.drawings, f.paragraphs, (options) =>
    paginateBodyRows(f.rows, f.setting, f.flows, options),
  );
  assert.equal(result.state, 'paginated', result.error);
  assert.equal(result.drawingWrapIterations, 1);
  assert.deepEqual(
    result.rows.map((row) => row.y),
    [40, 60],
  );
  assert.equal(result.drawingWrapReservations[0].rectangle.y, 20);
  assert.equal(result.rows[0].flowAnchorY, 20);
  assert.equal(
    drawingPageReference(f.drawings[0], f.paragraphs, result.rows).boxes.paragraph.y,
    20,
  );
  const projected = projectFloatingDrawing(f.drawings[0], f.paragraphs, {}, result.rows, () => 8);
  assert.equal(projected.state, 'placed', projected.error);
  assert.deepEqual(projected.rectangle, result.drawingWrapReservations[0].rectangle);
  assert.deepEqual(
    result.rows.map((row) => row.text),
    f.paragraphs.map((p) => p.text),
  );
  assert.deepEqual(f, before);
});

test('the empty line of an object stays under it, and only what follows goes below', () => {
  const f = fixture();
  const run = () =>
    layoutDrawingWrapBody(f.drawings, f.paragraphs, (options) =>
      paginateBodyRows(f.rows, f.setting, f.flows, options),
    ).rows.map((row) => row.y);
  for (const [text, expected] of [
    ['\ufffc', [20, 40]],
    ['\ufffc ', [40, 60]],
  ]) {
    f.paragraphs[0].text = f.rows[0].text = text;
    f.rows[0].endUnit = text.length;
    assert.deepEqual(run(), expected, JSON.stringify(text));
  }
});

test('drawing wrapping bounds a changing anchor and rejects nonfinite pre-flow coordinates', () => {
  const f = fixture();
  let call = 0;
  const changing = layoutDrawingWrapBody(
    f.drawings,
    f.paragraphs,
    (options) => {
      const page = paginateBodyRows(f.rows, f.setting, f.flows, options);
      return { ...page, rows: page.rows.map((row) => ({ ...row, pageOrdinal: call++ })) };
    },
    { maxIterations: 1 },
  );
  assert.equal(changing.error, 'DrawingWrapConvergenceLimit');
  assert.equal(changing.drawingWrapIterations, 1);
  const body = paginateBodyRows(f.rows, f.setting, f.flows);
  body.rows[0].flowAnchorY = NaN;
  assert.equal(drawingPageReference(f.drawings[0], f.paragraphs, body.rows).state, 'unavailable');
});

test('drawing wrap keeps bounded failure, margins, and layout refusal instead of overlap fallback', () => {
  const f = fixture();
  const run = (options) =>
    layoutDrawingWrapBody(
      f.drawings,
      f.paragraphs,
      (options) => paginateBodyRows(f.rows, f.setting, f.flows, options),
      options,
    );
  assert.equal(run({ maxIterations: 0 }).error, 'InvalidDrawingWrapBudget');
  f.drawings[0].source.flow.outside_margins = [0, 0, 0, 750];
  assert.equal(run().rows[0].y, 50);
  f.drawings[0].source.flow.outside_margins = null;
  assert.equal(run().error, 'missing_margins');
  assert.equal(
    layoutDrawingWrapBody(f.drawings, f.paragraphs, () => ({
      state: 'unavailable',
      error: 'ExistingBodyFailure',
    })).error,
    'ExistingBodyFailure',
  );
});

test('drawing wrap refuses ignored row reservations and later table intersections', () => {
  const f = fixture();
  const ignored = layoutDrawingWrapBody(f.drawings, f.paragraphs, () =>
    paginateBodyRows(f.rows, f.setting, f.flows),
  );
  assert.equal(ignored.error, 'IncompleteDrawingWrapFlow');
  const table = layoutDrawingWrapBody(f.drawings, f.paragraphs, (options) => ({
    ...paginateBodyRows(f.rows, f.setting, f.flows, options),
    tableCollisionFootprints: [
      { section: 0, pageOrdinal: 0, rectangle: { x: 20, y: 20, width: 200, height: 20 } },
    ],
  }));
  assert.equal(table.error, 'IncompleteDrawingWrapFlow');
});

test('drawing wrap checks only visible cell text without dropping clipped rows', () => {
  const f = fixture();
  const run = (pageClip) =>
    layoutDrawingWrapBody(f.drawings, f.paragraphs, (options) => {
      const body = paginateBodyRows(f.rows, f.setting, f.flows, options);
      return {
        ...body,
        rows: body.rows.map((row, i) => (i ? { ...row, y: 20, pageClip } : row)),
      };
    });
  const hidden = run({ x: 20, y: 70, width: 200, height: 4 });
  assert.equal(hidden.state, 'paginated', hidden.error);
  assert.equal(hidden.rows.length, 2);
  assert.equal(hidden.rows[1].text, f.rows[1].text);
  const partial = run({ x: 20, y: 35, width: 200, height: 10 });
  assert.equal(partial.error, 'IncompleteDrawingWrapFlow');
  assert.equal(partial.collisionBounds.height, 5);
  assert.equal(run({ x: 20, y: 70, width: 0, height: 4 }).error, 'IncompleteDrawingWrapFlow');
});

test('drawing wrap validates widthless paragraph gaps against the full placed column', () => {
  const f = fixture();
  f.rows.push({ section: 0, paragraph: 1, kind: 'gap', text: '', height: 12 });
  const run = (mutate) =>
    layoutDrawingWrapBody(f.drawings, f.paragraphs, (options) => {
      const body = paginateBodyRows(f.rows, f.setting, f.flows, options);
      return mutate ? mutate(body) : body;
    });
  const placed = run();
  assert.equal(placed.state, 'paginated', placed.error);
  assert.equal(placed.rows.at(-1).width, undefined);
  assert.equal(placed.rows.at(-1).referenceBoxes.column.width, 200);
  const overlap = run((body) => ({
    ...body,
    rows: body.rows.map((row) => (row.kind === 'gap' ? { ...row, y: 20 } : row)),
  }));
  assert.equal(overlap.error, 'IncompleteDrawingWrapFlow');
  const missing = run((body) => ({
    ...body,
    rows: body.rows.map((row) =>
      row.kind === 'gap' ? { ...row, referenceBoxes: undefined } : row,
    ),
  }));
  assert.equal(missing.error, 'IncompleteDrawingWrapFlow');
});

test('a full-width table band clears a square only in the column it touches', () => {
  const f = fixture();
  f.drawings[0].source.flow.text_wrap = 0;
  const run = (x, right = 0, textWrap = 0) => {
    const row = { kind: 'gap', section: 0, paragraph: 1, pageOrdinal: 0, height: 120 };
    const column = { x: 200, width: 100, y: 0, height: 250 };
    const item = {
      section: 0,
      pageOrdinal: 0,
      drawingNode: 8,
      hostParagraph: 0,
      flow: { textWrap, textFlow: 0, outsideMargins: [0, right, 0, 375] },
      rectangle: { x, y: 70, width: 20, height: 40 },
    };
    const before = structuredClone(item);
    const result = layoutDrawingWrapBody(
      f.drawings,
      f.paragraphs,
      ({ rowY }) => {
        const y = rowY?.(row, { y: 30, column, pageOrdinal: 0, columnOrdinal: 1 }) ?? 30;
        return { state: 'paginated', rows: [{ ...row, y, referenceBoxes: { column } }] };
      },
      {
        measure: () => 10,
        resolveReservations: () => ({ state: 'reserved', reservations: [item] }),
      },
    );
    assert.equal(result.state, 'paginated', result.error);
    assert.deepEqual(item, before);
    return result.rows[0].y;
  };
  assert.equal(run(40), 30);
  assert.equal(run(180), 30);
  assert.equal(run(180, 1), 115);
  assert.equal(run(220), 115);
  assert.equal(run(300), 30);
  assert.equal(run(40, 0, 1), 115);
});
