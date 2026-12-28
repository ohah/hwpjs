import test from 'node:test';
import assert from 'node:assert/strict';
import { attachHwp5ParagraphFormats } from '../../web/preview/hwp5-paragraph-formats.mjs';
import { attachHwp5TextSourcePolicy } from '../../web/preview/hwp5-text-source-policy.mjs';

test('text source policy decorates each section once without granting protected paragraph permissions', () => {
  const calls = [],
    editor = {
      supportsTextSourcePolicy: () => true,
      validateTextSourcePolicy(section) {
        calls.push(section);
        if (section === 1) throw new Error('UnsupportedSectionControl');
      },
    };
  const content = {
    paragraphs: [
      { section: 0, editable: true },
      { section: 0, editable: false },
      { section: 1, editable: true },
      { section: 1, editable: false, selectable: true },
      { section: 1, editable: true, clipped: true },
    ],
  };
  assert.equal(attachHwp5TextSourcePolicy(editor, content), content);
  assert.deepEqual(calls, [0, 1]);
  assert.deepEqual(
    content.paragraphs.map((row) => row.editable),
    [true, false, false, false, false],
  );
  assert.deepEqual(
    content.paragraphs.slice(2).map((row) => row.selectable),
    [true, true, false],
  );
  assert.equal(content.readOnly, false);
  assert.equal(content.paragraphs[0].textSourcePolicyError, null);
  assert.equal(content.paragraphs[2].textSourcePolicyError, 'UnsupportedSectionControl');
  attachHwp5TextSourcePolicy(editor, { paragraphs: [{ section: 1, editable: true }] });
  assert.deepEqual(calls, [0, 1, 1], 'no cache survives a display response');
});

test('text source policy keeps unknown ABI compatibility distinct and query failures fail closed', () => {
  const legacy = { paragraphs: [{ section: 0, editable: true }] };
  attachHwp5TextSourcePolicy({}, legacy);
  assert.equal(legacy.textSourcePolicyAvailable, false);
  assert.equal(
    legacy.paragraphs[0].editable,
    true,
    'old ABI behavior is not presented as a checked native result',
  );
  for (const failure of [new Error('OutOfMemory'), 'unknown']) {
    const content = { paragraphs: [{ section: 0, editable: true }] };
    attachHwp5TextSourcePolicy(
      {
        supportsTextSourcePolicy: () => true,
        validateTextSourcePolicy() {
          throw failure;
        },
      },
      content,
    );
    assert.equal(content.readOnly, true);
    assert.equal(content.paragraphs[0].editable, false);
    assert.equal(content.paragraphs[0].selectable, true);
    assert.equal(
      content.paragraphs[0].textSourcePolicyError,
      failure instanceof Error ? 'OutOfMemory' : 'TextSourcePolicyQueryFailed',
    );
  }
});

test('a protected HWP5 section keeps its display geometry without enabling paragraph edits', () => {
  const queried = [];
  const editor = {
    supportsTextSourcePolicy: () => true,
    validateTextSourcePolicy() {
      throw new Error('UnsupportedSectionControl');
    },
    paragraphShapes: () => [{ alignment: 3, before: 180, attributes: 1 << 17 }, { alignment: 2 }],
    paragraphShapeId(section, paragraph) {
      queried.push([section, paragraph]);
      return paragraph === 8 ? 0 : 1;
    },
  };
  const content = {
    paragraphs: [8, 9, 10].map((paragraph) => ({
      section: 1,
      paragraph,
      editable: true,
      clipped: paragraph === 10,
    })),
  };
  attachHwp5TextSourcePolicy(editor, content);
  attachHwp5ParagraphFormats(editor, content, true);
  assert.deepEqual(queried, [
    [1, 8],
    [1, 9],
  ]);
  const [title, author, clipped] = content.paragraphs;
  assert.equal(title.paragraphShape.alignment, 3);
  assert.equal(title.paragraphShape.before, 180);
  assert.equal(title.paragraphShape.spacingFormat, 'hwp5');
  assert.equal(title.paragraphShape.breakSettings.keep_with_next, true);
  assert.equal(author.paragraphShape.alignment, 2);
  assert.equal(clipped.paragraphShape, undefined);
  assert.equal(content.paragraphFormatAvailable, false);
  assert.equal(content.paragraphShapeOptions, undefined);
  assert.equal(content.readOnly, true);
  assert.ok(content.paragraphs.every((p) => !p.editable && p.paraShapeId === undefined));
  assert.equal(title.textSourcePolicyError, 'UnsupportedSectionControl');
});

test('a read-only preview survives a missing shape or an unavailable display query', () => {
  const fail = () => {
    throw new Error('Unavailable');
  };
  for (const editor of [
    { paragraphShapes: fail },
    { paragraphShapes: () => [{ alignment: 1 }], paragraphShapeId: fail },
  ]) {
    const content = { readOnly: true, paragraphs: [{ section: 0, paragraph: 0 }] };
    attachHwp5ParagraphFormats(editor, content, true);
    assert.equal(content.paragraphDisplayError, 'Unavailable');
    assert.equal(content.paragraphs[0].paragraphShape, undefined);
    assert.equal(content.paragraphFormatAvailable, false);
  }
});
