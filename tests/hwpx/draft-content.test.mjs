import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  draftParagraph,
  projectDraftObjects,
  withoutLostCells,
  withDraftText,
} from '../../web/preview/draft-content.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { createPlaceholderPageLayout } from '../../web/preview/object-placeholder-layout.mjs';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';

const at = (text) => ({ section: 0, paragraph: 2, text });
const content = (text, fields) => ({
  paragraphs: [{ section: 0, paragraph: 2, text }],
  ...fields,
});

test('everything placed after the typed text moves with it, and nothing else does', () => {
  const source = content('가\ufffc나\ufffc', {
    tables: [
      { section: 0, hostParagraph: 2, anchorUnit: 1, tableNode: 5 },
      { section: 0, hostParagraph: 2, anchorUnit: 3, tableNode: 6 },
      { section: 0, hostParagraph: 3, anchorUnit: 1, tableNode: 7 },
      { section: 1, hostParagraph: 2, anchorUnit: 1, tableNode: 8 },
    ],
    noteBodies: [{ section: 0, hostParagraph: 2, anchorUnit: 3 }],
    pictures: [
      {
        section: 0,
        paragraph: null,
        anchorUnit: null,
        owner: { paragraph: 2, anchorUnit: 3, anchorNode: 9 },
      },
    ],
    containers: [{ section: 0, hostParagraph: 9, anchorUnit: 0 }],
  });
  const before = structuredClone(source);
  const moved = projectDraftObjects(source, at('가\ufffc나다\ufffc'));
  assert.deepEqual(
    moved.tables.map((table) => table.anchorUnit),
    [1, 4, 1, 1],
  );
  assert.strictEqual(moved.tables[0], source.tables[0]);
  assert.equal(moved.noteBodies[0].anchorUnit, 4);
  assert.equal(moved.pictures[0].owner.anchorUnit, 4);
  assert.equal(moved.pictures[0].anchorUnit, null);
  // 옮길 것이 없는 목록은 새로 만들지 않는다.
  assert.equal('containers' in moved, false);
  assert.deepEqual(source, before);
  // 지운 자리에 있던 것은 함께 사라진다.
  assert.deepEqual(
    projectDraftObjects(source, at('가나\ufffc')).tables.map((table) => table.tableNode),
    [6, 7, 8],
  );
});

test('an ellipse moves with the paragraph that holds it, not with the next one', () => {
  // The engine counts the paragraph of an ellipse from one.
  const ellipse = (paragraph) => ({
    section: 0,
    source: { node: paragraph, owner: { paragraph, anchor_node: paragraph, anchor_unit: 1 } },
  });
  const source = content('가\ufffc', { ellipses: [ellipse(2), ellipse(3)] });
  const units = (value) => value.map((row) => row.source.owner.anchor_unit);
  assert.deepEqual(units(projectDraftObjects(source, at('나가\ufffc')).ellipses), [1, 2]);
  assert.deepEqual(units(source.ellipses), [1, 1]);
});

test('section controls sit between characters, so text typed at the same place goes after them', () => {
  const flow = (unit) => ({ section: 0, paragraph: 2, column_changes: [{ unit }] });
  const source = content('가나', {
    pageAreaDeclarations: [{ section: 0, paragraph: 2, unit: 0 }],
    paragraphFlows: [flow(0), { section: 0, paragraph: 3, column_changes: [{ unit: 1 }] }],
  });
  const moved = projectDraftObjects(source, at('다가나'));
  assert.equal(moved.pageAreaDeclarations[0].unit, 0);
  assert.equal(moved.paragraphFlows[0].column_changes[0].unit, 0);
  assert.strictEqual(moved.paragraphFlows[1], source.paragraphFlows[1]);
  const later = projectDraftObjects({ ...source, paragraphFlows: [flow(2)] }, at('다가나'));
  assert.equal(later.paragraphFlows[0].column_changes[0].unit, 3);
});

test('HWP5 native positions count a typed tab as eight units', () => {
  const paragraph = {
    text: '\ufffc가\ufffc',
    sourceOffsets: [
      { at: 0, source: 0 },
      { at: 1, source: 8 },
      { at: 3, source: 17 },
    ],
    structuralAnchors: [
      { unit: 0, current_unit: 0, source_unit: 0 },
      { unit: 2, current_unit: 9, source_unit: 9 },
    ],
  };
  const typed = withDraftText(paragraph, '\ufffc가\t\ufffc');
  assert.deepEqual(typed.sourceOffsets, [
    { at: 0, source: 0 },
    { at: 1, source: 8 },
    { at: 3, source: 17 },
    { at: 4, source: 25 },
  ]);
  assert.deepEqual(typed.structuralAnchors[1], { unit: 3, current_unit: 17, source_unit: 9 });
  assert.deepEqual(withDraftText(typed, paragraph.text).sourceOffsets, paragraph.sourceOffsets);
});

test('tabs keep their records while typing and a new tab gets a temporary one', () => {
  const tab = { node: 4, width: '800', tab_type: '1', leader: '0' };
  const paragraph = { text: '가\t나', tabSources: [{ unit: 1, ...tab }] };
  assert.deepEqual(withDraftText(paragraph, '다가\t나').tabSources, [{ unit: 2, ...tab }]);
  assert.deepEqual(withDraftText(paragraph, '가\t\t나').tabSources, [
    { unit: 1, ...tab },
    { unit: 2, node: 5, width: null, tab_type: null, leader: null },
  ]);
  assert.equal(withDraftText(paragraph, '가나').tabSources, null);
  // 원본 기록을 읽지 못한 문단의 탭은 추측하지 않는다.
  assert.equal(withDraftText({ ...paragraph, tabSources: null }, '다가\t나').tabSources, null);
});

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const measure = (text, _paragraph, _unit, kind) => ({
  width: [...text].length * 9,
  height: 40 / 3,
  ...(kind === 'paragraph-marker' ? { em: 40 / 3 } : {}),
});
const layout = (content) =>
  content.format === 'hwp5'
    ? layoutHwp5PageContent(content, measure, 20000, { wideTables: true })
    : createPlaceholderPageLayout()(content, measure, 20000, { wideTables: true });
const placed = ({ state, error, rows = [], boxes = [] }) => ({
  state,
  error,
  rows: rows.map(({ section, paragraph, pageOrdinal, x, y, text, startUnit, boundaries }) => ({
    section,
    paragraph,
    pageOrdinal,
    x,
    y,
    text,
    startUnit,
    boundaries,
  })),
  boxes: boxes.map(({ pageOrdinal, x, y, width, height }) => ({
    pageOrdinal,
    x,
    y,
    width,
    height,
  })),
});

for (const name of ['noori.hwp', 'table-bug.hwp', 'noori.hwpx'])
  test(`${name} looks the same while typing before an object as after the edit is stored`, async () => {
    const reader = createReaderRuntime({ wasmModule });
    try {
      const bytes = await readFile(new URL(`fixtures/${name}`, root));
      const loaded = await reader.request({
        kind: 'load',
        format: name.endsWith('x') ? 'hwpx' : 'hwp5',
        bytes,
      });
      await reader.request({ kind: 'enable' });
      const source = loaded.content;
      const hosts = source.tables.map((table) => table.hostParagraph);
      const paragraph = source.paragraphs.find(
        (row) =>
          row.section === 0 &&
          (row.editable || row.anchorEditable) &&
          hosts.includes(row.paragraph) &&
          row.text.startsWith('\ufffc'),
      );
      assert.ok(paragraph, name);
      const draft = {
        section: 0,
        paragraph: paragraph.paragraph,
        text: `가${paragraph.text}`,
      };
      const typing = layout({
        ...source,
        paragraphs: source.paragraphs.map((row) =>
          row === paragraph ? draftParagraph(row, draft) : row,
        ),
        ...projectDraftObjects(source, draft),
      });
      const stored = await reader.request({
        kind: 'splice',
        section: 0,
        paragraph: paragraph.paragraph,
        startUnit: 0,
        endUnit: 0,
        text: '가',
      });
      assert.ok(stored.content, stored.error);
      assert.equal(typing.state, 'paginated', typing.error);
      assert.deepEqual(placed(typing), placed(layout(stored.content)));
    } finally {
      await reader.dispose();
    }
  });

for (const name of ['borderfill.hwp', 'borderfill.hwpx'])
  test(`${name}: a table that the typing deletes takes its cells along`, async () => {
    const reader = createReaderRuntime({ wasmModule });
    try {
      const bytes = await readFile(new URL(`fixtures/${name}`, root));
      const format = name.endsWith('x') ? 'hwpx' : 'hwp5';
      const { content } = await reader.request({ kind: 'load', format, bytes });
      const { section, hostParagraph, tableNode } = content.tables.at(-1);
      const draft = { section, paragraph: hostParagraph, text: '' };
      const paragraphs = content.paragraphs.map((row) =>
        row.section === section && row.paragraph === hostParagraph
          ? draftParagraph(row, draft)
          : row,
      );
      const shown = withoutLostCells(
        { ...content, paragraphs, ...projectDraftObjects(content, draft) },
        content,
      );
      assert.equal(shown.tables.length, content.tables.length - 1);
      assert.ok(shown.paragraphs.every((row) => row.tableCell?.tableNode !== tableNode));
      assert.equal(layout(shown).state, 'paginated', layout(shown).error);
      assert.equal(withoutLostCells(content, content), content);
    } finally {
      await reader.dispose();
    }
  });
