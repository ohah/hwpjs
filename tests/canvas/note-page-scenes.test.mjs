import test from 'node:test';
import assert from 'node:assert/strict';
import { columnNotePictureFrame } from '../../web/preview/note-planning-frame.mjs';
import { notePageScenes } from '../../web/preview/note-page-scenes.mjs';

const layers = { front: [], behind: [] };
const columns = { columnParagraphs: new Set([3]) };

function preview(overrides = {}, options = columns, extra = {}) {
  const layout = {
    state: 'paginated',
    pages: [{ ordinal: 0, page: { x: 20, y: 30, width: 100, height: 32 } }],
    rows: [0, 1].map((i) => ({
      kind: 'text',
      pageOrdinal: 0,
      section: 0,
      paragraph: 3,
      x: 20,
      y: 30 + 18 * i,
      width: 100,
      height: 18,
      textHeight: 12,
      textTop: 0,
      inlineObjectInkHeight: 14,
      text: '\ufffc',
      startUnit: i,
      endUnit: i + 1,
      ...(i ? overrides : {}),
    })),
    boxes: [],
    placedContainers: [],
    placedDrawings: [],
    ...extra,
  };
  const before = structuredClone(layout);
  const result = notePageScenes(layout, layers, layers, 100, options);
  assert.deepEqual(layout, before);
  return result;
}

test('a column endnote keeps the full advance when only spacing below an equation crosses the edge', () => {
  const result = preview();
  assert.equal(result.state, 'measured');
  assert.equal(result.height, 36);
  assert.deepEqual(
    result.scenePages.map((part) => [part.height, part.pageFitHeight]),
    [
      [18, 14],
      [18, 14],
    ],
  );
});

test('column note fitting rejects overflow of ink, atomic scenes and unrelated rows', () => {
  const invalid = (result) => assert.equal(result.error, 'InvalidGroupedNoteGeometry');
  invalid(preview({ inlineObjectInkHeight: 14.01 }));
  invalid(preview({ textHeight: 15 }));
  invalid(preview({ paragraph: 7 }));
  invalid(preview({ inlineGroupPlacements: [{}] }));
  invalid(preview({ keepNextHeight: 1 }));
  invalid(preview({}, {}));
  invalid(
    preview({}, columns, { boxes: [{ pageOrdinal: 0, x: 20, y: 30, width: 16, height: 10 }] }),
  );
});

test('다음 단에 이어지는 묶음 미주에서는 마지막 글자 아래의 빈 간격만 단 끝에서 자른다', () => {
  const next = {
    ordinal: 1,
    page: { x: 20, y: 90, width: 100, height: 32 },
  };
  const continuation = {
    pages: [{ ordinal: 0, page: { ...next.page, y: 30 } }, next],
    placedContainers: [{ pageOrdinal: 1, outerRectangle: { x: 24, y: 90, width: 20, height: 10 } }],
    rows: [0, 1, 2].map((i) => ({
      kind: 'text',
      pageOrdinal: i === 2 ? 1 : 0,
      paragraph: 3,
      section: 0,
      text: '문',
      textHeight: 12,
      textTop: 0,
      x: 20,
      y: [30, 48, 90][i],
      height: 18,
      width: 100,
    })),
  };
  const grouped = { continuationParagraphs: new Set([3]) };
  const result = preview({}, grouped, continuation);
  assert.equal(result.state, 'measured');
  assert.deepEqual(
    result.scenePages.map((p) => [p.height, p.rows.length]),
    [
      [32, 2],
      [18, 1],
    ],
  );
  assert.equal(result.scenePages[0].rows.at(-1).height, 18);
  assert.equal(result.scenePages[1].placedContainers[0].outerRectangle.y, 0);
  assert.equal(result.height, 50);
  for (const overrides of [
    { textHeight: 15 },
    { paragraph: 4 },
    { keepNextHeight: 1 },
    { inlineGroupPlacements: [{}] },
  ]) {
    const invalid = structuredClone(continuation);
    Object.assign(invalid.rows[1], overrides);
    assert.equal(preview({}, grouped, invalid).error, 'InvalidGroupedNoteGeometry');
  }
  const last = structuredClone(continuation);
  last.rows[2].height = 36;
  assert.equal(preview({}, grouped, last).error, 'InvalidGroupedNoteGeometry');
  assert.equal(preview({}, {}, continuation).error, 'InvalidGroupedNoteGeometry');
});

test('an inline note picture reserves its integer frame without changing its paint corners', () => {
  const image = (height) => ({
    pictureNode: 9,
    owner: { anchorNode: 9 },
    geometry: {
      width: 600,
      height: 750,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: true,
    },
    renderingCorners: [
      [0, 0],
      [600, 0],
      [600, height],
      [0, height],
    ],
    transform: {
      flip: [false, false],
      reverse: false,
      angle: 0,
      identity: false,
      unknownMatrixNodes: 0,
    },
  });
  for (const value of [749.97, 750.03]) {
    const source = image(value);
    const plan = columnNotePictureFrame(source);
    assert.equal(plan.frameHeight, 10);
    assert.equal(source.frameHeight, undefined);
    assert.equal(plan.renderingCorners, source.renderingCorners);
    assert.equal(plan.renderingCorners[2][1], value);
  }
  const source = image(750.03);
  for (const picture of [
    image(750.6),
    { ...source, geometry: { ...source.geometry, width: 602 } },
    { ...source, geometry: { ...source.geometry, treatAsCharacter: false } },
    { ...source, owner: { anchorNode: 11 } },
    { ...source, frameHeight: 20 },
    { ...source, caption: {} },
    { ...source, transform: null },
  ])
    assert.equal(columnNotePictureFrame(picture), picture);
});
