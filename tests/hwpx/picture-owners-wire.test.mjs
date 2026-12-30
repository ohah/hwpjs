import test from 'node:test';
import assert from 'node:assert/strict';
import { decodePictureOwners } from '../../js/hwpx-picture-owners.mjs';
const wire = (value) => new TextEncoder().encode(JSON.stringify(value));
const row = {
  picture_node: 3,
  owner: { paragraph: 2, anchor_node: 4, anchor_unit: 0 },
  failure: null,
};
test('picture owner batch validates identities exclusive results and UTF-8 boundaries', () => {
  const source = wire([row, { picture_node: 5, owner: null, failure: 'UnsupportedPictureAnchor' }]);
  const framed = new Uint8Array(source.length + 8);
  framed.set(source, 4);
  assert.deepEqual(decodePictureOwners(framed.subarray(4, 4 + source.length))[0], {
    pictureNode: 3,
    owner: { paragraph: 2, anchorNode: 4, anchorUnit: 0 },
    error: null,
  });
  for (const invalid of [
    null,
    {},
    [row, row],
    [{ ...row, picture_node: -1 }],
    [{ ...row, failure: 'error' }],
    [{ ...row, owner: { ...row.owner, paragraph: 0 } }],
    [{ ...row, owner: null }],
    [{ ...row, owner: null, failure: '' }],
  ]) {
    assert.throws(() => decodePictureOwners(wire(invalid)), /InvalidPictureOwners/);
  }
  assert.throws(() => decodePictureOwners(new Uint8Array([0xff])), /InvalidPictureOwners/);
});
test('picture owner response rejects every truncation and unsafe numeric field', () => {
  const valid = wire([row]);
  for (let length = 0; length < valid.length; length++)
    assert.throws(
      () => decodePictureOwners(valid.subarray(0, length)),
      /InvalidPictureOwners/,
      `length ${length}`,
    );
  for (const value of [-1, 0.5, 0x100000000, Number.MAX_SAFE_INTEGER, '1', true, null]) {
    assert.throws(
      () => decodePictureOwners(wire([{ ...row, picture_node: value }])),
      /InvalidPictureOwners/,
    );
    for (const field of ['paragraph', 'anchor_node', 'anchor_unit']) {
      assert.throws(
        () => decodePictureOwners(wire([{ ...row, owner: { ...row.owner, [field]: value } }])),
        /InvalidPictureOwners/,
      );
    }
  }
  assert.deepEqual(decodePictureOwners(wire([])), []);
  assert.equal(
    decodePictureOwners(
      wire([
        {
          ...row,
          picture_node: 0xffffffff,
          owner: { paragraph: 0xffffffff, anchor_node: 0xffffffff, anchor_unit: 0xffffffff },
        },
      ]),
    )[0].owner.anchorUnit,
    0xffffffff,
  );
});

test('picture owner keeps its legacy result when optional image source data is invalid', () => {
  const image_source = {
    state: 'observed',
    image_node: 6,
    resource_id: 'image2',
    bright_raw: '70',
    contrast_raw: '-50',
    effect_raw: 'GRAY_SCALE',
    alpha_raw: '0',
    unknown_attributes: 0,
    effects_state: 'empty',
    border_state: 'absent',
  };
  const [observed, invalid] = decodePictureOwners(
    wire([
      { ...row, image_source },
      { ...row, picture_node: 7, image_source: { ...image_source, bright_raw: 70 } },
    ]),
    { includeImageSource: true },
  );
  assert.equal(decodePictureOwners(wire([{ ...row, image_source }]))[0].imageSource, undefined);
  assert.equal(observed.imageSource.brightRaw, '70');
  assert.equal(observed.imageSource.borderState, 'absent');
  assert.deepEqual(invalid.owner, observed.owner);
  assert.equal(invalid.error, null);
  assert.deepEqual(invalid.imageSource, {
    state: 'unsupported',
    reason: 'InvalidPictureImageSource',
  });
});

test('a picture hairline carries canonical RGB without changing legacy owner rows', () => {
  const image = {
    state: 'observed',
    image_node: 6,
    resource_id: 'image1',
    bright_raw: null,
    contrast_raw: null,
    effect_raw: null,
    alpha_raw: null,
    unknown_attributes: 0,
    effects_state: 'absent',
    border_state: 'hairline',
    hairline_rgb: 0x123456,
  };
  const decode = (patch) =>
    decodePictureOwners(wire([{ ...row, image_source: { ...image, ...patch } }]), {
      includeImageSource: true,
    })[0];
  const { imageSource, owner } = decode({});
  assert.equal(imageSource.borderState, 'hairline');
  assert.equal(imageSource.hairlineRgb, 0x123456);
  assert.equal(decode({ hairline_rgb: 0 }).imageSource.hairlineRgb, 0);
  for (const patch of [
    { hairline_rgb: -1 },
    { hairline_rgb: 0x1000000 },
    { hairline_rgb: null },
    { hairline_rgb: '0' },
    { hairline_rgb: 1.2 },
    { hairline_rgb: undefined },
    { border_state: 'absent' },
    { border_state: 'unsupported' },
    { effects_state: 'unsupported' },
  ]) {
    const invalid = decode(patch);
    assert.deepEqual(invalid.owner, owner);
    assert.equal(invalid.imageSource.reason, 'InvalidPictureImageSource');
  }
});

test('그림의 회전 설정이 빠지거나 잘못된 경우에도 소속과 기존 그림 속성을 유지한다', () => {
  const turn = { angle: 90, rotate_image: true, current: [400, 600], center: [300, 200] };
  const decode = (quarter_turn) =>
    decodePictureOwners(
      wire([
        {
          ...row,
          image_source: {
            state: 'observed',
            image_node: 8,
            resource_id: 'image1',
            bright_raw: null,
            contrast_raw: null,
            effect_raw: null,
            alpha_raw: null,
            unknown_attributes: 0,
            effects_state: 'empty',
            border_state: 'absent',
            quarter_turn,
          },
        },
      ]),
      { includeImageSource: true },
    )[0];
  const before = decode(undefined);
  assert.equal(before.imageSource.state, 'observed');
  assert.deepEqual(decode(turn).imageSource.quarterTurn, {
    angle: 90,
    rotateImage: true,
    current: [400, 600],
    center: [300, 200],
  });
  assert.equal(decode({ ...turn, rotate_image: false }).imageSource.quarterTurn.rotateImage, false);
  for (const patch of [
    { angle: 180 },
    { rotate_image: 1 },
    { current: [5, -1] },
    { center: [4, 0x100000000] },
    { center: [100] },
    { current: null },
  ])
    assert.deepEqual(decode({ ...turn, ...patch }), before);
});
