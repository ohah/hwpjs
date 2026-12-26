// Controlled surface edge only; no renderer/Native correctness claim.
// The surface grows ports this fixture has no opinion about; those answer nothing.
const quiet = (ports) =>
  new Proxy(ports, {
    get: (own, key) =>
      key in own || typeof key !== 'string' || key === 'then' ? own[key] : () => undefined,
  });
export function createRenderer() {
  return quiet({
    layout: () => null,
    viewScale: () => 1,
    show() {},
    clear() {},
    close() {},
    pictureReader() {},
    tableBackgroundReader() {},
    masterPageReader() {},
    olePreviewReader() {},
    chartReader() {},
    hwp5ChartReader() {},
    paragraph: () => ({ selectionOwner: 'section:0:body' }),
    setViewScale: () => true,
  });
}
export const createSurfaceRenderer = createRenderer;
export const createDocumentOutputRenderer = createRenderer;
export const createSheetRenderer = createRenderer;
export function createCanvasEditor(options) {
  const w = globalThis.__surfaceOwnerWitness;
  w.emit = (value, meta = { origin: 'canvas' }) => options.onCommittedSelection(value, meta);
  const clear = (origin) => {
    w.emit(null, { origin });
    w.frames.push(() => w.emit(null, { origin }));
  };
  return quiet({
    reset: (options) => clear(options?.selectionOrigin ?? 'canvas'),
    external: (message) => {
      w.outside?.push(message.kind);
      clear(message.origin ?? 'canvas');
    },
    initializeCapabilities() {},
    selectTextRange(selected) {
      w.outside?.push(selected.endUnit);
      return true;
    },
    message() {},
    close() {
      w.emit(null);
    },
    flushComposition() {
      return 'unchanged';
    },
    settled() {
      return true;
    },
    focusInput() {
      return true;
    },
    canRequestHistory() {
      return false;
    },
    requestHistory() {
      return false;
    },
  });
}
