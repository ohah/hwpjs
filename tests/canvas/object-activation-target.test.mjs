import test from 'node:test';
import assert from 'node:assert/strict';
import { objectActivationTarget as hit } from '../../web/preview/object-activation-target.mjs';
const box = { x: 10, y: 20, width: 100, height: 60 };
const drawing = {
  section: 0,
  drawingNode: 9,
  hostParagraph: 2,
  anchorUnit: 0,
  source: {
    drawing_node: 9,
    paragraph: 3,
    anchor_unit: 0,
    rendering: { angle: 0 },
    transform_identity: true,
    group_context: null,
  },
};
const scene = () => ({
  content: { format: 'hwpx', drawings: [drawing] },
  layout: { placedDrawings: [{ ...drawing, rectangle: box }] },
  charts: [],
  picture: null,
  outlines: { front: [], behind: [] },
});
test('only a painted chart can activate; source target alone and rectangle edges cannot', () => {
  const s = scene();
  s.layout.placedDrawings = [];
  s.content.chartTargets = [{ section: 0, wrapper: 3 }];
  assert.equal(hit(s, 30, 30), null);
  s.charts = [{ ...box, target: { section: 0, wrapper: 3 } }];
  assert.deepEqual(hit(s, 30, 30), { kind: 'chart', section: 0, wrapper: 3 });
  assert.equal(hit(s, 110, 30), null);
  assert.equal(hit(s, NaN, 30), null);
});
test('the actual selected picture wins inside an enclosing text box', () => {
  const s = scene();
  s.picture = { picture: { section: 0, pictureNode: 7 } };
  assert.deepEqual(hit(s, 30, 30), { kind: 'picture', section: 0, pictureNode: 7 });
  assert.ok(Object.isFrozen(hit(s, 30, 30)));
});
test('drawing placement must join the current source owner and anchor', () => {
  const s = scene();
  assert.deepEqual(hit(s, 11, 30), { kind: 'drawing', section: 0, drawingNode: 9 });
  s.layout.placedDrawings[0].anchorUnit = 1;
  assert.equal(hit(s, 11, 30), null);
  s.layout.placedDrawings[0].anchorUnit = 0;
  s.content.drawings.push({ ...drawing });
  assert.equal(hit(s, 11, 30), null);
});
test('a painted outline can select a text box but unknown rotations and groups are not guessed', () => {
  const s = scene();
  s.layout.placedDrawings = [];
  s.outlines.front = [{ drawing, origin: box }];
  assert.equal(hit(s, 11, 30).drawingNode, 9);
  s.content.drawings = [{ ...drawing, source: { ...drawing.source, rendering: { angle: 15 } } }];
  assert.equal(hit(s, 11, 30), null);
  s.content.drawings = [
    {
      ...drawing,
      source: { ...drawing.source, rendering: { angle: 0 }, group_context: { node: 1 } },
    },
  ];
  assert.equal(hit(s, 11, 30), null);
});
test('conflicting painted charts or drawing owners do not choose an arbitrary dialog', () => {
  const s = scene();
  s.charts = [3, 4].map((wrapper) => ({ ...box, target: { section: 0, wrapper } }));
  assert.equal(hit(s, 30, 30), null);
  s.charts = [];
  const d = { ...drawing, drawingNode: 10, source: { ...drawing.source, drawing_node: 10 } };
  s.content.drawings.push(d);
  s.layout.placedDrawings.push({ ...d, rectangle: box });
  assert.equal(hit(s, 11, 30), null);
});

test('text box interior keeps text editing; only its visible frame border activates properties', () => {
  const s = scene();
  assert.equal(hit(s, 40, 40), null);
  assert.equal(hit(s, 11, 40).kind, 'drawing');
  s.content.drawings = [{ ...drawing, source: { ...drawing.source, transform_identity: false } }];
  assert.equal(hit(s, 11, 40), null);
});

test('the colour of a shape without text selects it, topmost first', () => {
  const s = scene();
  const inside = (x, y) => x >= 10 && y >= 20 && x < 110 && y < 80;
  assert.equal(hit(s, 50, 50), null);
  // The text box on the same spot keeps its text editing.
  s.filledShapes = [{ drawing, inside }];
  s.layout.rows = [{ section: 0, drawingNode: 9 }];
  assert.equal(hit(s, 50, 50), null);
  s.layout.rows = [{ section: 0 }];
  assert.deepEqual(hit(s, 50, 50), { kind: 'drawing', section: 0, drawingNode: 9 });
  assert.equal(hit(s, 150, 50), null);
  assert.equal(hit({ ...s, behindTextOnly: true }, 50, 50), null);
  const upper = { ...drawing, drawingNode: 10, source: { ...drawing.source, drawing_node: 10 } };
  s.content.drawings = [drawing, upper];
  s.filledShapes.push({ drawing: upper, inside });
  assert.equal(hit(s, 50, 50).drawingNode, 10);
  s.filledShapes.at(-1).inside = () => false;
  assert.equal(hit(s, 50, 50).drawingNode, 9);
});

test('a press on the shared border of a box and an object in its text means the object', () => {
  const s = scene();
  const inner = { ...drawing, drawingNode: 12, hostParagraph: 5 };
  s.content.drawings = [
    drawing,
    { ...inner, source: { ...drawing.source, drawing_node: 12, paragraph: 6 } },
  ];
  s.content.paragraphs = [{ section: 0, paragraph: 5, drawingText: { drawingNode: 9 } }];
  s.layout.placedDrawings.push({ ...inner, rectangle: { ...box, x: 12, y: 21, width: 40 } });
  assert.deepEqual(hit(s, 30, 22), { kind: 'drawing', section: 0, drawingNode: 12 });
  assert.deepEqual(hit(s, 90, 22), { kind: 'drawing', section: 0, drawingNode: 9 });
  // The colour of the inner shape selects it, though the text of the box is around it.
  s.layout.rows = [{ section: 0, drawingNode: 9 }];
  s.filledShapes = [{ drawing: s.content.drawings[1], inside: () => true }];
  assert.deepEqual(hit(s, 30, 50), { kind: 'drawing', section: 0, drawingNode: 12 });
  s.content.paragraphs = [];
  assert.equal(hit(s, 30, 50), null);
  assert.equal(hit(s, 30, 22), null);
});
