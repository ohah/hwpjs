// 실제 Canvas, Surface와 데모 클립보드 경로에 통제된 Core 및 렌더러를 연결한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvasSurface } from '../src/surface.ts';
import { createClipboardBridge } from '../../../apps/demo/src/clipboard-bridge.ts';
import { formattingFixture, tick } from './multirange-formatting-fixture.mjs';

async function checkPaste(options, check) {
  const f = formattingFixture();
  f.install({ content: { ...f.state().content, format: options.format ?? 'hwp5' } });
  const dispatch = [],
    reports = [];
  f.editor.update = async () => {};
  f.editor.dispatchCommand = async (command, payload) => {
    dispatch.push({ command: command.id.description, text: payload.text });
    return { status: 'committed-with-snapshot' };
  };
  let resolve,
    reads = 0;
  const clipboard = {
    readText: () => {
      reads++;
      return new Promise((r) => (resolve = r));
    },
  };
  const surface = createCanvasSurface({
    root: f.root,
    editor: f.editor,
    environment: { clipboard },
  });
  let active = surface;
  const bridge = createClipboardBridge({
    editor: f.editor,
    clipboard,
    getSurface: () => active,
    onStatus: (m) => reports.push(m),
  });
  async function select(a, b) {
    f.pointer('pointerdown', 0, a);
    await tick();
    if (a !== b) f.pointer('pointermove', 0, b);
    f.pointer('pointerup', 0, b);
    await tick();
  }
  try {
    const { from = 1, to = 3 } = options;
    await select(from, to);
    assert.equal(f.state().selection?.startUnit, Math.min(from, to));
    assert.equal(f.state().selection?.endUnit, Math.max(from, to));
    assert.equal(bridge.getPresentation().actions.paste.enabled, true);
    const task = bridge.action({ command: 'paste' });
    await tick();
    assert.equal(reads, 1);
    await check({
      f,
      dispatch,
      reports,
      select,
      surface,
      unmount: () => (active = undefined),
      finish: async (text) => {
        resolve(text);
        await task;
        await tick();
        assert.equal(reads, 1);
      },
    });
  } finally {
    bridge.dispose();
    while (f.waits.length) f.reject();
    await surface.dispose();
  }
}
for (const format of ['hwp5', 'hwpx']) {
  for (const [from, to, separator] of [
    [1, 3, '\r\n'],
    [3, 1, '\r'],
    [2, 2, '\n'],
  ]) {
    test(`${format} 본문 한 문단의 여러 줄 붙이기 ${from}→${to}`, async () => {
      await checkPaste({ format, from, to }, async ({ f, finish, dispatch, reports }) => {
        const text = '고래😀 &' + separator + '내일';
        await finish(text);
        assert.deepEqual(dispatch, []);
        assert.deepEqual(reports, []);
        assert.deepEqual(f.messages, [
          {
            kind: 'replace-paragraph-ranges',
            origin: 'canvas',
            ranges: [
              {
                section: 0,
                paragraph: 0,
                startUnit: Math.min(from, to),
                endUnit: Math.max(from, to),
              },
            ],
            text,
          },
        ]);
      });
    });
  }
}
test('본문 한 줄은 기존 Core 명령에 둔다', async () => {
  await checkPaste({}, async ({ f, finish, dispatch }) => {
    await finish('동일');
    assert.deepEqual(dispatch, [{ command: 'splice-text', text: '동일' }]);
    assert.deepEqual(f.messages, []);
  });
});
for (const change of ['move', 'modal', 'unmount', 'capability', 'history', 'marker', 'surrogate']) {
  test('본문 여러 줄 읽기 뒤 대상과 입력 검사 ' + change, async () => {
    await checkPaste({}, async ({ f, finish, dispatch, select, reports, unmount }) => {
      if (change === 'move') {
        await select(2, 2);
        await select(1, 3);
      }
      if (change === 'modal') f.setDialogs([f.dialog()]);
      if (change === 'unmount') unmount();
      if (change === 'capability') f.renderer.paragraphReplacementAvailable = () => false;
      if (change === 'history') f.renderer.historyModelMatches = () => false;
      await finish(
        (change === 'marker' ? '\ufffc' : change === 'surrogate' ? '\ud801' : '줄') + '\n끝',
      );
      assert.deepEqual(dispatch, []);
      assert.deepEqual(f.messages, []);
      assert.equal(reports.length, 1);
    });
  });
}
