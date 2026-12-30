import { paintDrawingOutline } from '../../web/preview/drawing-outline-paint.mjs';
import { resolveHwpxHeaderTextboxPageField } from '../../web/preview/hwpx-header-textbox-page-field.mjs';
import {
  printHeaderTextboxPages,
  verifyPrintHeaderTextbox,
} from '../../web/preview/print-header-textbox.mjs';
import {
  printTextboxCaptionSource,
  printTextboxGlyphText,
} from '../../web/preview/print-textbox-caption.mjs';
import {
  assertPrintTextboxGlyph,
  assertPrintTextboxShade,
  indexPrintTextboxes,
} from '../../web/preview/print-textboxes.mjs';
import { indexPrintPolygons, printPolygonSources } from '../../web/preview/print-polygons.mjs';
import { createPictureBitmapDecoder } from '../../web/preview/picture-bitmap-decoder.mjs';
import { indexPrintEllipses } from '../../web/preview/print-ellipses.mjs';
import {
  indexPrintRectangles,
  printRectangleSources,
} from '../../web/preview/print-rectangles.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { selectPrintRange } from '../../web/preview/print-range.mjs';
import { fitPrintScale } from '../../web/preview/print-limits.mjs';
import { indexPrintLines, indexPrintPageScene } from '../../web/preview/print-page-scene.mjs';
import { createPrintPdf } from '../../web/preview/print-pdf.mjs';

const pages = (count, width = 794, height = 1123) =>
  Array.from({ length: count }, (_, ordinal) => ({
    section: 0,
    ordinal,
    paper: { x: 20, y: 20 + ordinal * (height + 20), width, height },
  }));
test('tall document fits independent page budgets while large sheets and total work are refused', () => {
  const result = planPrintRaster({ state: 'paginated', pages: pages(11) }, 2);
  assert.equal(result.pages.length, 11);
  assert.equal(result.maxPagePixels, 1588 * 2246);
  assert.equal(result.totalPixels, 11 * result.maxPagePixels);
  assert.throws(
    () => planPrintRaster({ state: 'paginated', pages: pages(130) }, 2),
    /PrintRasterBudgetExceeded/,
  );
  // A longer document gets smaller pages instead of none.
  assert.equal(fitPrintScale(pages(100), 2), 2);
  const scale = fitPrintScale(pages(160), 2);
  assert.ok(scale > 1.7 && scale < 2);
  assert.equal(planPrintRaster({ state: 'paginated', pages: pages(160) }, scale).pages.length, 160);
  assert.throws(
    () => planPrintRaster({ state: 'paginated', pages: pages(1, 6000, 2000) }),
    /PrintRasterBudgetExceeded/,
  );
  assert.throws(
    () => planPrintRaster({ state: 'paginated', pages: pages(501, 10, 10) }),
    /PrintPageCountBudgetExceeded/,
  );
});
test('index preserves source paint order, handles cross-page objects, and excludes gaps', () => {
  const paper = pages(3, 100, 100).map((page) => page.paper);
  const items = [
    { id: 1, y: 90, height: 145 },
    { id: 2, y: 145, height: 1 },
    { id: 3, y: 120, height: 20 },
  ];
  const scene = indexPrintPageScene(paper, [{ key: 'items', items, bounds: (item) => item }]);
  assert.equal(scene.visits, 3);
  assert.deepEqual(
    scene.pageScenes.map(({ items }) => items.map((item) => item.id)),
    [[1], [1, 2], []],
  );
  const large = Array.from({ length: 1300 }, () => ({ y: 0, height: 24000 }));
  assert.throws(
    () =>
      indexPrintPageScene(
        pages(200, 100, 100).map((p) => p.paper),
        [{ key: 'items', items: large, bounds: (item) => item }],
      ),
    /PrintSceneVisitBudgetExceeded/,
  );
});
test('print binds a direct line to one physical sheet in paint order', () => {
  const source = {
    section: 0,
    lineNode: 31,
    anchorNode: 31,
    anchorUnit: 0,
    paragraph: 2,
    state: 'located',
    endpoints: [
      [0, 0],
      [4200, 4100],
    ],
    stroke: { color: 0x1263e5, width: 850, style: 1 },
    placement: {
      geometry: { treatAsCharacter: false },
      flow: { textWrap: 3, outsideMargins: [0, 0, 0, 0] },
    },
  };
  const content = {
    format: 'hwpx',
    paragraphs: [{ section: 0, paragraph: 2, text: '\ufffc' }],
    paragraphFlows: [{ section: 0, paragraph: 2, top_level: true, host: 'body' }],
    lines: [source],
  };
  const plan = planPrintRaster({ state: 'paginated', pages: pages(2) });
  const item = { line: source, pageOrdinal: 1, origin: { x: 100, y: 1300 } };
  const layers = { behind: [], front: [item], unavailable: [] };
  assert.deepEqual(indexPrintLines(plan.pages, content, layers), [[], [item]]);
  const hwp5Line = {
    ...source,
    lineNode: 14,
    anchorNode: 13,
    rawSource: { owner_node: 12, component_node: 13, line_node: 14 },
  };
  const hwp5Content = {
    format: 'hwp5',
    paragraphs: content.paragraphs,
    currentParagraphFlows: content.paragraphFlows,
    lines: [hwp5Line],
    hwp5Drawings: [
      {
        section: 0,
        componentNode: 13,
        controlNode: 12,
        hostParagraph: 2,
        anchorUnit: 0,
        source: { kind_id: 0x246c696e },
      },
    ],
  };
  const hwp5Item = { ...item, line: hwp5Line };
  const hwp5Layers = { ...layers, front: [hwp5Item] };
  assert.deepEqual(indexPrintLines(plan.pages, hwp5Content, hwp5Layers), [[], [hwp5Item]]);
  assert.throws(
    () =>
      indexPrintLines(
        plan.pages,
        {
          ...hwp5Content,
          currentParagraphFlows: [{ ...content.paragraphFlows[0], host: 'header' }],
        },
        hwp5Layers,
      ),
    /PrintObjectCoverageUnverified:lines/,
  );
  assert.throws(
    () => indexPrintLines(plan.pages, content, { ...layers, front: [] }),
    /PrintLinePaintIncomplete/,
  );
  assert.throws(
    () =>
      indexPrintLines(plan.pages, content, {
        ...layers,
        front: [{ ...item, origin: { x: 20, y: 1300 } }],
      }),
    /PrintLineOutsidePaper:0:31/,
  );
  assert.throws(
    () => indexPrintLines(plan.pages, content, { ...layers, front: [{ ...item, pageOrdinal: 0 }] }),
    /PrintLineOutsidePaper:0:31/,
  );
  assert.throws(
    () => indexPrintLines(plan.pages, { ...content, lines: [source, { ...source }] }, layers),
    /PrintObjectCoverageUnverified:lines/,
  );
  assert.throws(
    () =>
      indexPrintLines(
        plan.pages,
        { ...content, paragraphFlows: [{ ...content.paragraphFlows[0], host: 'header' }] },
        layers,
      ),
    /PrintObjectCoverageUnverified:lines/,
  );
});

test('print accepts a bare rectangle only on its owning sheet with complete paint bounds', () => {
  const points = [
    [0, 0],
    [7500, 0],
    [7500, 3750],
    [0, 3750],
  ];
  const drawing = Object.freeze({
    section: 0,
    drawingNode: 83,
    anchorNode: 83,
    hostParagraph: 2,
    anchorUnit: 0,
    source: {
      group_context: null,
      geometry: { width: 7500, height: 3750, treat_as_character: false },
      rendering: { angle: 0, matrix: [1, 0, 0, 0, 1, 0], flip: [false, false], reverse: null },
      rendering_corners: points,
      rectangle: { points },
      paint: { shadow_type: 0, fill_node: null },
      stroke: { color: 0, width: 75, style: 3 },
      flow: { text_wrap: 3 },
    },
  });
  const content = {
    format: 'hwpx',
    drawings: [],
    rectangles: [drawing],
    paragraphs: [{ section: 0, paragraph: 2, text: '\ufffc' }],
    paragraphFlows: [{ section: 0, paragraph: 2, host: 'body', top_level: true }],
  };
  const raster = planPrintRaster({ state: 'paginated', pages: pages(2) });
  const placement = {
    drawing,
    pageOrdinal: 1,
    rectangle: { x: 100, y: 1300, width: 100, height: 50 },
    origin: { x: 100, y: 1300 },
    fill: { state: 'none' },
  };
  const empty = { behind: [], front: [], unavailable: [] };
  const expected = printRectangleSources(content);
  const index = (front) =>
    indexPrintRectangles(raster.pages, content, expected, { ...empty, front }, [], empty);
  assert.deepEqual(
    index([placement]).map((page) => page.rectangles),
    [[], [placement]],
  );
  assert.throws(() => index([]), /PrintRectanglePaintIncomplete:0:83/);
  assert.throws(() => index([placement, placement]), /PrintRectanglePaintIncomplete:0:83/);
  assert.throws(
    () =>
      index([
        { ...placement, rectangle: { ...placement.rectangle, x: 20 }, origin: { x: 20, y: 1300 } },
      ]),
    /PrintRectanglePaintIncomplete:0:83/,
  );
  assert.throws(
    () =>
      printRectangleSources({
        ...content,
        rectangles: [Object.freeze({ ...drawing, source: { ...drawing.source, text: {} } })],
      }),
    /PrintObjectCoverageUnverified:drawings/,
  );
  const patterned = Object.freeze({
    ...drawing,
    source: { ...drawing.source, paint: { shadow_type: 0, fill_node: 84 } },
  });
  const brush = {
    kind: 'win_brush',
    brush_index: 0,
    direct_children: 0,
    other_attributes: 0,
    unknown_enums: 0,
    non_six_hex_colors: 0,
    raw: ['#FFFFFF', '#000000', 'CROSS_DIAGONAL', '0'],
  };
  const withPattern = {
    ...content,
    rectangles: [patterned],
    fillBrushReports: [
      {
        section: 0,
        report: {
          brushes: [
            {
              element_index: 84,
              parent_element_index: 83,
              part_kind: 'section',
              section_ordinal: 0,
              direct_children: 1,
              other_attributes: 0,
            },
          ],
          nodes: [brush],
        },
      },
    ],
  };
  const patternedSources = printRectangleSources(withPattern);
  const fill = patternedSources.get('0:83').fill;
  assert.equal(fill.kind, 'CROSS_DIAGONAL');
  const patternedPlacement = { ...placement, drawing: patterned, fill };
  const indexPattern = (item) =>
    indexPrintRectangles(
      raster.pages,
      withPattern,
      patternedSources,
      { ...empty, front: [item] },
      [],
      empty,
    );
  assert.deepEqual(indexPattern(patternedPlacement)[1].rectangles, [patternedPlacement]);
  assert.throws(
    () => indexPattern({ ...patternedPlacement, fill: { ...fill, background: '#FFFF00' } }),
    /PrintRectanglePaintIncomplete:0:83/,
  );
});

test('print admits only a visible complete ellipse with exact source and bounded paper ink', () => {
  const source = {
    node: 52,
    sourceOnly: true,
    geometry: {
      has_arc_properties: '0',
      arc_type: 'NORMAL',
      points: [
        { x: 2250, y: 1500 },
        { x: 2250, y: 0 },
        { x: 4500, y: 1500 },
      ],
    },
    owner: { anchor_node: 52, paragraph: 3, anchor_unit: 0 },
    common: {
      group_context: null,
      geometry: {
        width: 4500,
        height: 3000,
        width_relative: 4,
        height_relative: 2,
        treat_as_character: false,
        horizontal_offset: 3750,
        vertical_offset: 8775,
      },
      position: { relations: [0, 0, 0, 0] },
      rendering: {
        angle: 0,
        matrix_error: null,
        matrix: [1, 0, 0, 0, 1, 0],
        reverse: null,
        flip: [false, false],
      },
      flow: { text_wrap: 3, z_order: 3 },
      paint: { fill_node: null, shadow_type: 0 },
      stroke: { color: 0, width: 75, style: 1 },
      stroke_error: null,
    },
  };
  const content = {
    format: 'hwpx',
    paragraphs: [{ section: 0, paragraph: 2, text: '\ufffc' }],
    paragraphFlows: [{ section: 0, paragraph: 2, host: 'body', top_level: true }],
    ellipses: [{ section: 0, source }],
  };
  const { pages: sheets } = planPrintRaster({ state: 'paginated', pages: pages(2) });
  const [firstSheet, secondSheet] = sheets;
  const host = {
    kind: 'text',
    section: 0,
    paragraph: 2,
    startUnit: 0,
    endUnit: 1,
    pageOrdinal: 1,
    x: 100,
    y: 1300,
    width: 100,
    height: 20,
    referenceBoxes: { paper: secondSheet },
  };
  const item = {
    section: 0,
    node: 52,
    paragraph: 2,
    anchorUnit: 0,
    pageOrdinal: 1,
    layer: 'front',
    zOrder: 3,
    center: [100, 1300],
    u: [30, 0],
    v: [0, 20],
    paintPlan: {
      state: 'planned',
      strokeColor: '#000000',
      lineWidth: 1,
      dash: [],
      fill: { state: 'none' },
    },
  };
  assert.deepEqual(indexPrintEllipses(sheets, content, [item], [host]), [[], [item]]);
  assert.throws(
    () => indexPrintEllipses(sheets, content, [], [host]),
    /PrintEllipsePaintIncomplete:0:52/,
  );
  assert.throws(
    () => indexPrintEllipses(sheets, content, [{ ...item, center: [50, 1300] }], [host]),
    /PrintEllipsePaintIncomplete:0:52/,
  );
  assert.throws(
    () =>
      indexPrintEllipses(sheets, content, [
        { ...item, paintPlan: { ...item.paintPlan, lineWidth: 2 } },
      ]),
    /PrintEllipsePaintIncomplete:0:52/,
  );
  assert.throws(
    () =>
      indexPrintEllipses(
        sheets,
        content,
        [{ ...item, pageOrdinal: 0, center: [100, 157] }],
        [host],
      ),
    /PrintEllipsePaintIncomplete:0:52/,
  );
  assert.throws(
    () => indexPrintEllipses(sheets, content, [{ ...item, u: [20, 0] }], [host]),
    /PrintEllipsePaintIncomplete:0:52/,
  );
  const edgeSource = {
    ...source,
    common: {
      ...source.common,
      geometry: {
        ...source.common.geometry,
        horizontal_offset: 0,
      },
    },
  };
  assert.throws(
    () =>
      indexPrintEllipses(
        [firstSheet, secondSheet],
        {
          ...content,
          ellipses: [{ section: 0, source: edgeSource }],
        },
        [{ ...item, center: [50, 1300] }],
        [host],
      ),
    /PrintEllipseOutsidePaper:0:52/,
  );
  assert.throws(
    () =>
      indexPrintEllipses(
        sheets,
        {
          ...content,
          ellipses: [
            {
              section: 0,
              source: { ...source, geometry: { ...source.geometry, has_arc_properties: '1' } },
            },
          ],
        },
        [item],
        [host],
      ),
    /PrintObjectCoverageUnverified:ellipses/,
  );
});

test('the shared preview and print decoder loads Native only for PCX and can retry', async () => {
  let attempts = 0;
  let windows = 0;
  const decode = createPictureBitmapDecoder(
    async () => {
      if (++attempts === 1) throw Error('WasmFetchFailed');
      return 'verified-module';
    },
    {
      native: async (module) => {
        assert.equal(module, 'verified-module');
        return {
          decode: () => ({ rgba: new Uint8ClampedArray([0, 0, 0, 255]), width: 1, height: 1 }),
        };
      },
      bitmap: async (input) => input,
      imageData: (rgba, width, height) => ({ rgba, width, height, call: ++windows }),
    },
  );
  const ordinary = await decode(new Uint8Array([137, 80, 78, 71]));
  assert(ordinary instanceof Blob);
  assert.equal(attempts, 0);
  const pcx = new Uint8Array([10, 5, 1, 1]);
  await assert.rejects(decode(pcx), /WasmFetchFailed/);
  const images = await Promise.all([decode(pcx), decode(pcx)]);
  assert.deepEqual(
    images.map(({ width, height, rgba, call }) => [width, height, rgba[3], call]),
    [
      [1, 1, 255, 1],
      [1, 1, 255, 2],
    ],
  );
  assert.equal(attempts, 2);
});

test('print retains open polygon ink on its own sheet and rejects unsafe joins', () => {
  const points = [
    [0, 0],
    [7500, 0],
    [4000, 3750],
  ];
  const drawing = Object.freeze({
    section: 0,
    drawingNode: 31,
    anchorNode: 31,
    hostParagraph: 2,
    anchorUnit: 0,
    source: {
      hwpxPolygon: true,
      group_context: null,
      polygon_closed: false,
      polygon_line_cap: 'butt',
      geometry: { treat_as_character: false },
      flow: { text_wrap: 3 },
      paint: { fill_node: null, shadow_type: 0 },
      stroke: { color: 0xa02070, width: 150, style: 1 },
      rendering_polygon: points,
    },
  });
  const content = {
    format: 'hwpx',
    drawings: [],
    polygons: [drawing],
    paragraphs: [{ section: 0, paragraph: 2, text: '\ufffc' }],
    paragraphFlows: [{ section: 0, paragraph: 2, top_level: true, host: 'body' }],
  };
  const expected = printPolygonSources(content);
  const { pages: sheets } = planPrintRaster({ state: 'paginated', pages: pages(2) });
  const item = { drawing, origin: { x: 100, y: 1300 }, pageOrdinal: 1, fill: { state: 'none' } };
  const index = (front) => indexPrintPolygons(sheets, expected, { behind: [], front });
  assert.deepEqual(
    index([item]).map((page) => page.front),
    [[], [item]],
  );
  assert.throws(
    () => index([{ ...item, origin: { x: 39, y: 1300 } }]),
    /PrintPolygonOutsidePaper:0:31/,
  );
  assert.throws(() => index([item, item]), /PrintPolygonPaintIncomplete:0:31/);
  assert.throws(() => index([]), /PrintPolygonPaintIncomplete:0:31/);
  assert.throws(
    () =>
      printPolygonSources({ ...content, polygonSourceErrors: [{ section: 0, drawingNode: 31 }] }),
    /PrintObjectCoverageUnverified:polygons/,
  );
});

test('print binds actual textbox glyph bounds and the complete text row to its own outline', () => {
  const drawing = {
    section: 0,
    drawingNode: 10,
    hostParagraph: 1,
    anchorUnit: 0,
    source: {
      stroke: { color: 0, width: 75, style: 1 },
      rendering_corners: [
        [0, 0],
        [7500, 0],
        [7500, 3750],
        [0, 3750],
      ],
    },
  };
  const key = '0:10';
  const expected = new Map([
    [key, { row: drawing, text: { paragraph: 2, text: 'a' }, fill: { state: 'none' } }],
  ]);
  const { pages: sheets } = planPrintRaster({ state: 'paginated', pages: pages(2) });
  const frame = { x: 100, y: 1300, width: 100, height: 50 };
  const layout = {
    section: 0,
    drawingNode: 10,
    hostParagraph: 1,
    anchorUnit: 0,
    pageOrdinal: 1,
    rectangle: frame,
    fill: { state: 'none' },
  };
  const outline = { drawing, origin: frame, zOrder: 2 };
  const row = {
    kind: 'text',
    section: 0,
    drawingNode: 10,
    paragraph: 2,
    pageOrdinal: 1,
    x: 102,
    y: 1310,
    width: 96,
    height: 15,
    text: 'a',
    startUnit: 0,
    endUnit: 1,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 8 },
    ],
  };
  const index = (rows) => indexPrintTextboxes(sheets, expected, [layout], [outline], rows);
  const scenes = index([row]);
  assert.deepEqual(scenes[0].outlines, []);
  assert.deepEqual(scenes[1].outlines, [outline]);
  assert.deepEqual(scenes[1].rows.get(row), { key, frame, part: 'text' });
  assert.throws(() => index([{ ...row, endUnit: 0 }]), /PrintTextboxPaintIncomplete:0:10/);
  assert.throws(() => index([{ ...row, pageOrdinal: 0 }]), /PrintTextboxPaintIncomplete:0:10/);
  const gradient = {
    state: 'linear_gradient',
    angle: 90,
    stops: [
      { offset: 0, color: '#ffffff' },
      { offset: 1, color: '#111111' },
    ],
  };
  expected.get(key).fill = gradient;
  const withFill = (fill) =>
    indexPrintTextboxes(sheets, expected, [{ ...layout, fill }], [outline], [row]);
  assert.deepEqual(withFill(gradient)[1].fills, [{ ...layout, fill: gradient }]);
  assert.throws(
    () => withFill({ ...gradient, stops: gradient.stops.slice().reverse() }),
    /PrintTextboxPaintIncomplete:0:10/,
  );
  assert.throws(() => withFill({ state: 'none' }), /PrintTextboxPaintIncomplete:0:10/);
  const geometry = {
    horizontalScale: 1,
    calibration: 1,
    metrics: {
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 8,
      actualBoundingBoxAscent: -1,
      actualBoundingBoxDescent: 12,
    },
  };
  assert.doesNotThrow(() => assertPrintTextboxGlyph({ key, frame }, geometry, 102, 1310));
  assert.doesNotThrow(() => assertPrintTextboxShade({ key, frame }, '#FFFFFF', 102, 1310, 8, 12));
  assert.throws(
    () => assertPrintTextboxShade({ key, frame }, '#FFFFFF', 102, 1345, 8, 12),
    /PrintTextboxShadeOutsideFrame:0:10/,
  );
  assert.throws(
    () => assertPrintTextboxGlyph({ key, frame }, { ...geometry, horizontalScale: 2 }, 190, 1310),
    /PrintTextboxGlyphOutsideFrame:0:10/,
  );
});

test('print resolves only a caption-owned figure number in the drawing caption row', () => {
  const content = { format: 'hwpx', automaticNumberErrors: [] };
  const drawing = {
    section: 0,
    source: {
      caption: {
        caption_node: 58,
        list_node: 59,
        side: 3,
        text_direction: 0,
        line_wrap: 0,
        gap: 850,
      },
    },
  };
  const paragraph = {
    section: 0,
    paragraph: 2,
    text: '그림 \ufffc 캡션',
    drawingCaption: { drawingNode: 31, captionNode: 58, listNode: 59 },
    automaticNumbers: [
      {
        unit: 3,
        source: {
          values: { raw: ['1', 'PICTURE'], type_known: true, other_attributes: 0, num: 1 },
          format: {
            raw: ['DIGIT', '', '', '', '0'],
            type_known: true,
            other_attributes: 0,
            supscript: false,
          },
        },
      },
    ],
  };
  const matched = printTextboxCaptionSource(content, drawing, [paragraph]);
  assert.deepEqual(matched?.caption.number, { unit: 3, text: '1' });
  assert.equal(printTextboxGlyphText(matched.caption, paragraph, 0, 1), '그');
  assert.equal(printTextboxGlyphText(matched.caption, paragraph, 3, 4), '1');
  assert.equal(
    printTextboxCaptionSource(content, drawing, [{ ...paragraph, automaticNumbers: [] }]),
    null,
  );
  assert.equal(printTextboxCaptionSource(content, drawing, [paragraph, paragraph]), null);
  assert.equal(
    printTextboxCaptionSource(content, drawing, [
      {
        ...paragraph,
        drawingCaption: { ...paragraph.drawingCaption, listNode: 101 },
      },
    ]),
    null,
  );
  const [number] = paragraph.automaticNumbers;
  const other = {
    ...number,
    source: { ...number.source, values: { ...number.source.values, raw: ['1', 'PAGE'] } },
  };
  assert.equal(
    printTextboxCaptionSource(content, drawing, [{ ...paragraph, automaticNumbers: [other] }]),
    null,
  );
});

test('print admits a selected header textbox only within its own table cell and header band', () => {
  const declaration = { section: 0, paragraph: 0, unit: 0, sourceElement: 12, sourceControl: 11 };
  const group = {
    section: 0,
    host: 'header',
    area: { owner_node: 12, list_node: 13, apply: 'odd' },
  };
  const owner = {
    declaration,
    declarations: [declaration],
    group,
    groups: [group],
    address: { tableNode: 16, listNode: 23 },
  };
  const area = { section: 0, pageOrdinal: 0, pageArea: 'header' };
  const layout = {
    pageAreaSelectionPolicy: 'rhwp-declaration-start',
    pages: [
      {
        section: 0,
        ordinal: 0,
        number: 1,
        hideFirstHeader: false,
        header: { x: 95, y: 103, width: 600, height: 66 },
      },
    ],
    pageAreaDeclarationPages: [{ ...declaration, pageOrdinal: 0 }],
    boxes: [{ ...area, tableNode: 16, listNode: 23, x: 95, y: 103, width: 320, height: 49 }],
  };
  const bounds = [97, 119, 231, 150];
  assert.equal(verifyPrintHeaderTextbox(owner, area, area, bounds, layout), true);
  assert.equal(verifyPrintHeaderTextbox(owner, area, area, [97, 119, 231, 153], layout), false);
  assert.equal(
    verifyPrintHeaderTextbox(owner, area, area, bounds, { ...layout, boxes: [] }),
    false,
  );
  const repeated = {
    ...layout,
    pages: [1, 2, 3].map((number, ordinal) => ({ ...layout.pages[0], number, ordinal })),
    boxes: [...layout.boxes, { ...layout.boxes[0], pageOrdinal: 2 }],
  };
  assert.deepEqual(printHeaderTextboxPages(owner, repeated), [0, 2]);
  const onThird = { ...area, pageOrdinal: 2 };
  assert.equal(verifyPrintHeaderTextbox(owner, onThird, onThird, bounds, repeated), true);
  const onSecond = { ...area, pageOrdinal: 1 };
  assert.equal(verifyPrintHeaderTextbox(owner, onSecond, onSecond, bounds, repeated), false);
  assert.equal(
    verifyPrintHeaderTextbox(owner, area, area, bounds, {
      ...layout,
      pageAreaDeclarationPages: [{ ...declaration, pageOrdinal: 1 }],
    }),
    false,
  );
});

test('a header textbox PAGE marker takes the effective number while its stored source stays intact', () => {
  const source = {
    number_node: 44,
    anchor_node: 43,
    values: { raw: ['1', 'PAGE'], num: 1, type_known: true, other_attributes: 0 },
    format: {
      raw: ['DIGIT', '', '', '', '0'],
      type_known: true,
      other_attributes: 0,
      supscript: false,
    },
  };
  const number = { numberNode: 44, anchorNode: 43, unit: 4, source };
  const paragraph = {
    drawingText: { drawingNode: 26, listNode: 39 },
    text: '쪽 1 \ufffc',
    automaticNumbers: [number],
  };
  assert.deepEqual(resolveHwpxHeaderTextboxPageField(paragraph, 10), {
    unit: 4,
    text: '10',
    number,
  });
  assert.equal(source.values.num, 1);
  assert.equal(resolveHwpxHeaderTextboxPageField({ ...paragraph, text: '쪽 1 1' }, 10), null);
  assert.equal(
    resolveHwpxHeaderTextboxPageField({ ...paragraph, automaticNumbers: [number, number] }, 10),
    null,
  );
  assert.equal(resolveHwpxHeaderTextboxPageField(paragraph, 0), null);
});

test('the observed rounded textbox follows arc tangents without changing the frame', () => {
  const source = {
    rectangle_ratio: 50,
    rectangle_ratio_invalid: false,
    group_context: null,
    text: {},
    geometry: { width: 7500, height: 3000, treat_as_character: false },
    flow: { text_wrap: 3 },
    paint: { fill_node: null },
    rendering: { matrix: [1, 0, 0, 0, 1, 0], angle: 0, flip: [false, false], reverse: null },
    rendering_corners: [
      [0, 0],
      [7500, 0],
      [7500, 3000],
      [0, 3000],
    ],
    stroke: { color: 0, width: 56, style: 1 },
  };
  const operations = [];
  const ctx = {
    save() {},
    restore() {},
    setLineDash() {},
    beginPath() {},
    moveTo(...args) {
      operations.push(args);
    },
    arcTo(...args) {
      operations.push(args);
    },
    closePath() {},
    stroke() {},
  };
  const origin = { x: 12, y: 60 };
  assert.equal(paintDrawingOutline(ctx, source, origin, 10), true);
  assert.deepEqual(operations, [
    [32, 50],
    [112, 50, 112, 90, 20],
    [112, 90, 12, 90, 20],
    [12, 90, 12, 50, 20],
    [12, 50, 112, 50, 20],
  ]);
  assert.equal(
    paintDrawingOutline(ctx, { ...source, rectangle_ratio_invalid: true }, origin),
    false,
  );
  assert.equal(paintDrawingOutline(ctx, { ...source, rectangle_ratio: 75 }, origin), false);
});

// Minimal 2 × 3 RGB JPEG for SOF geometry and binary xref checks.
const jpeg = new Blob(
  [
    Buffer.from(
      '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==',
      'base64',
    ),
  ],
  { type: 'image/jpeg' },
);
const sheet = (ordinal, widthCssPx, heightCssPx) => ({
  ordinal,
  jpeg,
  pixelWidth: 2,
  pixelHeight: 3,
  widthCssPx,
  heightCssPx,
});
const job = (...pages) => ({ kind: 'paginated-canvas-print-pages', encoding: 'jpeg', pages });
test('PDF uses ordered MediaBoxes and byte-accurate xref offsets across binary data', async () => {
  const pdf = await createPrintPdf(job(sheet(0, 800, 1200), sheet(1, 1200, 800)));
  assert.equal(pdf.type, 'application/pdf');
  const text = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  assert.match(text, /\/Count 2/);
  assert.match(text, /\/MediaBox \[0 0 600.000000 900.000000\]/);
  assert.match(text, /\/MediaBox \[0 0 900.000000 600.000000\]/);
  const offset = Number(/startxref\n(\d+)\n/.exec(text)[1]);
  const lines = text.slice(offset).split('\n');
  assert.deepEqual(lines.slice(0, 3), ['xref', '0 9', '0000000000 65535 f ']);
  for (let id = 1; id < 9; id++) {
    const object = Number(lines[id + 2].slice(0, 10));
    assert.equal(text.slice(object, object + 7), `${id} 0 obj`);
  }
});
test('PDF rejects invalid order, JPEG geometry, media size and cancellation', async () => {
  await assert.rejects(createPrintPdf(job(sheet(1, 800, 1200))), /InvalidPrintPdfPage/);
  await assert.rejects(
    createPrintPdf(job({ ...sheet(0, 800, 1200), pixelHeight: 2 })),
    /InvalidPrintPdfJpeg/,
  );
  await assert.rejects(createPrintPdf(job(sheet(0, -800, 1200))), /InvalidPrintPdfMediaBox/);
  await assert.rejects(
    createPrintPdf(job(sheet(0, 800, 1200)), { signal: AbortSignal.abort(Error('cancelled')) }),
    /cancelled/,
  );
});

test('a partial PDF numbers its pages locally but paints the original sheets in order', () => {
  const source = pages(774);
  const range = { start: 501, end: 774, total: 774 };
  const selected = selectPrintRange(source, range);
  assert.equal(selected.length, 274);
  assert.equal(selected[0].ordinal, 0);
  assert.equal(selected.at(-1).ordinal, 273);
  assert.equal(selected[0].paper, source[500].paper);
  assert.equal(selected.at(-1).paper, source[773].paper);
  assert.equal(source[500].ordinal, 500);
  const scale = fitPrintScale(selected, 2);
  const plan = planPrintRaster({ state: 'paginated', pages: selected }, scale);
  assert.equal(plan.pages.length, 274);
  assert.equal(plan.pages[0].y, source[500].paper.y);
  assert.equal(selectPrintRange(source), source);
  assert.equal(selectPrintRange(source, { ...range, start: 275 }).length, 500);
  assert.throws(
    () => selectPrintRange(source, { ...range, start: 274 }),
    /PrintPageCountBudgetExceeded/,
  );
  assert.throws(() => selectPrintRange(source, { ...range, total: 775 }), /StalePrintDocument/);
  for (const bad of [
    null,
    { start: 0 },
    { end: 500 },
    { start: 1.2 },
    { end: 775 },
    { start: NaN },
    { start: '30' },
  ])
    assert.throws(() => selectPrintRange(source, bad && { ...range, ...bad }), /InvalidPrintRange/);
  source[500].ordinal = 0;
  assert.throws(() => selectPrintRange(source, range), /InvalidPrintPageOrderOrGeometry/);
});
