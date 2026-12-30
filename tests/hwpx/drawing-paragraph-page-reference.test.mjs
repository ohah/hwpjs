import test from 'node:test';
import assert from 'node:assert/strict';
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
