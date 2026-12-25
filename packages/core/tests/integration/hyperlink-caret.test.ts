import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createEditor } from '../../src/editor/create-editor.ts';
import type { SelectionTarget } from '../../src/commands/commands.ts';
import { createReaderRuntimeFactory, createWasmModuleLoader } from '../../src/runtime.ts';

const wasmPath = process.env.HWPJS_TEST_WASM;
const label = '글자크기';
for (const [format, name, caret] of [
  // The two field marks of HWP take a unit each, those of HWPX take none.
  ['hwp5', 'charshape.hwp', label.length + 2],
  ['hwpx', 'charshape.hwpx', label.length],
] as const)
  test.skipIf(!wasmPath)(format + ': the caret stands behind a link after an edit', async () => {
    const editor = createEditor({
      // Link commands need a module that the loader knows by its content.
      runtimeFactory: createReaderRuntimeFactory({
        loadWasmModule: createWasmModuleLoader({
          url: 'https://example.invalid/hwpjs.wasm',
          fetch: (async () => new Response(readFileSync(wasmPath!))) as unknown as typeof fetch,
        }),
      }),
    });
    const lease = editor.acquireInputSurface({
      commitComposition: () => 'unchanged',
      cancelComposition() {},
    });
    const selection = () => editor.getEditorState().selection as SelectionTarget | null | undefined;
    const units = () => [selection()?.startUnit, selection()?.endUnit];
    try {
      await editor.load(readFileSync('legacy/rust/crates/hwp-core/tests/fixtures/' + name), {
        format,
      });
      const row = (editor.getEditorState().content as any).paragraphs.find((paragraph: any) =>
        paragraph.text.startsWith(label),
      );
      const select = (startUnit: number, endUnit: number) =>
        editor.setSelection({
          ...editor.getEditorState().token,
          coordinateSpace: 'display',
          format,
          owner: row.selectionOwner,
          section: row.section,
          paragraph: row.paragraph,
          startUnit,
          endUnit,
          affinity: 'forward',
        });
      await select(0, label.length);
      const inserted =
        format === 'hwp5'
          ? await editor.insertHwp5Hyperlink('https://example.com/')
          : await editor.applyHyperlinkEdit(
              await editor.getHyperlinkEditTarget({ operation: 'insert' }),
              'https://example.com/',
            );
      expect(inserted.status).toBe('committed-with-snapshot');
      expect(units()).toEqual([caret, caret]);

      // One undo takes the link away and selects its text again.
      await editor.undo();
      expect(units()).toEqual([0, label.length]);
      await editor.redo();

      // Another address leaves the text and its selection as they are.
      const first = format === 'hwp5' ? 1 : 0;
      await select(first, first + label.length);
      const target = (await editor.discoverHyperlink())!;
      expect(target.url).toBe('https://example.com/');
      const changed =
        'controlNode' in target
          ? await editor.retargetHwp5Hyperlink(target, 'https://example.org/')
          : await editor.applyHyperlinkEdit(
              await editor.getHyperlinkEditTarget({ operation: 'retarget', target }),
              'https://example.org/',
            );
      expect(changed.status).toBe('committed-with-snapshot');
      expect(units()).toEqual([first, first + label.length]);
      expect((await editor.discoverHyperlink())!.url).toBe('https://example.org/');

      // At a caret a link brings its own text, and one undo takes both away.
      const before = (editor.getEditorState().content as any).paragraphs.find(
        (paragraph: any) => paragraph.paragraph === row.paragraph,
      ).text;
      await select(before.length, before.length);
      expect(editor.canInsertHyperlinkText()).toBe(true);
      expect(() => editor.insertHyperlinkText({ text: '두\n줄', url: 'https://a.kr/' })).toThrow(
        'InvalidHyperlinkLabel',
      );
      const added = await editor.insertHyperlinkText({ text: '누리집', url: 'https://a.kr/' });
      expect(added.status).toBe('committed-with-snapshot');
      const behind = before.length + 3 + (caret - label.length);
      expect(units()).toEqual([behind, behind]);
      await select(before.length + first, before.length + first + 3);
      expect((await editor.discoverHyperlink())!.url).toBe('https://a.kr/');
      expect(editor.canInsertHyperlinkText()).toBe(false);
      await editor.undo();
      expect(
        (editor.getEditorState().content as any).paragraphs.find(
          (paragraph: any) => paragraph.paragraph === row.paragraph,
        ).text,
      ).toBe(before);
    } finally {
      lease.release();
      await editor.dispose();
    }
  });
