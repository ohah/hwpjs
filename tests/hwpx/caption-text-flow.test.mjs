import test from 'node:test';
import assert from 'node:assert/strict';
import { captionTablesInFlow } from '../../web/preview/caption-table-flow.mjs';
import { chartCaptionsInFlow } from '../../web/preview/chart-caption-flow.mjs';
import { createFootnoteColumnReservation } from '../../web/preview/footnote-column-reservation.mjs';
import { attachNoteReferences } from '../../web/preview/note-reference-content.mjs';

const row = (paragraph, text, more = {}) => ({ section: 0, paragraph, text, ...more });
const flow = (paragraph, host = 'body') => ({
  section: 0,
  paragraph,
  source_node: paragraph,
  host,
  top_level: host === 'body',
});

test('a caption that holds a table stands in the text above or below its owner', () => {
  const content = (side) => ({
    paragraphs: [
      row(0, '앞', { selectionOwner: 'body' }),
      row(1, '\ufffc', { selectionOwner: 'body' }),
      row(2, '\ufffc', { tableCaption: { tableNode: 10 } }),
      row(3, '안쪽', { tableCell: { tableNode: 20, listNode: 21 } }),
      row(4, '제목', { tableCaption: { tableNode: 10 } }),
      row(5, '바깥', { tableCell: { tableNode: 10, listNode: 11 } }),
    ],
    paragraphFlows: [flow(0), flow(1), ...[2, 3, 4, 5].map((id) => flow(id, 'other'))],
    tables: [
      {
        section: 0,
        tableNode: 10,
        hostParagraph: 1,
        sourceCaption: { side },
        captionParagraphs: [2, 4],
        cells: [{ listNode: 11, paragraphs: [5] }],
      },
      {
        section: 0,
        tableNode: 20,
        hostParagraph: 2,
        parentTableNode: 10,
        cells: [{ listNode: 21, paragraphs: [3] }],
      },
    ],
  });
  const order = (result) =>
    result.paragraphs.filter((p) => !p.tableCell && !p.tableCaption).map((p) => p.paragraph);
  const above = captionTablesInFlow(content(2));
  assert.deepEqual(order(above), [0, 2, 4, 1]);
  assert.equal(above.tables[0].sourceCaption, null);
  assert.equal(above.tables[1].parentTableNode, null);
  assert.equal(above.paragraphFlows[2].host, 'body');
  assert.deepEqual(order(captionTablesInFlow(content(3))), [0, 1, 2, 4]);
  const plain = { ...content(2), tables: content(2).tables.slice(0, 1) };
  assert.equal(captionTablesInFlow(plain), plain);
});

test('the caption of a chart on a line stands right below or above that line', () => {
  const content = (caption_side) => ({
    paragraphs: [row(0, '\ufffc'), row(1, '그림 1'), row(2, '다음')],
    paragraphFlows: [{ ...flow(0), page_break: true }, flow(1, 'other'), flow(2)],
    oles: [
      {
        section: 0,
        paragraph: 0,
        representation: 'chart-alternative',
        source: { geometry: { treat_as_character: true }, caption_side },
      },
    ],
  });
  const below = chartCaptionsInFlow(content('bottom'));
  assert.deepEqual(
    below.paragraphs.map((p) => p.paragraph),
    [0, 1, 2],
  );
  assert.equal(below.paragraphFlows[1].host, 'body');
  assert.equal(below.paragraphFlows[1].page_break, false);
  assert.deepEqual(
    chartCaptionsInFlow(content('top')).paragraphs.map((p) => p.paragraph),
    [1, 0, 2],
  );
  const without = content(null);
  assert.equal(chartCaptionsInFlow(without), without);
});

test('a note without an automatic number shows the number it keeps itself', () => {
  const content = { paragraphs: [row(0, '글\ufffc')] };
  const site = { paragraph: 1, note_node: 7, anchor_node: 6, number_node: 7, anchor_unit: 1 };
  attachNoteReferences(
    {
      automaticNumberSources: () => [],
      noteReferenceSites: () => [{ ...site, own: { number: 40, kind: 'FOOTNOTE' } }],
    },
    content,
  );
  assert.deepEqual(content.noteReferenceErrors, []);
  assert.deepEqual(content.paragraphs[0].automaticNumbers[0].source.values.raw, ['40', 'FOOTNOTE']);
});

test('notes are reserved for the rows of the page alone', () => {
  const note = (hostParagraph) => ({
    kind: 'footnote',
    section: 0,
    hostParagraph,
    anchorUnit: 0,
    height: 10,
  });
  const notes = [note(1), note(2), note(3)];
  const { notesFor } = createFootnoteColumnReservation(
    notes,
    { state: 'selected', kind: 'footnote', section: 0 },
    0,
  );
  const line = (paragraph, pageOrdinal) =>
    row(paragraph, 'x', { kind: 'text', startUnit: 0, endUnit: 1, pageOrdinal, columnOrdinal: 0 });
  assert.deepEqual(notesFor([line(1, 0), line(2, 1)], 1, 0, line(3)), [notes[1], notes[2]]);
});
