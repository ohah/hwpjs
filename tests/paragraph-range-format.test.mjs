// 여러 문단을 한 번에 바꾸는 요청: 빈 문단은 문단 서식만 받고, 실행 취소 한 번으로 돌아간다.
// 거리는 두 형식 모두 실제 거리의 두 배로 오간다(docs/paragraph-measure-units.md).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';

const root = new URL('../', import.meta.url);
const wasm = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);
const formats = {
  hwp5: {
    first: 0,
    open: (bytes) => createExperimentalHwp5Editor(wasm, bytes),
    save: (editor) => Buffer.from(editor.save({ allowStaleLayout: true }).bytes),
  },
  hwpx: {
    first: 1,
    async open(bytes) {
      const editor = await createHwpxEditor(wasm);
      editor.open(bytes);
      return editor;
    },
    save: (editor) => Buffer.from(editor.save()),
  },
};
const measures = [
  'paragraph.margins.left',
  'paragraph.margins.indent',
  'paragraph.spacing.kind',
  'paragraph.spacing.value',
];

for (const [name, { first, open, save }] of Object.entries(formats))
  test(`${name}: one patch formats several paragraphs, blank ones included`, async () => {
    const editor = await open(
      await readFile(
        new URL(
          `apps/docs/docs/public/editor/fixtures/parashape.${name === 'hwp5' ? 'hwp' : 'hwpx'}`,
          root,
        ),
      ),
    );
    let reopened;
    try {
      editor.enableHistoryV2();
      // 문단2 앞에서 나눠 빈 문단을 만든다.
      editor.splitParagraph({ section: 0, paragraph: first + 1, atUnit: 0 });
      const selector = (paragraph, endUnit) => ({
        kind: 'original-paragraph',
        section: 0,
        paragraph: first + paragraph,
        ...(endUnit ? { ranges: [{ startUnit: 0, endUnit }] } : {}),
      });
      const query = (target, selectors, fields = []) =>
        target.queryFormatting({
          schemaVersion: 1,
          binding: target.atomicFormattingCapabilities().binding,
          selectors,
          fields,
        });
      const chosen = [selector(1), selector(2, 3), selector(3, 3)];
      // 문단3은 본문에 적힌 대로 10pt 들여쓰기다. 10pt = 1000 HWPUNIT = 저장값 2000.
      const indent = query(editor, [selector(3)], measures).observations.aggregate[measures[1]];
      assert.deepEqual([indent.value, indent.unit], [2000, 'half-HWPUNIT']);
      const before = save(editor);
      const apply = (patch, selectors = chosen) => {
        const value = query(editor, selectors);
        return editor.applyFormattingPatch({
          schemaVersion: 1,
          binding: value.binding,
          targets: value.targets,
          patch,
        });
      };
      // 글이 있는 대상이 없거나 글자만 바꾸면 빈 문단에 적용할 것이 없다.
      assert.equal(apply({ character: { bold: true } }).error, 'EmptyCharacterSelection');
      assert.deepEqual(save(editor), before);
      apply({
        character: { bold: true },
        paragraph: { margins: { left: 3000 }, spacing: { kind: 'at_least', value: 4000 } },
      });
      const saved = save(editor);
      reopened = await open(saved);
      reopened.enableHistoryV2();
      for (const target of [editor, reopened]) {
        const { aggregate } = query(
          target,
          [1, 2, 3].map((p) => selector(p)),
          measures,
        ).observations;
        assert.deepEqual(
          [measures[0], measures[2], measures[3]].map((field) => aggregate[field].value),
          [3000, 'at_least', 4000],
        );
        assert.equal(aggregate[measures[3]].unit, 'half-HWPUNIT');
        assert.equal(aggregate[measures[1]].state, 'mixed');
        const bold = query(target, chosen.slice(1), ['character.bold']).observations.aggregate;
        assert.equal(bold['character.bold'].value, true);
      }
      editor.undo();
      assert.deepEqual(save(editor), before);
      editor.redo();
      assert.deepEqual(save(editor), saved);
    } finally {
      reopened?.close();
      editor.close();
    }
  });
