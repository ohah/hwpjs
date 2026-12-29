import assert from 'node:assert/strict';
import test from 'node:test';
import { attachHwp5PictureTails } from '../../web/preview/hwp5-picture-tail-content.mjs';

function attach(version, patch = {}) {
  const row = {
    owner_node: 13,
    component_node: 14,
    picture_node: 15,
    border_opacity: 0,
    instance_id: 1234,
    effects_flags: 0,
    image_width: 88560,
    image_height: 44340,
    image_alpha: 0,
    extra_bytes: 0,
    ...patch,
  };
  const reads = [];
  const content = attachHwp5PictureTails(
    {
      fileVersion: () => version,
      pictureTailSources(section, layout) {
        reads.push([section, layout]);
        return [row];
      },
    },
    { hwp5Pictures: [{ section: 1, pictureNode: 14, recordNode: 15, source: { owner_node: 13 } }] },
  );
  return { ...content, reads };
}

test('5.1.0.0 preserves explicit raster dimensions and signed transparency for its picture owner', () => {
  for (const image_alpha of [0, -1]) {
    const result = attach(0x05010000, { image_alpha });
    assert.deepEqual(result.hwp5PictureTailErrors, []);
    assert.deepEqual(result.reads, [[1, 'with_alpha9']]);
    const [tail] = result.hwp5PictureTails;
    assert.deepEqual(
      [
        tail.section,
        tail.fileVersion,
        tail.layout,
        tail.component_node,
        tail.image_width,
        tail.image_height,
        tail.image_alpha,
      ],
      [1, 0x05010000, 'with_alpha9', 14, 88560, 44340, image_alpha],
    );
  }
});

test('incomplete or longer 5.1.0.0 tails and unknown versions do not trigger a fallback reader', () => {
  for (const patch of [
    { image_alpha: null },
    { image_width: null, image_height: null, image_alpha: null },
    { extra_bytes: 1 },
  ]) {
    const result = attach(0x05010000, patch);
    assert.deepEqual(result.reads, [[1, 'with_alpha9']]);
    assert.deepEqual(result.hwp5PictureTails, []);
    assert.equal(result.hwp5PictureTailErrors[0].error, 'Hwp5PictureTailLayoutMismatch');
  }
  for (const version of [0x0500ffff, 0x05010002]) {
    const result = attach(version);
    assert.deepEqual(result.reads, []);
    assert.equal(result.hwp5PictureTailErrors[0].error, 'UnselectedHwp5PictureTailVersion');
  }
});
