// 실제 다문단 Canvas/Surface와 공용 bridge에 통제된 클립보드와 Core를 연결한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvasSurface } from '../src/surface.ts';
import { createClipboardBridge } from '../../../apps/demo/src/clipboard-bridge.ts';
import { formattingFixture, tick } from './multirange-formatting-fixture.mjs';

async function run(read, check) {
  const f = formattingFixture();
  f.editor.update = async () => {};
  f.editor.dispatchCommand = () => assert.fail('본문 단일 선택을 만들 수 없음');
  let reads = 0;
  const clipboard = {
    readText: async () => {
      reads++;
      return read();
    },
  };
  const surface = createCanvasSurface({
    root: f.root,
    editor: f.editor,
    environment: { clipboard },
  });
  const reports = [];
  const bridge = createClipboardBridge({
    editor: f.editor,
    clipboard,
    getSurface: () => surface,
    onStatus: (m) => reports.push(m),
  });
  try {
    await f.selectA();
    await check(
      f,
      surface,
      () => bridge.action({ command: 'paste' }),
      () => bridge.getPresentation().actions.paste,
      () => reads,
      reports,
    );
  } finally {
    bridge.dispose();
    while (f.waits.length) f.reject();
    await surface.dispose();
  }
}
for (const reverse of [false, true]) {
  test(
    '다문단 일반 텍스트를 원래 UTF-16 범위에 한 번 전달한다 ' + (reverse ? '역방향' : '정방향'),
    async () => {
      const value = '가😀 &\r\n둘';
      await run(
        () => value,
        async (f, s, paste, action, reads) => {
          if (reverse) {
            f.pointer('pointerdown', 1, 2);
            await tick();
            f.pointer('pointermove', 0, 1);
            f.pointer('pointerup', 0, 1);
            await tick();
          }
          assert.equal(f.state().selection, null);
          assert.equal(s.captureCreatedCellPaste(), null);
          assert.equal(action().enabled, true);
          assert.equal(action().surfaceSelection, true);
          assert.equal(reads(), 0);
          await paste();
          assert.equal(reads(), 1);
          assert.deepEqual(f.messages, [
            {
              kind: 'replace-paragraph-ranges',
              origin: 'canvas',
              ranges: [
                { section: 0, paragraph: 0, startUnit: 1, endUnit: 4 },
                { section: 0, paragraph: 1, startUnit: 0, endUnit: 2 },
              ],
              text: value,
            },
          ]);
          assert.equal(action().enabled, false);
        },
      );
    },
  );
}
for (const change of [
  'before-read',
  'during-read',
  'lease',
  'modal',
  'history',
  'owner',
  'capability',
  'readonly',
]) {
  test('다문단 붙이기 현재성 거부 ' + change, async () => {
    let release;
    await run(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
      async (f, s, paste, action, reads) => {
        assert.equal(action().enabled, true);
        if (change === 'before-read') f.editor.update = () => f.selectB();
        if (change === 'readonly') {
          f.install({ capabilities: { ...f.state().capabilities, readOnly: true } });
          await f.selectA();
          assert.equal(action().enabled, false);
        }
        const task = paste();
        await tick();
        if (change === 'before-read' || change === 'readonly') assert.equal(reads(), 0);
        else {
          assert.equal(reads(), 1);
          assert.equal(action().enabled, false);
          if (change === 'during-read') {
            await f.selectB();
            await f.selectA();
          }
          if (change === 'lease') f.revoke();
          if (change === 'modal') f.setDialogs([f.dialog()]);
          if (change === 'history') f.renderer.historyModelMatches = () => false;
          if (change === 'owner') f.renderer.replacementRanges = () => null;
          if (change === 'capability') f.renderer.paragraphReplacementAvailable = () => false;
          release('stale');
        }
        await task;
        assert.deepEqual(f.messages, []);
      },
    );
  });
}
test('다문단 선택은 개체 마커와 빈 문자열을 허용하지 않는다', async () => {
  for (const text of ['', '\ufffc', '\ud800'])
    await run(
      () => text,
      async (f, s, paste, action, reads, reports) => {
        await paste();
        assert.equal(reads(), 1);
        assert.equal(reports.length, 1);
        assert.deepEqual(f.messages, []);
        assert.equal(action().enabled, true);
      },
    );
});
