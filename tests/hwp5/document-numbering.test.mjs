import test from 'node:test';
import { retainedTextView } from '../../web/preview/text-offsets.mjs';
import { displayRunText } from '../../web/preview/text-measurement.mjs';
import { withDraftText } from '../../web/preview/draft-content.mjs';
import assert from 'node:assert/strict';
import {
  hwp5EffectivePageNumberSource,
  hwp5EffectiveSectionPageNumberSource,
  attachHwp5DocumentProperties,
} from '../../web/preview/hwp5-document-numbering.mjs';
import { planHwp5PageControls } from '../../web/preview/hwp5-page-control-plan.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
const properties = {
  source_record: 0,
  section_count: 1,
  page_start: 7,
  footnote_start: 1,
  endnote_start: 1,
  picture_start: 1,
  table_start: 1,
  equation_start: 1,
  caret_list: 0,
  caret_paragraph: 0,
  caret_character: 0,
  extra_bytes: 0,
  extra_nonzero: false,
};
const content = () => ({
  documentPropertySource: properties,
  sectionSources: [{ section: 0, flags: 0, page_start: 0 }],
  currentParagraphFlows: [{ host: 'body', section: 0, paragraph: 0 }],
  paragraphs: [{ section: 0, paragraph: 0, text: '본문' }],
});
test('empty page control results cannot hide source query failures', () => {
  const value = content();
  value.pageControlSources = [];
  value.pageControlSourceErrors = [{ section: 0, error: 'UnsupportedPageNumberControl' }];
  assert.throws(() => hwp5EffectivePageNumberSource(value), {
    message: 'IncompleteHwp5PageNumberControls',
  });
  for (const options of [{}, { pageNumbers: [7] }]) {
    assert.deepEqual(
      layoutHwp5PageContent(value, () => 8, 20000, options),
      { state: 'unavailable', error: 'IncompleteHwp5PageNumberControls' },
    );
  }
  value.pageControlSourceErrors = [];
  assert.equal(hwp5EffectivePageNumberSource(value).start_page, 7);
});
test('document numbering preserves explicit document start and section restart without defaults', () => {
  assert.equal(hwp5EffectivePageNumberSource(content()).start_page, 7);
  const restart = content();
  restart.sectionSources[0].page_start = 2;
  assert.equal(hwp5EffectivePageNumberSource(restart).start_page, 2);
  for (const patch of [{ page_start: 0 }, { section_count: 2 }, { extra_bytes: 1 }])
    assert.throws(() =>
      hwp5EffectivePageNumberSource({
        ...content(),
        documentPropertySource: { ...properties, ...patch },
      }),
    );
  const control = content();
  control.paragraphs[0].text = '\ufffc';
  assert.throws(() => hwp5EffectivePageNumberSource(control), /PageNumberControls/);
  control.paragraphs[0].structuralAnchors = [
    { kind: 'header', control_node: 1, paragraph: 0, unit: 0 },
  ];
  assert.equal(hwp5EffectivePageNumberSource(control).start_page, 7);
});
test('section flags cannot be ignored or borrowed from a master page profile for numbering', () => {
  for (const flags of [1 << 10, 1 << 16, 1 << 20, 3 << 20, 0x20000000]) {
    const value = content();
    value.sectionSources[0].flags = flags;
    assert.throws(() => hwp5EffectivePageNumberSource(value), {
      message: 'UnsupportedHwp5SectionNumbering',
    });
    assert.equal(value.sectionSources[0].flags, flags);
  }
});
test('a single first section requesting an odd page keeps the continuing document number', () => {
  const value = content();
  const section = value.sectionSources[0];
  section.flags = 1 << 21;
  assert.equal(hwp5EffectivePageNumberSource(value).start_page, 7);
  section.page_start = 2;
  assert.throws(() => hwp5EffectivePageNumberSource(value), /UnsupportedHwp5SectionNumbering/);
  assert.equal(section.flags, 1 << 21);
});
test('the first page of a section hides what its definition says', () => {
  const value = content();
  value.sectionSources[0].flags = 1 | 32;
  const source = hwp5EffectivePageNumberSource(value);
  assert.equal(source.hide_first_header, true);
  assert.equal(source.hide_first_footer, false);
  const [{ hidden }] = hwp5EffectiveSectionPageNumberSource(value).section_starts;
  assert.deepEqual(hidden, { header: true, pageNumber: true });
});
test('document properties attachment clears stale values and reports optional ABI failure', () => {
  const value = { pageAreaSources: [{}], documentPropertySource: 'stale' };
  attachHwp5DocumentProperties({ documentProperties: () => properties }, value);
  assert.equal(value.documentPropertySource, properties);
  attachHwp5DocumentProperties(
    {
      documentProperties() {
        throw new Error('Unavailable');
      },
    },
    value,
  );
  assert.equal(value.documentPropertySource, null);
  assert.equal(value.documentPropertySourceError, 'Unavailable');
  attachHwp5DocumentProperties(null, value);
  assert.equal(value.documentPropertySourceError, null);
});

test('numbering exempts exact object ownership but not unknown page controls or ambiguous anchors', () => {
  const value = content();
  value.paragraphs[0].text = '\ufffc\ufffc';
  value.hwp5Drawings = [
    {
      section: 0,
      hostParagraph: 0,
      anchorUnit: 0,
      controlNode: 4,
      componentNode: 5,
      source: { control_node: 4, component_node: 5 },
    },
  ];
  value.tables = [{ section: 0, hostParagraph: 0, anchorUnit: 1, tableNode: 8 }];
  assert.equal(hwp5EffectivePageNumberSource(value).start_page, 7);
  for (const mutate of [
    (c) => (c.paragraphs[0].text += '\ufffc'),
    (c) => (c.hwp5Drawings[0].source.control_node = 9),
    (c) => c.hwp5Drawings.push(structuredClone(c.hwp5Drawings[0])),
    (c) => (c.tables[0].anchorUnit = 0),
    (c) => (c.tables[0].section = 1),
    (c) => (c.tables[0].tableNode = -1),
    (c) =>
      (c.paragraphs[0].structuralAnchors = [
        { kind: 'header', control_node: 9, paragraph: 0, unit: 0 },
      ]),
  ]) {
    const copy = structuredClone(value);
    mutate(copy);
    assert.throws(
      () => hwp5EffectivePageNumberSource(copy),
      /PageNumberControls|NumberingObjectAnchor/,
    );
  }
});

test('stored body numbers participate in anchor coverage independently of page controls', () => {
  const value = content();
  const paragraph = value.paragraphs[0];
  paragraph.text = '그림 \ufffc';
  const number = {
    unit: 3,
    source: {
      values: { type_known: true, num: 2 },
      format: { type_known: true, raw: ['DIGIT', '', '', ''], supscript: false },
    },
  };
  paragraph.automaticNumbers = [number];
  assert.equal(hwp5EffectivePageNumberSource(value).start_page, 7);
  paragraph.automaticNumbers.push(number);
  assert.throws(() => hwp5EffectivePageNumberSource(value), {
    message: 'AmbiguousHwp5AutomaticNumberAnchor',
  });
  paragraph.automaticNumbers = [];
  assert.throws(() => hwp5EffectivePageNumberSource(value), {
    message: 'UnsupportedHwp5PageNumberControls',
  });
});

test('note and object restarts do not restart or suppress page numbering', () => {
  const paragraph = { section: 0, paragraph: 0, text: '\ufffc' };
  const row = { ...paragraph, kind: 'text', pageOrdinal: 0, startUnit: 0, endUnit: 1 };
  const control = {
    kind: 'restart',
    section: 0,
    paragraph: 0,
    unit: 0,
    control_node: 2,
    source_unit: 0,
    current_unit: 0,
    attributes: 3,
    extra_bytes: 0,
    extra_nonzero: false,
    number: 42,
    symbol: null,
    prefix: null,
    suffix: null,
    dash: null,
  };
  const plan = (patch) =>
    planHwp5PageControls([{ ...control, ...patch }], [paragraph], [row], [{ ordinal: 0 }], 7);
  for (const attributes of [1, 2, 3, 4, 5]) {
    const result = plan({ attributes });
    assert.equal(result.state, 'planned');
    assert.equal(result.pages[0].number, 7);
    assert.equal(result.pages[0].pageNumberRestarted, false);
    assert.equal(result.pages[0].hidePageNumber, false);
    assert.equal(plan({ attributes, number: 0 }).error, 'UnsupportedHwp5PageRestart');
    assert.equal(plan({ attributes, unit: 1 }).error, 'InvalidHwp5PageControlOwner');
  }
  assert.equal(plan({ attributes: 6 }).error, 'UnsupportedHwp5PageRestart');
  assert.equal(plan({ attributes: 0 }).pages[0].number, 42);
  assert.equal(plan({ attributes: 0x13 }).error, 'UnsupportedHwp5PageRestart');
  assert.equal(plan({ number: 0 }).error, 'UnsupportedHwp5PageRestart');
});

test('구역의 마지막 쪽 번호 위치는 숨김과 새 번호를 지나고 다음 위치 설정에서 바뀐다', async () => {
  const { planHwp5SectionPageControls } =
    await import('../../web/preview/hwp5-section-page-control-plan.mjs');
  const pages = [0, 1, 1, 2, 2, 3].map((section, ordinal) => ({ section, ordinal }));
  const starts = [0, 1, 2, 3].map((section) => ({ section, start: 0 }));
  const make = (page, unit, kind, attributes) => ({
    section: pages[page].section,
    paragraph: page,
    unit,
    kind,
    attributes,
    source_unit: 8 * unit,
    current_unit: 8 * unit,
    control_node: 10 * page + unit,
    extra_bytes: 0,
    extra_nonzero: false,
    number: kind === 'restart' ? 7 : null,
    symbol: null,
    prefix: null,
    suffix: null,
    dash: null,
    ...(kind === 'position' ? { symbol: 0, prefix: 0, suffix: 0, dash: 45 } : {}),
  });
  const position = make(0, 0, 'position', 5 << 8);
  const off = make(4, 0, 'position', 0);
  const controls = [
    position,
    make(0, 1, 'hide', 32),
    make(1, 0, 'restart', 0),
    make(3, 0, 'hide', 32),
    off,
  ];
  const paragraphs = pages.map(({ section, ordinal }) => ({
    section,
    paragraph: ordinal,
    text: ordinal === 0 ? '\ufffc\ufffc' : '\ufffc',
  }));
  const rows = paragraphs.map((p) => ({
    ...p,
    kind: 'text',
    pageOrdinal: p.paragraph,
    startUnit: 0,
    endUnit: p.text.length,
  }));
  const plan = () => planHwp5SectionPageControls(controls, paragraphs, rows, pages, starts, 1);
  const result = plan();
  assert.equal(result.state, 'planned', result.error);
  assert.deepEqual(
    result.pages.map((p) => p.number),
    [1, 7, 8, 9, 10, 11],
  );
  assert.deepEqual(
    result.pages.map((p) => p.pageNumberPosition),
    [null, position, position, null, off, off],
  );
  controls.pop();
  assert.deepEqual(
    plan().pages.map((p) => p.pageNumberPosition),
    [null, position, position, null, position, position],
  );
  position.unit = 2;
  assert.equal(plan().error, 'InvalidHwp5PageControlOwner');
});

test('a title mark keeps its own unit alongside an anchored form and page controls', () => {
  const value = content();
  value.paragraphs[0].text = '\ufffc \ufffc';
  value.paragraphs[0].titleMarks = [{ unit: 0 }];
  value.paragraphs[0].sourceOffsets = [
    { at: 0, source: 0 },
    { at: 1, source: 8 },
    { at: 3, source: 17 },
  ];
  const anchor = { control_node: 4, object_node: 5, paragraph: 0, source_unit: 9, current_unit: 9 };
  const source = {
    control_node: 4,
    object_node: 5,
    paragraph_node: 0,
    source_unit: 9,
    kind: 'edit',
    type_id: 1,
    secondary_type_id: 1,
    raw_length: 50,
    flags: 0,
    width: 30,
    height: 20,
    offset_x: 0,
    offset_y: 0,
    z_order: 0,
    margins: [0, 0, 0, 0],
    instance_id: 1,
    prevent_page_break: 0,
    description_bytes: null,
    common_extra_bytes: 0,
    envelope_extra_bytes: 0,
    property_bytes: 0,
    property_nodes: 0,
    other_direct_children: 0,
  };
  value.hwp5Forms = [
    { section: 0, paragraph: 0, controlNode: 4, formNode: 5, anchorUnit: 2, source, anchor },
  ];
  const before = structuredClone(value);
  for (const read of [hwp5EffectivePageNumberSource, hwp5EffectiveSectionPageNumberSource]) {
    assert.equal(read(value).start_page, 7);
    assert.deepEqual(value, before);
    for (const breakOne of [
      (c) => {
        c.hwp5Forms = [];
      },
      (c) => {
        c.hwp5Forms[0].anchor.current_unit = 0;
      },
      (c) => {
        c.hwp5Forms[0].formNode++;
      },
      (c) => c.hwp5Forms.push(c.hwp5Forms[0]),
      (c) => {
        c.paragraphs[0].titleMarks = [];
      },
      (c) => c.paragraphs[0].titleMarks.push({ unit: 0 }),
      (c) => c.paragraphs[0].titleMarks.push({ unit: 2 }),
      (c) => {
        c.paragraphs[0].titleMarks[0].unit = 1;
      },
    ]) {
      const trial = structuredClone(value);
      breakOne(trial);
      assert.throws(() => read(trial), /Anchor|UnsupportedHwp5PageNumberControls/);
    }
  }
});

test('an exact index mark stays invisible and follows editing, unknown code 22 controls stay unclassified', () => {
  const mark = new Uint8Array([22, 0, 109, 120, 100, 105, 0, 0, 0, 0, 0, 0, 0, 0, 22, 0]);
  const view = (raw) =>
    retainedTextView({
      declaredUnits: 9,
      tokens: [
        { type: 'control', startUnit: 0, code: 22, raw },
        { type: 'control', startUnit: 8, code: 13, raw: new Uint8Array([13, 0]) },
      ],
    });
  const value = content();
  Object.assign(value.paragraphs[0], view(mark));
  assert.equal(hwp5EffectivePageNumberSource(value).start_page, 7);
  const draft = withDraftText(value.paragraphs[0], '앞\ufffc');
  assert.deepEqual(draft.indexMarks, [{ unit: 1 }]);
  assert.equal(displayRunText('\ufffc', draft, 1, 'text'), '');
  for (const i of mark.keys()) {
    const changed = mark.slice();
    changed[i] ^= 1;
    const other = content();
    Object.assign(other.paragraphs[0], view(changed));
    assert.throws(() => hwp5EffectivePageNumberSource(other), /UnsupportedHwp5PageNumberControls/);
  }
});

test('a footer position paired with PAGE never starts another body number', () => {
  const value = content();
  const position = {
    section: 0,
    paragraph: 1,
    control_node: 17,
    unit: 1,
    current_unit: 8,
    source_unit: 8,
    kind: 'position',
    attributes: 0x0500,
    number: null,
    symbol: 0,
    prefix: 0,
    suffix: 0,
    dash: 45,
    extra_bytes: 0,
    extra_nonzero: false,
  };
  const area = {
    section: 0,
    kind: 'footer',
    owner_node: 11,
    list_node: 12,
    paragraph_count: 1,
    control_attributes: 0,
  };
  const flow = { section: 0, paragraph: 1, host: 'footer', parent_node: 11, list_node: 12 };
  const page = {
    unit: 0,
    numberNode: 16,
    source: { hwp5PageNumber: true },
    hwp5Source: {
      kind: 0,
      attributes: 0,
      current_unit: 0,
      paragraph: 1,
      control_node: 16,
      extra_bytes: 0,
    },
  };
  const paragraph = {
    section: 0,
    paragraph: 1,
    text: '\ufffc\ufffc',
    pageControls: [position],
    automaticNumbers: [page],
  };
  value.pageControlSources = [position];
  value.pageAreaSources = [area];
  value.currentParagraphFlows.push(flow);
  value.paragraphs.push(paragraph);
  const initial = structuredClone(value);
  assert.equal(hwp5EffectivePageNumberSource(value).page_controls, undefined);
  assert.deepEqual(hwp5EffectiveSectionPageNumberSource(value).page_controls, []);
  assert.deepEqual(value, initial);
  for (const [target, patch] of [
    [position, { attributes: 0x0400 }],
    [position, { extra_bytes: 1 }],
    [position, { unit: 0 }],
    [flow, { parent_node: 10 }],
    [area, { list_node: 10 }],
    [paragraph, { automaticNumbers: [] }],
    [page, { unit: 1 }],
    [page, { source: {} }],
    [page.hwp5Source, { kind: 1 }],
    [value, { pageAreaSources: [area, area] }],
    [value, { currentParagraphFlows: [flow, { ...flow, host: 'body' }] }],
  ]) {
    const old = { ...target };
    Object.assign(target, patch);
    assert.throws(() => hwp5EffectivePageNumberSource(value), /Hwp5/);
    Object.assign(target, old);
  }
  const body = {
    ...position,
    paragraph: 0,
    control_node: 20,
    unit: 0,
    current_unit: 0,
    source_unit: 0,
  };
  value.paragraphs[0].text = '\ufffc';
  value.pageControlSources.push(body);
  assert.deepEqual(hwp5EffectiveSectionPageNumberSource(value).page_controls, [body]);
  assert.deepEqual(hwp5EffectivePageNumberSource(value).page_controls, [body]);
});
