import test from 'node:test';
import assert from 'node:assert/strict';
import { askSaveAs, conversionLossText, saveAsFailure } from '../src/save-as-dialog.ts';
// @ts-ignore Shared minimal DOM fixture has no declaration file.
import { Document, all, fire } from './fake-dom.mjs';

function open(format: 'hwp5' | 'hwpx', save: (format: string) => Promise<unknown>) {
  const doc = new Document(),
    create = doc.createElement.bind(doc);
  doc.createElement = (name: string) =>
    Object.assign(
      create(name),
      name === 'dialog' && {
        showModal(this: { open: boolean }) {
          this.open = true;
        },
        close(this: { open: boolean }) {
          this.open = false;
        },
      },
    );
  const root = doc.createElement('main'),
    abort = new AbortController();
  const choice = askSaveAs(root, abort.signal, { name: '보고서.hwp', format, save } as never);
  const role = (name: string) => all(root, (node: any) => node.dataset.role === name)[0];
  return { root, abort, choice, role };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

test('a plain copy is saved at once under the name and the format of the dialog', async () => {
  const result = { bytes: new Uint8Array([1]), format: 'hwpx', losses: [] };
  const { role, choice, root } = open('hwp5', async (format) => {
    assert.equal(format, 'hwpx');
    return result;
  });
  assert.equal(role('save-as-name').value, '보고서');
  role('save-as-name').value = '새 이름';
  role('save-as-format').value = 'hwpx';
  fire(role('accept-save-as'), 'click');
  assert.deepEqual(await choice, { name: '새 이름.hwpx', result });
  assert.equal(root.children.length, 0);
});

test('what HWPX leaves out is listed before the file is given', async () => {
  let saves = 0;
  const losses = [{ kind: 'video', count: 2, section: 0, paragraph: 4 }];
  const { role, choice } = open('hwp5', async (format) => {
    saves++;
    return { bytes: new Uint8Array([1]), format, losses };
  });
  role('save-as-format').value = 'hwpx';
  fire(role('accept-save-as'), 'click');
  await settle();
  assert.equal(role('save-as-losses').hidden, false);
  const [message, list] = role('save-as-losses').children;
  assert.match(message.textContent, /빠집니다/);
  assert.deepEqual(
    list.children.map((row: any) => row.textContent),
    ['동영상 2개 (5번째 문단부터)'],
  );
  // 형식을 바꾸면 앞의 답은 쓰지 않는다.
  fire(role('save-as-format'), 'change');
  assert.equal(role('save-as-losses').hidden, true);
  fire(role('accept-save-as'), 'click');
  await settle();
  fire(role('accept-save-as'), 'click');
  assert.equal((await choice)?.result.losses, losses as never);
  assert.equal(saves, 2);
});

test('an HWPX document can be saved as HWP, and cancelling saves nothing', async () => {
  const { role, choice } = open('hwpx', async () => assert.fail());
  const [hwp, hwpx] = role('save-as-format').children;
  assert.deepEqual([hwp.disabled, hwpx.disabled], [false, false]);
  fire(role('cancel-save-as'), 'click');
  assert.equal(await choice, undefined);
});

test('a refused copy closes the dialog with the reason', async () => {
  const { role, choice, root } = open('hwp5', async () => {
    throw Error('DistributionDocument');
  });
  fire(role('accept-save-as'), 'click');
  const error = await choice.catch(saveAsFailure);
  assert.match((error as Error).message, /배포용 문서/);
  assert.equal(root.children.length, 0);
});

test('a loss names its section only after the first one', () => {
  assert.equal(
    conversionLossText({ kind: 'damaged_object', count: 1, section: 1, paragraph: 0 }),
    '읽지 못한 개체 1개 (2구역 1번째 문단)',
  );
  assert.equal(conversionLossText({ kind: 'history', count: 1 }), '문서 이력 1개');
});

test('HWPX can be downloaded as .hwp with the selected output format', async () => {
  const result = { bytes: new Uint8Array([2]), format: 'hwp5', losses: [] };
  const { role, choice } = open('hwpx', async (format) => {
    assert.equal(format, 'hwp5');
    return result;
  });
  role('save-as-format').value = 'hwp5';
  fire(role('accept-save-as'), 'click');
  assert.deepEqual(await choice, { name: '보고서.hwp', result });
});

test('a runtime that saved HWPX instead of HWP cannot download it under a .hwp name', async () => {
  const { role, choice } = open('hwpx', async () => ({
    format: 'hwpx',
    bytes: new Uint8Array([80, 75]),
  }));
  role('save-as-format').value = 'hwp5';
  fire(role('accept-save-as'), 'click');
  await assert.rejects(choice, /UnsupportedSaveFormat/);
});
