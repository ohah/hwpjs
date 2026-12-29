import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditor } from '../../src/editor/create-editor.ts';
import type { RuntimeFactory, RuntimeMessage } from '../../src/contracts.ts';

/** An open document whose saves answer with `reply`. */
async function open(format: 'hwp5' | 'hwpx', reply: Record<string, unknown> = {}) {
  const saves: RuntimeMessage[] = [];
  const factory: RuntimeFactory = () => ({
    async request(message: RuntimeMessage) {
      const base = { kind: message.kind, historyRevision: 0, historyRevisions: [0] };
      if (message.kind === 'save') {
        saves.push(structuredClone(message));
        return { ...base, bytes: new Uint8Array([1]), format, ...reply };
      }
      const paragraphs = [{ section: 0, paragraph: 0, text: '글', editable: true }];
      return { ...base, content: { format, paragraphs } };
    },
    dispose() {},
  });
  const editor = createEditor({ runtimeFactory: factory });
  await editor.load(new Uint8Array([1]), { format });
  return { editor, saves };
}

test('an HWP document is saved as HWPX with what it leaves out', async () => {
  const losses = [{ kind: 'video', count: 1, section: 0, paragraph: 2 }];
  const { editor, saves } = await open('hwp5', { format: 'hwpx', losses });
  const saved = await editor.save({ format: 'hwpx' });
  assert.equal(saved.format, 'hwpx');
  assert.deepEqual(
    saved.losses?.map((loss) => ({ ...loss })),
    losses,
  );
  assert.equal(saves[0]!.format, 'hwpx');
});

test('a save in the format of the document says nothing about formats', async () => {
  const { editor, saves } = await open('hwpx');
  const saved = await editor.save({ format: 'hwpx' });
  assert.equal(saved.format, 'hwpx');
  assert.equal(saved.losses, undefined);
  assert.equal('format' in saves[0]!, false);
});

test('an old runtime returning the source format is rejected in both directions', async () => {
  const hwpx = await open('hwpx');
  await assert.rejects(hwpx.editor.save({ format: 'hwp5' }), /UnsupportedSaveFormat/);
  assert.equal(hwpx.saves[0]!.format, 'hwp5');
  const old = await open('hwp5');
  await assert.rejects(old.editor.save({ format: 'hwpx' }), /UnsupportedSaveFormat/);
});

test('HWPX XML colors require conversion to HWP and acknowledgement from the runtime', async () => {
  const opts = { format: 'hwp5', hwpxColors: 'xml-rgb' } as const;
  const old = await open('hwpx', { format: 'hwp5' });
  await assert.rejects(old.editor.save(opts), /HwpxXmlColorsUnsupported/);
  const { editor, saves } = await open('hwpx', opts);
  await assert.rejects(editor.save({ hwpxColors: 'xml-rgb' }), /InvalidHwpxColors/);
  assert.equal(saves.length, 0);
  assert.equal((await editor.save(opts)).format, 'hwp5');
  assert.equal(saves[0]!.hwpxColors, 'xml-rgb');
});
