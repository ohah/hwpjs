import test from 'node:test';
import assert from 'node:assert/strict';
import { reserveCellFloatingDrawings } from '../../web/preview/cell-floating-drawing-flow.mjs';
import { cellFloatingDrawingBands } from '../../web/preview/cell-floating-drawing-bands.mjs';
import { initialGroupPapers } from '../../web/preview/paper-group-anchor.mjs';
import { moveLayoutRow } from '../../web/preview/layout-world-offset.mjs';
import { drawingPageReference } from '../../web/preview/drawing-page-reference.mjs';

test('drawing paragraph frame follows its validated anchor page while requiring every source unit', () => {
  const drawing = {
    section: 0,
    drawingNode: 7,
    hostParagraph: 3,
    anchorUnit: 1,
    source: { position: { relations: [2, 3, 0, 0] } },
  };
  const paragraphs = [{ section: 0, paragraph: 3, text: '앞\ufffc끝' }];
  const rows = [0, 1].map((pageOrdinal) => ({
    kind: 'text',
    section: 0,
    paragraph: 3,
    startUnit: pageOrdinal,
    endUnit: pageOrdinal === 0 ? 1 : 3,
    text: pageOrdinal === 0 ? '앞' : '\ufffc끝',
    pageOrdinal,
    columnOrdinal: 0,
    x: 20,
    y: pageOrdinal * 500,
    width: 100,
    height: 20,
    textHeight: 16,
    textTop: 0,
  }));
  const before = structuredClone({ drawing, paragraphs, rows });
  const selected = drawingPageReference(drawing, paragraphs, rows);
  assert.equal(selected.state, 'selected', selected.error);
  assert.equal(selected.host.pageOrdinal, 1);
  assert.deepEqual(selected.boxes.paragraph, {
    section: 0,
    paragraph: 3,
    x: 20,
    y: 500,
    width: 100,
    height: 16,
  });
  assert.equal(
    drawingPageReference(drawing, paragraphs, rows.slice(1)).error,
    'MissingDrawingParagraphReference',
  );
  assert.equal(
    drawingPageReference(drawing, paragraphs, [rows[1], rows[1]]).error,
    'AmbiguousDrawingPageAnchor',
  );
  assert.equal(
    drawingPageReference(drawing, paragraphs, [
      rows[0],
      { ...rows[1], transform: [1, 0, 0, 1, 0, 0] },
    ]).error,
    'MissingDrawingParagraphReference',
  );
  assert.deepEqual({ drawing, paragraphs, rows }, before);
});

test('겹친 그림 묶음이 글줄을 다음 쪽으로 밀어도 먼저 자리 잡은 그림과 자식의 용지를 유지한다', () => {
  const paper = { x: 20, y: 20, width: 200, height: 300 };
  const pages = [{ ordinal: 0, columns: [{}], paper }];
  const roots = [1, 2].map((i) => ({
    section: 3,
    hostParagraph: i,
    anchorUnit: 1,
    containerNode: i + 5,
    source: {
      container_node: i + 5,
      group_context: null,
      geometry: { treat_as_character: false, width_relative: 4, height_relative: 2 },
      position: { relations: [0, 0, 0, 0], flags: [false, false, true, false] },
      flow: { text_wrap: 1 },
    },
  }));
  const placed = roots.map(({ containerNode }) => ({
    containerNode,
    columnOrdinal: 0,
    pageOrdinal: 0,
    rectangle: { x: 25, y: 50, width: 170, height: 130 },
  }));
  const held = initialGroupPapers(roots, placed, pages);
  assert.deepEqual([...held.keys()], [6]);
  const row = {
    kind: 'text',
    section: 3,
    paragraph: 1,
    startUnit: 0,
    endUnit: 2,
    x: 20,
    y: 370,
    width: 30,
    height: 20,
    pageOrdinal: 1,
    columnOrdinal: 0,
    referenceBoxes: { paper: { ...paper, y: 340 } },
    reservedGroupRoot: 6,
    reservedGroupPaper: held.get(6),
  };
  const owner = [{ section: 3, paragraph: 1, text: '가\ufffc' }];
  const before = structuredClone(row);
  const moved = moveLayoutRow(row, 1000, 4, 15);
  const reference = (drawing) => drawingPageReference(drawing, owner, [moved]);
  const result = reference(roots[0]);
  assert.equal(result.state, 'selected');
  assert.equal(result.host.pageOrdinal, 4);
  assert.deepEqual(result.boxes.paper, { ...paper, x: 35, y: 1020 });
  assert.equal(moved.pageOrdinal, 5);
  assert.equal(moved.referenceBoxes.paper.y, 1340);
  assert.deepEqual(row, before);
  const other = { ...roots[0], source: roots[1].source };
  assert.equal(reference(other).host, moved);
  for (const change of [
    (r) => (r[0].source.position.flags[3] = true),
    (r) => (r[1].source.position.relations[0] = 2),
    (r) => (r[0].source.flow.text_wrap = 0),
    (r) => (r[0].anchorUnit = 0),
    (r) => (r[1].section = 4),
  ]) {
    const copy = structuredClone(roots);
    change(copy);
    assert.equal(initialGroupPapers(copy, placed, pages).size, 0);
  }
  placed[1].rectangle.y += 130;
  assert.equal(initialGroupPapers(roots, placed, pages).size, 0);
});

test('표 안에 본문 두 줄을 두고 글상자와 빈 줄만 다음 쪽에 놓아도 앵커는 원문에 남는다', () => {
  const key = { section: 0, tableNode: 4, listNode: 8 };
  const owner = {
    section: 0,
    paragraph: 3,
    text: '가\ufffc나',
    tableCell: { tableNode: 4, listNode: 8 },
  };
  const paragraphs = [owner, { ...owner, paragraph: 5, text: '' }];
  const cell = { listNode: 8, paragraphs: [3, 5] };
  const table = { section: 0, tableNode: 4, cells: [cell], pagination: { page_break: 'cell' } };
  const drawing = {
    section: 0,
    drawingNode: 7,
    hostParagraph: 3,
    anchorUnit: 1,
    source: {
      geometry: {
        width: 3000,
        height: 3000,
        width_relative: 4,
        height_relative: 2,
        treat_as_character: false,
        horizontal_offset: 0,
        vertical_offset: 1575,
      },
      rendering: { matrix: [1, 0, 0, 0, 1, 0], angle: 0, flip: [false, false], reverse: null },
      rendering_corners: [
        [0, 0],
        [3000, 0],
        [3000, 3000],
        [0, 3000],
      ],
      flow: { text_wrap: 0, text_flow: 0, outside_margins: [0, 0, 0, 0] },
      position: { flags: [false, true, false, false], relations: [2, 3, 0, 0] },
      group_context: null,
    },
  };
  const rows = [
    [3, 0, 0, 2],
    [3, 10, 2, 3],
    [5, 25, 0, 0],
  ].map(([paragraph, y, startUnit, endUnit]) => ({
    ...key,
    kind: 'text',
    x: 0,
    y,
    width: 90,
    height: 10,
    textHeight: 10,
    textTop: 0,
    paragraph,
    startUnit,
    endUnit,
    text: owner.text.slice(startUnit, endUnit),
    boundaries: Array.from({ length: endUnit - startUnit + 1 }, (_, j) => ({
      unit: j + startUnit,
      x: j * 5,
    })),
  }));
  const input = { table, cell, paragraphs, width: 90, height: 70, flow: { height: 70, rows } };
  const before = structuredClone(input);
  for (const held of [false, null, true]) {
    drawing.source.position.flags[3] = held;
    const flow = reserveCellFloatingDrawings(input, [drawing]);
    assert.ok(flow.rows, flow.error);
    const cuts = cellFloatingDrawingBands(table, cell, flow);
    assert.equal(cuts.state, 'prepared');
    assert.deepEqual(
      cuts.bands.map((b) => [b.start, b.end]),
      held
        ? [[0, 61]]
        : [
            [0, 21],
            [21, 61],
          ],
    );
    if (held) continue;
    const placed = flow.rows.map((row, i) => ({
      ...row,
      x: 20,
      y: i === 2 ? 504 : 400 + row.y,
      pageOrdinal: i === 2 ? 1 : 0,
    }));
    const at = drawingPageReference(drawing, paragraphs, placed);
    assert.equal(at.state, 'selected', at.error);
    assert.equal(at.host.pageOrdinal, 1);
    assert.equal(at.boxes.paragraph.paragraph, 3);
    assert.equal(at.boxes.paragraph.y, 479);
    assert.equal(at.boxes.paragraph.x, 20);
    assert.equal(
      drawingPageReference(drawing, paragraphs, placed.slice(0, 2)).error,
      'InvalidDrawingPageAnchor',
    );
    placed[2].listNode++;
    assert.equal(
      drawingPageReference(drawing, paragraphs, placed).error,
      'InvalidDrawingPageAnchor',
    );
  }
  assert.deepEqual(input, before);
});
