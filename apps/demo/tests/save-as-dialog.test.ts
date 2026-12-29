import test from 'node:test';
import assert from 'node:assert/strict';
import { askSaveAs, conversionLossText, saveAsFailure } from '../src/save-as-dialog.ts';
// @ts-ignore Shared minimal DOM fixture has no declaration file.
import { Document, all, fire } from './fake-dom.mjs';

function open(
  format: 'hwp5' | 'hwpx',
  save: (format: string, colors?: 'xml-rgb') => Promise<unknown>,
) {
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

test('saving HWPX with review data warns about retained authors even alongside other losses', async () => {
  const { role, choice } = open('hwp5', async (format) => ({
    format,
    bytes: new Uint8Array([1]),
    losses: [
      { kind: 'tracked_change', count: 1 },
      { kind: 'video', count: 1 },
    ],
  }));
  role('save-as-format').value = 'hwpx';
  fire(role('accept-save-as'), 'click');
  await settle();
  const [message, list] = role('save-as-losses').children;
  assert.match(message.textContent, /작성자 이름과 변경 기록이 파일에 남을 수/);
  assert.equal(list.children.length, 2);
  assert.equal(role('accept-save-as').textContent, '확인하고 저장');
  fire(role('cancel-save-as'), 'click');
  assert.equal(await choice, undefined);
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

test('a verified click start needs consent and does not claim the range is editable', async () => {
  const losses = [
    {
      kind: 'unknown_field',
      section: 0,
      paragraph: 7,
      count: 1,
      unclosedClickStarts: 1,
      preservedUnclosedClick: true,
    },
  ];
  let saves = 0;
  const { role, choice } = open('hwpx', async (format) => {
    saves++;
    return { bytes: new Uint8Array([1]), format, losses };
  });
  role('save-as-format').value = 'hwp5';
  const accept = role('accept-save-as');
  fire(accept, 'click');
  await settle();
  const [message, list] = role('save-as-losses').children;
  assert.match(message.textContent, /해당 문단을 유지합니다.*편집 범위를 확인할 수 없습니다/);
  assert.equal(list.children[0].textContent, '끝 표식이 없는 누름틀 1개 (8번째 문단)');
  assert.equal(accept.textContent, '시작 표식 유지하고 저장');
  fire(accept, 'click');
  assert.equal((await choice)?.result.losses, losses as never);
  assert.equal(saves, 1);
});

test('the warning counts blocked links once and names the discarded line positions', () => {
  assert.equal(
    conversionLossText({
      kind: 'unknown_field',
      count: 234,
      unclosedClickStarts: 4,
      blockedLinkCount: 115,
    }),
    '차단된 링크 115개, 끝 표식이 없는 누름틀 4개',
  );
  assert.equal(
    conversionLossText({ kind: 'formatting', count: 1, discardedLineStarts: 4 }),
    '문단 길이를 넘는 줄 시작 위치 4개',
  );
});

test('changing the XML color choice discards the earlier loss confirmation and resets on format changes', async () => {
  const seen: unknown[] = [];
  const { role, choice } = open('hwpx', async (format, colors) => {
    seen.push(colors);
    return { format, bytes: new Uint8Array([seen.length]), losses: [{ kind: 'video', count: 1 }] };
  });
  const box = role('save-as-xml-rgb');
  const select = role('save-as-format');
  assert.equal(box.parentElement.hidden, true);
  select.value = 'hwp5';
  fire(select, 'change');
  assert.equal(box.parentElement.hidden, false);
  fire(role('accept-save-as'), 'click');
  await settle();
  box.checked = true;
  fire(box, 'change');
  assert.equal(role('save-as-losses').hidden, true);
  fire(role('accept-save-as'), 'click');
  await settle();
  assert.deepEqual(seen, [undefined, 'xml-rgb']);
  select.value = 'hwpx';
  fire(select, 'change');
  assert.equal(box.checked, false);
  assert.equal(box.parentElement.hidden, true);
  fire(role('cancel-save-as'), 'click');
  assert.equal(await choice, undefined);
});

test('distinguishes stored HWPJS font links from lost ones and requires confirmation', async () => {
  const losses = [
    {
      kind: 'formatting',
      count: 4,
      embeddedFontLinks: 2,
      storedFontLinks: 1,
      fieldMetadataCount: 1,
    },
  ];
  const { role, choice } = open('hwpx', async (format) => ({
    format,
    bytes: new Uint8Array([1]),
    losses,
  }));
  role('save-as-format').value = 'hwp5';
  fire(role('save-as-format'), 'change');
  fire(role('accept-save-as'), 'click');
  await settle();
  const [message, list] = role('save-as-losses').children;
  assert.match(message.textContent, /다른 글꼴/);
  assert.match(message.textContent, /필드의 추가 속성/);
  assert.match(message.textContent, /다른 항목/);
  assert.equal(
    list.children[0].textContent,
    'HWPJS에서 복원할 수 있는 내장 글꼴 연결 1개, 저장할 수 없는 내장 글꼴 연결 1개, 필드 부가 정보 1개, 기타 서식이나 배치 설정 1개',
  );
  assert.equal(role('accept-save-as').textContent, '확인하고 저장');
  fire(role('cancel-save-as'), 'click');
  assert.equal(await choice, undefined);
});
