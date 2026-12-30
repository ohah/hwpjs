import { selectPrintRange } from './print-range.mjs';
import { createSheetRenderer } from './renderer.mjs';
import { printRasterPages } from './print-raster-plan.mjs';
import { fitPrintScale } from './print-limits.mjs';
import { recordPageText } from './page-text-layer.mjs';

const RESOURCE_WAIT_MS = 20000;
const POLL_MS = 15;

/**
 * Paint sheets with the editor renderer and printed footer spacing. This is for documents with objects
 * whose printed form no check covers: what is on the screen still belongs on paper. Table grids,
 * marks, the caret and the memo pane are not drawn.
 */
export async function captureShownPages(
  content,
  {
    canvas,
    realm,
    scale,
    singleSection,
    shownRange,
    connect,
    check,
    wait,
    page: keepPage,
    sourceState,
  },
) {
  const frames = [];
  let ratio = 1;
  const { renderer, viewport } = createSheetRenderer(canvas, {
    printSheet: true,
    devicePixelRatio: () => ratio,
    requestFrame: (frame) => frames.push(frame),
    cancelFrame: () => {},
  });
  const paint = () => {
    viewport.dispatchEvent(new realm.Event('scroll'));
    for (const frame of frames.splice(0)) frame();
  };
  const settled = () =>
    ['paintPending', 'picturePending', 'chartPending', 'masterPagePending', 'olePending'].every(
      (name) => canvas.dataset[name] !== 'true',
    );
  const settle = async () => {
    const started = Date.now();
    paint();
    while (!settled() && Date.now() - started < RESOURCE_WAIT_MS) {
      await wait(new Promise((resolve) => realm.setTimeout(resolve, POLL_MS)));
      paint();
    }
  };
  try {
    connect(renderer);
    const letters = recordPageText(canvas.getContext('2d'));
    renderer.show(content, { sourceState });
    await settle();
    const layout = renderer.layout();
    if (layout.state !== 'paginated' || layout.limited || layout.pageLayoutError)
      throw Error(`IncompletePrintLayout:${layout.pageLayoutError ?? 'Unknown'}`);
    const pages = selectPrintRange(layout.pages, shownRange);
    const used = fitPrintScale(pages, scale),
      plan = printRasterPages({ pages }, used, singleSection);
    const missingImages = new Set();
    ratio = used;
    for (const page of plan.pages) {
      check();
      Object.assign(viewport, {
        clientWidth: page.width,
        clientHeight: page.height,
        scrollLeft: page.x,
        scrollTop: page.y,
      });
      await settle();
      if (canvas.width !== page.pixelWidth || canvas.height !== page.pixelHeight)
        throw Error('PrintCanvasContextUnavailable');
      for (const { section, listNode } of renderer.layout().missingRectangleImages ?? [])
        missingImages.add(`${section}:${listNode}`);
      await keepPage(page, canvas, letters.runs());
    }
    return {
      scale: used,
      undrawnObjects: (renderer.layout().undrawnObjectCount ?? 0) + missingImages.size,
      approximateOutlines: renderer.layout().approximateOutlineCount ?? 0,
      estimatedGroups: renderer.layout().estimatedGroupSizes?.size ?? 0,
      ...(renderer.layout().approximatePaperForm && { approximatePaperForm: true }),
      approximateLabels:
        renderer.layout().rows?.filter((row) => row.approximateEllipseLabel).length ?? 0,
      totalPixels: plan.totalPixels,
      maxPagePixels: plan.maxPagePixels,
    };
  } finally {
    renderer.close();
  }
}
