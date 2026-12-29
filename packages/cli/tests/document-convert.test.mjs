import { nativeArtifactExpectedSHA256 } from './native-artifact-pin.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { convertDocument, DocumentConversionError } from '../src/document-convert.ts';
import { createDocument } from '../src/document-create.ts';
import { openDocument } from '../src/engine.ts';
const h5 = Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
  hx = Uint8Array.of(80, 75, 3, 4),
  hash = 'a'.repeat(64);
const paragraph = (text) => ({ type: 'paragraph', displayText: text });
function setup({
  body = [paragraph('첫🙂'), paragraph(''), paragraph('끝é')],
  unplaced = [],
  coverage = {},
  closeError,
  collectError,
} = {}) {
  const calls = [];
  let closed = 0;
  const model = {
    version: 1,
    format: 'hwp5',
    sourceSha256: hash,
    sections: [{ body }],
    unplaced,
    warnings: [],
    coverage: {
      unreadableSections: 0,
      paragraphTotal: 3,
      observedParagraphs: 3,
      inventoryComplete: true,
      objectsKnown: true,
      ...coverage,
    },
  };
  const document = {
    format: 'hwp5',
    sourceSha256: hash,
    sectionCount: 1,
    sdk: {},
    close() {
      calls.push('close');
      closed++;
      if (closeError) throw closeError;
    },
  };
  const deps = {
    openDocument: async (args) => {
      calls.push(['open', args]);
      return document;
    },
    readDocumentModel: async () => {
      calls.push('collect');
      if (collectError) throw collectError;
      return model;
    },
    createDocument: async (args) => {
      calls.push(['create', args]);
      return {
        schemaVersion: 1,
        format: args.format,
        bytes: args.format === 'hwpx' ? hx : h5,
        layoutRequiresReflow: false,
        paragraphCount: args.text.split('\n').length,
      };
    },
  };
  return {
    deps,
    model,
    document,
    calls,
    get closed() {
      return closed;
    },
  };
}

test('기본 reject는 전체 의미 변환 불가와 손실 영역을 보고하고 바이트를 만들지 않는다', async () => {
  const h = setup();
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx' }, h.deps),
    (e) =>
      e instanceof DocumentConversionError &&
      e.code === 'UnsupportedDocumentConversion' &&
      e.report.lossless === false &&
      e.report.notPreserved.length === 5,
  );
  assert.equal(h.closed, 1);
  assert.equal(h.calls.filter((x) => Array.isArray(x) && x[0] === 'create').length, 0);
  assert.equal(h.calls.includes('collect'), false);
});

test('HWP는 서식과 개체까지 HWPX로 바꾸고 빠지는 것은 정책에 따라 막거나 알린다', async () => {
  const losses = [{ kind: 'video', count: 2, section: 0, paragraph: 3 }],
    whole = (list) => {
      const h = setup();
      h.deps.toHwpx = async (wasm, bytes) => {
        assert.deepEqual([wasm, bytes], [hx, h5]);
        return { bytes: hx, losses: list };
      };
      return h;
    };
  const complete = whole([]);
  const result = await convertDocument({ bytes: h5, wasm: hx, to: 'hwpx' }, complete.deps);
  assert.deepEqual([result.format, result.lossPolicy, result.bytes], ['hwpx', 'reject', hx]);
  assert.deepEqual(result.report.losses, []);
  assert.equal(result.paragraphCount, undefined);
  assert.equal(complete.closed, 1);
  const refused = whole(losses);
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx' }, refused.deps),
    (e) => e.code === 'ConversionLossRejected' && e.report.losses === losses,
  );
  assert.equal(refused.closed, 1);
  const told = await convertDocument(
    { bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'report' },
    whole(losses).deps,
  );
  assert.deepEqual(told.report.notPreserved, ['video 2']);
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwp5', lossPolicy: 'report' }, whole([]).deps),
  );
  const protectedDocument = setup();
  protectedDocument.deps.toHwpx = async () => {
    throw Error('DistributionDocument');
  };
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx' }, protectedDocument.deps),
    (e) => e.code === 'DistributionDocument',
  );
});

test('명시 text-only는 본문·빈 문단·Unicode만 공통 생성기로 전달한다', async () => {
  const h = setup();
  const result = await convertDocument(
    { bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' },
    h.deps,
  );
  const create = h.calls.find((x) => Array.isArray(x) && x[0] === 'create')[1];
  assert.equal(create.text, '첫🙂\n\n끝é');
  assert.equal(create.allowStaleLayout, false);
  assert.equal(result.lossless, false);
  assert.equal(result.report.emptyParagraphs, 1);
  assert.equal(result.sourceSha256, hash);
  assert.ok(
    h.calls.indexOf('close') < h.calls.findIndex((x) => Array.isArray(x) && x[0] === 'create'),
  );
});

test('표 본문은 관측된 셀 순서로 평탄화하고 개체·서식 손실은 명시한다', async () => {
  const table = {
    type: 'table',
    cells: [
      { contentState: 'observed', blocks: [paragraph('셀1')] },
      { contentState: 'observed', blocks: [paragraph('')] },
    ],
  };
  const h = setup({
    body: [paragraph('본문'), table, { type: 'image' }, { type: 'unknown', kind: 'chart' }],
  });
  const result = await convertDocument(
    { bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' },
    h.deps,
  );
  assert.equal(result.report.flattenedTables, 1);
  assert.equal(result.report.droppedObjectCount, 2);
  assert.equal(h.calls.find((x) => Array.isArray(x) && x[0] === 'create')[1].text, '본문\n셀1\n');
});

test('미관측·미배치·누락 문단은 조용한 부분 변환이 아니라 실패한다', async () => {
  for (const options of [
    { body: [paragraph(null)] },
    { unplaced: [{ block: paragraph('빠짐') }] },
    { coverage: { unreadableSections: 1 } },
    { coverage: { observedParagraphs: 2 } },
    { body: [{ type: 'table', cells: [{ contentState: 'unknown', blocks: [] }] }] },
  ]) {
    const h = setup(options);
    await assert.rejects(
      convertDocument({ bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' }, h.deps),
      /TextOnlySourceIncomplete/,
    );
    assert.equal(h.closed, 1);
    assert.equal(
      h.calls.some((x) => Array.isArray(x) && x[0] === 'create'),
      false,
    );
  }
});

test('중복·순환 모델과 잘못된 문서 binding은 거부한다', async () => {
  const p = paragraph('중복');
  const h = setup({ body: [p, p] });
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' }, h.deps),
    /InvalidConversionModel/,
  );
  assert.equal(h.closed, 1);
  const other = setup();
  other.model.sourceSha256 = 'b'.repeat(64);
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' }, other.deps),
    /InvalidConversionModel/,
  );
});

test('수집·종료 동시 실패와 getter 실패에서도 세션을 정리하고 원인을 보존한다', async () => {
  const primary = Error('수집'),
    cleanup = Error('종료'),
    h = setup({ collectError: primary, closeError: cleanup });
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' }, h.deps),
    (e) => e instanceof AggregateError && e.cause === primary && e.errors[1] === cleanup,
  );
  const getter = setup();
  Object.defineProperty(getter.document, 'sourceSha256', {
    get() {
      throw primary;
    },
  });
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' }, getter.deps),
    (e) => e === primary,
  );
  assert.equal(getter.closed, 1);
});

test('변환은 source metadata와 WASM을 await 전에 포착한다', async () => {
  const h = setup(),
    input = Uint8Array.of(1, 2),
    base = h.deps.readDocumentModel;
  h.deps.readDocumentModel = async (...args) => {
    input.fill(9);
    return base(...args);
  };
  h.document.close = () => {
    h.document.format = '오염';
    h.document.sourceSha256 = '오염';
  };
  const result = await convertDocument(
    { bytes: h5, wasm: input, to: 'hwpx', lossPolicy: 'text-only' },
    h.deps,
  );
  assert.equal(result.sourceFormat, 'hwp5');
  assert.equal(result.sourceSha256, hash);
  assert.deepEqual(
    h.calls.find((x) => Array.isArray(x) && x[0] === 'create')[1].wasm,
    Uint8Array.of(1, 2),
  );
});

test('잘못된 목적형식·정책·동일형식과 잘못된 생성 결과는 성공으로 반환하지 않는다', async () => {
  const h = setup();
  for (const options of [
    { to: 'pdf' },
    { to: 'hwpx', lossPolicy: 'lossless' },
    { to: 'hwpx', allowStaleLayout: 1 },
  ])
    await assert.rejects(convertDocument({ bytes: h5, wasm: hx, ...options }, h.deps));
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwp5', lossPolicy: 'text-only' }, h.deps),
    /SameDocumentFormat/,
  );
  const bad = setup();
  bad.deps.createDocument = async () => ({
    format: 'hwpx',
    bytes: h5,
    layoutRequiresReflow: false,
  });
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' }, bad.deps),
    (e) => e.code === 'InvalidConvertedDocumentOutput' && e.report.lossPolicy === 'text-only',
  );
});

test('생성 단계의 실패에도 변환 손실 보고와 원래 원인을 보존한다', async () => {
  const h = setup(),
    primary = Error('LayoutReflowRequired');
  h.deps.createDocument = async () => {
    throw primary;
  };
  await assert.rejects(
    convertDocument({ bytes: h5, wasm: hx, to: 'hwpx', lossPolicy: 'text-only' }, h.deps),
    (e) =>
      e.message === 'LayoutReflowRequired' && e.cause === primary && e.report.lossless === false,
  );
});

for (const from of ['hwp5', 'hwpx'])
  test(
    `실제 Native text-only ${from} 반대형식: 문단·빈줄·Unicode·저장·재열기`,
    { skip: process.env.HWPJS_CREATE_CONVERT_NATIVE !== '1' },
    async () => {
      const expectedWasmSHA = nativeArtifactExpectedSHA256();
      assert.equal(process.env.HWPJS_TEST_WASM_SHA256, expectedWasmSHA);
      const wasm = readFileSync(process.env.HWPJS_TEST_WASM),
        sha = (b) => createHash('sha256').update(b).digest('hex');
      assert.equal(sha(wasm), expectedWasmSHA);
      const text = '첫🙂\n\n둘é\n',
        to = from === 'hwp5' ? 'hwpx' : 'hwp5';
      const source = await createDocument({ format: from, text, wasm, allowStaleLayout: true }),
        before = sha(source.bytes);
      const whole = await convertDocument({ bytes: source.bytes, wasm, to });
      assert.deepEqual([whole.format, whole.report.losses], [to, []]);
      const result = await convertDocument({
        bytes: source.bytes,
        wasm,
        to,
        lossPolicy: 'text-only',
        allowStaleLayout: true,
        expectedSha256: before,
      });
      assert.equal(result.format, to);
      assert.equal(result.lossless, false);
      assert.equal(result.report.bodyParagraphs, 4);
      assert.equal(result.report.emptyParagraphs, 2);
      assert.equal(sha(source.bytes), before);
      const doc = await openDocument({ bytes: result.bytes, wasm }),
        blank = await createDocument({ format: to, wasm }),
        base = await openDocument({ bytes: blank.bytes, wasm });
      try {
        const lines =
          to === 'hwpx'
            ? doc.sdk.paragraphTextSnapshot(0).map((x) => x.text)
            : doc.sdk
                .paragraphFlow(0)
                .map((x, i) =>
                  doc.sdk
                    .text(0, x.paragraph)
                    .slice(i === 0 ? base.sdk.text(0, 0).length - 1 : 0, -1),
                );
        assert.deepEqual(lines, text.split('\n'));
      } finally {
        doc.close();
        base.close();
      }
      if (to === 'hwp5')
        await assert.rejects(
          convertDocument({ bytes: source.bytes, wasm, to, lossPolicy: 'text-only' }),
          /LayoutReflowRequired/,
        );
      const ext = (format) => (format === 'hwp5' ? 'hwp' : 'hwpx');
      writeFileSync(
        join(process.env.HWPJS_CREATE_EVIDENCE, 'source-' + from + '.' + ext(from)),
        source.bytes,
        { flag: 'wx' },
      );
      writeFileSync(
        join(process.env.HWPJS_CREATE_EVIDENCE, 'converted-' + from + '-to-' + to + '.' + ext(to)),
        result.bytes,
        { flag: 'wx' },
      );
    },
  );

test('빈 틀과 외부 그림, 끝 표식이 없는 누름틀은 보존을 검증한 단독 행만 원본 경고로 남긴다', async () => {
  const row = {
    kind: 'missing_binary',
    count: 2,
    section: 1,
    paragraph: 4,
    preservedEmptyPicture: true,
  };
  const run = (losses) =>
    convertDocument(
      { bytes: hx, wasm: hx, to: 'hwp5' },
      {
        openDocument: async () => ({
          format: 'hwpx',
          sectionCount: 2,
          sourceSha256: hash,
          close() {},
        }),
        toHwp5: async () => ({ bytes: h5, losses }),
      },
    );
  const { report } = await run([row]);
  assert.deepEqual(report.sourceWarnings, [row]);
  assert.deepEqual(report.losses, []);
  assert.deepEqual(report.notPreserved, []);
  assert.equal(report.warningCount, 2);
  const equation = { kind: 'missing_binary', count: 1, preservedEmptyEquation: true };
  const saved = await run([equation]);
  assert.deepEqual(saved.report.sourceWarnings, [equation]);
  assert.deepEqual(saved.report.warningCodes, ['PreservedEmptyEquation']);
  assert.deepEqual(saved.report.losses, []);
  assert.equal(report.lossless, false);
  const link = { kind: 'linked_picture', count: 3, preservedPictureLink: true };
  const linked = await run([link]);
  assert.deepEqual(linked.report.sourceWarnings, [link]);
  assert.deepEqual(linked.report.warningCodes, ['PreservedPictureLink']);
  assert.equal(linked.report.warningCount, 3);
  assert.equal(linked.report.lossless, false);
  assert.match(linked.report.preserved, /원본 그림 파일/);
  assert.deepEqual(linked.report.losses, []);
  const click = {
    kind: 'unknown_field',
    count: 1,
    section: 0,
    paragraph: 7,
    unclosedClickStarts: 1,
    preservedUnclosedClick: true,
  };
  const { report: checked } = await run([click]);
  assert.deepEqual(checked.sourceWarnings, [click]);
  assert.deepEqual(checked.warningCodes, ['PreservedUnclosedClick']);
  assert.equal(checked.warningCount, 1);
  assert.deepEqual(checked.losses, []);
  assert.equal(checked.lossless, false);
  assert.match(checked.preserved, /끝 표식/);
  const forward = (losses) =>
    convertDocument(
      { bytes: h5, wasm: hx, to: 'hwpx' },
      {
        openDocument: async () => ({
          format: 'hwp5',
          sectionCount: 1,
          sourceSha256: hash,
          close() {},
        }),
        toHwpx: async () => ({ bytes: hx, losses }),
      },
    );
  const { report: exported } = await forward([click]);
  assert.deepEqual(exported.sourceWarnings, [click]);
  assert.deepEqual(exported.warningCodes, ['PreservedUnclosedClick']);
  assert.equal(exported.lossless, false);
  await assert.rejects(forward([{ kind: 'tracked_change', count: 1 }]), (error) => {
    assert.equal(error.message, 'ConversionLossRejected');
    assert.match(error.report.preserved, /작성자 이름과 변경 기록이 파일에 남을 수/);
    assert.deepEqual(error.report.notPreserved, ['tracked_change 1']);
    return true;
  });
  await assert.rejects(forward([link]), /ConversionLossRejected/);
  await assert.rejects(forward([{ ...click, unclosedClickStarts: 2 }]), /ConversionLossRejected/);
  for (const rows of [
    [{ ...click, kind: 'formatting' }],
    [{ ...click, unclosedClickStarts: undefined }],
    [{ ...click, count: 2 }],
    [{ ...click, section: 1 }],
    [{ ...click, paragraph: -1 }],
    [{ ...click, preservedUnclosedClick: false }],
    [{ ...click, preservedPictureLink: true }],
    [{ ...click, blockedLinkCount: 1 }],
    [{ ...click, discardedLineStarts: 2 }],
    [{ ...click, embeddedFontLinks: 1, storedFontLinks: 1 }],
    [{ ...click, storedFontLinks: 0 }],
    [{ ...click, fieldMetadataCount: 1 }],
    [{ ...click, preservedEmptyEquation: true }],
    [click, { kind: 'formatting', count: 1 }],
    [{ kind: 'unknown_field', count: 1, unclosedClickStarts: 1 }],
    [{ ...link, kind: 'missing_binary' }],
    [{ ...link, preservedEmptyEquation: true }],
    [{ ...link, count: 0 }],
    [{ ...link, preservedPictureLink: false }],
    [{ kind: 'linked_picture', count: 1 }],
    [link, { kind: 'formatting', count: 1 }],
    [{ kind: 'missing_binary', count: 1 }],
    [{ ...row, kind: 'linked_picture' }],
    [{ ...row, preservedEmptyEquation: true }],
    [row, { kind: 'formatting', count: 1 }],
  ])
    await assert.rejects(run(rows), /ConversionLossRejected/);
});

test(
  '실제 Native HWP 변환만 CFB 복사본을 정리하고 원본 해시와 편집 차단을 유지한다',
  { skip: process.env.HWPJS_CREATE_CONVERT_NATIVE !== '1' },
  async () => {
    const wasm = readFileSync(process.env.HWPJS_TEST_WASM);
    const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
    assert.equal(sha(wasm), nativeArtifactExpectedSHA256());
    const { bytes } = await createDocument({ format: 'hwp5', wasm });
    const baseline = await convertDocument({ bytes, wasm, to: 'hwpx' });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const root = (view.getUint32(48, true) + 1) * 2 ** view.getUint16(30, true);
    view.setBigUint64(root + 100, 17n, true);
    const expectedSha256 = sha(bytes);
    const input = { bytes, wasm, to: 'hwpx', expectedSha256 };
    await assert.rejects(openDocument(input), /RepairedSourceUnsupported/);
    await assert.rejects(
      convertDocument({ ...input, expectedSha256: hash }),
      /SourceSha256Mismatch/,
    );
    await assert.rejects(
      convertDocument({ ...input, lossPolicy: 'text-only' }),
      /RepairedSourceUnsupported/,
    );
    const converted = await convertDocument(input);
    assert.equal(converted.sourceSha256, expectedSha256);
    assert.equal(sha(bytes), expectedSha256);
    assert.equal(sha(converted.bytes), sha(baseline.bytes));
    assert.deepEqual(converted.report.sourceNormalization, { original_root_created: '17' });
    assert.deepEqual(converted.report.warningCodes, ['NormalizedCfbCopy']);
    assert.deepEqual(converted.report.losses, []);
  },
);

test('원본 RGB 변환은 색상 선택과 손실 정책을 독립적으로 전달한다', async () => {
  const options = { bytes: hx, wasm: hx, to: 'hwp5', hwpxColors: 'xml-rgb' };
  const dependencies = {
    openDocument: async () => ({ format: 'hwpx', sectionCount: 1, sourceSha256: hash, close() {} }),
    toHwp5: async (wasm, bytes, mode) => {
      assert.equal(mode, 'xml-rgb');
      return { bytes: h5, losses: [{ kind: 'formatting', count: 1 }] };
    },
  };
  await assert.rejects(convertDocument(options, dependencies), /ConversionLossRejected/);
  const result = await convertDocument({ ...options, lossPolicy: 'report' }, dependencies);
  assert.equal(result.report.hwpxColors, 'xml-rgb');
  assert.equal(result.report.losses[0].kind, 'formatting');
  await assert.rejects(
    convertDocument({ ...options, to: 'hwpx' }, dependencies),
    /InvalidHwpxColors/,
  );
});
