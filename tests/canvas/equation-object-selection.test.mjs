import assert from 'node:assert/strict';
import test from 'node:test';
import {
  currentEquationObjectOwner,
  paintedEquationObject,
} from '../../web/preview/equation-object-selection.mjs';
import { objectActivationTarget } from '../../web/preview/object-activation-target.mjs';
import { objectSelectionRectangle } from '../../web/preview/object-selection-paint.mjs';

const target = { kind: 'equation', section: 0, equationNode: 17 };
const paragraph = {
  section: 0,
  paragraph: 2,
  selectionOwner: 'section:0:body',
  text: 'A\ufffcB\ufffc',
  equations: [
    { node: 17, unit: 1 },
    { node: 21, unit: 3 },
  ],
};
const content = { format: 'hwpx', hwpxEquationDeletionAvailable: true, paragraphs: [paragraph] };
const row = { section: 0, paragraph: 2, pageClip: { x: 0, y: 0, width: 22, height: 45 } };
const paint = {
  node: 17,
  plan: { requests: [{ text: 'a' }] },
  layout: { box: { width: 20, ascent: 6, descent: 4 } },
};

test('only a completed equation frame supplies selection geometry and the current physical node', () => {
  const basis = { content, layout: {} };
  assert.equal(objectActivationTarget(basis, 12, 22), null);
  const frame = paintedEquationObject(content, paragraph, row, 1, paint, 10, 20);
  assert.deepEqual(objectActivationTarget({ ...basis, equations: [frame] }, 12, 22), target);
  assert.equal(objectActivationTarget({ ...basis, equations: [frame] }, 24, 22), null);
  assert.equal(objectSelectionRectangle(target, content, [], [], [frame]), frame);
  assert.equal(objectSelectionRectangle(target, content, [], [], [frame, frame]), null);
  assert.equal(
    objectSelectionRectangle(target, { ...content, paragraphs: [] }, [], [], [frame]),
    null,
  );
});

test('equation receipts reject inactive capability, nested owner, duplicate node and wrong anchor', () => {
  assert.equal(
    currentEquationObjectOwner({ ...content, hwpxEquationDeletionAvailable: false }, target),
    null,
  );
  assert.equal(
    currentEquationObjectOwner(
      { ...content, paragraphs: [{ ...paragraph, selectionOwner: null }] },
      target,
    ),
    null,
  );
  assert.equal(
    currentEquationObjectOwner({ ...content, paragraphs: [paragraph, paragraph] }, target),
    null,
  );
  assert.equal(paintedEquationObject(content, paragraph, row, 3, paint, 10, 20), null);
  assert.equal(
    paintedEquationObject(content, paragraph, row, 1, { ...paint, plan: { requests: [] } }, 10, 20),
    null,
  );
});
