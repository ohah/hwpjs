import test from 'node:test';
import assert from 'node:assert/strict';
import { paginatePictureRows } from '../../web/preview/picture-page-flow.mjs';
import { previewPictureLayers } from '../../web/preview/picture-layers.mjs';
import { picturePageLineRegions } from '../../web/preview/picture-page-reservations.mjs';

test('top-bottom reservations retain explicit edge alignment through convergence', () => {
  const setting = {
    width: 15000,
    height: 22500,
    orientation: 'widely',
    gutter_type: 'left_only',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
  };
  const paragraphs = [{ section: 0, paragraph: 0, text: '\ufffc' }];
  const flows = [
    {
      section: 0,
      paragraph: 0,
      top_level: true,
      single_column: true,
      page_break: false,
      column_break: false,
    },
  ];
  const rows = [
    {
      kind: 'text',
      section: 0,
      paragraph: 0,
      text: '\ufffc',
      startUnit: 0,
      endUnit: 1,
      height: 20,
      width: 200,
    },
  ];
  const picture = {
    state: 'located',
    section: 0,
    paragraph: 0,
    anchorUnit: 0,
    pictureNode: 8,
    geometry: {
      treatAsCharacter: false,
      width: 1500,
      height: 1500,
      widthRelative: 4,
      heightRelative: 2,
      horizontalOffset: 0,
      verticalOffset: 0,
    },
    // Kept to the body and free to overlap, it sends even the empty line of its paragraph below.
    position: { relations: [2, 3, 0, 3], flags: [false, true, true] },
    flow: { textWrap: 1, textFlow: 0, outsideMargins: [0, 0, 0, 0] },
  };
  const run = (options) =>
    paginatePictureRows(rows, setting, flows, [picture], paragraphs, options);
  const before = structuredClone({ setting, paragraphs, flows, rows, picture });
  assert.equal(run().error, 'unsupported_alignment');
  for (const alignment of [3, 4]) {
    picture.position.relations[3] = alignment;
    const result = run({ edgePolicy: 'inside-start-outside-end' });
    assert.equal(result.state, 'paginated', result.error);
    assert.equal(result.pictureFlowIterations, 1);
    const reservation = result.pictureReservations[0];
    assert.equal(reservation.rectangle.x, alignment === 3 ? 20 : 200);
    assert.equal(reservation.rectangle.y, 20);
    assert.equal(result.rows[0].y, 40);
    assert.equal(result.rows[0].flowAnchorY, 20);
    const row = result.rows[0];
    assert.equal(
      picturePageLineRegions(row, row.pageOrdinal, result.pictureReservations).regions.length,
      1,
    );
    assert.equal(row.text, paragraphs[0].text);
    assert.equal(run({ edgePolicy: 'unknown' }).error, 'unsupported_alignment');
  }
  picture.position.relations[3] = 3;
  assert.deepEqual({ setting, paragraphs, flows, rows, picture }, before);
});

test('본문 아래로 나가는 문단 그림만 다음 쪽 위로 보내고 이어지는 설명문은 남긴다', () => {
  const setting = {
    width: 15000,
    height: 22500,
    orientation: 'widely',
    gutter_type: 'left_only',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
  };
  const paragraphs = ['앞', '\ufffc', '설명', '뒤'].map((text, paragraph) => ({
    section: 0,
    paragraph,
    text,
  }));
  const flows = paragraphs.map(({ section, paragraph }) => ({
    section,
    paragraph,
    top_level: true,
    single_column: true,
    page_break: false,
    column_break: false,
  }));
  const rows = paragraphs.map((p, index) => ({
    ...p,
    kind: 'text',
    startUnit: 0,
    endUnit: p.text.length,
    height: [250, 20, 20, 260][index],
    width: 200,
  }));
  const picture = {
    state: 'located',
    section: 0,
    paragraph: 1,
    transform: { identity: true },
    crop: { clip: [0, 15000, 0, 6000] },
    anchorUnit: 0,
    pictureNode: 8,
    geometry: {
      treatAsCharacter: false,
      width: 15000,
      height: 6000,
      widthRelative: 4,
      heightRelative: 2,
      horizontalOffset: 0,
      verticalOffset: 0,
    },
    position: { relations: [2, 2, 0, 0], flags: [false, true, false] },
    flow: { zOrder: 0, textWrap: 1, textFlow: 0, outsideMargins: [0, 0, 0, 0] },
  };
  const before = structuredClone({ rows, picture });
  const run = () => paginatePictureRows(rows, setting, flows, [picture], paragraphs);
  const result = run();
  assert.equal(result.state, 'paginated', result.error);
  const [reservation] = result.pictureReservations;
  assert.equal(reservation.pageOrdinal, 1);
  assert.equal(reservation.rectangle.y, result.pages[1].page.y);
  assert.deepEqual(
    result.rows.map((row) => row.pageOrdinal),
    [0, 0, 0, 2],
  );
  assert.equal(result.rows[2].y, result.pages[0].page.y + 270);
  assert.deepEqual({ rows, picture }, before);
  const content = { paragraphs, pictures: [picture] };
  const paint = (layout) =>
    previewPictureLayers(content, { ...layout, flowPictures: result.pictureReservations }, 200)
      .front;
  assert.deepEqual(
    paint(result).map(({ pageOrdinal, y }) => [pageOrdinal, y]),
    [[1, result.pages[1].page.y]],
  );
  assert.equal(
    paint({ ...result, rows: result.rows.filter((row) => row.paragraph !== 1) }).length,
    0,
  );
  picture.geometry.verticalOffset = 22;
  const shifted = run();
  assert.deepEqual(
    shifted.rows.map((row) => row.pageOrdinal),
    [0, 0, 0, 2],
  );
  assert.equal(shifted.pictureReservations[0].pageOrdinal, 1);
  assert.equal(shifted.pictureReservations[0].rectangle.y, shifted.pages[1].page.y);
  picture.geometry.verticalOffset = -22;
  const above = run();
  assert.equal(above.rows[1].pageOrdinal, 1);
  assert.equal(above.pictureReservations[0].deferredFromPreviousPage, undefined);
  assert.equal(above.pictureReservations[0].rectangle.y, above.rows[1].y - 22 / 75);
  picture.geometry.verticalOffset = 0;
  picture.geometry.height = 3750;
  assert.equal(run().pictureReservations[0].pageOrdinal, 0);
  picture.geometry.height = 6000;
  picture.position.flags[3] = true;
  assert.equal(run().pictureReservations[0].pageOrdinal, 0);
  picture.position.flags[3] = false;
  picture.position.flags[1] = false;
  assert.equal(run().pictureReservations[0].pageOrdinal, 0);
});
