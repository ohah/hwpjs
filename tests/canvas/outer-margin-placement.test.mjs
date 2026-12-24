import assert from 'node:assert/strict';
import test from 'node:test';
import { placeFloatingDrawing } from '../../web/preview/drawing-placement.mjs';
import { placeFloatingPicture } from '../../web/preview/picture-placement.mjs';
import { placeFloatingTable } from '../../web/preview/table-placement.mjs';

const paper = { x: 0, y: 0, width: 59528 / 75, height: 84188 / 75 };
// What Hancom Office draws into its files as the first page is 724 pixels wide.
const thumbnail = (rectangle) => Math.round((rectangle.x / paper.width) * 724);

const picture = ({ size, offset, margins, relations = [2, 2, 0, 0] }) => ({
  geometry: {
    width: size[0],
    height: size[1],
    widthRelative: 4,
    heightRelative: 2,
    treatAsCharacter: false,
    horizontalOffset: offset[0],
    verticalOffset: offset[1],
  },
  position: { relations },
  flow: { outsideMargins: margins },
});
const column = (left, width) => ({ x: left / 75, y: 100, width: width / 75, height: 800 });
const boxes = (left, width) => {
  const box = column(left, width);
  return { paper, page: box, column: box, paragraph: box };
};

test('an object lies where Hancom Office drew it, inside the box that its margins make', () => {
  // hwp3-sample10: two pictures, seen at 113 and 151 pixels.
  const first = placeFloatingPicture(
    picture({ size: [9600, 3120], offset: [0, 0], margins: [852, 852, 852, 852] }),
    boxes(8504, 42520),
  ).rectangle;
  assert.equal(thumbnail(first), 114);
  assert.equal(first.y, 100 + 852 / 75);
  const second = placeFloatingPicture(
    picture({ size: [6236, 5772], offset: [3144, 172], margins: [852, 852, 852, 852] }),
    boxes(8504, 42520),
  ).rectangle;
  assert.equal(thumbnail(second), 152);
  // square_group_left_outer_margin: a group with a margin on its left only, seen at 430 pixels.
  const group = placeFloatingPicture(
    picture({
      size: [19052, 16440],
      offset: [29138, 2642],
      margins: [566, 0, 0, 0],
      relations: [2, 3, 0, 0],
    }),
    boxes(5669, 48190),
  ).rectangle;
  assert.equal(thumbnail(group), 430);
});

test('the box keeps its place at the other edge and in the middle', () => {
  const margins = [750, 1500, 375, 150];
  const at = (vertical, horizontal) => {
    const { x, y } = placeFloatingPicture(
      picture({
        size: [3000, 1500],
        offset: [75, 150],
        margins,
        relations: [2, 2, vertical, horizontal],
      }),
      {
        column: { x: 0, y: 0, width: 200, height: 0 },
        paragraph: { x: 0, y: 0, width: 200, height: 100 },
      },
    ).rectangle;
    return [x, y];
  };
  assert.deepEqual(at(0, 0), [1 + 10, 2 + 5]);
  assert.deepEqual(at(2, 2), [200 - 20 - 40 - 1, 100 - 2 - 20 - 2]);
  assert.deepEqual(at(1, 1), [(200 - 70) / 2 + 10 + 1, (100 - 27) / 2 + 5 + 2]);
});

test('tables, shapes and pictures follow the same rule', () => {
  const geometry = {
    width: 3000,
    height: 1500,
    width_relative: 4,
    height_relative: 2,
    treat_as_character: false,
    horizontal_offset: 750,
    vertical_offset: 1500,
  };
  const margins = [283, 850, 567, 1134];
  const box = boxes(8504, 42520);
  const expected = placeFloatingPicture(
    picture({ size: [3000, 1500], offset: [750, 1500], margins, relations: [2, 3, 0, 0] }),
    box,
  );
  assert.equal(expected.state, 'placed');
  assert.deepEqual(
    placeFloatingDrawing(
      {
        source: {
          geometry,
          position: { relations: [2, 3, 0, 0] },
          flow: { outside_margins: margins },
        },
      },
      box,
    ),
    expected,
  );
  const table = {
    sourceGeometry: {
      geometry,
      vertical_relative: 2,
      horizontal_relative: 3,
      vertical_alignment: 0,
      horizontal_alignment: 0,
      out_margin: margins,
    },
  };
  assert.deepEqual(placeFloatingTable(table, box), expected);
  // A caption beside the table widens the box.
  const captioned = placeFloatingTable(table, box, {
    margins: { left: 100, right: 0, top: 0, bottom: 0 },
  });
  assert.equal(captioned.rectangle.x, box.paragraph.x + 10 + 100);
});

test('without margins nothing moves, and unreadable ones are refused', () => {
  const plain = picture({ size: [3000, 1500], offset: [0, 0], margins: undefined });
  assert.equal(placeFloatingPicture(plain, boxes(8504, 42520)).rectangle.x, 8504 / 75);
  for (const margins of [[1, 2, 3], 'none', [0, 0, 0, NaN]])
    assert.equal(
      placeFloatingPicture({ ...plain, flow: { outsideMargins: margins } }, boxes(8504, 42520))
        .state,
      'missing_margins',
    );
});
