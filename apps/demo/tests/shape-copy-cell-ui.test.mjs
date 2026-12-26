import test from 'node:test';
import assert from 'node:assert/strict';
import { dom } from './shape-copy-followup-dom.mjs';
import { fixture, seedDraft, saved } from './shape-copy-cell-fixture.mjs';
import { createParagraphSelection } from './shape-copy-native-fixture.mjs';
import { FORMAT_TEXT_RANGES_COMMAND, UNDO_COMMAND, getSelectionFormatting } from '@hwpjs/core';
import { createShapeCopyTool } from '../src/shape-copy-tool.ts';
for (const format of ['hwp5', 'hwpx'])
  test(
    'Node EventTarget DOM + actual879/' +
      format +
      (format === 'hwpx' ? '/NEW-authored-opaque' : '/original-Noori') +
      ': cell caret -> explicit modal choices -> cell block same command one Native history',
    async () => {
      const h = await fixture(format, { opaqueTargets: format === 'hwpx' }),
        d = dom();
      let block = false,
        focus = 0;
      const status = [];
      const tool = createShapeCopyTool({
        root: d.root,
        editor: h.e,
        getCellSelection: () => (block ? h.selection() : null),
        hasCellBlock: () => block,
        onStatus: (t) => status.push(t),
        onPresentationChange() {},
        onClose() {
          focus++;
        },
      });
      try {
        await h.select(h.source);
        await h.appearance.apply(h.appearance.capture(), seedDraft);
        await h.select(h.source);
        const before = await saved(h.e),
          rev = h.e.getEditorState().nativeHistoryRevision,
          source = h.e.getEditorState();
        assert.equal(tool.presentation().enabled, true);
        await tool.action('format-copy');
        const confirm = d.role('shape-copy-confirm');
        assert(confirm.disabled);
        for (const id of ['cell.border', 'cell.background', 'cell.diagonal']) {
          const input = d.field(id);
          assert(input && !input.disabled, id);
          input.checked = true;
          d.send(input, 'change');
        }
        assert.equal(h.e.getEditorState(), source);
        d.send(confirm, 'click');
        assert.equal(d.role('shape-copy'), undefined);
        assert.equal(focus, 1);
        assert.deepEqual(await saved(h.e), before);
        await h.select(h.targets[0]);
        block = true;
        assert.equal(tool.presentation().enabled, true);
        await tool.action('format-copy');
        assert.equal(h.e.getEditorState().nativeHistoryRevision, rev + 1);
        assert.equal(focus, 2);
        assert.equal(status.at(-1), '선택한 지원 항목의 모양을 적용했습니다.');
      } finally {
        tool.dispose();
        await h.close();
      }
    },
  );
test('Node cell modal: composition/key229, state A-B-A and cancel cannot remember stale cells or lose source selection', async () => {
  const h = await fixture(),
    d = dom();
  const tool = createShapeCopyTool({
    root: d.root,
    editor: h.e,
    onStatus() {},
    onPresentationChange() {},
    onClose() {},
  });
  try {
    await h.select(h.source);
    const before = await saved(h.e),
      state = h.e.getEditorState();
    await tool.action('format-copy');
    const field = d.field('cell.diagonal');
    assert(field && !field.disabled);
    field.checked = true;
    d.send(field, 'change');
    const dialog = d.role('shape-copy'),
      confirm = d.role('shape-copy-confirm');
    d.send(dialog, 'keydown', { keyCode: 229, key: 'Process' });
    d.send(confirm, 'click');
    assert(d.role('shape-copy'));
    assert.equal(h.e.getEditorState(), state);
    d.send(dialog, 'compositionstart');
    d.send(dialog, 'compositionend');
    d.send(dialog, 'keyup', { keyCode: 229 });
    await h.select(h.targets[0]);
    await h.select(h.source);
    assert(confirm.disabled);
    d.send(confirm, 'click');
    assert(d.role('shape-copy'));
    d.send(d.role('shape-copy-cancel'), 'click');
    assert.equal(d.role('shape-copy'), undefined);
    assert.deepEqual(await saved(h.e), before);
  } finally {
    tool.dispose();
    await h.close();
  }
});
for (const format of ['hwp5', 'hwpx'])
  test(`cell and body shapes copied together reach a cell block and one undo takes both back/${format}`, async () => {
    const h = await fixture(format),
      d = dom(),
      status = [];
    let block = false;
    const tool = createShapeCopyTool({
      root: d.root,
      editor: h.e,
      getCellSelection: () => (block ? h.selection() : null),
      hasCellBlock: () => block,
      onStatus: (text) => status.push(text),
      onPresentationChange() {},
      onClose() {},
    });
    const target = () => {
      const { content } = h.e.getEditorState();
      const cell = content.tables
        .find((t) => t.section === h.targets[0].section && t.tableNode === h.targets[0].tableNode)
        .cells.find((c) => c.listNode === h.targets[0].listNode);
      return content.paragraphs.find(
        (p) => p.section === h.targets[0].section && cell.paragraphs.includes(p.paragraph),
      );
    };
    const query = async (row) => {
      const reply = await h.e.queryFormatting(
        createParagraphSelection(h.e.getEditorState(), {
          section: row.section,
          paragraph: row.paragraph,
          startUnit: 0,
          endUnit: row.text.length,
        }),
        { fields: ['paragraph.alignment', 'paragraph.margins.left'] },
      );
      return reply.observations.aggregate;
    };
    try {
      await h.select(h.source);
      await h.appearance.apply(h.appearance.capture(), seedDraft);
      await h.select(h.source);
      const { token, stateVersion } = h.e.getEditorState();
      const { section, paragraph } = getSelectionFormatting(h.e.getEditorState()).target;
      const seeded = await h.e.dispatchCommand(FORMAT_TEXT_RANGES_COMMAND, {
        schemaVersion: 1,
        ranges: [{ section, paragraph, startUnit: 0, endUnit: 0 }],
        patch: { paragraph: { alignment: 'DISTRIBUTE' } },
        layoutToken: token,
        stateVersion,
      });
      assert.equal(seeded.status, 'committed-with-snapshot', JSON.stringify(seeded));
      await h.select(h.source);
      await tool.action('format-copy');
      const input = d.field('cell.background');
      input.checked = true;
      d.send(input, 'change');
      const mode = d.role('shape-copy-mode-paragraph');
      mode.checked = true;
      d.send(mode, 'change');
      d.send(d.role('shape-copy-confirm'), 'click');
      assert.match(status.at(-1), /셀 모양과 본문 모양을 기억/);
      await h.select(h.targets[0]);
      const before = await saved(h.e);
      block = true;
      await tool.action('format-copy');
      assert.equal(status.at(-1), '선택한 지원 항목의 모양을 적용했습니다.');
      assert.equal((await query(target()))['paragraph.alignment'].value, 'DISTRIBUTE');
      assert.notDeepEqual(await saved(h.e), before);
      await h.e.dispatchCommand(UNDO_COMMAND, { token: h.e.getEditorState().token });
      assert.deepEqual(await saved(h.e), before);
    } finally {
      tool.dispose();
      await h.close();
    }
  });
