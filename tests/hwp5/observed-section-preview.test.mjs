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
