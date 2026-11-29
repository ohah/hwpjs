import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeParagraphShapes } from '../../js/paragraph-shapes-wire.mjs';
import { hwp5ParagraphGeometry } from '../../web/preview/hwp5-paragraph-geometry.mjs';
import { paragraphStylePageBreaks } from '../../web/preview/paragraph-style-page-break.mjs';

test('HWP5 paragraph style page breaks project only to matching top-level flow', () => {
  const flows = [
    { section: 0, paragraph: 0, top_level: true, page_break: true },
    { section: 0, paragraph: 1, top_level: true, page_break: false },
    { section: 0, paragraph: 2, top_level: false, page_break: false },
    { section: 1, paragraph: 1, top_level: true, page_break: false },
  ];
  const bytes = new Uint8Array(104);
  bytes.set(new TextEncoder().encode('HPS5'));
  const data = new DataView(bytes.buffer);
  data.setUint32(4, 1, true);
  data.setUint32(100, 1, true);
  const shape = hwp5ParagraphGeometry(decodeParagraphShapes(bytes)[0]);
  const content = {
    format: 'hwp5',
    paragraphs: [1, 2].map((paragraph) => ({ section: 0, paragraph, paragraphShape: shape })),
    paragraphFlows: flows,
  };
  const projected = paragraphStylePageBreaks(content);
  assert.deepEqual(
    projected.paragraphFlows.map((flow) => flow.page_break),
    [true, true, false, false],
  );
  assert.equal(flows[1].page_break, false);
  assert.equal(paragraphStylePageBreaks(projected), projected);
  data.setUint32(100, 2, true);
  assert.throws(() => decodeParagraphShapes(bytes), /InvalidParagraphShapes/);
});
