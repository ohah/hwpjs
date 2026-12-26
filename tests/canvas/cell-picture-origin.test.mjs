// 칸 안 그림이 문단 위 간격의 위에서 시작하는지 봅니다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { paragraphPictureFlow } from '../../web/preview/paragraph-picture-flow.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, String(actual));

test('a picture in a cell starts above the space of its paragraph', () => {
  // 156513948.hwpx: a picture 13657 high in a paragraph with 300 above it makes a cell of 13657.
  const place = (tableCell) => {
    const paragraph = {
        section: 0,
        paragraph: 1,
        text: '\ufffc',
        paragraphShape: { spacingFormat: 'hwpx', before: 600, alignment: 0 },
        ...(tableCell ? { tableCell } : {}),
      },
      picture = {
        section: 0,
        paragraph: 1,
        pictureNode: 5,
        anchorUnit: 0,
        state: 'located',
        geometry: {
          width: 7500,
          height: 13657,
          widthRelative: 4,
          heightRelative: 2,
          treatAsCharacter: false,
          horizontalOffset: 0,
          verticalOffset: 0,
        },
        position: { flags: [false, true, false, false], relations: [2, 3, 0, 0] },
        flow: { textWrap: 1, textFlow: 0, zOrder: 1, outsideMargins: [0, 0, 0, 0] },
        crop: { clip: [0, 7500, 0, 13657], imageDimensions: [7500, 13657] },
        transform: { flip: [false, false], angle: 0, identity: true },
      };
    const flow = paragraphPictureFlow(
      { pictures: [picture] },
      paragraph,
      300,
      0,
      () => ({ width: 0, height: 16 }),
      10,
      [],
      tableCell ? { cell: tableCell, references: {} } : null,
    );
    assert.equal(flow.pictures.length, 1);
    return flow.pictures[0].rectangle.y;
  };
  near(place({ tableNode: 2, listNode: 3 }), 0);
  near(place(undefined), 4);
});
