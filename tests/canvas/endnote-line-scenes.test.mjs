import { measureNoteBodies } from '../../web/preview/note-body-measurement.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { endnoteLineScenes } from '../../web/preview/endnote-line-scenes.mjs';
import {
  prepareEndnoteBodyFlow,
  projectEndnoteBodySlots,
} from '../../web/preview/endnote-body-flow.mjs';

const direct = new Set([1, 2, 3]);
const makeScene = () => {
  const box = { x: 10, y: 21, width: 40, height: 18 };
  const root = {
    section: 0,
    paragraph: 2,
    objectNode: 10,
    unit: 0,
    rectangle: box,
    pageOrdinal: 0,
  };
  const lines = [...direct].map((paragraph, i) => ({
    kind: 'text',
    section: 0,
    paragraph,
    text: i === 1 ? '\ufffc' : '해설',
    startUnit: 0,
    endUnit: i === 1 ? 1 : 2,
    x: 0,
    y: i * 20,
    height: 20,
    pageOrdinal: 0,
  }));
  lines[1].inlineGroupPlacements = [root];
  return {
    height: 60,
    width: 120,
    boxes: [],
    numberPrefixes: [],
    flowPictures: [],
    rows: [
      ...lines,
      {
        kind: 'text',
        section: 0,
        paragraph: 4,
        drawingNode: 11,
        x: 13,
        y: 25,
        height: 10,
        pageOrdinal: 0,
        text: '다른 풀이',
      },
    ],
    placedContainers: [{ ...root, containerNode: 10, outerRectangle: box }],
    placedDrawings: [{ drawingNode: 11, rectangle: box, pageOrdinal: 0 }],
    placedCurves: [],
  };
};

test('the inline group, label and anchor move together with the middle line across columns', () => {
  const scene = makeScene(),
    before = structuredClone(scene);
  const parts = endnoteLineScenes([scene], direct);
  assert.deepEqual(
    parts.map((t) => [t.height, t.rows.length]),
    [
      [20, 1],
      [20, 2],
      [20, 1],
    ],
  );
  const flow = {
    kind: 'endnote',
    section: 0,
    noteNode: 9,
    paragraphs: [...direct],
    ...scene,
    scenePages: parts,
  };
  const opts = {
    kind: 'endnote',
    section: 0,
    state: 'selected',
    aboveLine: 0,
    belowLine: 2,
    betweenNotes: 0,
  };
  const flows = [...direct].map((paragraph) => ({ section: 0, paragraph }));
  const plan = prepareEndnoteBodyFlow([flow], opts, { height: 1 }, flows, { sceneColumns: true });
  assert.equal(plan.rows[0].keepNextHeight, 20);
  assert.equal(
    prepareEndnoteBodyFlow([flow], opts, { height: 1 }, [...flows, flows[0]]).error,
    'MissingEndnoteBodyFlow',
  );
  assert.deepEqual(
    plan.flows.map((f) => f.column_break),
    [false, false, false],
  );
  const columns = [
    { x: 10, y: 200, width: 120, height: 100 },
    { x: 150, y: 200, width: 120, height: 100 },
  ];
  const page = {
    pages: [{ ordinal: 1, columns }],
    rows: plan.rows.slice(1).map((row, i) => ({
      ...row,
      x: i ? 150 : 10,
      y: [280, 200, 220][i],
      pageOrdinal: 1,
      columnOrdinal: i ? 1 : 0,
    })),
  };
  assert.equal(projectEndnoteBodySlots(page, [flow, flow]).error, 'InvalidNoteSceneProjection');
  const result = projectEndnoteBodySlots(page, [flow]);
  assert.equal(result.state, 'projected', result.error);
  assert.deepEqual(
    result.rows.map((r) => [r.paragraph, r.pageOrdinal, r.columnOrdinal, r.y]),
    [
      [1, 1, 0, 280],
      [2, 1, 1, 200],
      [4, 1, 1, 205],
      [3, 1, 1, 220],
    ],
  );
  const expected = { x: 160, y: 201, width: 40, height: 18 };
  assert.deepEqual(result.placedDrawings[0].rectangle, expected);
  assert.deepEqual(result.placedContainers[0].outerRectangle, expected);
  assert.deepEqual(result.rows[1].inlineGroupPlacements[0].rectangle, expected);
  assert.deepEqual(scene, before);
  const hard = prepareEndnoteBodyFlow(
    [{ ...flow, scenePages: [scene, scene] }],
    opts,
    { height: 1 },
    flows,
    { sceneColumns: true },
  );
  assert.equal(hard.flows[1].column_break, true);
});

test('retain the whole note if measured rows are not contiguous or an object crosses the line', () => {
  for (const change of [
    (s) => s.rows[1].y++,
    (s) => (s.rows[0].keepNextHeight = 20),
    (s) => (s.rows[1].inlineGroupPlacements[0].unit = 1),
    (s) => (s.placedContainers[0].outerRectangle.height += 3),
    (s) => (s.placedDrawings[0].rectangle = { x: 0, y: 19, width: 3, height: 4 }),
    (s) => (s.rows.at(-1).height = 18),
    (s) => (s.rows.at(-1).transform = [1, 0, 0, 1, 0, 0]),
    (s) => delete s.rows[1].inlineGroupPlacements[0].unit,
    (s) => (s.rows[1].inlineGroupPlacements[0].unit = 1),
    (s) => s.flowPictures.push({}),
    (s) => s.boxes.push({}),
    (s) => s.numberPrefixes.push({}),
  ]) {
    const s = makeScene();
    change(s);
    assert.equal(endnoteLineScenes([s], direct), null);
  }
});

test('a column endnote with its own spacing retains internal line advances and trims only the final one', () => {
  const content = {
    paragraphs: [
      { section: 0, paragraph: 0, text: '\ufffc' },
      { section: 0, paragraph: 1, text: '해설' },
      { section: 0, paragraph: 2, text: '본문' },
    ],
    hwp5Notes: [
      {
        section: 0,
        controlNode: 7,
        listNode: 8,
        hostParagraph: 0,
        anchorUnit: 0,
        kind: 'endnote',
        paragraphs: [1, 2],
      },
    ],
    paragraphFlows: [
      { section: 0, paragraph: 0, host: 'body', top_level: true },
      ...[1, 2].map((paragraph) => ({
        section: 0,
        paragraph,
        host: 'endnote',
        top_level: false,
        note_context: { note_node: 7, list_node: 8, kind: 'endnote' },
      })),
    ],
  };
  const measure = () => ({ width: 10, height: 10 });
  const notes = (columns, between) => {
    const endnoteContext = {
      state: 'resolved',
      width: 100,
      section: 0,
      columns,
      spacing: { first: 2, between },
    };
    const result = measureNoteBodies(content, 100, measure, 100, null, {}, { endnoteContext });
    assert.equal(result.state, 'measured', result.error);
    return result.notes[0];
  };
  const single = notes([{}], 5),
    multi = notes([{}, {}], 5);
  assert.deepEqual(notes([{}, {}], 0), single);
  assert.equal(multi.rows[0].height, single.rows[0].height);
  assert.equal(multi.rows[1].height, multi.rows[1].textHeight);
  assert.ok(multi.height < single.height);
});
