// 고친 글이 글상자보다 높아지면 글상자가 아래로 늘어나는지 봅니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEditor,
  createParagraphSelection,
  SPLICE_TEXT_COMMAND,
} from '../packages/core/src/index.ts';
import { createReaderRuntimeFactory } from '../packages/core/src/runtime.ts';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { growTextBoxes } from '../web/preview/text-box-growth.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });
const long = ' 아주 긴 글을 넣어서 여러 줄이 되도록 합니다.'.repeat(3);

for (const [format, name] of [
  ['hwp5', 'textbox.hwp'],
  ['hwpx', 'textbox.hwpx'],
]) {
  const open = async (bytes) => {
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    await editor.load(Uint8Array.from(bytes), { format, editable: true });
    return editor;
  };
  const place = (content) => {
    const grown = growTextBoxes(content, measure);
    const layout =
      format === 'hwp5'
        ? layoutHwp5PageContent(grown, measure, 20000, { wideTables: true })
        : createPlaceholderPageLayout()(grown, measure, 20000, {
            wideTables: true,
            chartDisplay: () => ({ error: 'NoChartDisplay' }),
          });
    assert.equal(layout.state, 'paginated', layout.error);
    const [box] = layout.placedDrawings,
      inside = (key) =>
        layout.rows.filter((row) =>
          content.paragraphs.some((p) => p.paragraph === row.paragraph && p[key]),
        );
    return {
      height: Math.round(box.rectangle.height),
      bottom: box.rectangle.y + box.rectangle.height,
      text: inside('drawingText').at(-1),
      caption: inside('drawingCaption')[0],
    };
  };

  test(`${format} a text box grows with its edited text and stays so in the saved file`, async () => {
    const editor = await open(fixture(name)),
      content = () => editor.getEditorState().content;
    assert.equal(growTextBoxes(content(), measure), content());
    const before = place(content());
    const row = content().paragraphs.find((p) => p.drawingText);
    await editor.setSelection(
      createParagraphSelection(editor.getEditorState(), {
        section: row.section,
        paragraph: row.paragraph,
        startUnit: row.text.length,
      }),
    );
    const typed = await editor.dispatchCommand(SPLICE_TEXT_COMMAND, {
      target: editor.getEditorState().selection,
      text: long,
    });
    assert.equal(typed.status, 'committed-with-snapshot', typed.error);
    const after = place(content());
    assert.ok(after.height > before.height + 40);
    assert.ok(after.text.y + after.text.textHeight <= after.bottom);
    assert.ok(after.caption.y >= after.bottom);

    const { bytes } = await editor.save({ allowStaleLayout: true });
    const saved = await open(bytes);
    assert.equal(place(saved.getEditorState().content).height, after.height);
    await saved.dispose();

    const kept = structuredClone(content());
    for (const key of ['drawings', 'hwp5DrawingGeometry'])
      for (const { source } of kept[key] ?? []) source.size_protected = true;
    assert.equal(place(kept).height, before.height);
    await editor.undo();
    assert.equal(place(content()).height, before.height);
    await editor.dispose();
  });
}
