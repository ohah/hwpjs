import { withPrintFormulaResults } from './print-hwp5-formula-results.mjs';
import { createHostEpochReaders, HOST_EPOCH_KEYS } from './host-epoch-readers.mjs';
import { createDocumentOutputRenderer } from './renderer.mjs';

import { planPrintRaster } from './print-raster-plan.mjs';
import { captureShownPages } from './shown-page-capture.mjs';
import { recordPageText } from './page-text-layer.mjs';
import { printHeadings } from './print-pdf-outline.mjs';
import { masterPageReader } from './master-page-underlay.mjs';
import { hasPageBorder } from './page-border.mjs';
import { fitPrintScale, MAX_PRINT_ENCODED_BYTES, MAX_PRINT_PAGES } from './print-limits.mjs';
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

const DEADLINE_MS = 30000;
const PAGE_DEADLINE_MS = 1000;
// These say that no page can be made at all, whichever way it is painted.
const FINAL_ERRORS = new Set([
  'StalePrintDocument',
  'IncompletePrintSnapshot',
  'InvalidPrintHostEpoch',
  'InvalidPrintScale',
  'PrintCanvasContextUnavailable',
  'PrintRasterBudgetExceeded',
  'PrintPageCountBudgetExceeded',
  'PrintEncodedBudgetExceeded',
]);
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
  { signal, scale = 1, encoding = 'png', shownRange } = {},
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
  let deadline;
  const allow = (milliseconds) => {
    realm.clearTimeout(deadline);
    deadline = realm.setTimeout(() => stop.abort(Error('PrintDeadlineExceeded')), milliseconds);
  };
  allow(DEADLINE_MS);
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
    const sections = new Set(content.paragraphs.map((paragraph) => paragraph.section));
    const singleSection = sections.size === 1 ? sections.values().next().value : undefined;
    const snapshotCurrent = current;
    const pages = [];
    let bytes = 0;
    const keep = async (page, blob, letters) => {
      bytes += blob?.size ?? 0;
      if (blob?.type !== type || !blob.size || bytes > MAX_PRINT_ENCODED_BYTES)
        throw Error('PrintEncodedBudgetExceeded');
      pages.push(
        Object.freeze({
          ordinal: page.ordinal,
          section: page.section,
          widthCssPx: page.width,
          heightCssPx: page.height,
          pixelWidth: page.pixelWidth,
          pixelHeight: page.pixelHeight,
          [encoding]: blob,
          // A PDF of these pictures has the letters of each page behind it.
          ...(encoding === 'jpeg' && { letters }),
        }),
      );
    };
    const finish = async (used, statistics, extra = {}) => {
      await wait(snapshot.confirmCurrent());
      return Object.freeze({
        kind: 'paginated-canvas-print-pages',
        token,
        scale: used,
        encoding,
        ...extra,
        ...(encoding === 'jpeg' && !shownRange && { headings: printHeadings(content) }),
        pages: Object.freeze(pages),
        statistics: Object.freeze(statistics),
      });
    };
    const read = async (message, field = 'bytes') => {
      check();
      const reply = await editor.readResource(message, token);
      check();
      if (reply.error) throw Error(reply.error);
      if (
        message.kind === 'ole-preview' &&
        reply.bytes === null &&
        reply.chartWithoutPicture === true
      )
        return { chartWithoutPicture: true };
      return reply[field];
    };
    const connect = (renderer, chartOptions) => {
      if (decodeImage) renderer.pictureDecoder(decodeImage.bind(environment));
      renderer.pictureReader((section, pictureNode) =>
        read({ kind: 'picture-bytes', section, pictureNode }),
      );
      renderer.tableBackgroundReader((section, listNode) =>
        read({ kind: 'table-background-bytes', section, listNode }),
      );
      renderer.olePreviewReader((section, oleNode) =>
        read({ kind: 'ole-preview', section, oleNode }),
      );
      renderer.masterPageReader(masterPageReader(read));
      if (!chartOptions) return;
      if (content.format === 'hwp5')
        renderer.hwp5ChartReader((section, controlNode) =>
          read({ kind: 'hwp5-chart-display', section, controlNode, ...chartOptions }, 'chart'),
        );
      else
        renderer.chartReader((section, wrapper) =>
          read({ kind: 'chart-display', section, wrapper, ...chartOptions }, 'chart'),
        );
    };
    const measurementCanvas = () => {
      const canvas = document.createElement('canvas');
      canvas.lang = language;
      canvas.dir = direction === 'rtl' ? 'rtl' : 'ltr';
      return canvas;
    };
    const verifiedPages = async () => {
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
      const measurement = measurementCanvas();
      renderer = createDocumentOutputRenderer(measurement);
      connect(renderer, charts.length ? { includePrintTitleSource: true } : null);
      const output = renderer.documentOutputPort;
      const initialLayout = renderer.show(content, { sourceState: snapshot.state });
      if (charts.length) await wait(output.settleChartResources());
      const settledLayout = charts.length ? output.reflow() : initialLayout,
        used = fitPrintScale(settledLayout.pages, scale);
      planPrintRaster(settledLayout, used, singleSection, content);
      allow(DEADLINE_MS + settledLayout.pages.length * PAGE_DEADLINE_MS);
      await wait(output.settleResources());
      await wait(document.fonts.ready);
      const plan = planPrintRaster(output.reflow(), used, singleSection, content);
      const generations = output.generations();
      await wait(output.settleResources());
      await wait(document.fonts.ready);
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
      const painted = new Set();
      for (const page of plan.pages) {
        check();
        const { pixelWidth, pixelHeight } = page;
        // Setting the backing dimensions clears state and pixels for every sheet.
        pageCanvas.width = pixelWidth;
        pageCanvas.height = pixelHeight;
        // Match the sheet renderer's text rasterization. An opaque drawing
        // context can change glyph edges even for identical fonts and transforms.
        const target = pageCanvas.getContext('2d', { alpha: true });
        if (!target || target.isContextLost?.()) throw Error('PrintCanvasContextUnavailable');
        // Cover the rounded backing size before applying any page transform.
        target.fillStyle = '#ffffff';
        target.fillRect(0, 0, pixelWidth, pixelHeight);
        target.direction = measurement.dir;
        const letters = recordPageText(target);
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
        await keep(page, blob, letters.runs());
      }
      assertPaintCoverage(content, painted);
      if (unpaintedLines.size)
        throw Error(`PrintLinePaintIncomplete:${unpaintedLines.keys().next().value}`);
      if (unpaintedDrawingParts.size)
        throw Error(`PrintDrawingPaintIncomplete:${unpaintedDrawingParts.keys().next().value}`);
      if (unpaintedEllipses.size)
        throw Error(`PrintEllipsePaintIncomplete:${unpaintedEllipses.keys().next().value}`);
      return finish(used, {
        totalPixels: plan.totalPixels,
        maxPagePixels: plan.maxPagePixels,
        sceneVisits: batch.visits,
      });
    };
    // Whatever the screen shows can be printed, also where no check covers an object's printed form.
    const shownPages = async () => {
      renderer?.close();
      renderer = null;
      current = snapshotCurrent;
      pages.length = bytes = 0;
      allow(DEADLINE_MS + MAX_PRINT_PAGES * PAGE_DEADLINE_MS);
      await wait(document.fonts.ready);
      const shown = await captureShownPages(content, {
        sourceState: snapshot.state,
        canvas: measurementCanvas(),
        realm,
        scale,
        shownRange,
        singleSection,
        check,
        wait,
        connect: (sheet) =>
          connect(
            sheet,
            content.chartTargets?.length || content.hwp5ChartTargets?.length ? {} : null,
          ),
        async page(page, painted, letters) {
          // The painter leaves the last fraction of a pixel open, and paper is white there too.
          pageCanvas ??= new realm.OffscreenCanvas(1, 1);
          pageCanvas.width = page.pixelWidth;
          pageCanvas.height = page.pixelHeight;
          const target = pageCanvas.getContext('2d', { alpha: false });
          if (!target || target.isContextLost?.()) throw Error('PrintCanvasContextUnavailable');
          target.fillStyle = '#ffffff';
          target.fillRect(0, 0, page.pixelWidth, page.pixelHeight);
          target.drawImage(painted, 0, 0);
          await keep(page, await wait(pageCanvas.convertToBlob({ type, quality: 0.96 })), letters);
        },
      });
      const {
        scale: used,
        undrawnObjects,
        approximateOutlines,
        approximateLabels,
        approximatePaperForm,
        estimatedGroups,
        ...statistics
      } = shown;
      return finish(used, statistics, {
        asShown: true,
        ...(shownRange ? { shownRange } : {}),
        undrawnObjects,
        ...(estimatedGroups ? { estimatedGroups } : {}),
        ...(approximateOutlines ? { approximateOutlines } : {}),
        ...(approximateLabels ? { approximateLabels } : {}),
        ...(approximatePaperForm && { approximatePaperForm: true }),
      });
    };
    const withCount = (error) =>
      error.message === 'PrintPageCountBudgetExceeded' && Number.isSafeInteger(error.pageCount)
        ? Object.assign(Error(error.message), { pageCount: error.pageCount, token })
        : error;
    if (shownRange !== undefined) return await shownPages();
    try {
      // The checked form of a page has no border around it.
      if (hasPageBorder(content)) throw Error('UnsupportedPrintPageBorder');
      if ((await masterPageReader(read)('pages')).masters.some((row) => !row.empty))
        throw Error('UnsupportedPrintMasterPage');
      return await verifiedPages();
    } catch (error) {
      current = snapshotCurrent;
      check();
      if (FINAL_ERRORS.has(error.message)) throw withCount(error);
      try {
        return await shownPages();
      } catch (shownError) {
        check();
        if (shownError.message === 'PrintPageCountBudgetExceeded') throw withCount(shownError);
        throw error.message.startsWith('IncompletePrintLayout') ? error : shownError;
      }
    }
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
