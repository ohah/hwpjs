/**
 * Files dropped anywhere on the screen. The browser would leave the page to show them, and the
 * document with it.
 */
export function acceptDroppedFiles(
  root: HTMLElement,
  options: {
    ready(): boolean;
    openDocument(file: File): void;
    insertPicture(file: File): void;
    signal: AbortSignal;
  },
) {
  const view = root.ownerDocument.defaultView ?? root;
  const listen = (type: string, handler: (event: DragEvent) => void) =>
    view.addEventListener(type, handler as EventListener, { signal: options.signal });
  const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true;
  // A field that takes files, in the window of a tool, takes them itself.
  const own = (event: DragEvent) =>
    (event.target as Element | null)?.closest?.('input[type="file"]') != null;
  const accepts = () => options.ready() && !root.ownerDocument.querySelector('dialog[open]');
  const highlight = (on: boolean) => {
    if (on) root.dataset.dropping = '';
    else delete root.dataset.dropping;
  };
  listen('dragover', (event) => {
    if (!carriesFiles(event) || own(event)) return;
    event.preventDefault();
    const on = accepts();
    event.dataTransfer!.dropEffect = on ? 'copy' : 'none';
    highlight(on);
  });
  listen('dragleave', (event) => {
    if (!event.relatedTarget) highlight(false);
  });
  listen('drop', (event) => {
    highlight(false);
    if (!carriesFiles(event) || own(event)) return;
    event.preventDefault();
    const file = event.dataTransfer!.files[0];
    if (!file || !accepts()) return;
    if (file.type.startsWith('image/')) options.insertPicture(file);
    else options.openDocument(file);
  });
}
