import { columnReferenceBoxes } from '../../web/preview/column-reference-boxes.mjs';
import { pageSequenceReference } from '../../web/preview/page-sequence-reference.mjs';
import { endnoteColumnPrefix } from '../../web/preview/endnote-column-prefix.mjs';
import { appendBodyEndnotes } from '../../web/preview/append-body-endnotes.mjs';
import { measureNoteBodies } from '../../web/preview/note-body-measurement.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { notePicturesBound } from '../../web/preview/picture-endnote-lines.mjs';
import { endnoteLineScenes } from '../../web/preview/endnote-line-scenes.mjs';
import { endnoteTableHost } from '../../web/preview/list-tables.mjs';
import { inlineObjectLineAdvance } from '../../web/preview/inline-object-line-advance.mjs';
import {
  prepareEndnoteBodyFlow,
  projectEndnoteBodySlots,
} from '../../web/preview/endnote-body-flow.mjs';

const direct = new Set([1, 2, 3]);
test('미주의 독립된 위아래 표는 바깥 여백 다음에 글자 간격을 더하지 않는다', () => {
  const shape = { spacingFormat: 'hwpx', legacySpacing: 150, legacySpacingKind: 0 };
  const host = {
    selectionOwner: 'section:0:endnote:9:list:10',
    text: '\ufffc',
    paragraphShape: shape,
  };
  const geometry = { treat_as_character: false, vertical_offset: 0 };
  const source = {
    geometry,
    text_wrap: 1,
    vertical_relative: 2,
    vertical_alignment: 0,
    flow_with_text: true,
  };
  const table = { anchorUnit: 0, sourceGeometry: source };
  const before = structuredClone([host, table]);
  const height = (p) =>
    Math.round(inlineObjectLineAdvance(p.paragraphShape, 4337 / 75, 12, 12) * 75);
  assert.equal(height(endnoteTableHost(host, table)), 4337);
  assert.equal(height(host), 4789);
  for (const row of [
    { ...host, selectionOwner: 'section:0:footnote:9:list:10' },
    { ...host, text: '\ufffc가' },
    { ...host, paragraphShape: { ...shape, legacySpacingKind: 1 } },
  ])
    assert.equal(endnoteTableHost(row, table), row);
  for (const change of [
    { text_wrap: 0 },
    { flow_with_text: false },
    { geometry: { ...geometry, treat_as_character: true } },
    { geometry: { ...geometry, vertical_offset: 1 } },
  ])
    assert.equal(
      endnoteTableHost(host, { ...table, sourceGeometry: { ...source, ...change } }),
      host,
    );
  assert.deepEqual([host, table], before);
});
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

test('column endnotes use the final line ink before the next note gap, including a tall equation', () => {
  const scene = makeScene();
  Object.assign(scene.rows[0], { textTop: 0, textHeight: 12 });
  Object.assign(scene.rows[2], {
    text: '\ufffc',
    endUnit: 1,
    textTop: 0,
    textHeight: 12,
    inlineObjectInkHeight: 17,
  });
  const parts = endnoteLineScenes([scene], direct);
  const before = structuredClone(parts);
  const notes = [9, 10].map((noteNode, index) => ({
    ...scene,
    kind: 'endnote',
    section: 0,
    noteNode,
    paragraphs: [...direct].map((n) => n + index * 4),
    scenePages: index ? [{ ...parts[0], rows: [{ ...parts[0].rows[0], paragraph: 5 }] }] : parts,
  }));
  const flows = notes.flatMap((note) =>
    note.paragraphs.map((paragraph) => ({ section: 0, paragraph })),
  );
  const opts = {
    kind: 'endnote',
    section: 0,
    state: 'selected',
    aboveLine: 0,
    belowLine: 0,
    betweenNotes: 7,
  };
  const plan = (sceneColumns) =>
    prepareEndnoteBodyFlow(notes, opts, { height: 0 }, flows, { sceneColumns });
  const column = plan(true);
  assert.equal(column.state, 'prepared');
  assert.deepEqual(
    column.rows.map((r) => r.height),
    [20, 20, 17, 7, 12],
  );
  assert.deepEqual(
    column.rows.map((r) => r.pageFitHeight),
    [12, undefined, 17, undefined, 12],
  );
  assert.equal(column.rows[3].keepNextHeight, 12);
  assert.deepEqual(
    plan(false).rows.map((r) => r.height),
    [20, 20, 20, 7, 20],
  );
  assert.deepEqual(parts, before);
});

test('the inline group, label and anchor move together with the middle line across columns', () => {
  const scene = makeScene();
  Object.assign(scene.rows[1], { textHeight: 12, textTop: 0, inlineObjectInkHeight: 18 });
  const before = structuredClone(scene);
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
  assert.equal(plan.rows[2].pageFitHeight, undefined);
  for (const pageFitHeight of [-1, 21, NaN]) {
    const invalid = structuredClone(flow);
    invalid.scenePages[0].pageFitHeight = pageFitHeight;
    assert.equal(
      prepareEndnoteBodyFlow([invalid], opts, { height: 1 }, flows).error,
      'InvalidEndnoteBodyFlow',
    );
  }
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

test('only direct, fully measured note pictures can be split across columns', () => {
  const source = {
    section: 0,
    paragraph: 2,
    anchorUnit: 3,
    pictureNode: 1,
    owner: { anchorNode: 1 },
    geometry: { treatAsCharacter: false },
  };
  const inline = {
    ...source,
    pictureNode: 2,
    owner: { anchorNode: 2 },
    geometry: { treatAsCharacter: true },
  };
  const placed = { section: 0, paragraph: 2, anchorUnit: 3, pictureNode: 1 };
  assert.equal(notePicturesBound([inline, source], [placed]), true);
  assert.equal(notePicturesBound([source], []), false);
  assert.equal(notePicturesBound([source], [placed, placed]), false);
  assert.equal(notePicturesBound([source], [{ ...placed, anchorUnit: 2 }]), false);
  assert.equal(notePicturesBound([{ ...source, owner: { anchorNode: 4 } }], [placed]), false);
});

test('글자처럼 배치한 묶음의 그림은 원래 앵커와 그리는 영역을 함께 대조한다', () => {
  const scene = makeScene();
  const picture = {
    section: 0,
    paragraph: 2,
    pictureNode: 12,
    owner: { anchorNode: 10, paragraph: 2, anchorUnit: 0 },
  };
  const visualBounds = { ...scene.placedContainers[0].outerRectangle, height: 18.0003 };
  const layer = { picture, visualBounds };
  const placed = { containers: scene.placedContainers, layers: [layer] };
  const bound = (extra) => notePicturesBound([picture], [], { ...placed, ...extra });
  assert.equal(bound(), true);
  assert.equal(bound({ layers: [] }), false);
  assert.equal(bound({ layers: [layer, layer] }), false);
  assert.equal(bound({ containers: [...placed.containers, ...placed.containers] }), false);
  assert.equal(
    bound({ layers: [{ picture, visualBounds: { ...visualBounds, height: 18.1 } }] }),
    false,
  );
  for (const fields of [{ paragraph: 3 }, { unit: 1 }, { section: 1 }, { containerNode: 11 }])
    assert.equal(bound({ containers: [{ ...placed.containers[0], ...fields }] }), false);
});

function pictureScene() {
  const scene = makeScene();
  scene.rows.pop();
  scene.placedContainers = [];
  scene.placedDrawings = [];
  delete scene.rows[1].inlineGroupPlacements;
  scene.flowPictures = [
    {
      pictureNode: 5,
      section: 0,
      paragraph: 2,
      anchorUnit: 0,
      rectangle: { x: 55, y: 24, width: 60, height: 25 },
      flow: { textWrap: 0, outsideMargins: [0, 0, 0, 0] },
    },
  ];
  return scene;
}

test('a wrapping picture follows the marker and every line it covers across a column', () => {
  const scene = pictureScene();
  const before = structuredClone(scene);
  const parts = endnoteLineScenes([scene], direct);
  assert.deepEqual(
    parts.map((p) => p.height),
    [20, 40],
  );
  assert.deepEqual(
    parts[1].rows.map((r) => r.y),
    [0, 20],
  );
  assert.equal(parts[1].flowPictures[0].rectangle.y, 4);
  const note = {
    ...scene,
    noteNode: 9,
    section: 0,
    kind: 'endnote',
    paragraphs: [...direct],
    scenePages: parts,
  };
  const columns = [10, 150].map((x) => ({ x, y: 200, width: 120, height: 100 }));
  const page = {
    pages: [{ ordinal: 1, columns }],
    rows: parts.map((part, i) => ({
      ...part,
      createdNoteNode: 9,
      createdNoteScene: i,
      x: columns[i].x,
      y: i ? 200 : 280,
      pageOrdinal: 1,
      columnOrdinal: i,
    })),
  };
  const laid = projectEndnoteBodySlots(page, [note]);
  assert.equal(laid.state, 'projected', laid.error);
  assert.deepEqual(
    laid.rows.map((r) => [r.columnOrdinal, r.y]),
    [
      [0, 280],
      [1, 200],
      [1, 220],
    ],
  );
  assert.equal(laid.flowPictures.length, 1);
  const [pic] = laid.flowPictures;
  assert.deepEqual(
    [pic.section, pic.pictureNode, pic.pageOrdinal, pic.columnOrdinal],
    [0, 5, 1, 1],
  );
  assert.deepEqual(pic.rectangle, { x: 205, y: 204, width: 60, height: 25 });
  assert.deepEqual(scene, before);
  scene.flowPictures[0].flow.outsideMargins[2] = 375;
  assert.equal(endnoteLineScenes([scene], direct).length, 1);
});

test('단 끝의 줄 간격만 넘으면 그림에서 분리된 마지막 줄의 표시 높이를 사용한다', () => {
  const scene = pictureScene();
  Object.assign(scene.rows[2], { textHeight: 12, textTop: 0 });
  const fit = () => endnoteLineScenes([scene], direct, new Set([0]));
  assert.equal(fit(), null);
  scene.flowPictures[0].rectangle.height = 16;
  assert.equal(fit().at(-1).pageFitHeight, 12);
  assert.equal(fit().at(-1).rows[0].height, 20);
  assert.deepEqual(
    fit().map((s) => s.flowPictures.length),
    [0, 1, 0],
  );
  scene.flowPictures[0].flow.outsideMargins[3] = 75;
  assert.equal(fit(), null);
});

test('위아래 배치 그림만 든 미주 문단은 표식 줄을 그림 아래에 더하지 않는다', () => {
  const scene = pictureScene();
  scene.flowPictures[0].flow.textWrap = 1;
  Object.assign(scene.rows[1], {
    y: 49,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 0 },
    ],
  });
  Object.assign(scene.rows[2], { y: 69, textTop: 0, textHeight: 13 });
  scene.height = 89;
  const parts = endnoteLineScenes([scene], direct);
  assert.deepEqual(
    parts.map((p) => p.height),
    [20, 29, 20],
  );
  assert.equal(parts[1].rows[0].y, 0);
  assert.equal(parts[1].flowPictures[0].rectangle.y, 4);
  assert.equal(parts[2].pageFitHeight, 13);
  assert.equal(scene.rows[1].y, 49);
  for (const vary of [
    (v) => {
      v.flowPictures[0].flow.textWrap = 0;
    },
    (v) => {
      v.rows[1].boundaries[1].x = 10;
    },
    (v) => {
      v.rows[1].text += '글';
      v.rows[1].endUnit++;
    },
    (v) => {
      v.flowPictures[0].rectangle.height--;
    },
  ]) {
    const other = structuredClone(scene);
    vary(other);
    assert.equal(endnoteLineScenes([other], direct)[1].height, 49);
  }
});

test('a picture above its source line keeps the measured space and ambiguous scenes stay whole', () => {
  const scene = pictureScene();
  scene.rows[1].y = 50;
  scene.rows[2].y = 70;
  scene.height = 90;
  const parts = endnoteLineScenes([scene], direct);
  assert.deepEqual(
    parts.map((p) => p.height),
    [20, 50, 20],
  );
  assert.equal(parts[1].rows[0].y, 30);
  assert.equal(parts[1].flowPictures[0].rectangle.y, 4);
  for (const change of [
    (s) => (s.flowPictures[0].paragraph = 1),
    (s) => (s.flowPictures[0].section = 2),
    (s) => (s.flowPictures[0].anchorUnit = 1),
    (s) => (s.flowPictures[0].rectangle.y = 75),
    (s) => (s.flowPictures[0].captionRows = []),
    (s) => s.rows.push({ ...s.rows[1], y: 90 }),
    (s) => (s.rows[1].transform = [1, 0, 0, 1, 0, 0]),
    (s) => s.flowPictures.push({ ...s.flowPictures[0] }),
  ]) {
    const invalid = structuredClone(scene);
    change(invalid);
    assert.equal(endnoteLineScenes([invalid], direct), null);
  }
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

test('a column endnote trims the last advance even when the gap is explicitly zero', () => {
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
  assert.deepEqual(notes([{}, {}], 0), multi);
  assert.equal(multi.rows[0].height, single.rows[0].height);
  assert.equal(multi.rows[1].height, multi.rows[1].textHeight);
  assert.ok(multi.height < single.height);
});

test('a column with a final empty body line leaves room for a measured endnote equation', () => {
  const setting = {
    gutter_type: 'left_only',
    width: 37500,
    height: 7500,
    orientation: 'widely',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
  };
  const declaration = {
    count: 2,
    same_size: true,
    gap: 750,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
    sizes: [],
  };
  const { boxes } = pageSequenceReference(setting, 0);
  const columns = columnReferenceBoxes(boxes.page, declaration).boxes;
  const page = { ...boxes, columns, ordinal: 0, section: 0 };
  const context = {
    state: 'resolved',
    columns,
    declaration,
    width: columns[0].width,
    section: 0,
    sourceParagraph: 0,
    spacing: { first: 5, between: 6 },
  };
  const policy = {
    state: 'selected',
    kind: 'endnote',
    section: 0,
    aboveLine: 2,
    belowLine: 2,
    betweenNotes: 6,
  };
  const separator = { height: 1, width: 30 };
  const empty = {
    kind: 'text',
    section: 0,
    paragraph: 0,
    pageOrdinal: 0,
    columnOrdinal: 0,
    x: columns[0].x,
    y: columns[0].y + 50,
    width: 0,
    text: '',
    textHeight: 12,
    textTop: 0,
    height: 18,
    paragraphShape: { spacingFormat: 'hwpx' },
  };
  const body = { state: 'paginated', pages: [page], rows: [empty] };
  const prefix = (fields, extra = {}, ctx = context) =>
    endnoteColumnPrefix({ ...body, rows: [{ ...empty, ...fields }], ...extra }, ctx, setting, 3);
  const top = columns[0].y;
  assert.equal(prefix({}).tail.y, top + 62);
  assert.equal(prefix({ text: '가', width: 10 }).tail.y, top + 68);
  assert.equal(prefix({}, {}, { ...context, spacing: { first: 0 } }).tail.y, top + 68);
  assert.equal(
    prefix({}, { boxes: [{ pageOrdinal: 0, x: columns[0].x, y: top + 60, width: 10, height: 6 }] })
      .tail.y,
    top + 66,
  );
  const place = (ink, rule = separator, spacing = policy, ctx = context) => {
    const scene = makeScene();
    scene.width = context.width;
    const equation = {
      ...scene.rows[0],
      text: '\ufffc',
      endUnit: 1,
      height: 38,
      textHeight: 12,
      textTop: 0,
      spacingBasisHeight: 12,
      inlineObjectInkHeight: ink,
    };
    const next = { ...scene.rows[2], height: 18, y: 38, textHeight: 12, textTop: 0 };
    Object.assign(scene, {
      height: 56,
      rows: [equation, next],
      placedDrawings: [],
      placedContainers: [],
    });
    const note = {
      ...scene,
      kind: 'endnote',
      section: 0,
      noteNode: 10,
      paragraphs: [1, 3],
      scenePages: endnoteLineScenes([scene], direct),
    };
    const flows = [0, 1, 3].map((paragraph) => ({ section: 0, paragraph }));
    const placed = appendBodyEndnotes(
      body,
      [note],
      spacing,
      rule,
      setting,
      flows,
      100,
      undefined,
      ctx,
    );
    assert.equal(placed.state, 'paginated', placed.error);
    return placed;
  };
  const notes = [1, 2].map((paragraph) => ({
    kind: 'endnote',
    section: 0,
    noteNode: paragraph,
    width: context.width,
    height: 20,
    paragraphs: [paragraph],
    boxes: [],
    numberPrefixes: [],
    rows: [{ ...makeScene().rows[0], paragraph, height: 20 }],
  }));
  const pair = appendBodyEndnotes(
    body,
    notes,
    policy,
    separator,
    setting,
    [0, 1, 2].map((paragraph) => ({
      section: 0,
      paragraph,
      column_break: false,
      page_break: false,
    })),
    100,
    undefined,
    context,
  );
  assert.equal(pair.state, 'paginated', pair.error);
  assert.deepEqual(
    pair.rows
      .filter((r) => r.kind === 'text' && r.paragraph !== 0)
      .map((r) => [r.columnOrdinal, r.y - top]),
    [
      [0, 67],
      [1, 0],
    ],
  );
  assert.equal(pair.noteSeparators[0].y, top + 64);
  const splitPicture = (offset, lastInk = 13, anchorAtStart = false) => {
    const scene = pictureScene();
    scene.width = context.width;
    const picture = scene.flowPictures[0];
    picture.flow.textWrap = 1;
    picture.rectangle.height = 40;
    Object.assign(scene.rows[1], {
      y: anchorAtStart ? 20 : 64,
      boundaries: [
        { unit: 0, x: 0 },
        { unit: 1, x: 0 },
      ],
    });
    Object.assign(scene.rows[2], { y: anchorAtStart ? 64 : 84, textTop: 0, textHeight: lastInk });
    scene.height = scene.rows[2].y + 20;
    const note = {
      ...scene,
      kind: 'endnote',
      section: 0,
      noteNode: 4,
      paragraphs: [1, 2, 3],
      scenePages: endnoteLineScenes([scene], direct),
    };
    const copy = structuredClone(note);
    const result = appendBodyEndnotes(
      { ...body, rows: [{ ...empty, y: top + offset }] },
      [note],
      policy,
      separator,
      setting,
      [0, 1, 2, 3].map((paragraph) => ({ section: 0, paragraph })),
      100,
      undefined,
      context,
    );
    assert.equal(result.state, 'paginated', result.error);
    assert.deepEqual(note, copy);
    assert.equal(result.flowPictures.length, 1);
    const [placed] = result.flowPictures;
    return [
      result.rows
        .filter((r) => r.kind === 'text' && r.paragraph !== 0)
        .map((r) => [r.paragraph, r.columnOrdinal, r.y - top]),
      placed.columnOrdinal,
      placed.rectangle.y - top,
      placed.rectangle.height,
    ];
  };
  // Both the empty anchor and the final glyph fit. The picture alone moves.
  assert.deepEqual(splitPicture(30, 13, true), splitPicture(30));
  assert.deepEqual(splitPicture(30, 14, true), splitPicture(30, 14));
  assert.deepEqual(splitPicture(5, 13, true), splitPicture(5));
  assert.deepEqual(splitPicture(30), [
    [
      [1, 0, 47],
      [2, 0, 67],
      [3, 0, 87],
    ],
    1,
    0,
    40,
  ]);
  assert.deepEqual(splitPicture(30, 14), [
    [
      [1, 0, 47],
      [2, 1, 0],
      [3, 1, 44],
    ],
    1,
    4,
    40,
  ]);
  assert.deepEqual(splitPicture(5), [
    [
      [1, 0, 22],
      [2, 0, 42],
      [3, 0, 86],
    ],
    0,
    46,
    40,
  ]);
  const label = (ink) => {
    const title = notes[0].rows[0];
    return appendBodyEndnotes(
      body,
      [
        {
          ...notes[0],
          height: 58,
          paragraphs: [1, 2],
          rows: [
            {
              ...title,
              height: 38,
              textTop: 0,
              textHeight: ink,
              paragraphShape: { spacingFormat: 'hwpx' },
            },
            notes[1].rows[0],
          ],
        },
      ],
      policy,
      separator,
      setting,
      [0, 1, 2].map((paragraph) => ({
        section: 0,
        paragraph,
        column_break: false,
        page_break: false,
      })),
      100,
      undefined,
      context,
    );
  };
  const fitsLabel = label(32);
  assert.equal(fitsLabel.state, 'paginated', fitsLabel.error);
  assert.deepEqual(
    fitsLabel.rows
      .filter((r) => r.kind === 'text' && r.paragraph !== 0)
      .map((r) => [r.columnOrdinal, r.y - top, r.height]),
    [
      [0, 67, 38],
      [1, 0, 20],
    ],
  );
  assert.equal(label(34).rows.find((r) => r.kind === 'text' && r.paragraph === 1).columnOrdinal, 1);
  const fits = place(32);
  assert.deepEqual(
    fits.rows
      .filter((r) => r.kind === 'text' && r.paragraph !== 0)
      .map((r) => [r.columnOrdinal, r.y - top, r.height]),
    [
      [0, 67, 38],
      [1, 0, 18],
    ],
  );
  assert.equal(fits.noteSeparators[0].y, top + 64);
  assert.equal(fits.noteAreas[0].rectangle.height, 32);
  const moved = place(34);
  assert.deepEqual(
    moved.rows
      .filter((r) => r.kind === 'text' && r.paragraph !== 0)
      .map((r) => [r.columnOrdinal, r.y - top]),
    [
      [1, 5],
      [1, 43],
    ],
  );
  assert.equal(moved.noteSeparators[0].y, top + 2);

  // Double rules straddle the spacing boundary, including when both
  // explicit gaps are zero. The stroke still has to survive pagination.
  const bands = [
    { y: 0, height: 0.4 },
    { y: 0.8, height: 0.2 },
  ];
  const double = { ...separator, bands };
  const ruled = place(32, double, policy, { ...context, spacing: { first: 4, between: 6 } });
  assert.equal(ruled.rows.find((r) => r.paragraph === 1 && r.kind === 'text').y, top + 66);
  assert.equal(ruled.noteSeparators[0].y, top + 63.5);
  const flush = place(
    32,
    double,
    { ...policy, aboveLine: 0, belowLine: 0 },
    {
      ...context,
      spacing: { first: 0, between: 6, hasSeparator: true },
    },
  );
  assert.equal(flush.rows.find((r) => r.paragraph === 1 && r.kind === 'text').y, top + 62);
  assert.equal(flush.noteSeparators.length, 1);
  assert.equal(flush.noteSeparators[0].y, top + 61.5);
  assert.deepEqual(flush.noteSeparators[0].bands, bands);
});
