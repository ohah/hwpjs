import { placeMasterPages } from './master-page-selection-hwpx.mjs';
import { pageTextLayer, recordPageText } from './page-text-layer.mjs';

const KEPT_IMAGES = 6,
  SETTLE_MS = 15000,
  STALE = 'StaleSurfaceResource',
  RETRY_MS = 200,
  POLL_MS = 15;

const REQUESTS = {
  pages: (value) => [{ kind: 'master-pages', ...value }, 'pages'],
  content: (value) => [{ kind: 'master-page-content', ...value }, 'scene'],
  bytes: (value) => [{ kind: 'master-page-bytes', ...value }, 'bytes'],
};
/** `read(message, field)` answers one field of a reply. */
export const masterPageReader =
  (read) =>
  (what, value = {}) =>
    read(...REQUESTS[what](value));

/**
 * The master pages under (or over) the pages of a renderer. Each one is a document of its own that
 * a sheet renderer paints once for all pages that show the same; `createSheet(canvas, options)`
 * makes that renderer and `changed()` asks for another frame.
 */
export function createMasterPageUnderlay({ realm, createSheet, changed }) {
  let read = null,
    facts = null,
    wanted = null,
    loading = false,
    epoch = 0,
    placedFor = null,
    placed = [],
    working = false,
    closed = false;
  // The most recently shown images come last.
  const images = new Map();
  let sheet = null;
  const wait = (ms) => new Promise((resolve) => realm.setTimeout(resolve, ms));
  const drop = () => {
    epoch++;
    images.clear();
    sheet?.renderer.close();
    sheet = null;
    placedFor = null;
    placed = [];
  };

  function openSheet(key) {
    if (sheet?.key === key) return sheet;
    sheet?.renderer.close();
    const canvas = realm.document.createElement('canvas'),
      frames = [],
      made = { key, canvas, frames, ratio: 1 };
    Object.assign(
      made,
      createSheet(canvas, {
        devicePixelRatio: () => made.ratio,
        requestFrame: (frame) => frames.push(frame),
        cancelFrame: () => {},
        clearPaper: true,
      }),
    );
    const bytes = (resource) => (section, node) => read('bytes', { key, resource, section, node });
    made.renderer.pictureReader(bytes('picture'));
    made.renderer.tableBackgroundReader(bytes('background'));
    made.settle = async () => {
      const started = Date.now();
      for (;;) {
        made.viewport.dispatchEvent(new realm.Event('scroll'));
        for (const frame of frames.splice(0)) frame();
        const { paintPending, picturePending } = canvas.dataset;
        if (paintPending !== 'true' && picturePending !== 'true') return;
        if (Date.now() - started > SETTLE_MS) throw Error('MasterPageTimeout');
        await wait(POLL_MS);
      }
    };
    sheet = made;
    return made;
  }

  async function draw(image, own) {
    const { key, number, total, ratio } = image.request;
    const scene = await read('content', { key, number, total });
    if (own !== epoch) return;
    const target = openSheet(key);
    target.renderer.show(scene, { resourceDocument: key, resourceEpoch: 0, preserveScroll: true });
    await target.settle();
    const page = target.renderer.layout().pages?.[0]?.paper;
    if (own !== epoch || !page) return;
    target.ratio = ratio;
    Object.assign(target.viewport, {
      clientWidth: page.width,
      clientHeight: page.height,
      scrollLeft: page.x,
      scrollTop: page.y,
    });
    const letters = recordPageText(target.canvas.getContext('2d'));
    await target.settle();
    if (own !== epoch) return;
    image.letters = letters.runs();
    const copy = new realm.OffscreenCanvas(target.canvas.width, target.canvas.height);
    copy.getContext('2d').drawImage(target.canvas, 0, 0);
    image.canvas = copy;
    image.ratio = ratio;
  }

  async function work() {
    if (working) return;
    working = true;
    try {
      for (;;) {
        const own = epoch;
        const image = [...images.values()].findLast((row) => row.request);
        if (!image || closed) break;
        const { request } = image;
        try {
          await draw(image, own);
        } catch (error) {
          if (error.message === STALE) await wait(RETRY_MS);
          else if (own === epoch) image.error = error.message;
        }
        if (image.request === request) image.request = null;
        if (!closed) changed();
      }
    } finally {
      working = false;
    }
  }

  async function load(signature) {
    wanted = signature;
    loading = true;
    let next = null;
    try {
      const { sections, masters } = await read('pages');
      next = { sections, masters };
    } catch (error) {
      if (closed || wanted !== signature) return;
      if (error.message === STALE) {
        // The document was changed meanwhile; the next frame asks again.
        await wait(RETRY_MS);
        if (wanted === signature) wanted = null;
        changed();
        return;
      }
    }
    if (closed || wanted !== signature) return;
    loading = false;
    drop();
    facts = next ?? { sections: [], masters: [] };
    changed();
  }

  return {
    connect(next) {
      read = next;
      wanted = null;
    },
    /** Looks for the master pages again when they, the document or the paper of its sections changed. */
    observe(content, layout, document) {
      if (!read || closed || layout.state !== 'paginated') return;
      const paper = JSON.stringify([
        content.pageSettings,
        content.editorSessionAvailable,
        content.masterPageStamp,
      ]);
      if (paper !== wanted?.paper || document !== wanted.document) load({ paper, document });
      if (placedFor !== layout || !placed.facts) {
        placedFor = layout;
        placed = placeMasterPages(facts, content, layout);
        placed.facts = facts;
      }
    },
    /** Whether a master page is still to come or to be painted anew in another size. */
    pending: () => loading || [...images.values()].some((row) => row.request),
    /** Paints those of the visible pages; the text is under them only where the page says so. */
    paint(ctx, { front, scrollTop, height, ratio }) {
      if (!placed.length) return 0;
      const known = new Map(facts.masters.map((row) => [row.key, row])),
        shown = new Set();
      let painted = 0;
      for (const { page, keys, number } of placed) {
        const { x, y, width, height: tall } = page.paper;
        if (y + tall < scrollTop || y > scrollTop + height) continue;
        for (const key of keys) {
          const master = known.get(key);
          if (master.front !== front) continue;
          const total = placedFor.pages.length;
          const id = JSON.stringify([key, master.numbered && number, master.counted && total]);
          shown.add(id);
          const image = images.get(id) ?? {};
          images.delete(id);
          images.set(id, image);
          if (image.canvas) {
            ctx.drawImage(image.canvas, x, y - scrollTop, width, tall);
            pageTextLayer(ctx)?.place(
              image.letters,
              x,
              y - scrollTop,
              width / image.canvas.width,
              tall / image.canvas.height,
            );
            painted++;
          }
          if (!image.error && image.ratio !== ratio && image.request?.ratio !== ratio)
            image.request = { key, number, total, ratio };
        }
      }
      for (const id of images.keys()) {
        if (images.size <= KEPT_IMAGES) break;
        if (!shown.has(id)) images.delete(id);
      }
      work();
      return painted;
    },
    close() {
      closed = true;
      drop();
    },
  };
}
