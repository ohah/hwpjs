import { resolveCommandSupport } from '../src/command-support.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '../../../packages/core/src/state/editor-state.ts';
import {
  captureImageInsertPayload,
  imageInsertMessage,
} from '../../../packages/core/src/commands/image-insert.ts';
import { createCommand } from '../../../packages/core/src/commands/commands.ts';
import { createImageInsertPort } from '../src/image-insert-port.ts';
import { createClipboardBridge } from '../src/clipboard-bridge.ts';
import { createImageInsertTool } from '../src/image-insert-tool.ts';
import {
  checkedInsertImageBytes,
  fittedInsertImageSize,
  insertImageSize,
  insertImageMillimeters,
  decodeInsertImageSize,
  imageInsertError,
  imageInsertLimit,
} from '../src/image-insert-input.ts';
import { pictureUnits } from '../src/object-properties-input.ts';
import { documentFixture, fire } from './formatting-dialog-test-dom.ts';
const png = () => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]);
const token = {
  editorId: 'e',
  documentId: 'd',
  generation: 1,
  operationRevision: 2,
  viewRevision: 3,
};
function fixture(format = 'hwp5', text = 'abc') {
  const target = {
    ...token,
    coordinateSpace: 'display',
    format,
    owner: 'section:0:body',
    section: 0,
    paragraph: 0,
    startUnit: 1,
    endUnit: 1,
    affinity: 'forward',
  };
  const makeState = (extra: any = {}) =>
    new EditorState({
      ...token,
      status: 'ready',
      stateVersion: 8,
      nativeHistoryRevision: 4,
      nativeHistoryStats: { protocolVersion: 2 } as any,
      content: {
        format,
        imageInsertionAvailable: true,
        inlineObjectPlacementVersion: 1,
        paragraphs: [
          {
            section: 0,
            paragraph: 0,
            text,
            selectionOwner: 'section:0:body',
            editable: true,
            plainEditable: true,
            currentReference: { kind: 'original' },
          },
        ],
      },
      selection: target,
      ...extra,
    });
  let state = makeState(),
    settled = true,
    queries = 0;
  const listeners = new Set<() => void>(),
    writes: any[] = [],
    statuses: string[] = [];
  let response: any = { status: 'committed-with-snapshot' },
    query: any;
  const observed = {
    ...token,
    coordinateSpace: 'inline-object',
    format: 'hwpx',
    address: {
      section: 0,
      paragraph: 1,
      unit: text.length,
      expected_text: text,
      owner: { kind: 'body', binding: { session: 's7', revision: 4, serial: '8' } },
    },
  };
  const editor: any = {
    getEditorState: () => state,
    registerStateListener: (f: () => void) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    getInlineObjectInsertTarget: async () => {
      queries++;
      return query ? await query : observed;
    },
    dispatchCommand: async (command: any, payload: any) => {
      writes.push({ command, payload });
      return await response;
    },
  };
  const core = { INSERT_IMAGE_COMMAND: createCommand<any>('insert-image') };
  const caret = () =>
    settled
      ? {
          state,
          selector: { section: 0, paragraph: 1 },
          unit: text.length,
          expected_text: text,
          current: () => settled,
        }
      : null;
  const port = createImageInsertPort(editor, core, caret);
  return {
    editor,
    core,
    caret,
    port,
    writes,
    statuses,
    observed,
    makeState,
    setState(next: EditorState) {
      state = next;
      for (const f of listeners) f();
    },
    setSettled(v: boolean) {
      settled = v;
    },
    setResponse(v: any) {
      response = v;
    },
    setQuery(v: any) {
      query = v;
    },
    queries: () => queries,
  };
}
const payload = () => ({ imageBytes: png(), width: 7200, height: 3600 });
const tick = () => new Promise((r) => setTimeout(r, 0));
function ui(
  format = 'hwp5',
  decode: any = async () => ({ width: 96, height: 48 }),
  h = fixture(format),
) {
  const dom = documentFixture();
  let closed = 0;
  const tool = createImageInsertTool({
    root: dom.root as any,
    getDocumentInput: () => dom.root as any,
    editor: h.editor,
    core: h.core,
    captureCaret: h.caret as any,
    decode,
    onStatus: (t) => h.statuses.push(t),
    onPresentationChange() {},
    onClose() {
      closed++;
    },
  });
  return {
    ...h,
    ...dom,
    tool,
    closed: () => closed,
    async select(read: any = async () => png().buffer, size = 9) {
      const f = dom.role('image-insert-file') as any;
      f.files = [{ size, arrayBuffer: read }];
      fire(f, 'change');
      await tick();
    },
  };
}

test('파일 종류와 8 MiB 바이트 경계를 검증하고 독립 복사', () => {
  const bytes = png(),
    copy = checkedInsertImageBytes(bytes);
  bytes[0] = 0;
  assert.equal(copy[0], 137);
  assert.throws(() => checkedInsertImageBytes(bytes), /Unsupported/);
  assert.throws(() => checkedInsertImageBytes(new Uint8Array(imageInsertLimit + 1)), /Limit/);
  const max = new Uint8Array(imageInsertLimit);
  max.set(png());
  assert.equal(checkedInsertImageBytes(max).length, imageInsertLimit);
  assert.equal(checkedInsertImageBytes(new Uint8Array([255, 216, 255])).length, 3);
});
test('decoded 픽셀의 비율과 최대 제안 크기 및 직접 mm 입력', () => {
  assert.deepEqual(fittedInsertImageSize(96, 48), { width: 7200, height: 3600 });
  const fit = fittedInsertImageSize(4000, 2000);
  assert.equal(fit.width, pictureUnits('150'));
  assert(Math.abs(fit.width / fit.height - 2) < 0.001);
  assert.throws(() => fittedInsertImageSize(0, 1));
  assert.deepEqual(
    insertImageSize(
      {
        width: '50.8',
        height: '12.7',
        dirty: { width: true, height: false },
        aspectRatio: 'width',
      },
      { width: 7200, height: 3600 },
    ),
    { width: 14400, height: 7200 },
  );
  assert.throws(() =>
    insertImageSize({ width: '9999999999', height: '1' }, { width: 1, height: 1 }),
  );
});
test('기존 bitmap 자원은 크기 확인 성공과 오류 모두 close', async () => {
  let closed = 0;
  assert.deepEqual(
    await decodeInsertImageSize(png(), async () => ({
      width: 96,
      height: 48,
      close() {
        closed++;
      },
    })),
    { width: 96, height: 48 },
  );
  await assert.rejects(
    decodeInsertImageSize(png(), async () => ({
      width: 0,
      height: 48,
      close() {
        closed++;
      },
    })),
  );
  assert.equal(closed, 2);
});
test('HWP5 현재 SelectionTarget으로 명령을 한 번만 전달', async () => {
  const h = fixture(),
    capture = await h.port.capture(),
    options = payload();
  await h.port.insert(capture, options);
  options.imageBytes[0] = 0;
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].command, h.core.INSERT_IMAGE_COMMAND);
  assert.equal(h.writes[0].payload.target.coordinateSpace, 'display');
  assert.equal(h.writes[0].payload.selectionVersion, 8);
  assert.equal(h.writes[0].payload.options.imageBytes[0], 137);
  await assert.rejects(h.port.insert(capture, payload()), /Stale/);
  assert.equal(h.writes.length, 1);
});
test('빈 본문도 HWPX Native owner 조회 후 원본 단위와 문자열 유지', async () => {
  const h = fixture('hwpx', ''),
    capture = await h.port.capture();
  assert.equal(h.queries(), 1);
  await h.port.insert(capture, payload());
  assert.equal(h.writes[0].payload.target.address.unit, 0);
  assert.equal(h.writes[0].payload.target.address.expected_text, '');
});
test('HWPX 앵커 접두부를 제거하거나 새 target을 추측하지 않음', async () => {
  const h = fixture('hwpx', '\u0002\u0002TEXT'),
    capture = await h.port.capture();
  await h.port.insert(capture, payload());
  assert.equal(h.writes[0].payload.target.address.expected_text, '\u0002\u0002TEXT');
  assert.equal(h.writes[0].payload.target.address.unit, 6);
});
function cellFixture(format: string, available = true, span = 1, text = '가') {
  const f = fixture(format, text);
  const { selection, content } = f.editor.getEditorState();
  const tableCell = { tableNode: 1, listNode: 2, row: 0, column: 0, rowSpan: 1, columnSpan: span };
  const state = f.makeState({
    selection: {
      ...selection,
      owner: 'section:0:table:1:list:2',
      startUnit: text.length,
      endUnit: text.length,
    },
    content: {
      ...content,
      cellImageInsertionAvailable: available,
      tables: [
        {
          section: 0,
          tableNode: 1,
          sourceGeometry: { in_margin: [100, 200, 300, 400] },
          cells: [
            {
              listNode: 2,
              width: 12000,
              height: 3200,
              paragraphs: [0],
              sourceMargin: { has_margin: false },
            },
          ],
        },
      ],
      paragraphs: [{ ...content.paragraphs[0], tableCell }],
    },
  });
  f.setState(state);
  const address = f.observed.address;
  Object.assign(address, {
    owner: { kind: 'sourceCell', binding: address.owner.binding, table_node: 1, list_node: 2 },
  });
  return { f, state };
}
for (const format of ['hwp5', 'hwpx']) {
  test(format + ' 원본 셀의 커서와 그림 소유 정보를 유지', async () => {
    const { f, state } = cellFixture(format);
    assert.equal(f.port.presentation().enabled, true);
    const captured = await f.port.capture();
    assert.deepEqual(captured.cellBox, {
      width: 11700,
      height: 2500,
      ...(format === 'hwp5' ? { heightMaximum: 2500 } : {}),
    });
    assert.deepEqual(fittedInsertImageSize(1000, 500, captured.cellBox), {
      width: 5000,
      height: 2500,
    });
    assert.deepEqual(fittedInsertImageSize(16, 12, captured.cellBox), { width: 1200, height: 900 });
    if (format === 'hwp5') {
      await assert.rejects(f.port.insert(captured, payload()), /CellPictureTooTall/);
      assert.equal(f.writes.length, 0);
    }
    await f.port.insert(captured, { ...payload(), height: 2500 });
    const { request } = imageInsertMessage(f.writes[0].payload, state);
    if (format === 'hwp5') {
      assert.ok('reference' in request);
      assert.equal(request.reference, (state.content as any).paragraphs[0].currentReference);
      assert.equal(request.start, 1);
    } else {
      assert.ok('target' in request);
      assert.deepEqual(request.target, f.observed.address);
    }
  });
  test(format + ' 기존 ABI, 범위가 확인되지 않은 병합 셀과 변경된 커서 거부', async () => {
    for (const { f } of [cellFixture(format, false), cellFixture(format, true, 2)])
      await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
    const { f } = cellFixture(format);
    const captured = await f.port.capture();
    f.setState(f.makeState());
    await assert.rejects(f.port.insert(captured, payload()), /Stale/);
    assert.equal(f.writes.length, 0);
  });
}
function pictureCellPage() {
  return {
    section_ordinal: 0,
    duplicate_margins: 0,
    width: 12000,
    height: 22000,
    orientation: 'narrowly',
    gutter_type: 'top_bottom',
    margin: {
      left: 100,
      right: 200,
      top: 300,
      bottom: 400,
      header: 500,
      footer: 600,
      gutter: 100,
    },
  };
}
for (const text of ['', 'A0']) {
  test(`HWPX ${text || '빈'} 셀의 높이가 여백 합과 같으면 그림 크기를 쪽 본문에 맞춘다`, async () => {
    const { f, state } = cellFixture('hwpx', true, 1, text);
    const content = state.content as any;
    const [table] = content.tables;
    const [cell] = table.cells;
    const page = pictureCellPage();
    function configure(height: number, pageSettings: (typeof page)[]) {
      f.setState(
        f.makeState({
          selection: state.selection,
          content: {
            ...content,
            pageSettings,
            tables: [{ ...table, cells: [{ ...cell, height }] }],
          },
        }),
      );
    }
    configure(700, [page]);
    const captured = await f.port.capture();
    assert.deepEqual(captured.cellBox, {
      width: 11700,
      height: 9400,
      heightMaximum: 9400,
      growing: true,
    });
    assert.deepEqual(fittedInsertImageSize(16, 12, captured.cellBox), { width: 1200, height: 900 });
    for (const settings of [[], [page, page]]) {
      configure(700, settings);
      await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
    }
    configure(699, [page]);
    await assert.rejects(f.port.capture(), /InvalidPictureInsertionSize/);
    assert.equal(f.writes.length, 0);
  });
}
for (const format of ['hwp5', 'hwpx'])
  test(format + ' 병합 셀은 원본 셀과 영역이 일치할 때 안쪽 폭을 한 번만 계산한다', async () => {
    const { f, state } = cellFixture(format, true, 2);
    const content = state.content as any;
    const [base] = content.tables;
    const address = content.paragraphs[0].tableCell;
    const selected = { ...base.cells[0], ...address };
    const other = { ...selected, listNode: 3, column: 2, columnSpan: 1, paragraphs: [1] };
    function replaceCells(cells: unknown[]) {
      f.setState(
        f.makeState({
          selection: state.selection,
          content: {
            ...content,
            tables: [{ ...base, rows: 1, columns: 3, partial: false, cells }],
          },
        }),
      );
    }
    replaceCells([selected, other]);
    const captured = await f.port.capture();
    assert.deepEqual(captured.cellBox, {
      width: 11700,
      height: 2500,
      ...(format === 'hwp5' ? { heightMaximum: 2500 } : {}),
    });
    for (const cells of [
      [selected],
      [selected, { ...other, column: 1 }],
      [selected, { ...other, listNode: 2 }],
      [
        { ...selected, columnSpan: 1 },
        { ...other, column: 1, columnSpan: 2 },
      ],
    ]) {
      replaceCells(cells);
      await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
    }
    assert.equal(f.writes.length, 0);
  });
test('HWPX 같은 텍스트의 다른 셀 주소 거부', async () => {
  const { f } = cellFixture('hwpx');
  Object.assign(f.observed.address.owner, { list_node: 3 });
  await assert.rejects(f.port.capture(), /InvalidInlineObjectOwner/);
  assert.equal(f.writes.length, 0);
});

test('셀 삽입 기능이 없는 엔진에서는 원본 셀 거부', async () => {
  const h = fixture('hwpx');
  (h.observed.address.owner as any) = {
    kind: 'sourceCell',
    binding: { session: 's7', revision: 4, serial: '8' },
    table_node: 1,
    list_node: 2,
  };
  await assert.rejects(h.port.capture(), /UnsupportedPictureInsertionHost/);
  assert.equal(h.writes.length, 0);
});
for (const reason of ['document', 'selection', 'ime'])
  test('포트 제출 전 ' + reason + ' 변경 거부', async () => {
    const h = fixture(),
      capture = await h.port.capture();
    if (reason === 'ime') h.setSettled(false);
    else
      h.setState(h.makeState(reason === 'document' ? { documentId: 'new' } : { stateVersion: 9 }));
    await assert.rejects(h.port.insert(capture, payload()), /Stale/);
    assert.equal(h.writes.length, 0);
  });
test('비동기 Native owner 조회 도중 문서 변경 거부', async () => {
  const h = fixture('hwpx');
  let finish: any;
  h.setQuery(new Promise((r) => (finish = r)));
  const pending = h.port.capture();
  h.setState(h.makeState({ documentId: 'new' }));
  finish(h.observed);
  await assert.rejects(pending, /Stale/);
  assert.equal(h.writes.length, 0);
});
for (const extra of [
  { content: { format: 'hwp5', imageInsertionAvailable: false } },
  { content: { format: 'hwp5', imageInsertionAvailable: true, readOnly: true } },
  { historyRecoveryRequired: true },
  { nativeHistoryStats: { protocolVersion: 1 } },
  { content: { format: 'hwpx', imageInsertionAvailable: true, limited: true } },
  { content: { format: 'hwp5', imageInsertionAvailable: true, window: { offset: 0, count: 1 } } },
])
  test('구형 엔진 또는 보호 상태의 포트 거부 ' + JSON.stringify(extra), async () => {
    const h = fixture();
    h.setState(h.makeState(extra));
    assert.equal(h.port.presentation().enabled, false);
    await assert.rejects(h.port.capture());
    assert.equal(h.writes.length, 0);
  });
test('HWP5 표시 한도에 걸린 문서에서 완전한 문단만 그림 삽입 가능', async () => {
  const h = fixture();
  const content = h.makeState().content as any;
  h.setState(h.makeState({ content: { ...content, limited: true } }));
  assert.equal(h.port.presentation().enabled, true);
  const capture = await h.port.capture();
  await h.port.insert(capture, payload());
  assert.equal(h.writes.length, 1);
  const request = h.writes[0].payload;
  assert.equal(imageInsertMessage(request, capture.state).kind, 'insert-image');

  h.setState(
    h.makeState({
      content: {
        ...content,
        limited: true,
        paragraphs: [{ ...content.paragraphs[0], clipped: true }],
      },
    }),
  );
  assert.equal(h.port.presentation().enabled, false);
  await assert.rejects(h.port.capture());
  const clipped = h.makeState({
    content: {
      ...content,
      limited: true,
      paragraphs: [{ ...content.paragraphs[0], clipped: true }],
    },
  });
  assert.throws(() => imageInsertMessage(request, clipped), /InvalidSelectionOwner/);
  assert.equal(h.writes.length, 1);
});
test('실제 파일 선택 초안과 크기 입력에서 단일 명령까지', async () => {
  const h = ui();
  await h.tool.open();
  assert.equal((h.role('image-insert-file') as any).type, 'file');
  assert.match((h.role('image-insert-file') as any).accept, /image\/png/);
  await h.select();
  assert.equal(h.role('image-insert-width').value, '25.4');
  assert.equal(h.role('image-insert-height').value, '12.7');
  h.role('image-insert-width').value = '50.8';
  fire(h.role('image-insert-width'), 'input');
  assert.equal(h.role('image-insert-height').value, '25.4');
  fire(h.role('image-insert-confirm'), 'click');
  fire(h.role('image-insert-confirm'), 'click');
  await tick();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].payload.options.width, 14400);
  assert.equal(h.writes[0].payload.options.height, 7200);
  assert.deepEqual(h.statuses, ['그림을 삽입했습니다.']);
  h.tool.dispose();
});
test('그림 삽입 시 소수 셋째 자리까지 지원하고 잘못된 초안은 안내 후 수정할 수 있다', async () => {
  const h = ui();
  await h.tool.open();
  await h.select();
  const width = h.role('image-insert-width');
  const height = h.role('image-insert-height');
  const submit = h.role('image-insert-confirm');
  const status = h.role('image-insert-status');
  const ratio = h.role('image-insert-ratio');
  for (const value of ['10.5831', '0.001', '', '1e1']) {
    width.value = value;
    fire(width, 'input');
    assert.equal(submit.disabled, true);
    assert.match(status.textContent, /소수 셋째/);
    fire(submit, 'click');
    assert.equal(h.writes.length, 0);
  }
  width.value = '10.583';
  fire(width, 'input');
  assert.equal(submit.disabled, false);
  assert.doesNotMatch(status.textContent, /소수 셋째/);
  assert.equal(height.value, '5.292');
  ratio.checked = false;
  fire(ratio, 'change');
  height.value = '1.058';
  fire(height, 'input');
  ratio.checked = true;
  fire(ratio, 'change');
  assert.equal(width.value, '2.117');
  width.value = '10.583';
  fire(width, 'input');
  ratio.checked = false;
  fire(ratio, 'change');
  fire(submit, 'click');
  await tick();
  assert.equal(h.writes.length, 1);
  const result = h.writes[0].payload.options;
  assert.deepEqual([result.width, result.height], [3000, 1500]);
  h.tool.dispose();
});

test('삽입 치수를 다시 입력하면 한 단위부터 상한까지 원래 정수가 복원된다', () => {
  for (const units of [1, 2, 18, 75, 1200, 1500, 3000, 42520, 0x7ffffffe, 0x7fffffff]) {
    const mm = insertImageMillimeters(units);
    assert.deepEqual(insertImageSize({ width: mm, height: mm }, { width: 12, height: 34 }), {
      width: units,
      height: units,
    });
  }
  assert.throws(
    () =>
      insertImageSize(
        { width: insertImageMillimeters(0x80000000), height: '1' },
        { width: 1, height: 1 },
      ),
    /InvalidPictureInsertionSize/,
  );
});

test('삽입 창은 HWPUNIT 한 단위도 0으로 표시하지 않고 기존 개체 입력은 두 자리로 유지한다', async () => {
  assert.throws(() => pictureUnits('10.583'), /InvalidPictureDimension/);
  const h = ui('hwpx', async () => ({ width: 65535, height: 1 }));
  await h.tool.open();
  await h.select();
  assert.equal(h.role('image-insert-height').value, '0.004');
  const height = h.role('image-insert-height');
  height.value = '.004';
  fire(height, 'input');
  fire(h.role('image-insert-confirm'), 'click');
  await tick();
  assert.equal(h.writes[0].payload.options.height, 1);
  h.tool.dispose();
});
test('UI decode 대기 중 문서가 바뀌면 제출과 옛 문서 상태 메시지 거부', async () => {
  let finish: any;
  const h = ui('hwp5', () => new Promise((r) => (finish = r)));
  await h.tool.open();
  await h.select();
  h.setState(h.makeState({ documentId: 'new' }));
  finish({ width: 96, height: 48 });
  await tick();
  assert.equal(h.role('image-insert-confirm').disabled, true);
  fire(h.role('image-insert-confirm'), 'click');
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.statuses, []);
  h.tool.dispose();
});
test('파일 교체의 늦은 decode 결과가 최신 초안을 덮지 않음', async () => {
  let finish: any,
    calls = 0;
  const h = ui('hwp5', () =>
    ++calls === 1 ? new Promise((r) => (finish = r)) : Promise.resolve({ width: 192, height: 96 }),
  );
  await h.tool.open();
  await h.select();
  await h.select();
  finish({ width: 96, height: 48 });
  await tick();
  assert.equal(h.role('image-insert-width').value, '50.8');
  h.tool.dispose();
});
test('IME 조합과 key229 중 확인 클릭으로 명령이 나가지 않음', async () => {
  const h = ui();
  await h.tool.open();
  await h.select();
  fire(h.role('image-insert-dialog'), 'compositionstart');
  fire(h.role('image-insert-confirm'), 'click');
  assert.equal(h.writes.length, 0);
  fire(h.role('image-insert-dialog'), 'compositionend');
  fire(h.role('image-insert-dialog'), 'keydown', { keyCode: 229 });
  fire(h.role('image-insert-confirm'), 'click');
  assert.equal(h.writes.length, 0);
  fire(h.role('image-insert-dialog'), 'keyup', { keyCode: 13 });
  fire(h.role('image-insert-confirm'), 'click');
  await tick();
  assert.equal(h.writes.length, 1);
  h.tool.dispose();
});
test('취소 뒤 파일 읽기가 끝나도 새 창이나 명령을 만들지 않음', async () => {
  let finish: any;
  const h = ui();
  await h.tool.open();
  await h.select(() => new Promise((r) => (finish = r)));
  fire(h.role('image-insert-cancel'), 'click');
  finish(png().buffer);
  await tick();
  assert.equal(h.root.children.length, 0);
  assert.equal(h.writes.length, 0);
  h.tool.dispose();
});
test('초과 파일은 읽기나 decode 전에 거부', async () => {
  const h = ui();
  let reads = 0;
  await h.tool.open();
  await h.select(async () => {
    reads++;
    return png().buffer;
  }, imageInsertLimit + 1);
  assert.equal(reads, 0);
  assert.match(h.role('image-insert-status').textContent, /8 MiB/);
  assert.equal(h.role('image-insert-confirm').disabled, true);
  h.tool.dispose();
});
test('refresh-required는 재시도 없이 결과 확인 안내', async () => {
  const h = ui();
  h.setResponse({ status: 'committed-refresh-required' });
  await h.tool.open();
  await h.select();
  fire(h.role('image-insert-confirm'), 'click');
  await tick();
  assert.equal(h.writes.length, 1);
  assert.match(h.statuses[0], /다시 삽입하지 마세요/);
  assert.equal(h.root.children.length, 0);
  h.tool.dispose();
});
test('알 수 없는 dispatch 실패도 capture를 소진하고 한 번만 호출', async () => {
  const h = ui();
  let rejectResponse!: (error: Error) => void;
  h.setResponse(
    new Promise((_resolve, reject) => {
      rejectResponse = reject;
    }),
  );
  await h.tool.open();
  await h.select();
  fire(h.role('image-insert-confirm'), 'click');
  await tick();
  rejectResponse(Error('lost transport'));
  await tick();
  assert.equal(h.writes.length, 1);
  assert.match(h.statuses[0], /결과를 확인할 수 없습니다/);
  assert.equal(h.root.children.length, 0);
  h.tool.dispose();
});

test('파일 decode 실패는 명령 없이 한국어 안내', async () => {
  const h = ui('hwp5', async () => {
    throw Error('decode');
  });
  await h.tool.open();
  await h.select();
  assert.equal(h.writes.length, 0);
  assert.equal(h.role('image-insert-confirm').disabled, true);
  assert.match(h.role('image-insert-status').textContent, /그림/);
  h.tool.dispose();
});
test('도구 종료 뒤 늦은 decode 결과는 무효', async () => {
  let finish: any;
  const h = ui('hwp5', () => new Promise((r) => (finish = r)));
  await h.tool.open();
  await h.select();
  h.tool.dispose();
  finish({ width: 96, height: 48 });
  await tick();
  assert.equal(h.root.children.length, 0);
  assert.equal(h.writes.length, 0);
});
test('dispatch 중 새 문서를 열면 옛 결과 메시지나 focus를 전달하지 않음', async () => {
  let finish: any;
  const h = ui();
  h.setResponse(new Promise((r) => (finish = r)));
  await h.tool.open();
  await h.select();
  fire(h.role('image-insert-confirm'), 'click');
  h.setState(h.makeState({ documentId: 'new' }));
  finish({ status: 'committed-with-snapshot' });
  await tick();
  assert.deepEqual(h.statuses, []);
  assert.equal(h.closed(), 0);
  assert.equal(h.writes.length, 1);
  h.tool.dispose();
});
test('정상 commit의 새 state에도 같은 문서 focus 복원', async () => {
  let finish: any;
  const h = ui();
  h.setResponse(new Promise((r) => (finish = r)));
  await h.tool.open();
  await h.select();
  fire(h.role('image-insert-confirm'), 'click');
  h.setState(h.makeState({ stateVersion: 9, operationRevision: 3 }));
  finish({ status: 'committed-with-snapshot' });
  await tick();
  assert.equal(h.closed(), 1);
  assert.equal(h.writes.length, 1);
  h.tool.dispose();
});

test('빈 HWPX 본문의 Native 대상 준비 상태는 기존 shell 위치 검사와 연결', async () => {
  const h = fixture('hwpx', '');
  h.setState(h.makeState({ selection: undefined }));
  const availability = h.port.presentation();
  assert.equal(availability.enabled, true);
  assert.equal(
    resolveCommandSupport('insert-image', {
      connected: true,
      document: 'ready',
      hasSelection: false,
      availability,
    }).enabled,
    true,
  );
  const capture = await h.port.capture();
  await h.port.insert(capture, payload());
  assert.equal(h.writes.length, 1);
});
test('그림 surface 위치 증명이 없으면 일반 위치 거부를 우회하지 않음', () => {
  assert.equal(
    resolveCommandSupport('insert-image', {
      connected: true,
      document: 'ready',
      hasSelection: false,
      availability: { enabled: true },
    }).kind,
    'missing-selection',
  );
});

test('지원하지 않는 위치의 안내는 병합 셀 전체를 제외하지 않는다', () => {
  assert.equal(
    imageInsertError(new Error('UnsupportedPictureInsertionHost')),
    '이 위치에는 그림을 넣을 수 없습니다. 일반 본문이나 다른 표 셀에 커서를 놓아주세요.',
  );
});

test('HWPX에서 원본 목록의 여러 문단은 셀 안쪽 폭을 공유한다', async () => {
  const { f, state } = cellFixture('hwpx');
  const content = state.content as any;
  const [base] = content.tables;
  const [host] = content.paragraphs;
  const next = { ...host, paragraph: 1, text: '다음 문단' };
  const select = (members: unknown[], ids: number[]) => {
    f.setState(
      f.makeState({
        selection: state.selection,
        content: {
          ...content,
          paragraphs: members,
          tables: [{ ...base, cells: [{ ...base.cells[0], ...host.tableCell, paragraphs: ids }] }],
        },
      }),
    );
  };
  select([host, next], [0, 1]);
  assert.deepEqual((await f.port.capture()).cellBox, { width: 11700, height: 2500 });
  for (const sibling of [
    { ...next, clipped: true },
    { ...next, paragraph: 2 },
    { ...next, text: '\ufffc' },
    { ...next, tableCell: { ...host.tableCell, listNode: 3 } },
  ]) {
    select([host, sibling], [0, 1]);
    await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  }
  select([next, host], [0, 1]);
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  assert.equal(f.writes.length, 0);
});

test('HWPX 한 줄 맞춤 셀의 실제 남은 폭을 제안하고 그림이 글자를 덮는 입력을 거부', async () => {
  const { f, state } = cellFixture('hwpx', true, 1, 'B0');
  const content = state.content as any;
  const [table] = content.tables;
  const [cell] = table.cells;
  f.setState(
    f.makeState({
      selection: state.selection,
      content: { ...content, tables: [{ ...table, cells: [{ ...cell, sourceLineWrap: 1 }] }] },
    }),
  );
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  const port = createImageInsertPort(f.editor, f.core, () => ({
    ...f.caret()!,
    cellLine: { tableNode: 1, listNode: 2, suggested: 6000, maximum: 6749 },
  }));
  const capture = await port.capture();
  assert.deepEqual(capture.cellBox, { width: 6000, height: 2500, squeezeMaximum: 6749 });
  await assert.rejects(
    port.insert(capture, { ...payload(), width: 6750 }),
    /SqueezedPictureTooWide/,
  );
  assert.equal(f.writes.length, 0);
  await port.insert(capture, { ...payload(), width: 6749 });
  assert.equal(f.writes.length, 1);
});

test('HWP5 셀의 기존 그림은 원본 제어 위치를 대조하고 표시 폭을 한 번씩 뺀다', async () => {
  const { f, state } = cellFixture('hwp5', true, 1, '가\ufffc\ufffc');
  const content = state.content as any;
  const pictures = [1, 2].map((anchorUnit, i) => ({
    section: 0,
    paragraph: 0,
    anchorUnit,
    state: 'located',
    flow: { textWrap: 0 },
    pictureNode: 24 + i,
    geometry: { width: i ? 4800 : 1200, height: 900, treatAsCharacter: true },
  }));
  const offsets = [
    { at: 0, source: 0 },
    { at: 2, source: 9 },
    { at: 3, source: 17 },
  ];
  function replace(sites: unknown[], sourceOffsets = offsets) {
    f.setState(
      f.makeState({
        selection: state.selection,
        content: {
          ...content,
          pictures: sites,
          paragraphs: [{ ...content.paragraphs[0], sourceOffsets }],
        },
      }),
    );
  }
  replace(pictures);
  assert.deepEqual((await f.port.capture()).cellBox, {
    width: 5700,
    height: 2500,
    heightMaximum: 2500,
  });
  for (const sites of [
    [pictures[0]],
    [pictures[0], pictures[0]],
    [pictures[0], { ...pictures[1], state: 'unsupported_anchor' }],
  ]) {
    replace(sites);
    await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  }
  replace(pictures, [...offsets.slice(0, 2), { at: 3, source: 10 }]);
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  replace([
    pictures[0],
    { ...pictures[1], geometry: { width: 10500, height: 900, treatAsCharacter: true } },
  ]);
  await assert.rejects(f.port.capture(), /InvalidPictureInsertionSize/);
  assert.equal(f.writes.length, 0);
});

test('HWPX 셀은 그림의 위치와 소유자를 확인하고 남은 너비만 제안한다', async () => {
  const { f, state } = cellFixture('hwpx', true, 1, '가\ufffc\ufffc');
  const content = state.content as any;
  const [table] = content.tables;
  const pictures = [1, 2].map((anchorUnit, i) => ({
    section: 0,
    paragraph: 0,
    pictureNode: i + 24,
    anchorUnit,
    owner: { paragraph: 0, anchorUnit, anchorNode: i + 24 },
    state: 'located',
    flow: { textWrap: 0 },
    geometry: { width: i ? 4800 : 1200, height: 900, treatAsCharacter: true },
  }));
  function replace(sites: unknown[], sourceLineWrap = 0) {
    f.setState(
      f.makeState({
        selection: state.selection,
        content: {
          ...content,
          pictures: sites,
          tables: [{ ...table, cells: [{ ...table.cells[0], sourceLineWrap }] }],
        },
      }),
    );
  }
  replace([...pictures].reverse());
  assert.deepEqual((await f.port.capture()).cellBox, { width: 5700, height: 2500 });
  for (const sites of [
    [pictures[0]],
    [pictures[0], pictures[0]],
    [pictures[0], { ...pictures[1], owner: pictures[0].owner }],
    [pictures[0], { ...pictures[1], geometry: { ...pictures[1].geometry, height: 0 } }],
  ]) {
    replace(sites);
    await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  }
  replace(pictures, 1);
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  assert.equal(f.writes.length, 0);
});

test('HWPX 여러 문단의 그림은 선택 문단의 너비와 다른 문단의 최소 높이를 반영한다', async () => {
  const { f, state } = cellFixture('hwpx', true, 1, '가');
  const content = state.content as any;
  const [table] = content.tables;
  const [base] = table.cells;
  const cell = {
    ...base,
    row: 0,
    column: 0,
    rowSpan: 1,
    columnSpan: 1,
    paragraphs: [0, 1],
    sourceLineWrap: 0,
    height: 700,
  };
  const [host] = content.paragraphs;
  const page = pictureCellPage();

  const picture = {
    section: 0,
    paragraph: 1,
    anchorUnit: 1,
    pictureNode: 24,
    owner: { paragraph: 1, anchorNode: 24, anchorUnit: 1 },
    state: 'located',
    flow: { textWrap: 0 },
    geometry: { width: 4800, height: 2400, treatAsCharacter: true },
  };
  function set(pictures: unknown[]) {
    f.setState(
      f.makeState({
        selection: state.selection,
        content: {
          ...content,
          pageSettings: [page],
          tables: [{ ...table, cells: [cell] }],
          paragraphs: [host, { ...host, paragraph: 1, text: '나\ufffc' }],
          pictures,
        },
      }),
    );
  }
  set([picture]);
  const peer = await f.port.capture();
  await assert.rejects(f.port.insert(peer, { ...payload(), height: 7001 }), /CellPictureTooTall/);
  assert.equal(f.writes.length, 0);
  assert.deepEqual((await f.port.capture()).cellBox, {
    width: 11700,
    height: 7000,
    heightMaximum: 7000,
    growing: true,
  });
  set([]);
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  set([{ ...picture, geometry: { ...picture.geometry, height: 9400 } }]);
  await assert.rejects(f.port.capture(), /InvalidPictureInsertionSize/);
  assert.equal(f.writes.length, 0);
});

test('HWP5는 문단마다 독립된 제어 위치를 확인하고 다른 문단의 최대 그림 높이를 뺀다', async () => {
  const { f, state } = cellFixture('hwp5', true, 1, '가\ufffc');
  const content = state.content as any;
  const [table] = content.tables;
  const [host] = content.paragraphs;
  const cell = {
    ...table.cells[0],
    ...host.tableCell,
    paragraphs: [0, 1],
    layoutSource: { table_record_node: 1, list_node: 2 },
  };
  const rows = [host.text, '나\ufffc\ufffc'].map((text, paragraph) => ({
    ...host,
    paragraph,
    text,
    currentReference: {
      kind: 'original',
      section: 0,
      id: String(3 + paragraph * 6),
      epoch: '1',
      scope: '1',
    },
    sourceOffsets: [
      { at: 0, source: 0 },
      { at: 2, source: 9 },
      ...(paragraph ? [{ at: 3, source: 17 }] : []),
    ],
  }));
  const pictures = [0, 1, 1].map((paragraph, i) => ({
    section: 0,
    paragraph,
    pictureNode: i + 20,
    anchorUnit: i === 2 ? 2 : 1,
    state: 'located',
    flow: { textWrap: 0 },
    geometry: { width: 1200, height: i === 1 ? 1500 : 900, treatAsCharacter: true },
  }));
  function set(sites: unknown[]) {
    f.setState(
      f.makeState({
        selection: state.selection,
        content: {
          ...content,
          pictures: sites,
          paragraphs: rows,
          tables: [
            {
              ...table,
              hostParagraph: 3,
              cells: [cell],
              anchorSource: { paragraph: 3, control_node: 0, table_record_node: 1 },
            },
          ],
          currentParagraphFlows: rows.map(({ paragraph, currentReference }) => ({
            section: 0,
            paragraph,
            host: 'table_cell',
            list_node: 2,
            parent_node: 0,
            source_node: Number(currentReference.id),
            template_node: Number(currentReference.id),
            top_level: false,
            generated: false,
          })),
        },
      }),
    );
  }
  set([...pictures].reverse());
  const peer = await f.port.capture();
  await assert.rejects(f.port.insert(peer, { ...payload(), height: 1001 }), /CellPictureTooTall/);
  assert.equal(f.writes.length, 0);
  assert.deepEqual((await f.port.capture()).cellBox, {
    width: 10500,
    height: 1000,
    heightMaximum: 1000,
  });
  set([pictures[0], pictures[1], { ...pictures[2], pictureNode: pictures[0].pictureNode }]);
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  set([pictures[0], pictures[1]]);
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  // EditorState copies the input. Change the source before taking the snapshot.
  rows[1].sourceOffsets[1].source += 7;
  set(pictures);
  await assert.rejects(f.port.capture(), /UnsupportedPictureInsertionHost/);
  assert.equal(f.writes.length, 0);
});

test('한 줄 맞춤 셀에서 기존 그림 뒤에 넣을 수 있는 폭을 한 번만 차감한다', async () => {
  const { f, state } = cellFixture('hwpx', true, 1, 'B0\ufffc');
  const content = state.content as any;
  const [table] = content.tables;
  const [cell] = table.cells;
  f.setState(
    f.makeState({
      selection: state.selection,
      content: {
        ...content,
        tables: [{ ...table, cells: [{ ...cell, sourceLineWrap: 1 }] }],
        pictures: [
          {
            section: 0,
            paragraph: 0,
            pictureNode: 24,
            anchorUnit: 2,
            state: 'located',
            flow: { textWrap: 0 },
            owner: { paragraph: 0, anchorUnit: 2, anchorNode: 24 },
            geometry: { width: 4800, height: 900, treatAsCharacter: true },
          },
        ],
      },
    }),
  );
  const port = createImageInsertPort(f.editor, f.core, () => ({
    ...f.caret()!,
    cellLine: { tableNode: 1, listNode: 2, suggested: 6000, maximum: 6450 },
  }));
  const cap = await port.capture();
  assert.deepEqual(cap.cellBox, { width: 6000, height: 2500, squeezeMaximum: 6450 });
  await assert.rejects(port.insert(cap, { ...payload(), width: 6451 }), /SqueezedPictureTooWide/);
  assert.equal(f.writes.length, 0);
});

function paste(
  h: ReturnType<typeof ui>,
  files: unknown[],
  text = '',
  extra: Record<string, unknown> = {},
) {
  const clipboardData = {
    files,
    getData(type: string) {
      assert.equal(type, 'text/plain');
      return text;
    },
  };
  return fire(h.root, 'paste', { clipboardData, ...extra });
}
const clipboardPng = () => new File([png()], 'image.png', { type: 'image/png' });

for (const format of ['hwp5', 'hwpx']) {
  test(format + ' 그림 붙여넣기는 확인 후 한 번만 삽입한다', async () => {
    const h = ui(format);
    h.root.focus();
    const e = paste(h, [clipboardPng()]);
    assert.ok(e.defaultPrevented);
    await tick();
    assert.match(h.role('image-insert-source-size').textContent, /클립보드.*96 × 48/);
    assert.equal(h.role('image-insert-width').value, '25.4');
    assert.equal(h.writes.length, 0);
    const submit = h.role('image-insert-confirm');
    fire(submit, 'click');
    fire(submit, 'click');
    await tick();
    assert.equal(h.writes.length, 1);
    assert.equal(h.writes[0].command, h.core.INSERT_IMAGE_COMMAND);
    assert.deepEqual(h.writes[0].payload.options, payload());
    assert.equal(h.closed(), 1);
    h.tool.dispose();
  });
}
test('텍스트와 그림이 함께 있거나 문서 입력창 밖이면 기존 붙여넣기를 유지한다', async () => {
  const h = ui();
  const file = clipboardPng();
  h.root.focus();
  for (const t of ['글자', ' ', 'a\nb']) assert.equal(paste(h, [file], t).defaultPrevented, false);
  assert.equal(paste(h, []).defaultPrevented, false);
  h.doc.activeElement = null;
  assert.equal(paste(h, [file]).defaultPrevented, false);
  h.root.focus();
  const taken = new Event('paste', { cancelable: true });
  taken.preventDefault();
  Object.assign(taken, { clipboardData: { files: [file], getData: () => '' } });
  h.root.dispatchEvent(taken);
  await tick();
  assert.ok(!h.role('image-insert-dialog'));
  assert.deepEqual(h.statuses, []);
  h.tool.dispose();
  assert.equal(paste(h, [file]).defaultPrevented, false);
});
test('파일 여러 개, 형식 오류, 읽기 전용 또는 범위 선택에서는 본문을 건드리지 않는다', async () => {
  const h = ui();
  h.root.focus();
  const file = clipboardPng();
  for (const files of [[file, file], [new File(['gif'], 'a.gif', { type: 'image/gif' })]]) {
    assert.ok(paste(h, files).defaultPrevented);
    await tick();
    assert.ok(!h.role('image-insert-dialog'));
  }
  Object.assign(h.root, { selectionStart: 0, selectionEnd: 1 });
  assert.ok(paste(h, [file]).defaultPrevented);
  Object.assign(h.root, { selectionEnd: 0, readOnly: true });
  assert.ok(paste(h, [file]).defaultPrevented);
  await tick();
  assert.ok(!h.role('image-insert-dialog'));
  assert.equal(h.writes.length, 0);
  h.tool.dispose();
});
test('붙여넣은 그림의 지연된 디코딩이 새 파일이나 취소 결과를 덮지 않는다', async () => {
  let done: any;
  const h = ui('hwpx', () =>
    done
      ? Promise.resolve({ width: 192, height: 96 })
      : new Promise((r) => {
          done = r;
        }),
  );
  h.root.focus();
  paste(h, [clipboardPng()]);
  await tick();
  assert.equal(h.role('image-insert-confirm').disabled, true);
  await h.select();
  done({ width: 16, height: 12 });
  await tick();
  assert.equal(h.role('image-insert-width').value, '50.8');
  assert.doesNotMatch(h.role('image-insert-source-size').textContent, /클립보드/);
  fire(h.role('image-insert-cancel'), 'click');
  assert.equal(h.writes.length, 0);
  h.tool.dispose();
});
test('붙여넣기 대기 중 HWPX 대상이 바뀌면 그림 바이트를 읽지 않는다', async () => {
  const h = ui('hwpx');
  let accept: any,
    reads = 0;
  h.setQuery(
    new Promise((resolve) => {
      accept = resolve;
    }),
  );
  h.root.focus();
  const f = {
    type: 'image/png',
    size: 9,
    arrayBuffer() {
      reads++;
      return Promise.resolve(png().buffer);
    },
  };
  assert.ok(paste(h, [f]).defaultPrevented);
  assert.equal(h.queries(), 1);
  h.setSettled(false);
  accept(h.observed);
  await tick();
  assert.equal(reads, 0);
  assert.equal(h.writes.length, 0);
  assert.ok(!h.role('image-insert-dialog'));
  h.tool.dispose();
});
test('클립보드 JPEG 바이트를 유지하고 다른 파일로 교체할 수 있다고 알린다', async () => {
  const h = ui();
  h.root.focus();
  const bytes = new Uint8Array([255, 216, 255, 218, 11]);
  const image = new File([bytes], '', { type: 'image/jpeg' });
  assert.ok(paste(h, [image]).defaultPrevented);
  await tick();
  assert.match(h.role('image-insert-file').getAttribute('aria-label'), /다른 그림/);
  fire(h.role('image-insert-confirm'), 'click');
  await tick();
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.writes[0].payload.options.imageBytes, bytes);
  h.tool.dispose();
});

test('그림 붙여넣기에서 큰 파일은 읽지 않고 잘못된 서명은 디코더로 보내지 않는다', async () => {
  for (const tooLarge of [true, false]) {
    let reads = 0,
      decodes = 0;
    const h = ui('hwp5', async () => {
      decodes++;
      return { width: 32, height: 16 };
    });
    h.root.focus();
    const file = {
      type: 'image/png',
      size: tooLarge ? imageInsertLimit + 1 : 3,
      async arrayBuffer() {
        reads++;
        return new Uint8Array([1, 2, 3]).buffer;
      },
    };
    assert.ok(paste(h, [file]).defaultPrevented);
    await tick();
    assert.equal(reads, tooLarge ? 0 : 1);
    assert.equal(decodes, 0);
    assert.match(h.role('image-insert-status').textContent, tooLarge ? /8 MiB/ : /PNG/);
    assert.equal(h.role('image-insert-confirm').disabled, true);
    fire(h.role('image-insert-cancel'), 'click');
    assert.equal(h.writes.length, 0);
    assert.equal(h.closed(), 1);
    h.tool.dispose();
  }
});

test('붙여넣기 대상 확인 도중 다른 모달이 열리면 그림 창을 겹쳐 열지 않는다', async () => {
  const h = ui('hwpx');
  let accept!: (value: unknown) => void;
  h.setQuery(
    new Promise((resolve) => {
      accept = resolve;
    }),
  );
  h.root.focus();
  paste(h, [clipboardPng()]);
  const other = h.doc.createElement('dialog');
  h.root.append(other);
  other.showModal();
  accept(h.observed);
  await tick();
  assert.ok(!h.role('image-insert-dialog'));
  assert.equal(h.statuses.at(-1), '열린 창을 먼저 닫아주세요.');
  assert.equal(h.writes.length, 0);
  h.tool.dispose();
});

for (const format of ['hwp5', 'hwpx']) {
  test(
    format + ' 셀에서 허용 너비보다 1 HWPUNIT 크면 파일을 유지한 채 치수를 수정한다',
    async () => {
      const { f } = cellFixture(format);
      const h = ui(format, undefined, f);
      await h.tool.open();
      await h.select();
      const width = h.role('image-insert-width');
      const lock = h.role('image-insert-ratio');
      const submit = h.role('image-insert-confirm');
      lock.checked = false;
      fire(lock, 'change');
      width.value = insertImageMillimeters(11701);
      fire(width, 'input');
      assert.equal(submit.disabled, true);
      assert.match(h.role('image-insert-status').textContent, /너비.*41[.]275 mm/);
      fire(submit, 'click');
      await tick();
      assert.equal(h.writes.length, 0);
      assert.equal(h.closed(), 0);
      width.value = insertImageMillimeters(11700);
      fire(width, 'input');
      assert.equal(submit.disabled, false);
      fire(submit, 'click');
      await tick();
      assert.equal(h.writes.length, 1);
      assert.equal(h.writes[0].payload.options.width, 11700);
      assert.deepEqual(h.writes[0].payload.options.imageBytes, png());
      h.tool.dispose();
    },
  );
}

test('HWP5 비율을 유지해 계산한 높이가 한도를 넘으면 삽입 전에 알려준다', async () => {
  const { f } = cellFixture('hwp5');
  const h = ui('hwp5', undefined, f);
  await h.tool.open();
  await h.select();
  const width = h.role('image-insert-width');
  width.value = insertImageMillimeters(5002);
  fire(width, 'input');
  assert.equal(h.role('image-insert-height').value, insertImageMillimeters(2501));
  assert.equal(h.role('image-insert-confirm').disabled, true);
  assert.match(h.role('image-insert-status').textContent, /높이.*8[.]819 mm/);
  width.value = insertImageMillimeters(5000);
  fire(width, 'input');
  assert.equal(h.role('image-insert-confirm').disabled, false);
  h.tool.dispose();
});

test('HWPX 셀의 기존 높이보다 큰 그림도 본문 한도 안에서는 허용한다', async () => {
  const { f, state } = cellFixture('hwpx');
  f.setState(
    f.makeState({
      selection: state.selection,
      content: { ...(state.content as any), pageSettings: [pictureCellPage()] },
    }),
  );
  const capture = await f.port.capture();
  assert.equal(capture.cellBox?.height, 2500);
  await assert.rejects(
    f.port.insert(capture, { ...payload(), height: 9401 }),
    /CellPictureTooTall/,
  );
  await assert.rejects(
    f.port.insert(capture, { ...payload(), width: 11701 }),
    /CellPictureTooWide/,
  );
  assert.equal(f.writes.length, 0);
  await f.port.insert(capture, { ...payload(), height: 9400 });
  assert.equal(f.writes.length, 1);
});

test('HWPX에서 자동으로 늘어나는 셀의 한도를 표시하고 같은 파일로 다시 시도한다', async () => {
  const { f, state } = cellFixture('hwpx');
  f.setState(
    f.makeState({
      selection: state.selection,
      content: { ...(state.content as any), pageSettings: [pictureCellPage()] },
    }),
  );
  const h = ui('hwpx', undefined, f);
  await h.tool.open();
  await h.select();
  const lock = h.role('image-insert-ratio'),
    height = h.role('image-insert-height'),
    submit = h.role('image-insert-confirm');
  lock.checked = false;
  fire(lock, 'change');
  height.value = insertImageMillimeters(9401);
  fire(height, 'input');
  assert.equal(submit.disabled, true);
  assert.match(h.role('image-insert-status').textContent, /높이.*33[.]161 mm/);
  height.value = insertImageMillimeters(9400);
  fire(height, 'input');
  assert.equal(submit.disabled, false);
  fire(submit, 'click');
  await tick();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].payload.options.height, 9400);
  h.tool.dispose();
});

function pasteMenu(
  h: ReturnType<typeof ui>,
  read?: () => Promise<Pick<ClipboardItem, 'types' | 'getType'>[]>,
  fallback = '',
) {
  let textReads = 0,
    denied = 0;
  const bridge = createClipboardBridge({
    editor: { ...h.editor, update: async () => {} },
    clipboard: {
      read,
      readText: async () => {
        textReads++;
        return fallback;
      },
    },
    captureImagePaste: h.tool.capturePaste,
    onStatus: (status) => h.statuses.push(status),
    onReadDenied: () => {
      denied++;
    },
  });
  return {
    paste: () => bridge.action({ command: 'paste' }),
    textReads: () => textReads,
    denied: () => denied,
    dispose() {
      bridge.dispose();
      h.tool.dispose();
    },
  };
}
function pasteItem(data: Record<string, Blob>, reads: string[] = []) {
  return {
    types: Object.keys(data),
    getType: async (type: string) => {
      reads.push(type);
      return data[type];
    },
  };
}
for (const format of ['hwp5', 'hwpx']) {
  test(format + ' 편집 메뉴에서 한 번 읽은 그림을 확인한 뒤에만 삽입한다', async () => {
    const h = ui(format),
      reads: string[] = [];
    const menu = pasteMenu(h, async () => [
      pasteItem(
        {
          'text/html': new Blob(['<img>']),
          'image/png': new Blob([png()], { type: 'image/png' }),
          'text/plain': new Blob(['']),
        },
        reads,
      ),
    ]);
    try {
      await menu.paste();
      await tick();
      assert.equal(menu.textReads(), 0);
      assert.deepEqual(reads, ['text/plain', 'image/png']);
      assert.match(h.role('image-insert-source-size').textContent, /클립보드.*96 × 48/);
      assert.equal(h.writes.length, 0);
      fire(h.role('image-insert-confirm'), 'click');
      await tick();
      assert.equal(h.writes.length, 1);
      assert.equal(h.writes[0].command, h.core.INSERT_IMAGE_COMMAND);
      assert.deepEqual(h.writes[0].payload.options, payload());
    } finally {
      menu.dispose();
    }
  });
}
test('메뉴의 일반 텍스트가 공백만 있어도 그림이나 HTML은 읽지 않는다', async () => {
  const h = ui(),
    reads: string[] = [];
  const menu = pasteMenu(h, async () => [
    pasteItem(
      {
        'image/png': clipboardPng(),
        'text/plain': new Blob(['  ']),
        'text/html': new Blob(['<img>']),
      },
      reads,
    ),
  ]);
  try {
    await menu.paste();
    assert.deepEqual(reads, ['text/plain']);
    assert.equal(menu.textReads(), 0);
    assert.equal(h.writes.length, 1);
    assert.equal(h.writes[0].payload.text, '  ');
    assert.equal(h.root.querySelector('dialog:modal'), null);
  } finally {
    menu.dispose();
  }
});
test('범위 선택 또는 그림 읽기 API 부재 시 텍스트 읽기를 한 번만 한다', async () => {
  for (const range of [true, false]) {
    const h = ui();
    if (range)
      h.setState(
        h.makeState({ selection: { ...h.editor.getEditorState().selection, endUnit: 2 } }),
      );
    const menu = pasteMenu(
      h,
      range ? async () => assert.fail('unexpected read') : undefined,
      range ? '' : '변경😀',
    );
    try {
      await menu.paste();
      assert.equal(menu.textReads(), 1);
      if (range) {
        assert.equal(h.writes.length, 0);
        assert.deepEqual(h.statuses, ['ClipboardEmpty']);
      } else assert.equal(h.writes[0].payload.text, '변경😀');
    } finally {
      menu.dispose();
    }
  }
});
test('그림 여러 개, 비지원 형식, MIME 불일치는 삽입하거나 선택을 지우지 않는다', async () => {
  const pngItem = pasteItem({ 'image/png': clipboardPng() });
  for (const items of [
    [pngItem, pngItem],
    [pasteItem({ 'image/gif': clipboardPng() })],
    [pasteItem({ 'image/jpeg': clipboardPng() })],
    [pasteItem({ 'image/png': clipboardPng(), 'image/jpeg': clipboardPng() })],
  ]) {
    const h = ui();
    const menu = pasteMenu(h, async () => items);
    try {
      await menu.paste();
      assert.equal(h.writes.length, 0);
      assert.equal(h.root.querySelector('dialog:modal'), null);
      assert.match(h.statuses[0], /그림/);
    } finally {
      menu.dispose();
    }
  }
});
test('클립보드 읽기나 형식 요청을 거부하면 권한 안내와 포커스 복원만 한 번 요청한다', async () => {
  for (const initial of [true, false]) {
    const h = ui();
    const refuse = async () => {
      throw new DOMException('denied', 'NotAllowedError');
    };
    const menu = pasteMenu(
      h,
      initial ? refuse : async () => [{ types: ['image/png'], getType: refuse }],
    );
    try {
      await menu.paste();
      assert.equal(menu.denied(), 1);
      assert.equal(menu.textReads(), 0);
      assert.deepEqual(h.statuses, ['ClipboardReadPermissionDenied']);
      assert.equal(h.writes.length, 0);
    } finally {
      menu.dispose();
    }
  }
});
test('메뉴의 그림을 읽는 도중 중복 실행, 편집기 변경, 커서 이동, 닫기를 구분한다', async () => {
  for (const event of ['state', 'caret', 'close', 'duplicate']) {
    const h = ui('hwpx');
    let resolve!: (file: Blob) => void;
    let reads = 0;
    const menu = pasteMenu(h, async () => [
      {
        types: ['image/png'],
        getType: async () => {
          reads++;
          return new Promise<Blob>((r) => {
            resolve = r;
          });
        },
      },
    ]);
    try {
      const pending = menu.paste();
      await tick();
      assert.equal(reads, 1);
      if (event === 'state') h.setState(h.makeState({ stateVersion: 9 }));
      if (event === 'caret') h.setSettled(false);
      if (event === 'close') menu.dispose();
      if (event === 'duplicate') await menu.paste();
      resolve(clipboardPng());
      await pending;
      assert.equal(reads, 1);
      assert.equal(h.writes.length, 0);
      if (event === 'duplicate') {
        assert.deepEqual(h.statuses, ['ClipboardPending']);
        fire(h.role('image-insert-cancel'), 'click');
      } else {
        assert.equal(h.queries(), 0);
        assert.deepEqual(h.statuses, event === 'close' ? [] : ['StaleClipboardSelection']);
      }
      assert.equal(h.root.querySelector('dialog:modal'), null);
      assert.equal(h.writes.length, 0);
    } finally {
      menu.dispose();
    }
  }
});

for (const format of ['hwp5', 'hwpx']) {
  test(
    format + ' 셀 줄바꿈 뒤에는 현재 줄 그림의 너비와 앞줄의 최대 그림 높이를 반영한다',
    async () => {
      const { f, state } = cellFixture(format, true, 1, '가\ufffc\ufffc\n\n나\ufffc');
      const content = state.content as any;
      const [table] = content.tables;
      const pictures = [1, 2, 6].map((anchorUnit, i) => ({
        section: 0,
        paragraph: 0,
        pictureNode: i + 20,
        anchorUnit,
        owner: { paragraph: 0, anchorUnit, anchorNode: i + 20 },
        state: 'located',
        flow: { textWrap: 0 },
        geometry: { width: 4000, height: i === 1 ? 1200 : 900, treatAsCharacter: true },
      }));
      const sourceOffsets = [
        { at: 0, source: 0 },
        { at: 2, source: 9 },
        { at: 3, source: 17 },
        { at: 7, source: 28 },
      ];
      f.setState(
        f.makeState({
          selection: state.selection,
          content: {
            ...content,
            pictures: pictures.reverse(),
            pageSettings: [pictureCellPage()],
            tables: [{ ...table, cells: [{ ...table.cells[0], sourceLineWrap: 0 }] }],
            paragraphs: [{ ...content.paragraphs[0], sourceOffsets }],
          },
        }),
      );
      const hx = format === 'hwpx';
      assert.deepEqual((await f.port.capture()).cellBox, {
        width: 7700,
        height: hx ? 2500 : 1300,
        heightMaximum: hx ? 8200 : 1300,
      });
    },
  );
}

function createdCellImage(available = true) {
  const f = fixture('hwpx', '앞😀\n뒤');
  const chosen = { identity: '72', row: 0, column: 1 };
  const { content } = f.editor.getEditorState();
  const { address } = f.observed;
  const state = f.makeState({
    selection: null,
    content: {
      ...content,
      cellImageInsertionAvailable: true,
      createdCellImageInsertionAvailable: available,
      createdTables: [
        {
          section: 0,
          identity: chosen.identity,
          cells: [0, 1].map((column) => ({
            row: 0,
            column,
            width: 7800,
            height: 4200,
            text: address.expected_text,
            createdCellInsets: { effective: [100, 200, 300, 400] },
          })),
        },
      ],
    },
  });
  f.setState(state);
  const query = (column: number) => ({
    ...f.observed,
    address: {
      section: 0,
      unit: address.unit,
      expected_text: address.expected_text,
      owner: { kind: 'createdCell', binding: address.owner.binding, ...chosen, column },
    },
  });
  f.setQuery(query(1));
  const capture = () => ({ ...f.caret()!, selector: { section: 0, created_cell: chosen } });
  const port = createImageInsertPort(f.editor, f.core, capture);
  return { f: { ...f, caret: capture, port }, query, state };
}

test('HWPX 새 표의 같은 내용이 있는 두 셀은 별개이고 선택한 셀의 안 여백을 제외한다', async () => {
  const { f, state, query } = createdCellImage();
  const c = await f.port.capture();
  assert.deepEqual(c.cellBox, { width: 7500, height: 3500 });
  await assert.rejects(f.port.insert(c, { ...payload(), width: 7501 }), /CellPictureTooWide/);
  await f.port.insert(c, payload());
  const msg = imageInsertMessage(f.writes[0].payload, state);
  assert.deepEqual(msg.request.target, query(1).address);
  f.setQuery(query(0));
  await assert.rejects(f.port.capture(), /StaleImageInsert/);
  assert.equal(f.writes.length, 1);
  const stale = createdCellImage(false);
  assert.equal(stale.f.port.presentation().enabled, false);
  await assert.rejects(stale.f.port.capture(), /UnsupportedPictureInsertionHost/);
});

for (const mode of ['image', 'text', 'moved'] as const)
  test('새 HWPX 셀의 메뉴 붙여넣기 ' + mode, async () => {
    const { f, query } = createdCellImage();
    const h = ui('hwpx', undefined, f as any);
    let current = true;
    const pasted: string[] = [],
      reads: string[] = [];
    const surface = {
      captureCreatedCellPaste: () => ({
        current: () => current,
        paste: (text: string) => {
          pasted.push(text);
          return true;
        },
      }),
    };
    const bridge = createClipboardBridge({
      editor: { ...h.editor, update: async () => {} },
      getSurface: () => surface,
      clipboard: {
        read: async () => {
          if (mode === 'moved') current = false;
          return [
            pasteItem(
              {
                'image/png': new Blob([png()], { type: 'image/png' }),
                'text/plain': new Blob([mode === 'text' ? 'text' : '']),
              },
              reads,
            ),
          ];
        },
      },
      captureImagePaste: h.tool.capturePaste,
      onStatus: (msg) => h.statuses.push(msg),
    });
    try {
      await bridge.action({ command: 'paste' });
      await tick();
      assert.equal(h.writes.length, 0);
      assert.deepEqual(pasted, mode === 'text' ? ['text'] : []);
      if (mode === 'image') {
        assert.deepEqual(reads, ['text/plain', 'image/png']);
        fire(h.role('image-insert-confirm'), 'click');
        await tick();
        assert.equal(h.writes.length, 1);
        assert.deepEqual(h.writes[0].payload.target.address, query(1).address);
      } else if (mode === 'text') assert.deepEqual(reads, ['text/plain']);
      else {
        assert.deepEqual(reads, []);
        assert.ok(h.statuses.some((m) => m.includes('SurfaceClipboardSelectionStale')));
      }
    } finally {
      bridge.dispose();
      h.tool.dispose();
    }
  });

test('HWP5 새 표의 그림 삽입은 같은 글자가 든 두 번째 셀의 현재 참조와 커서만 사용한다', async () => {
  const f = fixture('hwp5', '앞😀\n뒤');
  const text = f.observed.address.expected_text;
  const address = { identity: '72', row: 0, column: 1 };
  const selector = { section: 0, ...address };
  const content = {
    ...f.editor.getEditorState().content,
    cellImageInsertionAvailable: true,
    createdCellImageInsertionAvailable: true,
    createdTables: [
      {
        section: 0,
        identity: address.identity,
        cells: [0, 1].map((column) => ({
          row: 0,
          column,
          text,
          width: 7800,
          height: 4500,
          createdCellInsets: { effective: [100, 200, 300, 400] },
        })),
      },
    ],
  };
  const state = f.makeState({ selection: null, content });
  f.setState(state);
  const issued = Object.freeze({
    ...token,
    coordinateSpace: 'created-cell-utf16',
    format: 'hwp5',
    startUnit: 3,
    endUnit: 3,
    text,
  });
  const reference = {
    kind: 'cell',
    section: 0,
    id: '72',
    row: 0,
    column: 1,
    epoch: '7',
    scope: 55,
  };
  const observation = { text, selector, binding: { revision: 4 }, reference, format: 'hwp5' };
  const targets = new WeakMap<any, any>();
  targets.set(issued, { state, observation });
  f.editor.getCreatedCellTextTarget = async (sel: unknown, range: unknown, options: any) => {
    assert.deepEqual(sel, selector);
    assert.deepEqual(range, { startUnit: 3, endUnit: 3 });
    assert.deepEqual(options.token, state.token);
    return issued;
  };
  const port = createImageInsertPort(f.editor, f.core, () => ({
    ...f.caret()!,
    selector: { section: 0, created_cell: address },
    unit: 3,
  }));
  assert.equal(port.presentation().enabled, true);
  const c = await port.capture();
  assert.deepEqual(c.cellBox, { width: 7500, height: 3800, heightMaximum: 3800 });
  await assert.rejects(port.insert(c, { ...payload(), height: 3801 }), /CellPictureTooTall/);
  await port.insert(c, payload());
  assert.equal(f.writes.length, 1);
  const captured = captureImageInsertPayload(f.writes[0].payload);
  assert.equal(captured.target, issued);
  assert.deepEqual(imageInsertMessage(captured, state, targets).request, {
    reference,
    start: 3,
    ...payload(),
  });
  assert.throws(
    () => imageInsertMessage({ ...captured, target: { ...issued } as any }, state, targets),
    /ForeignCreatedCellTextTarget/,
  );
  assert.throws(
    () => imageInsertMessage(captured, f.makeState({ selection: null, content }), targets),
    /StaleCreatedCellTextTarget/,
  );
  targets.set(issued, {
    state,
    observation: { ...observation, reference: { ...reference, column: 0 } },
  });
  assert.throws(() => imageInsertMessage(captured, state, targets), /InvalidCurrentImageReference/);
  await assert.rejects(port.insert(c, payload()), /StaleImageInsert/);
});
