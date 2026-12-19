import { withPrintFormulaResults } from './print-hwp5-formula-results.mjs';
import { createHostEpochReaders, HOST_EPOCH_KEYS } from './host-epoch-readers.mjs';
import { createDocumentOutputRenderer } from './renderer.mjs';

import { planPrintRaster } from './print-raster-plan.mjs';
import { assertPrintDrawingRoots, printLineSources } from './print-page-scene.mjs';
import { printHwp5PictureSources } from './print-picture-pages.mjs';
import { printEllipseSources } from './print-ellipses.mjs';
import { printRectangleSources } from './print-rectangles.mjs';
import { printPolygonSources } from './print-polygons.mjs';
import { printEquationSources } from './print-equations.mjs';
import { printChartSources } from './print-charts.mjs';
import { printCheckBoxSources } from './print-checkboxes.mjs';
import { printTextboxSources } from './print-textboxes.mjs';
import { printGroupSource } from './print-groups.mjs';
import { selectFrontGroupPicture } from './front-group-picture.mjs';

const MAX_ENCODED_BYTES = 48 * 1024 * 1024;
const DEADLINE_MS = 30000;
const activeEditors = new WeakSet();

function assertOutputContent(content) {
  if (
    !content ||
    !['hwpx', 'hwp5'].includes(content.format) ||
    content.window ||
    content.viewKind ||
    content.limited ||
    !Array.isArray(content.paragraphs) ||
    content.paragraphs.length !== content.totalParagraphs ||
    content.paragraphs.some((paragraph) => paragraph.clipped)
  )
    throw Error('IncompletePrintSnapshot');
  const charts = printChartSources(content);
  // Keep document output inside verified source and paint coverage.
  for (const key of ['curves', 'oles', 'hwp5Memos', 'equationErrors']) {
    if (content[key]?.length && !(key === 'oles' && charts.length && content.format === 'hwpx'))
      throw Error(`PrintObjectCoverageUnverified:${key}`);
  }
  printEquationSources(content);
  printCheckBoxSources(content);
  const nested = selectFrontGroupPicture(content, { allowTextbox: true })?.textboxes;
  const textboxes = printTextboxSources(content, nested);
  const group = printGroupSource(content);
  const rectangles = group
    ? new Map([[`${group.rectangle.section}:${group.rectangle.drawingNode}`, { fill: group.fill }]])
    : printRectangleSources(content, textboxes);
  const lines = group
    ? new Map(group.line ? [[`${group.line.section}:${group.line.lineNode}`, group.line]] : [])
    : printLineSources(content);
  const ellipses = printEllipseSources(content);
  const polygons = printPolygonSources(content);
  const pictures = printHwp5PictureSources(content, group?.picture);
  assertPrintDrawingRoots(
    content,
    group ? new Map() : lines,
    group ? new Map() : rectangles,
    ellipses,
    polygons,
    group?.textboxes.length ? new Map() : textboxes,
    pictures,
    charts.map(({ root }) => root),
    group?.root,
  );
  return { lines, rectangles, ellipses, polygons, textboxes, charts };
}

function assertPaintCoverage(content, pictures) {
  for (const { section, pictureNode } of content.pictures ?? []) {
    if (!pictures.has(`${section}:${pictureNode}`))
      throw Error(`PrintPicturePaintIncomplete:${section}:${pictureNode}`);
  }
}

function assertTableCoverage(borders) {
  if (borders.proxy || borders.unavailableCount || borders.paintFailureCount)
    throw Error(
      `PrintTablePaintIncomplete:${borders.proxy}:${borders.unavailableCount}:${borders.paintFailureCount}`,
    );
}

/** Render one ordered raster job. All page blobs remain private until the last fence check. */
export async function capturePrintPages(
  editor,
  document,
  { signal, scale = 1, encoding = 'png' } = {},
  environment = {},
  referenceCanvas = null,
) {
  if (!['png', 'jpeg'].includes(encoding)) throw Error('InvalidPrintEncoding');
  const type = `image/${encoding}`;
  const realm = document.defaultView;
  if (!realm || !document.fonts || typeof realm.OffscreenCanvas !== 'function')
    throw Error('PrintCanvasHostUnavailable');
  if (activeEditors.has(editor)) throw Error('PrintJobAlreadyActive');
  activeEditors.add(editor);
  const stop = new AbortController();
  const cancel = () => stop.abort(signal.reason);
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  const deadline = realm.setTimeout(() => stop.abort(Error('PrintDeadlineExceeded')), DEADLINE_MS);
  let renderer, pageCanvas, unsubscribe;
  let current = () => true;
  const check = () => {
    stop.signal.throwIfAborted();
    if (!current()) throw Error('StalePrintDocument');
  };
  const wait = async (task) => {
    const abort = () => rejectStop(stop.signal.reason);
    let rejectStop;
    const interruption = new Promise((_, reject) => {
      rejectStop = reject;
    });
    stop.signal.addEventListener('abort', abort, { once: true });
    if (stop.signal.aborted) abort();
    try {
      const result = await Promise.race([task, interruption]);
      check();
      return result;
    } finally {
      stop.signal.removeEventListener('abort', abort);
    }
  };
  try {
    check();
    const snapshot = await wait(editor.captureDocumentOutput(stop.signal));
    const hostEpochs = createHostEpochReaders(environment);
    const epochs = HOST_EPOCH_KEYS.map((key) => hostEpochs[key]());
    if (
      epochs.some(
        (epoch) =>
          epoch !== undefined &&
          (!epoch ||
            typeof epoch !== 'object' ||
            !Object.isFrozen(epoch) ||
            Reflect.ownKeys(epoch).length !== 0),
      )
    )
      throw Error('InvalidPrintHostEpoch');
    const decodeImage = environment.decodeImage;
    const hostDirection = () =>
      referenceCanvas ? realm.getComputedStyle(referenceCanvas).direction : document.dir;
    const hostLanguage = () =>
      referenceCanvas?.closest('[lang]')?.lang || document.documentElement.lang;
    const direction = hostDirection();
    const language = hostLanguage();
    current = () =>
      snapshot.isCurrent() &&
      environment.decodeImage === decodeImage &&
      hostDirection() === direction &&
      hostLanguage() === language &&
      HOST_EPOCH_KEYS.every((key, i) => hostEpochs[key]() === epochs[i]);
    unsubscribe = editor.registerStateListener(() => {
      try {
        check();
      } catch (error) {
        stop.abort(error);
      }
    });
    const { token } = snapshot.state;
    const content = withPrintFormulaResults(snapshot.state.content);
    const {
      lines: unpaintedLines,
      rectangles,
      polygons,
      ellipses: unpaintedEllipses,
      charts,
    } = assertOutputContent(content);
    const unpaintedDrawingParts = new Set();
    for (const [key, rectangle] of [...rectangles, ...polygons]) {
      if (rectangle.fill.state !== 'none') unpaintedDrawingParts.add(`${key}:fill`);
      if (rectangle.outline) unpaintedDrawingParts.add(`${key}:outline`);
    }
    await wait(document.fonts.ready);
    const measurement = document.createElement('canvas');
    measurement.lang = language;
    measurement.dir = direction === 'rtl' ? 'rtl' : 'ltr';
    renderer = createDocumentOutputRenderer(measurement);
    if (decodeImage) renderer.pictureDecoder(decodeImage.bind(environment));
    const read = async (message, field = 'bytes') => {
      check();
      const reply = await editor.readResource(message, token);
      check();
      if (reply.error) throw Error(reply.error);
      return reply[field];
    };
    renderer.pictureReader((section, pictureNode) =>
      read({ kind: 'picture-bytes', section, pictureNode }),
    );
    renderer.tableBackgroundReader((section, listNode) =>
      read({ kind: 'table-background-bytes', section, listNode }),
    );
    if (charts.length && content.format === 'hwp5')
      renderer.hwp5ChartReader((section, controlNode) =>
        read(
          { kind: 'hwp5-chart-display', section, controlNode, includePrintTitleSource: true },
          'chart',
        ),
      );
    else if (charts.length)
      renderer.chartReader((section, wrapper) =>
        read({ kind: 'chart-display', section, wrapper, includePrintTitleSource: true }, 'chart'),
      );
    const output = renderer.documentOutputPort;
    const sections = new Set(content.paragraphs.map((paragraph) => paragraph.section));
    const singleSection = sections.size === 1 ? sections.values().next().value : undefined;
    const initialLayout = renderer.show(content);
    if (charts.length) await wait(output.settleChartResources());
    planPrintRaster(charts.length ? output.reflow() : initialLayout, scale, singleSection, content);
    await wait(output.settleResources());
    await wait(document.fonts.ready);
    const plan = planPrintRaster(output.reflow(), scale, singleSection, content);
    const generations = output.generations();
    await wait(output.settleResources());
    await wait(document.fonts.ready);
    const snapshotCurrent = current;
    current = () =>
      snapshotCurrent() &&
      document.fonts.status === 'loaded' &&
      output.generations().every((value, i) => value === generations[i]);
    check();

    const batch = output.preparePages(plan.pages, plan.headerTableOverhangs);
    for (const part of batch.textboxParts) {
      if (unpaintedDrawingParts.has(part)) throw Error(`PrintDrawingPaintIncomplete:${part}`);
      unpaintedDrawingParts.add(part);
    }
    pageCanvas = new realm.OffscreenCanvas(1, 1);
    const pages = [];
    const painted = new Set();
    let bytes = 0;
    for (const page of plan.pages) {
      check();
      const { width, height, pixelWidth, pixelHeight } = page;
      // Setting the backing dimensions clears state and pixels for every sheet.
      pageCanvas.width = pixelWidth;
      pageCanvas.height = pixelHeight;
      const target = pageCanvas.getContext('2d', { alpha: false });
      if (!target || target.isContextLost?.()) throw Error('PrintCanvasContextUnavailable');
      target.direction = measurement.dir;
      const evidence = batch.paintPage(page, target);
      assertTableCoverage(evidence.tableBorders);
      for (const id of evidence.pictures) painted.add(id);
      for (const id of evidence.lines ?? []) {
        if (!unpaintedLines.delete(id)) throw Error(`PrintLinePaintIncomplete:${id}`);
      }
      for (const id of evidence.drawingParts) {
        if (!unpaintedDrawingParts.delete(id)) throw Error(`PrintDrawingPaintIncomplete:${id}`);
      }
      for (const id of evidence.ellipses) {
        if (!unpaintedEllipses.delete(id)) throw Error(`PrintEllipsePaintIncomplete:${id}`);
      }
      if (target.isContextLost?.()) throw Error('PrintCanvasContextUnavailable');
      const blob = await wait(pageCanvas.convertToBlob({ type, quality: 0.96 }));
      pageCanvas.width = pageCanvas.height = 0;
      bytes += blob.size;
      if (blob.type !== type || !blob.size || bytes > MAX_ENCODED_BYTES)
        throw Error('PrintEncodedBudgetExceeded');
      pages.push(
        Object.freeze({
          ordinal: page.ordinal,
          section: page.section,
          widthCssPx: width,
          heightCssPx: height,
          pixelWidth,
          pixelHeight,
          [encoding]: blob,
        }),
      );
    }
    assertPaintCoverage(content, painted);
    if (unpaintedLines.size)
      throw Error(`PrintLinePaintIncomplete:${unpaintedLines.keys().next().value}`);
    if (unpaintedDrawingParts.size)
      throw Error(`PrintDrawingPaintIncomplete:${unpaintedDrawingParts.keys().next().value}`);
    if (unpaintedEllipses.size)
      throw Error(`PrintEllipsePaintIncomplete:${unpaintedEllipses.keys().next().value}`);
    await wait(snapshot.confirmCurrent());
    return Object.freeze({
      kind: 'paginated-canvas-print-pages',
      token,
      scale,
      encoding,
      pages: Object.freeze(pages),
      statistics: Object.freeze({
        totalPixels: plan.totalPixels,
        maxPagePixels: plan.maxPagePixels,
        sceneVisits: batch.visits,
      }),
    });
  } catch (error) {
    check();
    throw error;
  } finally {
    activeEditors.delete(editor);
    unsubscribe?.();
    renderer?.close();
    if (pageCanvas) pageCanvas.width = pageCanvas.height = 0;
    realm.clearTimeout(deadline);
    signal?.removeEventListener('abort', cancel);
  }
}
