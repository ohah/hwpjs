import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  printHwp5PictureSources,
  verifyPrintPicturePages,
} from '../../web/preview/print-picture-pages.mjs';

function pictureScene() {
  const picture = {
    section: 0,
    pictureNode: 14,
    recordNode: 15,
    paragraph: 0,
    anchorUnit: 2,
    owner: { anchorNode: 14, paragraph: 0, anchorUnit: 2 },
    state: 'located',
    geometry: { treatAsCharacter: false },
    flow: { textWrap: 2 },
    transform: { identity: true },
    crop: { clip: [0, 80, 0, 100], imageDimensions: [80, 100] },
    source: { border_width: 0, border_attributes: 0 },
  };
  const content = {
    format: 'hwp5',
    pictures: [picture],
    currentParagraphFlows: [{ section: 0, paragraph: 0, host: 'body', top_level: true }],
    hwp5Drawings: [
      {
        section: 0,
        componentNode: 14,
        controlNode: 13,
        hostParagraph: 0,
        anchorUnit: 2,
        source: { kind_id: 0x24706963 },
      },
    ],
    hwp5Pictures: [{ section: 0, pictureNode: 14, recordNode: 15, source: { owner_node: 13 } }],
  };
  const page = { ordinal: 0, section: 0, x: 20, y: 20, width: 100, height: 100 };
  const item = {
    picture,
    pageOrdinal: 0,
    paintPlan: { state: 'plain' },
    x: 25,
    y: 30,
    width: 40,
    height: 50,
  };
  const rectangle = { x: item.x, y: item.y, width: item.width, height: item.height };
  item.visualBounds = rectangle;
  const layout = {
    flowPictures: [
      { section: 0, pictureNode: 14, paragraph: 0, anchorUnit: 2, pageOrdinal: 0, rectangle },
    ],
  };
  return { content, picture, page, item, layout };
}

test('HWP5 picture print binds a direct body owner and one paper-contained behind paint', () => {
  const { content, picture, page, item, layout } = pictureScene();
  assert.equal(printHwp5PictureSources(content).get('0:14'), picture);
  const verify = (behind) =>
    verifyPrintPicturePages(content, [page], [{ behind, front: [] }], layout, () => ({
      width: 8,
      height: 10,
    }));
  verify([item]);
  for (const behind of [
    [],
    [item, item],
    [{ ...item, pageOrdinal: 1 }],
    [{ ...item, x: 10 }],
    [{ ...item, transform: [1, 0, 0, 1, 9, 0] }],
  ])
    assert.throws(() => verify(behind), /PrintPicturePaintIncomplete:0:14/);
  picture.crop.clip[1]++;
  assert.throws(() => verify([item]), /PrintPicturePaintIncomplete:0:14/);
});

test('HWP5 picture print refuses missing and mismatched sources', () => {
  const { content } = pictureScene();
  assert.throws(
    () => printHwp5PictureSources({ ...content, pictures: [] }),
    /PrintObjectCoverageUnverified:hwp5Pictures/,
  );
  content.hwp5Drawings[0].controlNode++;
  assert.throws(
    () => printHwp5PictureSources(content),
    /PrintObjectCoverageUnverified:hwp5Pictures/,
  );
});

test('HWP5 front picture print requires exactly one paint in the front layer', () => {
  const { content, picture, page, item, layout } = pictureScene();
  const verify = (behind, front) =>
    verifyPrintPicturePages(content, [page], [{ behind, front }], layout, () => ({
      width: 8,
      height: 10,
    }));
  for (const wrap of [0, 1]) {
    picture.flow.textWrap = wrap;
    verify([], [item]);
    assert.throws(() => verify([item], []), /PrintPicturePaintIncomplete:0:14/);
    assert.throws(() => verify([], [item, item]), /PrintPicturePaintIncomplete:0:14/);
    assert.throws(() => verify([], []), /PrintPicturePaintIncomplete:0:14/);
  }
  picture.flow.textWrap = 3;
  assert.throws(() => verify([], [item]), /PrintObjectCoverageUnverified:hwp5Pictures/);
});
