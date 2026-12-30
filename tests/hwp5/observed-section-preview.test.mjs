import { hwp5SectionDisplayFlags } from '../../web/preview/hwp5-section-display-flags.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hwp5SectionExtensionSupported,
  observedSectionWithMemoStyle,
} from '../../web/preview/hwp5-section-extension-policy.mjs';

const short = {
  fileVersion: 0x05000300,
  section: 0,
  source_node: 4,
  language: 0,
  extra_nonzero: true,
  extra_bytes: 8,
  extra_raw: [0, 0, 0, 0, 1, 0, 0, 0],
  memo_shape_count: 1,
  memo_list_count: 9,
  observed_extension: null,
};
test('the observed short memo extension admits only the complete preview profile', () => {
  assert.equal(hwp5SectionExtensionSupported(short, 9), false);
  assert.equal(observedSectionWithMemoStyle(short, 9), true);
  const empty = { ...short, fileVersion: 0x05000304, memo_list_count: 0 };
  assert.equal(hwp5SectionExtensionSupported(empty, 0), false);
  assert.equal(observedSectionWithMemoStyle(empty, 0), true);
  assert.equal(observedSectionWithMemoStyle(empty, 1), false);
  assert.equal(observedSectionWithMemoStyle({ ...empty, memo_shape_count: 0 }, 0), false);
  assert.equal(observedSectionWithMemoStyle({ ...empty, fileVersion: 0x05000305 }, 0), false);
  assert.equal(observedSectionWithMemoStyle(short, 8), false);
  assert.equal(observedSectionWithMemoStyle({ ...short, memo_list_count: 0 }, 0), false);
  assert.equal(observedSectionWithMemoStyle({ ...short, fileVersion: 0x05000304 }, 9), false);
  for (const key of [
    'language',
    'extra_bytes',
    'fileVersion',
    'memo_shape_count',
    'memo_list_count',
  ])
    assert.equal(observedSectionWithMemoStyle({ ...short, [key]: short[key] + 1 }, 9), false);
  for (const index of short.extra_raw.keys()) {
    const bad = structuredClone(short);
    bad.extra_raw[index]++;
    assert.equal(observedSectionWithMemoStyle(bad, 9), false);
  }
});
test('a master page declared alongside a memo style needs its verified owner and range', () => {
  const source = {
    ...short,
    fileVersion: 0x05010001,
    flags: 0x20000000,
    extra_bytes: 17,
    memo_list_count: 0,
    extra_raw: [1, 0, 0, 0, 1, ...Array.from({ length: 12 }, () => 0)],
    observed_extension: {
      leading_count_raw: 1,
      memo_shape_id_ref: 1,
      flags_raw: 0,
      unknown_flags: 0,
      text_direction_raw: 0,
      text_direction: 'HORIZONTAL',
      text_vertical_width_head: false,
      line_number_restart_raw: 0,
      line_number_count_by: 0,
      line_number_distance_raw: 0,
      line_number_start: 0,
    },
  };
  const original = {
    sectionSources: [source],
    masterPageSources: [
      {
        section: 0,
        owner_node: 4,
        list_node: 11,
        paragraph_count: 1,
        list_attributes: 0,
        list_unknown: 0,
        width: 64000,
        height: 51000,
        text_reference: 0,
        number_reference: 0,
        extra_bytes: 16,
        extra_nonzero: false,
      },
    ],
    masterPageRanges: [{ section: 0, first: 11, end: 31, objects: true }],
  };
  const projected = { ...source, flags: 0 };
  assert.equal(hwp5SectionExtensionSupported(projected), false);
  assert.equal(observedSectionWithMemoStyle(projected, 0, original), true);
  for (const breakOne of [
    (x) => {
      x.masterPageRanges[0].first++;
    },
    (x) => {
      x.masterPageSources[0].owner_node++;
    },
    (x) => {
      x.sectionSources[0].flags = 0;
    },
    (x) => {
      x.masterPageSources = [];
    },
    (x) => {
      x.masterPageRanges = [];
    },
  ]) {
    const trial = structuredClone(original);
    breakOne(trial);
    assert.equal(observedSectionWithMemoStyle(projected, 0, trial), false);
  }
  for (const index of source.extra_raw.keys()) {
    const bad = structuredClone(projected);
    bad.extra_raw[index]++;
    assert.equal(observedSectionWithMemoStyle(bad, 0, original), false);
  }
});

test('an odd start at the first physical page cannot require an inserted page', () => {
  const odd = { section: 0, page_start: 0, flags: 2 << 20 };
  const supports = (first, rest = []) =>
    hwp5SectionDisplayFlags(first, { sectionSources: [first, ...rest] }).supported;
  assert.equal(supports(Object.freeze(odd)), true);
  assert.equal(supports({ ...odd, flags: odd.flags | 1 }), true);
  for (const extra of [
    { section: 1 },
    { page_start: 2 },
    { flags: 1 << 20 },
    { flags: 3 << 20 },
    { flags: 1 << 22 },
  ])
    assert.equal(supports({ ...odd, ...extra }), false);
  assert.equal(supports(odd, [{ section: 1 }]), false);
});

test('a counted trailing master needs the original section, lists and two disjoint ranges', () => {
  const projected = {
    ...short,
    flags: 4,
    fileVersion: 0x05010001,
    language: 1042,
    extra_bytes: 17,
    extra_raw: [1, ...Array(16).fill(0)],
    memo_shape_count: 0,
    memo_list_count: 0,
    observed_extension: {
      leading_count_raw: 1,
      memo_shape_id_ref: 0,
      flags_raw: 0,
      unknown_flags: 0,
      text_direction_raw: 0,
      text_direction: 'HORIZONTAL',
      text_vertical_width_head: false,
      line_number_restart_raw: 0,
      line_number_count_by: 0,
      line_number_distance_raw: 0,
      line_number_start: 0,
    },
  };
  const original = {
    sectionSources: [{ ...projected, flags: 0xc0000004 }],
    masterPageSources: [11, 52].map((list_node) => ({ section: 0, list_node, owner_node: 4 })),
    masterPageRanges: [
      { section: 0, first: 11, end: 94, objects: true },
      { section: 0, first: 290, end: 346, objects: true, trailingFlags: 0xc0000004 },
    ],
    masterPageSourceErrors: [],
  };
  const check = (view = projected, doc = original) => hwp5SectionExtensionSupported(view, 0, doc);
  assert.equal(check(), true);
  assert.equal(hwp5SectionExtensionSupported(projected), false);
  for (const change of [
    (x) => x.masterPageRanges.pop(),
    (x) => (x.masterPageRanges[1].first = 93),
    (x) => (x.masterPageRanges[1].end = 290),
    (x) => (x.masterPageRanges[0].first = 10),
    (x) => (x.masterPageRanges[1].trailingFlags = 0),
    (x) => x.masterPageSources[1].owner_node++,
    (x) => x.masterPageSources.pop(),
    (x) => (x.masterPageSources[1].list_node = 11),
    (x) => x.sectionSources[0].source_node++,
    (x) => x.masterPageSourceErrors.push({ section: 0 }),
  ]) {
    const bad = structuredClone(original);
    change(bad);
    assert.equal(check(projected, bad), false);
  }
  for (const k of projected.extra_raw.keys()) {
    const bad = structuredClone(projected);
    bad.extra_raw[k]++;
    assert.equal(check(bad), false);
  }
  for (const prop of ['flags', 'fileVersion', 'extra_bytes', 'memo_list_count', 'memo_shape_count'])
    assert.equal(check({ ...projected, [prop]: projected[prop] + 1 }), false);
  for (const prop of [
    'leading_count_raw',
    'memo_shape_id_ref',
    'line_number_start',
    'unknown_flags',
  ]) {
    const bad = structuredClone(projected);
    bad.observed_extension[prop]++;
    assert.equal(check(bad), false);
  }
});
