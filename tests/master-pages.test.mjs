import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeHwp5MasterPages } from '../js/hwp5-master-pages.mjs';
import { readHwp5MasterPages } from '../web/preview/hwp5-master-page-facts.mjs';
import { attachHwp5MasterPages } from '../web/preview/hwp5-master-page-content.mjs';
import { hwp5MasterPageProjection } from '../web/preview/hwp5-master-page-apart.mjs';
import { deflateRawSync } from 'node:zlib';
import {
  masterPageFacts,
  masterPageNumbers,
  masterPagePackage,
  readMasterPages,
  withPageNumbers,
} from '../web/preview/master-page-documents.mjs';
import { placeMasterPages } from '../web/preview/master-page-selection-hwpx.mjs';
import {
  partText,
  readPackageParts,
  textPart,
  writePackageParts,
} from '../web/preview/package-parts.mjs';

const number = (kind, type = 'DIGIT') =>
  `<hp:ctrl><hp:autoNum num="1" numType="${kind}"><hp:autoNumFormat type="${type}" userChar="" prefixChar="" suffixChar=")" supscript="0"/></hp:autoNum></hp:ctrl>`;
const lines = (...at) =>
  `<hp:linesegarray>${at.map((unit) => `<hp:lineseg textpos="${unit}" vertpos="0"/>`).join('')}</hp:linesegarray>`;
const master = (id, type, body, attributes = '') =>
  `<masterPage xmlns:hp="p" xmlns:hc="c" xmlns:hs="s" id="${id}" type="${type}" pageNumber="0" pageDuplicate="0" pageFront="0"${attributes}><hp:subList id="" textWidth="1">${body}</hp:subList></masterPage>`;
const section = (refs, hideFirst = 0) =>
  `<hs:sec xmlns:hp="p" xmlns:hs="s"><hp:p id="1"><hp:run charPrIDRef="0"><hp:secPr masterPageCnt="${refs.length}"><hp:visibility hideFirstMasterPage="${hideFirst}"/><hp:pagePr width="1" height="2"><hp:margin left="0"/></hp:pagePr>${refs.map((id) => `<hp:masterPage idRef="${id}"/>`).join('')}</hp:secPr><hp:t>본문</hp:t></hp:run></hp:p></hs:sec>`;
const text = (value) =>
  `<hp:p id="0"><hp:run charPrIDRef="3"><hp:t>${value}</hp:t></hp:run></hp:p>`;

function book(sections, masters) {
  const files = {
    'Contents/header.xml': '<hh:head/>',
    'BinData/image1.png': 'one',
    'BinData/image2.png': 'two',
  };
  sections.forEach((value, index) => (files[`Contents/section${index}.xml`] = value));
  masters.forEach((value, index) => (files[`Contents/masterpage${index}.xml`] = value));
  const items = Object.keys(files).map(
    (href) => `<opf:item id="${/([^/]+)\.\w+$/.exec(href)[1]}" href="${href}"/>`,
  );
  const spine = sections.map((_, index) => `<opf:itemref idref="section${index}"/>`);
  files['Contents/content.hpf'] =
    `<opf:package><opf:manifest>${items.join('')}</opf:manifest><opf:spine>${spine.join('')}</opf:spine></opf:package>`;
  return writePackageParts(
    Object.entries(files).map(([name, value]) => {
      const part = textPart(name, value);
      return name.endsWith('.xml')
        ? { ...part, method: 8, packed: new Uint8Array(deflateRawSync(part.packed)) }
        : part;
    }),
  );
}

test('구역마다 쓸 바탕쪽을 읽고 정하지 않은 쪽은 앞 구역의 것을 잇는다', async () => {
  const facts = masterPageFacts(
    await readMasterPages(
      book(
        [section(['e', 'o'], 1), section(['x', 'last']), section([])],
        [
          master('e', 'EVEN', text('짝')),
          master('o', 'ODD', `<hp:p id="0"><hp:run>${number('PAGE')}</hp:run></hp:p>`),
          master('x', 'ODD', '<hp:p id="0"><hp:run/></hp:p>'),
          master('last', 'LAST_PAGE', text('끝')),
        ],
      ),
    ),
  );
  const id = (key) => key?.split(' ')[0];
  assert.deepEqual(
    facts.sections.map(({ hideFirst, odd, even, extras }) => [
      hideFirst,
      id(odd),
      id(even),
      extras.map((row) => [id(row.key), row.page, row.overlaps]),
    ]),
    [
      [true, 'o', 'e', []],
      [false, 'x', 'e', [['last', 'last', false]]],
      [false, 'x', 'e', []],
    ],
  );
  const flags = Object.fromEntries(facts.masters.map((row) => [id(row.key), row]));
  assert.equal(flags.x.empty, true);
  assert.equal(flags.o.numbered, true);
  assert.equal(flags.e.numbered, false);

  const pages = [0, 0, 0, 1, 1, 1, 2].map((own, index) => ({
    section: own,
    ordinal: index,
    number: index + 1,
  }));
  const placed = placeMasterPages(facts, {}, { state: 'paginated', pages });
  assert.deepEqual(
    placed.map(({ page, keys }) => [page.ordinal, keys.map(id)]),
    // 첫 쪽은 감추고, 빈 바탕쪽은 그릴 것이 없다.
    [
      [1, ['e']],
      [2, ['o']],
      [3, ['e']],
      [5, ['last']],
    ],
  );
});

test('쪽 감추기로 바탕쪽을 감춘 쪽과 임의 쪽을 가린다', () => {
  const facts = {
    sections: [
      {
        hideFirst: false,
        odd: 'both',
        even: 'both',
        extras: [
          { key: 'third', page: 3, overlaps: true },
          { key: 'last', page: 'last', overlaps: false },
        ],
      },
    ],
    masters: ['both', 'third', 'last'].map((key) => ({ key, empty: false })),
  };
  const content = {
    paragraphs: [{ section: 0, paragraph: 7 }],
    paragraphFlows: [{ section: 0, paragraph: 7, source_node: 30, top_level: true, host: 'body' }],
    hwpxPageNumberSource: {
      sections: [
        {
          section: 0,
          controls: [{ sourceNode: 30, paragraph: 7, kind: 'hide', hideMasterPage: true }],
        },
      ],
    },
  };
  const layout = {
    state: 'paginated',
    pages: [10, 11, 12, 13].map((number, ordinal) => ({ section: 0, number, ordinal })),
    rows: [{ kind: 'text', section: 0, paragraph: 7, pageOrdinal: 1 }],
  };
  assert.deepEqual(
    placeMasterPages(facts, content, layout).map(({ number, keys }) => [number, ...keys]),
    [
      [10, 'both'],
      [12, 'both', 'third'],
      [13, 'last'],
    ],
  );
});

test('바탕쪽 하나를 그 구역의 용지에 놓인 문서로 만든다', async () => {
  const body = `<hp:p id="0"><hp:run><hp:pic><hc:img binaryItemIDRef="image2"/></hp:pic>${number('PAGE', 'ROMAN_SMALL')}</hp:run>${lines(0)}</hp:p><hp:p id="0"><hp:run><hp:t>둘</hp:t>${number('TOTAL_PAGE')}</hp:run>${lines(0, 9)}</hp:p>`;
  const source = await readMasterPages(
    book([section(['m']), section([])], [master('m', 'BOTH', body)]),
  );
  const [[key, page]] = source.masters;
  const texts = masterPageNumbers(page, { number: 4, total: 12 });
  assert.deepEqual(texts, ['iv)', '12)']);
  const parts = readPackageParts(
    await masterPagePackage(
      source,
      key,
      texts.map((value) => value.length),
    ),
  );
  assert.equal(parts.has('BinData/image1.png'), false);
  assert.equal(parts.has('BinData/image2.png'), true);
  assert.equal(parts.has('Contents/section1.xml'), false);
  assert.equal(parts.has('Contents/masterpage0.xml'), false);
  const made = await partText(parts.get('Contents/section0.xml'));
  assert.match(made, /<hp:p id="0"><hp:run charPrIDRef="0"><hp:secPr masterPageCnt="0">/);
  assert.doesNotMatch(made, /<hp:masterPage |본문|autoNum/);
  // 번호 뒤의 줄은 자리가 달라질 수 있어 줄 배치를 남기지 않는다.
  assert.equal(made.split('<hp:linesegarray>').length, 2);
  assert.equal(
    withPageNumbers([...made.matchAll(/<hp:t>[^<]*/g)].join('|'), texts),
    '<hp:t>iv)|<hp:t>둘|<hp:t>12)',
  );
});

test('HWP5 keeps body paragraphs between ordinary and last-page master ranges', () => {
  const page = { empty: false, objects: false, numbers: [] };
  const wire = {
    flags: 1 << 29,
    first_node: 4,
    end_node: 9,
    pages: [
      { ...page, side: 'both' },
      { ...page, side: 'other' },
    ],
  };
  const decode = (last_page, numbered_page) =>
    decodeHwp5MasterPages(
      new TextEncoder().encode(JSON.stringify({ ...wire, last_page, numbered_page })),
    );
  const report = decode({ first_node: 25, end_node: 42 });
  const editor = {
    sectionCount: () => 1,
    masterPages: () => report,
    masterPageSources: () => [
      {
        owner_node: 2,
        list_node: 4,
        paragraph_count: 1,
        list_attributes: 0,
        list_unknown: 0,
        width: 200,
        height: 200,
        text_reference: 0,
        number_reference: 0,
        extra_bytes: 0,
        extra_nonzero: false,
      },
    ],
  };
  const facts = readHwp5MasterPages(editor);
  const placed = placeMasterPages(
    { ...facts, masters: [...facts.masters.values()] },
    {},
    { state: 'paginated', pages: [{ section: 0 }, { section: 0 }] },
  );
  assert.deepEqual(
    placed.map((x) => x.keys),
    [['0:0'], ['0:1']],
  );
  const rows = [5, 12, 26].map((source_node, paragraph) => ({
    section: 0,
    paragraph,
    source_node,
  }));
  const input = attachHwp5MasterPages(editor, {
    paragraphs: rows,
    currentParagraphFlows: [
      { ...rows[0], host: 'master_page', list_node: 4, parent_node: 2 },
      ...rows.slice(1),
    ],
  });
  assert.deepEqual(input.masterPageSourceErrors, []);
  assert.deepEqual(hwp5MasterPageProjection(input).content.paragraphs, [rows[1]]);
  const range = { first_node: 25, end_node: 42, page_number: 2 };
  const numbered = { ...editor, masterPages: () => decode(null, range) };
  const chosen = readHwp5MasterPages(numbered);
  const pages = [11, 12, 13].map((number) => ({ section: 0, number }));
  assert.deepEqual(
    placeMasterPages(
      { ...chosen, masters: [...chosen.masters.values()] },
      {},
      { state: 'paginated', pages },
    ).map((x) => x.keys),
    [['0:0'], ['0:1'], ['0:0']],
  );
  assert.deepEqual(
    attachHwp5MasterPages(numbered, { ...input }).masterPageRanges,
    input.masterPageRanges,
  );
  assert.throws(() => decode(report.last_page, range), /InvalidHwp5MasterPages/);
  for (const page_number of [0, -1, 1.5, 0xfffffffd, '1'])
    assert.throws(() => decode(null, { ...range, page_number }), /InvalidHwp5MasterPages/);
  assert.throws(() => decode({ first_node: 7, end_node: 35 }), /InvalidHwp5MasterPages/);
  assert.throws(() => decode({ first_node: 25, end_node: 25 }), /InvalidHwp5MasterPages/);
  assert.equal(
    readHwp5MasterPages({ ...editor, masterPages: () => decode(undefined) }).masters.size,
    1,
  );
});

// No anonymous unit in the body may claim a column belonging to a master-page cell.
test('separating master pages keeps the body column between the two lists', () => {
  const flow = (paragraph, source_node, section = 0) => ({ section, paragraph, source_node });
  const rows = [flow(3, 28), flow(0, 0), flow(56, 322), flow(3, 28, 1)];
  const column = (row, node) => ({
    section: row.section,
    current_paragraph: row.paragraph,
    paragraph_node: row.source_node,
    source_node: node,
  });
  const columns = [
    column(rows[0], 32),
    column(rows[1], 94),
    column(rows[2], 326),
    column(rows[3], 32),
  ];
  const source = {
    masterPageRanges: [
      { section: 0, first: 11, end: 94, objects: true },
      { section: 0, first: 290, end: 346, objects: true },
    ],
    currentParagraphFlows: rows,
    paragraphs: rows,
    columnDisplaySources: columns,
  };
  const { content } = hwp5MasterPageProjection(source);
  assert.deepEqual(content.columnDisplaySources, [columns[1], columns[3]]);
  assert.deepEqual(content.currentParagraphFlows, [rows[1], rows[3]]);
  assert.equal(source.columnDisplaySources.length, 4);
  // A declaration outside the owning range must still reach the column validator.
  for (const change of [{ source_node: 94 }, { paragraph_node: 29 }, { current_paragraph: 5 }]) {
    const invalid = { ...columns[0], ...change };
    assert.deepEqual(
      hwp5MasterPageProjection({ ...source, columnDisplaySources: [invalid] }).content
        .columnDisplaySources,
      [invalid],
    );
  }
});
