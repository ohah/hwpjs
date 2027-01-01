import assert from 'node:assert/strict';
import test from 'node:test';
import { DISPLAY_BOUNDS } from '../../web/preview/display-bounds.mjs';
import { paragraphNumberingLabels } from '../../web/preview/paragraph-numbering.mjs';
import { observedParagraphHeading } from '../../web/preview/paragraph-heading.mjs';
import { paragraphMarkerPlan } from '../../web/preview/paragraph-marker.mjs';

const level = (level, start, format, template) => ({ level, start, format, template });
const section = (section, outline = 2, controls_complete = true) => ({
  section,
  outline,
  controls_complete,
});
const row = (section, paragraph, kind, level = 0, id = 0, host = 'body') => ({
  section,
  paragraph,
  host,
  selectionOwner: `section:${section}:${host}`,
  paragraphShape: { heading: { kind, id, level } },
  text: '999. Text resembling a list label',
});
const definitions = [
  {
    id: 2,
    start: 7,
    levels: [level(1, 7, 'DIGIT', '제^1장 '), level(2, 3, 'ROMAN_SMALL', '(^2)')],
  },
  { id: 3, start: 1, levels: [level(1, 1, 'DIGIT', '^1.')] },
];

function read(rows, sections = [section(0)], resources = definitions, fields = {}) {
  const content = {
    format: 'hwpx',
    totalParagraphs: rows.length,
    paragraphs: rows,
    paragraphFlows: rows,
    ...fields,
  };
  return Object.fromEntries(
    [...paragraphNumberingLabels(content, { definitions: resources, sections })].map(
      ([key, value]) => [key, value.text],
    ),
  );
}

test('개요와 구역의 번호 참조가 모두 0일 때 첫 수준에 기본 번호 자리만 둔다', () => {
  const paragraphs = [
    row(0, 0, 'outline'),
    row(0, 1, 'outline', 1),
    row(0, 2, 'number'),
    row(0, 3, 'outline', 0, 0, 'table_cell'),
    row(0, 4, 'outline', 0, 9),
  ];
  const sections = [section(0, 0)];
  const expected = { '0:0': '1.', '0:3': '2.' };
  assert.deepEqual(read(paragraphs, sections, []), expected);
  assert.deepEqual(read(paragraphs, sections), expected);
  assert.deepEqual(read(paragraphs, [section(0, 9)]), {});
  assert.deepEqual(read(paragraphs, [section(0, 0, false)]), {});
  const labels = paragraphNumberingLabels(
    { format: 'hwpx', totalParagraphs: 5, paragraphs, paragraphFlows: paragraphs },
    { definitions: [], sections },
  );
  const paragraph = { ...paragraphs[3], numberingLabel: labels.get('0:3') };
  const { prefix, first, following } = paragraphMarkerPlan(paragraph, 200, () => ({
    em: 9.7,
    width: 7.5,
    height: 10,
  }));
  assert.equal(prefix.text, '2.');
  assert.equal(prefix.width, 15);
  assert.equal(following.x - first.x, 15);
});

test('긴 문서의 일반 문단과 표 셀을 건너뛰어도 정의별 번호와 고정 기호가 이어진다', () => {
  const paragraphs = Array.from({ length: 20003 }, (_, paragraph) => ({
    section: 0,
    paragraph,
    host: 'body',
  }));
  const last = paragraphs.length - 1;
  paragraphs[0] = row(0, 0, 'number', 0, 3);
  paragraphs[last - 1] = row(0, last - 1, 'number', 0, 4);
  paragraphs[last] = row(0, last, 'number', 0, 3, 'table_cell');
  const resources = [...definitions, { id: 4, start: 1, levels: [level(1, 1, 'DIGIT', '-')] }];
  const expected = { '0:0': '1.', '0:20001': '-', '0:20002': '2.' };
  assert.deepEqual(read(paragraphs, [section(0)], resources), expected);
  const flows = paragraphs.slice().reverse();
  assert.deepEqual(read(paragraphs, [section(0)], resources, { paragraphFlows: flows }), expected);
  flows[20] = flows[21];
  assert.deepEqual(read(paragraphs, [section(0)], resources, { paragraphFlows: flows }), {});
  assert.deepEqual(read(paragraphs, [section(0)], resources, { limited: true }), {});
  const hwp = {
    format: 'hwp5',
    sectionSources: [{ section: 0, numbering_id: 3 }],
    pageControlSources: [],
    pageControlSourceErrors: [],
    currentParagraphFlows: paragraphs,
    paragraphs,
    totalParagraphs: paragraphs.length,
  };
  for (const i of [0, last - 1, last]) {
    paragraphs[i].paragraphShape = {
      headingKind: 2,
      headingLevel: 0,
      headingId: i === last - 1 ? 4 : 3,
    };
  }
  const source = [3, 4].map((id) => ({
    id,
    start: 1,
    levels: [{ start: 1, attributes: 0, template: id === 3 ? '^1.' : '-' }],
  }));
  const labels = paragraphNumberingLabels(hwp, source);
  assert.deepEqual(Object.fromEntries([...labels].map(([k, v]) => [k, v.text])), expected);
});

test('번호 서식을 펼친 합계가 표시 한도를 넘으면 앞부분만 남기지 않는다', () => {
  const template = '-'.repeat(500);
  const count = DISPLAY_BOUNDS.maxUnits / template.length;
  const paragraphs = Array.from({ length: count }, (_, i) => row(0, i, 'number', 0, 2));
  const resources = [{ id: 2, start: 1, levels: [level(1, 1, 'DIGIT', template)] }];
  assert.equal(read(paragraphs, [section(0)], resources)[`0:${count - 1}`], template);
  paragraphs.push(row(0, count, 'number', 0, 2));
  assert.deepEqual(read(paragraphs, [section(0)], resources), {});
});

test('honors matching definition and level starts, resets descendants and preserves the exact template', () => {
  assert.deepEqual(
    read([
      row(0, 0, 'outline'),
      row(0, 1, 'outline', 1),
      row(0, 2, 'outline', 1),
      row(0, 3, 'none'),
      row(0, 4, 'outline'),
      row(0, 5, 'outline', 1),
    ]),
    { '0:0': '제7장 ', '0:1': '(iii)', '0:2': '(iv)', '0:4': '제8장 ', '0:5': '(iii)' },
  );
});

test('counts every definition on its own, across sections, plain paragraphs and other lists', () => {
  const outlines = [row(0, 0, 'outline'), row(1, 1, 'outline'), row(1, 2, 'outline', 1)];
  assert.deepEqual(read(outlines, [section(0), section(1)]), {
    '0:0': '제7장 ',
    '1:1': '제8장 ',
    '1:2': '(iii)',
  });
  assert.deepEqual(read(outlines, [section(0), section(1, 3)]), { '0:0': '제7장 ', '1:1': '1.' });
  assert.deepEqual(
    read([row(0, 0, 'number', 0, 3), row(0, 1, 'number', 0, 2), row(0, 2, 'number', 0, 3)]),
    { '0:0': '1.', '0:1': '제7장 ', '0:2': '2.' },
  );
  assert.deepEqual(
    read([row(0, 0, 'number', 0, 3), row(1, 1, 'number', 0, 3)], [section(0), section(1)]),
    { '0:0': '1.', '1:1': '2.' },
  );
  // 시험지의 문항 번호처럼 사이에 보기가 끼어도 이어 센다.
  assert.deepEqual(
    read([row(0, 0, 'number', 0, 3), row(0, 1, 'none'), row(0, 2, 'number', 0, 3)]),
    { '0:0': '1.', '0:2': '2.' },
  );
});

test('같은 번호 정의를 쓰는 본문 개요와 셀 번호는 종류를 유지하고 순번을 공유한다', () => {
  const rows = [
    row(0, 0, 'outline'),
    row(0, 1, 'outline', 1),
    row(0, 2, 'number', 0, 2, 'table_cell'),
    row(0, 3, 'outline', 1),
    row(0, 4, 'number', 0, 2, 'header'),
    row(0, 5, 'number', 0, 3),
    row(0, 6, 'outline'),
  ];
  const expected = [
    ['outline', '제7장 '],
    ['outline', '(iii)'],
    ['number', '제8장 '],
    ['outline', '(iii)'],
    ['number', '제7장 '],
    ['number', '1.'],
    ['outline', '제9장 '],
  ];
  for (const format of ['hwpx', 'hwp5']) {
    const binary = format === 'hwp5';
    const paragraphs = rows.map((p) => {
      const { kind, level, id } = p.paragraphShape.heading;
      return binary
        ? {
            ...p,
            paragraphShape: {
              headingKind: kind === 'outline' ? 1 : 2,
              headingLevel: level,
              headingId: id,
            },
          }
        : p.host === 'table_cell'
          ? { ...p, tableCell: { tableNode: 51, listNode: 58 } }
          : p;
    });
    const content = {
      format,
      paragraphs,
      totalParagraphs: paragraphs.length,
      ...(binary
        ? {
            currentParagraphFlows: rows,
            pageControlSources: [],
            pageControlSourceErrors: [],
            sectionSources: [{ section: 0, numbering_id: 2 }],
          }
        : {
            paragraphFlows: rows
              .map((p) => (p.host === 'table_cell' ? { ...p, host: 'other', top_level: false } : p))
              .reverse(),
          }),
    };
    const source = binary
      ? definitions.map((d) => ({
          ...d,
          levels: d.levels.map((l) => ({
            ...l,
            attributes: l.format === 'ROMAN_SMALL' ? 3 << 5 : 0,
          })),
        }))
      : { definitions, sections: [section(0)] };
    const labels = paragraphNumberingLabels(content, source);
    assert.deepEqual(
      paragraphs.map((p) => {
        const label = labels.get('0:' + p.paragraph);
        const heading = observedParagraphHeading(format, p.paragraphShape, label);
        return [heading.kind, heading.text];
      }),
      expected,
      format,
    );
  }
});

test('HWPX의 다른 목록 중 표 셀 소속이 확인된 문단만 본문과 이어 센다', () => {
  const rows = [
    row(0, 0, 'outline'),
    row(0, 1, 'number', 1, 2, 'other'),
    row(0, 2, 'number', 1, 2, 'other'),
    row(0, 3, 'outline', 1),
  ];
  const flows = rows.map((p) => ({ ...p, top_level: p.host === 'body' }));
  rows[1].tableCell = { tableNode: 51, listNode: 58 };
  assert.deepEqual(read(rows, [section(0)], definitions, { paragraphFlows: flows }), {
    '0:0': '제7장 ',
    '0:1': '(iii)',
    '0:2': '(iii)',
    '0:3': '(iv)',
  });
});

test('counts cells with the body, other lists apart, and withholds unknown restarts and starts', () => {
  const rows = [
    row(0, 0, 'outline'),
    row(0, 1, 'outline', 0, 0, 'table_cell'),
    row(0, 2, 'outline'),
    row(0, 3, 'number', 0, 3),
    row(0, 4, 'outline', 0, 0, 'header'),
  ];
  assert.deepEqual(read(rows), {
    '0:0': '제7장 ',
    '0:1': '제8장 ',
    '0:2': '제9장 ',
    '0:3': '1.',
    '0:4': '제7장 ',
  });
  assert.deepEqual(read(rows, [section(0, 2, false)]), {});
  assert.deepEqual(read(rows, [section(0)], definitions, { totalParagraphs: 6 }), {});
  assert.deepEqual(read([row(0, 0, 'outline'), row(0, 2, 'outline')]), {});
  assert.deepEqual(
    read(
      [row(0, 0, 'outline')],
      [section(0)],
      [{ id: 2, start: 9, levels: [level(1, 7, 'DIGIT', '^1.')] }],
    ),
    {},
  );
  assert.deepEqual(
    read(
      [row(0, 0, 'number', 0, 2)],
      [section(0)],
      [{ id: 2, start: 0, levels: [level(1, 7, 'DIGIT', '^1.')] }],
    ),
    { '0:0': '7.' },
  );
});

test('counts a level whose ancestors are missing but shows only the numbers it knows', () => {
  const levels = [level(1, 1, 'DIGIT', '^1.'), level(2, 1, 'DIGIT', '^x')];
  const rows = [
    row(0, 0, 'outline', 1),
    row(0, 1, 'outline'),
    row(0, 2, 'outline', 1),
    row(0, 3, 'outline'),
  ];
  assert.deepEqual(read(rows, [section(0)], [{ id: 2, start: 1, levels }]), {
    '0:1': '1.',
    '0:3': '2.',
  });
  // 앞 수준의 번호는 그 수준의 모양으로 쓴다.
  levels[1] = level(2, 1, 'ROMAN_SMALL', '^1.^2');
  assert.deepEqual(read(rows, [section(0)], [{ id: 2, start: 1, levels }]), {
    '0:1': '1.',
    '0:2': '1.i',
    '0:3': '2.',
  });
  levels[1] = level(2, 1, 'ROMAN_SMALL', '(^2)');
  assert.deepEqual(read(rows, [section(0)], [{ id: 2, start: 1, levels }]), {
    '0:0': '(i)',
    '0:1': '1.',
    '0:2': '(i)',
    '0:3': '2.',
  });
  // 번호 자리 없이 기호만 적은 서식.
  levels[1] = level(2, 1, 'DIGIT', '–');
  assert.equal(read(rows, [section(0)], [{ id: 2, start: 1, levels }])['0:2'], '–');
  levels[1] = level(2, 1, 'DIGIT', '^1.^2');
  assert.deepEqual(read(rows, [section(0)], [{ id: 2, start: 1, levels }]), {
    '0:1': '1.',
    '0:2': '1.1',
    '0:3': '2.',
  });
});

test('computes HWP5 level paths and reads the number shape bits', () => {
  const paragraphs = [0, 1, 2].map((paragraph) => ({
    section: 0,
    paragraph,
    host: 'body',
    selectionOwner: 'section:0:body',
    paragraphShape: { headingKind: 2, headingId: 1, headingLevel: paragraph === 0 ? 0 : 1 },
  }));
  const content = {
    format: 'hwp5',
    totalParagraphs: 3,
    paragraphs,
    currentParagraphFlows: paragraphs,
    sectionSources: [{ section: 0, numbering_id: 0 }],
    pageControlSourceErrors: [],
    pageControlSources: [{ section: 0, kind: 'restart', attributes: 0, extra_nonzero: false }],
  };
  const resource = {
    id: 1,
    start: 4,
    levels: [
      { start: 4, attributes: 12, template: '^1.' },
      { start: 2, attributes: 12, template: '^N' },
    ],
  };
  const labels = paragraphNumberingLabels(content, [resource]);
  assert.equal(labels.get('0:0').text, '4.');
  assert.equal(labels.get('0:1').text, '4.2.');
  assert.equal(labels.get('0:2').text, '4.3.');
  assert.deepEqual(
    observedParagraphHeading('hwp5', paragraphs[1].paragraphShape, labels.get('0:1')),
    {
      state: 'available',
      kind: 'number',
      text: '4.2.',
      provenance: 'hwp5-numbering',
    },
  );
  // ^N은 십진수 경로만 확인했다.
  resource.levels[1].attributes = 0x10c;
  assert.deepEqual([...paragraphNumberingLabels(content, [resource]).keys()], ['0:0']);
  for (const [code, text] of [
    [1, '②'],
    [2, 'II'],
    [3, 'ii'],
    [4, 'B'],
    [5, 'b'],
    [8, '나'],
  ]) {
    resource.levels[1] = { start: 2, attributes: 12 | (code << 5), template: '^2' };
    assert.equal(paragraphNumberingLabels(content, [resource]).get('0:1').text, text);
  }
  resource.levels[1].attributes = 0x20c;
  assert.equal(paragraphNumberingLabels(content, [resource]).get('0:1'), undefined);
  content.pageControlSources[0].attributes = 6;
  assert.equal(paragraphNumberingLabels(content, [resource]).size, 0);
});

test('HWP5 outline counters carry across explicit equal section references with local paragraph ordinals', () => {
  const paragraphs = [0, 1].map((section) => ({
    section,
    paragraph: 0,
    host: 'body',
    selectionOwner: `section:${section}:body`,
    paragraphShape: { headingKind: 1, headingId: 0, headingLevel: 0 },
  }));
  const content = {
    format: 'hwp5',
    totalParagraphs: 2,
    paragraphs,
    currentParagraphFlows: paragraphs,
    sectionSources: [
      { section: 0, numbering_id: 2 },
      { section: 1, numbering_id: 2 },
    ],
    pageControlSourceErrors: [],
    pageControlSources: [],
  };
  const resource = { id: 2, start: 0, levels: [{ start: 1, attributes: 12, template: '제^1장' }] };
  assert.deepEqual(
    [...paragraphNumberingLabels(content, [resource])],
    [
      ['0:0', { kind: 'outline', text: '제1장' }],
      ['1:0', { kind: 'outline', text: '제2장' }],
    ],
  );
  content.sectionSources[1].numbering_id = 3;
  assert.deepEqual(
    [...paragraphNumberingLabels(content, [resource, { ...resource, id: 3 }]).values()],
    [
      { kind: 'outline', text: '제1장' },
      { kind: 'outline', text: '제1장' },
    ],
  );
  for (const section of content.sectionSources) section.numbering_id = 0;
  assert.deepEqual(
    [...paragraphNumberingLabels(content, [resource]).values()].map((v) => v.text),
    ['1.', '2.'],
  );
});
