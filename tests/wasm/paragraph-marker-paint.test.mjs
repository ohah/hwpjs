import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutContent } from '../../web/preview/layout.mjs';
import { nextTextRow } from '../../web/preview/next-text-row.mjs';
import { measureBlockTableHost } from '../../web/preview/block-table-host-flow.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { measurePicturePageTextLine } from '../../web/preview/picture-page-text-line.mjs';
import { measureColumnContent } from '../../web/preview/column-content-layout.mjs';
import {
  paragraphMarkerPlan,
  observedMarkerPlacement,
} from '../../web/preview/paragraph-marker.mjs';
import { decodeParagraphShapes } from '../../js/paragraph-shapes-wire.mjs';
import { paintNumberPrefix } from '../../web/preview/number-prefix-paint.mjs';
import { recordPageText } from '../../web/preview/page-text-layer.mjs';
import { caretGeometry, selectionRects } from '../../web/preview/text-geometry.mjs';

const placement = (alignment = 'LEFT', fields) => ({
  alignment,
  use_instance_width: true,
  auto_indent: true,
  width_adjust: 1500,
  offset_type: 'PERCENT',
  text_offset: 50,
  char_shape_id: 0xffffffff,
  ...fields,
});
const measure = (text, _p, _unit, kind) => ({
  // 글자 모양 선택자는 폭이 없다.
  width: [...text.replace('\ufe0e', '')].length * 10,
  height: 10,
  ...(kind === 'paragraph-marker' ? { em: 10 } : {}),
});
const p = (fields = {}) => ({
  section: 0,
  paragraph: 0,
  text: 'AAAA AAAA AAAA AAAA AAAA',
  editable: true,
  selectionOwner: 'section:0:body',
  paragraphShape: {
    spacingFormat: 'hwpx',
    alignment: 1,
    heading: {
      kind: 'bullet',
      marker: 0x25b6,
      placement: placement(),
    },
  },
  ...fields,
});
const layout = (paragraph, extra = {}) =>
  layoutContent(
    {
      format: 'hwpx',
      paragraphs: [paragraph],
    },
    180,
    measure,
    100,
    { documentBody: true, ...extra },
  );

test('uses the source slot alignment and gap, with a shared hanging body origin', () => {
  for (const [align, offset] of [
    ['LEFT', 0],
    ['CENTER', 10],
    ['RIGHT', 20],
  ]) {
    const paragraph = p();
    paragraph.paragraphShape.heading.placement = placement(align);
    const scene = layout(paragraph);
    assert(scene.rows.length > 1);
    const first = scene.rows[0];
    assert.equal(first.numberPrefix.offset, offset);
    assert.equal(first.boundaries[0].x, 35);
    assert(scene.rows.slice(1).every((row) => !row.numberPrefix && row.paragraphX === 35));
    assert.equal(first.paragraphX + first.boundaries[0].x, scene.rows[1].paragraphX);
    assert.equal(scene.rows.map((row) => row.text).join(''), paragraph.text);
    assert.equal(first.startUnit, 0);
    const point = { section: 0, paragraph: 0, unit: 0 };
    assert.equal(caretGeometry(scene, point).x, 55); // shared rowLeft includes the existing 20px inset
    assert(selectionRects(scene, point, { ...point, unit: 4 }).every((r) => r.x >= 55));
  }
});

test('자동 내어쓰기 번호는 첫 줄 들여쓰기 안에 두고 본문과 다음 줄을 맞춘다', () => {
  const paragraph = p({
    paragraphShape: { spacingFormat: 'hwpx', alignment: 1, left: 1500, right: 750, indent: 6000 },
    numberingLabel: {
      kind: 'number',
      text: '1.',
      markerPlacement: observedMarkerPlacement('hwpx', placement('LEFT', { width_adjust: 0 })),
    },
  });
  const plan = () => paragraphMarkerPlan(paragraph, 180, measure);
  assert.deepEqual(plan().first, { x: 25, width: 150 });
  assert.deepEqual(plan().following, { x: 50, width: 125 });
  const scene = layout(paragraph);
  assert.equal(scene.rows[0].paragraphX + scene.rows[0].boundaries[0].x, 50);
  assert.equal(scene.rows[1].paragraphX, 50);
  assert.equal(caretGeometry(scene, { section: 0, paragraph: 0, unit: 0 }).x, 70);
  assert.equal(scene.rows.map((r) => r.text).join(''), paragraph.text);
  paragraph.paragraphShape.indent = 1500;
  assert.deepEqual(plan().first, { x: 10, width: 165 });
  assert.deepEqual(plan().following, { x: 35, width: 140 });
  paragraph.numberingLabel.markerPlacement.autoIndent = false;
  assert.deepEqual(plan().first, { x: 20, width: 155 });
  assert.deepEqual(plan().following, { x: 10, width: 165 });
});

test('one-line and full-flow body producers share geometry without adding source units', () => {
  const paragraph = p();
  const whole = layout(paragraph);
  let unit = 0;
  const rows = [];
  do {
    const row = nextTextRow(paragraph, unit, 180, measure);
    rows.push(row);
    assert(row.endUnit > unit);
    unit = row.endUnit;
  } while (unit < paragraph.text.length);
  assert.deepEqual(
    rows.map(({ text, paragraphX, boundaries, numberPrefix }) => ({
      text,
      paragraphX,
      boundaries,
      numberPrefix,
    })),
    whole.rows.map(({ text, paragraphX, boundaries, numberPrefix }) => ({
      text,
      paragraphX,
      boundaries,
      numberPrefix,
    })),
  );
});

test('lines that wrap around a picture keep the marker and its hanging origin', () => {
  const paragraph = p();
  const line = (y) => ({ x: 7, y, width: 180, height: 20 });
  const picture = {
    pageOrdinal: 0,
    rectangle: { x: 100, y: 0, width: 87, height: 30 },
    flow: { textWrap: 0, textFlow: 0, outsideMargins: [0, 0, 0, 0] },
  };
  const first = measurePicturePageTextLine(paragraph, 0, line(0), 0, [picture], measure);
  assert.equal(first.state, 'available');
  assert.equal(first.rows[0].x, 7);
  assert.equal(first.rows[0].numberPrefix.text, '▶\ufe0e');
  assert.equal(first.rows[0].boundaries[0].x, 35);
  // 둘째 줄부터는 첫 줄의 본문과 나란히 시작한다.
  const next = measurePicturePageTextLine(paragraph, first.endUnit, line(20), 0, [], measure);
  assert.equal(next.rows[0].x, 7 + 35);
  assert.equal(next.rows[0].numberPrefix, undefined);
});

test('honors fixed HWPUNIT spacing and explicit manual indent when auto hanging is disabled', () => {
  const paragraph = p();
  paragraph.paragraphShape.heading.placement = placement('RIGHT', {
    offset_type: 'HWPUNIT',
    text_offset: 750,
    width_adjust: 0,
  });
  assert.equal(layout(paragraph).rows[0].boundaries[0].x, 20);
  paragraph.paragraphShape.heading.placement = placement('LEFT', {
    auto_indent: false,
    text_offset: 0,
    width_adjust: 0,
  });
  paragraph.paragraphShape.indent = -1200;
  const rows = layout(paragraph).rows;
  assert.equal(rows[0].boundaries[0].x, 10);
  assert.equal(rows[1].paragraphX, 8);
  // 자동 내어쓰기가 꺼져 있어도 본문과의 간격은 띄운다.
  paragraph.paragraphShape.heading.placement = placement('LEFT', {
    auto_indent: false,
    width_adjust: 0,
  });
  assert.equal(layout(paragraph).rows[0].boundaries[0].x, 15);
});

test('keeps the marker beside aligned text and hangs from an authored first-line indent', () => {
  const paragraph = p({ text: 'AAAA' });
  const plain = placement('LEFT', { width_adjust: 0 });
  paragraph.paragraphShape.heading.placement = plain;
  // 칸 10과 간격 5, 글자 40을 합친 55를 180 안에서 정렬한다.
  for (const [alignment, x] of [
    [1, 0],
    [3, 62.5],
    [2, 125],
  ]) {
    paragraph.paragraphShape.alignment = alignment;
    const row = layout(paragraph).rows[0];
    assert.equal(row.paragraphX, x);
    assert.equal(row.boundaries[0].x, 15);
    assert.equal(nextTextRow(paragraph, 0, 180, measure).paragraphX, x);
  }
  const indented = p();
  indented.paragraphShape.heading.placement = plain;
  indented.paragraphShape.indent = 1500;
  const rows = layout(indented).rows;
  assert.equal(rows[0].paragraphX, 10);
  assert.equal(rows[1].paragraphX, 25);
});

test('uses verified number strings and a source-derived fixed-width reference', () => {
  const paragraph = p({
    numberingLabel: {
      kind: 'number',
      text: '10.',
      widthText: '1.',
      markerPlacement: observedMarkerPlacement(
        'hwpx',
        placement('RIGHT', { use_instance_width: false }),
      ),
    },
  });
  const scene = layout(paragraph);
  assert.equal(scene.rows[0].numberPrefix.text, '10.');
  assert.equal(scene.rows[0].numberPrefix.offset, 10);
  assert.equal(scene.rows[0].boundaries[0].x, 45);
  paragraph.numberingLabel.markerPlacement.widthAdjust = 0;
  const narrow = layout(paragraph).rows[0];
  assert.equal(narrow.numberPrefix.offset, -10);
  assert.equal(narrow.boundaries[0].x, 25);
});

test('a symbol bullet takes one em whatever it measures, and a hyphen takes its own width', () => {
  const narrow = (text, _p, _unit, kind) => ({
    width: 3,
    height: 10,
    ...(kind === 'paragraph-marker' ? { em: 10 } : {}),
  });
  const paragraph = p();
  const width = (marker, fitted = false) => {
    paragraph.paragraphShape.heading.marker = marker;
    paragraph.paragraphShape.heading.placement = placement('LEFT', {
      use_instance_width: fitted,
      width_adjust: 0,
    });
    return paragraphMarkerPlan(paragraph, 180, narrow).prefix.width;
  };
  // 간격 50%는 5다. 한글은 붙임표를 칸 1em이 아니라 글자 폭으로 놓는다.
  assert.equal(width(0x25b6), 15);
  assert.equal(width(0xf09f), 15);
  assert.equal(width(0x2d), 8);
  assert.equal(width(0xad), 8);
  assert.equal(width(0x25b6, true), 8);
});

test('text behind a leading table is still the first line of its paragraph', () => {
  const host = (text, anchorUnit, paragraph = p()) => {
    const result = measureBlockTableHost(
      { ...paragraph, text },
      [{ tableIndex: 0, table: { section: 0, hostParagraph: 0, anchorUnit, tableNode: 9 } }],
      180,
      measure,
      100,
    );
    assert.equal(result.state, 'measured');
    return result.sequence.filter((row) => row.kind === 'text');
  };
  const marked = host('\ufffcAAAA AAAA AAAA AAAA AAAA', 0);
  assert.equal(marked[0].startUnit, 1);
  assert.equal(marked[0].numberPrefix.text, '▶\ufe0e');
  assert.equal(marked[0].boundaries[0].x, 35);
  assert(marked.slice(1).every((row) => !row.numberPrefix && row.paragraphX === 35));
  // 글 사이에 놓인 표 뒤의 글은 이어지는 줄이다.
  const split = host('AAAA\ufffcAAAA', 4);
  assert(split[0].numberPrefix);
  assert.equal(split[1].numberPrefix, undefined);
  assert.equal(split[1].paragraphX, 35);
  // 머리표가 없어도 첫 줄 들여쓰기는 같은 자리에서 시작한다.
  const plain = p();
  plain.paragraphShape = { spacingFormat: 'hwpx', alignment: 1, indent: 1500 };
  const indented = host('\ufffcAAAA AAAA AAAA AAAA AAAA', 0, plain);
  assert.deepEqual(
    indented.map((row) => row.paragraphX),
    [10, 0],
  );
});

test('the marker takes its own character shape, or the shape at the end of the paragraph', () => {
  const shape = (id, height) => ({ id, height, bold: false, italic: false });
  const content = { format: 'hwpx', characterShapes: [shape(0, 1000), shape(3, 2000)] };
  const fontAt = createTextStyle(content, '20px sans-serif');
  const paragraph = p({
    text: 'AB',
    characterRanges: [
      { start: 0, end: 1, charShapeId: 3 },
      { start: 1, end: 2, charShapeId: 0 },
    ],
  });
  assert.equal(fontAt(paragraph, 1, 'paragraph-marker'), '10pt sans-serif');
  assert(Math.abs(fontAt.markerEm(paragraph, 1) - 1000 / 75) < 1e-9);
  paragraph.paragraphShape.heading.placement.char_shape_id = 3;
  assert.equal(fontAt(paragraph, 1, 'paragraph-marker'), '20pt sans-serif');
  assert(Math.abs(fontAt.markerEm(paragraph, 1) - 2000 / 75) < 1e-9);
  assert.equal(fontAt(paragraph, 1, 'text'), '10pt sans-serif');
});

test('shows bullets in any list and maps symbol-font codes', () => {
  const paragraph = p({ selectionOwner: 'section:0:table:4:list:5' });
  paragraph.paragraphShape.heading.marker = 0xf06c;
  assert.equal(paragraphMarkerPlan(paragraph, 180, measure).prefix.text, '●');
  // 표에 없는 사설 영역 기호는 다른 모양으로 짐작하지 않는다.
  paragraph.paragraphShape.heading.marker = 0xf021;
  assert.equal(paragraphMarkerPlan(paragraph, 180, measure), null);
  paragraph.paragraphShape.heading.marker = 0x2d;
  paragraph.text = '';
  assert(paragraphMarkerPlan(paragraph, 180, measure));
});

test('excludes partial text, a paragraph that already starts with a number, and slots without room', () => {
  const paragraph = p();
  const plan = () => paragraphMarkerPlan(paragraph, 180, measure);
  assert(plan());
  paragraph.automaticNumberPrefixes = [{ source: {} }];
  assert.equal(plan(), null);
  delete paragraph.automaticNumberPrefixes;
  // 본문 가운데의 각주 번호는 머리표와 무관하다.
  paragraph.automaticNumbers = [{ unit: 3 }];
  assert(plan());
  delete paragraph.automaticNumbers;
  paragraph.paragraphShape.heading.placement = placement('LEFT', { width_adjust: 30000 });
  assert.equal(plan(), null);
  assert(layout(paragraph).rows.every((row) => !row.numberPrefix));
  paragraph.paragraphShape.heading.placement = placement();
  paragraph.textStartUnit = 4;
  assert.equal(plan(), null);
});

test('reuses stored rows for a bullet but not for a number, which other paragraphs change', () => {
  let lookups = 0;
  const cachingMeasure = Object.assign(measure, {
    paragraphFlowReuse: {
      scope: () => ({
        lookup() {
          lookups++;
          return null;
        },
      }),
    },
  });
  const paragraph = p();
  const content = { format: 'hwpx', paragraphs: [paragraph] };
  layoutContent(content, 180, cachingMeasure, 100, { documentBody: true });
  assert.equal(lookups, 1);
  paragraph.numberingLabel = {
    kind: 'number',
    text: '1.',
    widthText: '1.',
    markerPlacement: observedMarkerPlacement('hwpx', placement()),
  };
  layoutContent(content, 180, cachingMeasure, 100, { documentBody: true });
  assert.equal(lookups, 1);
  delete cachingMeasure.paragraphFlowReuse;
});

test('paints only the marker at the measured slot offset and restores context state', () => {
  const row = layout(p()).rows[0];
  const calls = [];
  const ctx = {
    fillStyle: '#123456',
    save: () => calls.push(['save']),
    restore: () => calls.push(['restore']),
    translate: (...args) => calls.push(['translate', ...args]),
    scale: (...args) => calls.push(['scale', ...args]),
    // 잰 폭(10)의 두 배로 그려지는 글꼴이면 절반으로 좁혀 그린다.
    measureText: () => ({ width: 20 }),
    fillText: (...args) => calls.push(['fillText', ...args]),
  };
  const fontAt = Object.assign(
    (_paragraph, unit, kind) => {
      assert.equal(unit, p().text.length - 1);
      assert.equal(kind, 'paragraph-marker');
      return '10px sans-serif';
    },
    { color: () => '#223344' },
  );
  assert.equal(paintNumberPrefix(ctx, row, 0, p(), fontAt, 0), true);
  assert.deepEqual(calls, [
    ['save'],
    ['translate', 20, 0],
    ['scale', row.numberPrefix.glyphWidth / 20, 1],
    ['fillText', '▶\ufe0e', 0, 0],
    ['restore'],
  ]);
});

test('정의가 없는 글머리표는 첫 줄에만 기본 점과 본문 간격을 둔다', () => {
  for (const shape of [
    { spacingFormat: 'hwp5', headingKind: 3, headingId: 0, headingMarker: null },
    {
      spacingFormat: 'hwpx',
      heading: { kind: 'bullet', marker: null, picture: null, placement: null },
    },
  ]) {
    const paragraph = p({ paragraphShape: { ...shape, alignment: 1 } });
    const before = structuredClone(paragraph);
    const rows = layout(paragraph).rows;
    assert.equal(rows[0].numberPrefix?.text, '●');
    assert.equal(rows[0].boundaries[0].x, 15);
    assert.equal(rows[1].paragraphX, 0);
    assert.equal(rows[1].boundaries[0].x, 0);
    assert.equal(rows[1].numberPrefix, undefined);
    assert.deepEqual(paragraph, before);
    const narrow = (s, p, u, k) => ({ ...measure(s, p, u, k), em: 9.5 });
    assert.equal(paragraphMarkerPlan(paragraph, 180, narrow).prefix.width, 15);
  }
  const paragraph = p();
  for (const heading of [
    { kind: 'none', marker: null },
    { kind: 'bullet' },
    { kind: 'bullet', marker: 0xf000 },
    { kind: 'bullet', marker: null, picture: 0, placement: null },
    { kind: 'bullet', marker: null, placement: placement() },
  ]) {
    paragraph.paragraphShape.heading = heading;
    assert.equal(paragraphMarkerPlan(paragraph, 180, measure), null);
  }
});

test('글머리표는 화면의 대체 기호와 PDF의 원문 문자를 구분한다', () => {
  for (const [code, visible] of [
    [0xf09f, '•'],
    [0x2022, '•'],
    [0xf0a1, '○'],
    [0xf0fc, '✓'],
    [0x2600, '☀\ufe0e'],
    [0x25b6, '▶\ufe0e'],
    [0xad, '-'],
    [0x2d, '-'],
  ]) {
    const paragraph = p();
    paragraph.paragraphShape.heading.marker = code;
    paragraph.paragraphShape.heading.placement = placement('LEFT', { use_instance_width: false });
    const row = layout(paragraph).rows[0];
    assert.equal(row.boundaries[0].x, 35);
    assert.equal(row.numberPrefix.text, visible);
    const ink = [];
    const ctx = {
      save() {},
      restore() {},
      translate() {},
      scale() {},
      beginPath() {},
      fill() {},
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      measureText: () => ({ width: 10 }),
      arc: (x, y, r) => ink.push([x, y, r].map((v) => Math.round(v * 100))),
      fillText: (text) => ink.push(text),
    };
    const layer = recordPageText(ctx);
    assert.equal(
      paintNumberPrefix(ctx, row, 0, paragraph, () => '10px serif', 0),
      true,
    );
    assert.deepEqual(ink, code === 0xf09f ? [[229, 490, 145]] : [visible]);
    assert.deepEqual(
      layer.runs().flatMap((r) => r.letters.map((c) => c.text)),
      [String.fromCodePoint(code)],
    );
    if (code === 0xf09f) {
      assert.equal(row.numberPrefix.glyphWidth, 4.58);
      assert.equal(layer.runs()[0].width, 4.58);
    }
  }
});

test('표의 고정 글머리표 자리와 장평을 적용한 마지막 한글의 경계가 두 형식에서 같다', () => {
  const text = '민간 SaaS 기업 정보를 확인하고';
  for (const format of ['hwpx', 'hwp5']) {
    const name = '한양중고딕';
    const fontFaces = ['hangul', 'latin', 'other', 'symbol'].map((language) => ({
      language,
      id: 0,
      name,
    }));
    const content = {
      format,
      characterShapes: [{ id: 0, height: 900, bold: false, italic: false }],
      characterFontReferences: [{ id: 0, fontIds: Array(7).fill(0) }],
      fontFaces,
      fontFaceMetadata: fontFaces.map((face) => ({
        ...face,
        format,
        substitute: null,
        ...(format === 'hwpx'
          ? { font: { face: name, type: 'HFT', isEmbedded: '0' } }
          : { attributes: 0x42, typeInfo: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0] }),
      })),
      characterFontMetrics: [
        {
          id: 0,
          values: {
            ratio: Array(7).fill(98),
            spacing: Array(7).fill(-7),
            relativeSize: Array(7).fill(100),
            offset: Array(7).fill(0),
          },
        },
      ],
    };
    const ctx = {
      measureText: () => ({ width: 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2 }),
    };
    const measure = createPreviewTextMeasure(ctx, createTextStyle(content, '12px sans-serif'));
    const at = (delta, code = 0xf09f) => {
      const heading =
        format === 'hwpx'
          ? {
              heading: {
                kind: 'bullet',
                marker: code,
                placement: placement('LEFT', {
                  width_adjust: delta,
                  use_instance_width: false,
                  text_offset: 0,
                }),
              },
            }
          : {
              headingKind: 3,
              headingMarker: code,
              headingPlacement: {
                attributes: 8,
                width_adjustment: delta,
                text_distance: 0,
                char_shape_id: 0xffffffff,
              },
            };
      const paragraph = p({
        text,
        tableCell: true,
        characterRanges: [{ start: 0, end: text.length, charShapeId: 0 }],
        paragraphShape: {
          spacingFormat: format,
          alignment: 0,
          lineBreak: { latinWord: true, hangulWord: true, condense: 0 },
          ...heading,
        },
      });
      return nextTextRow(paragraph, 0, 9836 / 75, measure);
    };
    assert.equal(Math.round(at(0).numberPrefix.width * 75), 900);
    assert.equal(Math.round(at(0, 0x2022).numberPrefix.width * 75), 882);
    for (const delta of [0, -4, -8, -12]) assert.equal(at(delta).text, '민간 SaaS 기업 ');
    for (const delta of [-16, -32]) assert.equal(at(delta).text, '민간 SaaS 기업 정보를 ');
  }
});

test('optional HPS4 placement preserves the HPS3 scalar contract and signed source fields', () => {
  const bytes = new Uint8Array(100);
  bytes.set(new TextEncoder().encode('HPS4'));
  const v = new DataView(bytes.buffer);
  v.setUint32(4, 1, true);
  for (const [at, value] of [
    [48, 3],
    [52, 1],
    [72, 0x25b6],
    [76, 14],
    [88, 0xffffffff],
  ])
    v.setUint32(8 + at, value, true);
  v.setInt32(8 + 80, 1500, true);
  v.setInt32(8 + 84, 50, true);
  const shape = decodeParagraphShapes(bytes)[0];
  assert.equal(shape.headingMarker, 0x25b6);
  assert.deepEqual(shape.headingPlacement, {
    attributes: 14,
    width_adjustment: 1500,
    text_distance: 50,
    char_shape_id: 0xffffffff,
  });
  assert.deepEqual(observedMarkerPlacement('hwp5', shape.headingPlacement), {
    alignment: 'RIGHT',
    useInstanceWidth: true,
    autoIndent: true,
    widthAdjust: 20,
    offsetType: 'PERCENT',
    textOffset: 50,
    charShapeId: null,
  });
});

test('deferred columns reuse marker measurements per paragraph and width, and reset on reflow', () => {
  const paragraph = p({ text: 'A '.repeat(200) });
  const declaration = {
    ambiguous: false,
    count: 2,
    same_size: false,
    kind: 'newspaper',
    direction: 'left',
    sizes: [
      { width: 13500, gap: 1500 },
      { width: 13500, gap: 0 },
    ],
  };
  const flows = [{ section: 0, paragraph: 0, top_level: true, column_declaration: declaration }];
  let markerMeasurements = 0;
  const counted = (...args) => {
    if (args[3] === 'paragraph-marker') markerMeasurements++;
    return measure(...args);
  };
  const build = () =>
    measureColumnContent(
      { format: 'hwpx', paragraphs: [paragraph] },
      { x: 0, y: 0, width: 380, height: 500 },
      flows,
      counted,
      100,
      { paragraphMarkers: true },
    );
  const measured = build();
  assert.equal(measured.state, 'measured');
  const source = measured.rows.find((row) => row.paragraphSource);
  let unit = 0;
  while (unit < paragraph.text.length) {
    const row = measured.measureRow({ ...source, startUnit: unit }, 180);
    assert(row.endUnit > unit);
    unit = row.endUnit;
  }
  assert.equal(markerMeasurements, 1);
  measured.measureRow(source, 160);
  assert.equal(markerMeasurements, 2);
  paragraph.paragraphShape.heading.placement = placement('RIGHT');
  const fresh = build();
  assert.equal(
    fresh.measureRow(
      fresh.rows.find((row) => row.paragraphSource),
      180,
    ).numberPrefix.offset,
    20,
  );
  assert.equal(markerMeasurements, 3);
});

test('signed marker width correction keeps the stored glyph anchor and body gap in both formats', () => {
  for (const format of ['hwpx', 'hwp5'])
    for (const [alignment, factor] of [
      ['LEFT', 0],
      ['CENTER', 0.5],
      ['RIGHT', 1],
    ]) {
      const raw =
        format === 'hwp5'
          ? {
              attributes: ['LEFT', 'CENTER', 'RIGHT'].indexOf(alignment) | 8 | 16,
              width_adjustment: -50,
              text_distance: 750,
              char_shape_id: 0xffffffff,
            }
          : placement(alignment, {
              use_instance_width: false,
              width_adjust: -50,
              offset_type: 'HWPUNIT',
              text_offset: 750,
            });
      const shape =
        format === 'hwp5'
          ? {
              spacingFormat: 'hwp5',
              alignment: 0,
              headingKind: 3,
              headingId: 1,
              headingMarker: 0x2605,
              headingPlacement: raw,
            }
          : {
              spacingFormat: 'hwpx',
              alignment: 1,
              heading: { kind: 'bullet', marker: 0x2605, placement: raw },
            };
      const paragraph = p({ text: 'x', paragraphShape: shape });
      const plan = paragraphMarkerPlan(paragraph, 180, measure);
      assert(plan, format + ' ' + alignment);
      assert.equal(plan.prefix.text, '★');
      assert(Math.abs(plan.prefix.offset - (-2 / 3) * factor) < 1e-9);
      assert(Math.abs(plan.prefix.width - (20 - 2 / 3)) < 1e-9);
      assert(Math.abs(plan.following.x - (20 - 2 / 3)) < 1e-9);
      const calls = [];
      const ctx = {
        font: 'initial',
        fillStyle: 'black',
        save() {},
        restore() {},
        translate(x) {
          calls.push(x);
        },
        scale() {},
        measureText: () => ({ width: 10 }),
        fillText() {},
      };
      paintNumberPrefix(
        ctx,
        { x: 0, y: 0, textTop: 0, numberPrefix: plan.prefix },
        0,
        paragraph,
        () => '10px serif',
        0,
      );
      assert(Math.abs(calls[0] - plan.prefix.offset) < 1e-9);
      if (format === 'hwpx') {
        paragraph.paragraphShape.heading.placement.width_adjust = -750;
        assert.equal(paragraphMarkerPlan(paragraph, 180, measure), null);
      }
    }
});
