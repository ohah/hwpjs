// 실제 Surface와 Canvas를 사용하되 Native 수신과 시스템 클립보드는 통제한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClipboardBridge } from '../../../apps/demo/src/clipboard-bridge.ts';
import { resolveCommandSupport } from '../../../apps/demo/src/command-support.ts';
import { runCreatedClipboard, tick } from './created-cell-clipboard-fixture.mjs';

async function select(f) {
  f.pointer('pointerdown', 0, 1);
  await tick();
  f.pointer('pointermove', 0, 3);
  f.pointer('pointerup', 0, 3);
  await tick();
}
function setup(f, surface, clipboard) {
  const reports = [],
    results = [];
  const bridge = createClipboardBridge({
    editor: f.editor,
    clipboard,
    getSurface: () => surface,
    captureImagePaste: () => assert.fail('생성 셀은 본문 그림 삽입 대상이 아니다'),
    onStatus: (m) => reports.push(m),
    onResult: (result) => results.push(result),
  });
  return { bridge, reports, results, paste: () => bridge.action({ command: 'paste' }) };
}
for (const format of ['hwp5', 'hwpx']) {
  for (const range of [false, true]) {
    test(format + ' 생성 셀 붙이기 ' + (range ? '범위 교체' : '커서 삽입'), async () => {
      await runCreatedClipboard(format, async (f, s) => {
        if (range) await select(f);
        let reads = 0;
        const { bridge, paste, results } = setup(f, s, {
          read: () => assert.fail('그림 읽기'),
          readText: async () => {
            reads++;
            return '한😀\r\n&';
          },
        });
        try {
          assert.equal(f.state().selection, null);
          const actions = bridge.getPresentation().actions;
          assert.equal(actions.paste.surfaceSelection, true);
          assert.equal(
            resolveCommandSupport('paste', {
              connected: true,
              document: 'ready',
              hasSelection: false,
              availability: actions.paste,
            }).enabled,
            true,
          );
          assert.equal(actions.cut.enabled, false);
          assert.equal(reads, 0);
          await paste();
          assert.equal(reads, 1);
          assert.equal(f.input().value, range ? 'A한😀\n&D' : 'ABCD한😀\n&');
          assert.deepEqual(
            f.requests.map((r) => r.kind),
            ['created-cell-splice'],
          );
          assert.deepEqual(results, []);
          assert.equal(bridge.getPresentation().actions.paste.enabled, false);
        } finally {
          bridge.dispose();
        }
      });
    });
  }

  for (const reason of ['caret', 'modal', 'lease', 'dispose', 'composition', 'swap']) {
    test(format + ' 생성 셀 붙이기 대기 중 현재성 상실 ' + reason, async () => {
      await runCreatedClipboard(format, async (f, s, click) => {
        await select(f);
        let release,
          reads = 0;
        const { bridge, paste } = setup(f, s, {
          readText: () => {
            reads++;
            return new Promise((r) => {
              release = r;
            });
          },
        });
        try {
          if (reason === 'composition') f.editor.update = () => click(4);
          const pending = paste();
          await tick();
          if (reason !== 'composition') {
            assert.equal(bridge.getPresentation().actions.paste.enabled, false);
            await paste();
            assert.equal(reads, 1);
            if (reason === 'caret') {
              await click(4);
              await select(f);
            }
            if (reason === 'modal') f.setDialogs([f.dialog()]);
            if (reason === 'lease') f.revoke();
            if (reason === 'dispose') bridge.dispose();
            if (reason === 'swap') f.install({ documentId: 'different' });
            release('stale');
          }
          await pending;
          assert.equal(reads, reason === 'composition' ? 0 : 1);
          assert.deepEqual(f.requests, []);
          assert.ok(!f.input().value.includes('stale'));
        } finally {
          bridge.dispose();
        }
      });
    });
  }

  test(
    format + ' 생성 셀 빈 문자열, 개체 마커, 잘못된 UTF-16, 읽기 거부는 선택을 유지한다',
    async () => {
      await runCreatedClipboard(format, async (f, s) => {
        await select(f);
        for (const text of ['', '\ufffc', '\ud800', null]) {
          const { bridge, paste, reports } = setup(f, s, {
            readText: async () => {
              if (text === null) throw new DOMException('denied', 'NotAllowedError');
              return text;
            },
          });
          try {
            await paste();
            assert.equal(f.input().value, 'ABCD');
            assert.deepEqual([f.input().selectionStart, f.input().selectionEnd], [1, 3]);
            assert.deepEqual(f.requests, []);
            assert.deepEqual(reports, [
              text === null
                ? 'ClipboardReadPermissionDenied'
                : text
                  ? 'SurfaceClipboardNotApplied'
                  : 'ClipboardEmpty',
            ]);
          } finally {
            bridge.dispose();
          }
        }
      });
    },
  );

  test(
    format + ' 생성 셀 붙이기 캡처는 한 번만 사용하며 읽기 전용으로 바뀌면 발급하지 않는다',
    async () => {
      await runCreatedClipboard(format, async (f, s) => {
        const lease = s.captureCreatedCellPaste();
        assert.equal(lease.current(), true);
        assert.equal(lease.paste(''), false);
        assert.equal(lease.current(), false);
        assert.equal(lease.paste('재시도'), false);
        f.install({ capabilities: { ...f.state().capabilities, readOnly: true } });
        assert.equal(s.captureCreatedCellPaste(), null);
        assert.deepEqual(f.requests, []);
      });
    },
  );
}
