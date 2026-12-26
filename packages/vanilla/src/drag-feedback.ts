type Caret = Readonly<{ x: number; y: number; height: number }>;

/** The line that shows where a drag lands in the text, and the page that goes on near its edges. */
export function createDragFeedback(options: {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  readonly container: HTMLElement;
  scale(): number;
}) {
  const { canvas, viewport } = options;
  let scrolling: ReturnType<typeof setInterval> | undefined;
  const line = canvas.ownerDocument.createElement('div');
  line.dataset.role = 'object-drop-caret';
  line.setAttribute('aria-hidden', 'true');
  line.style.cssText =
    'position:absolute;z-index:20;width:2px;background:#1a5fb4;pointer-events:none;';
  line.hidden = true;
  const rest = () => {
    clearInterval(scrolling);
    scrolling = undefined;
  };
  return {
    show(caret: Caret | null | undefined) {
      line.hidden = !caret;
      if (!caret) return;
      if (!line.isConnected) options.container.append(line);
      const origin = (line.offsetParent ?? options.container).getBoundingClientRect(),
        base = canvas.getBoundingClientRect(),
        scale = options.scale();
      line.style.left = `${base.left - origin.left - viewport.scrollLeft + caret.x * scale - 1}px`;
      line.style.top = `${base.top - origin.top - viewport.scrollTop + caret.y * scale}px`;
      line.style.height = `${caret.height * scale}px`;
    },
    /** Near the upper and the lower edge the page goes on under a pointer that rests. */
    scrollAtEdge(clientY: () => number, follow: () => void) {
      const box = viewport.getBoundingClientRect();
      const step = () => {
        const y = clientY();
        return y < box.top + 24 ? -24 : y > box.top + viewport.clientHeight - 24 ? 24 : 0;
      };
      if (!step()) rest();
      else
        scrolling ??= setInterval(() => {
          const top = viewport.scrollTop;
          viewport.scrollTop += step();
          if (viewport.scrollTop !== top) follow();
        }, 50);
    },
    reset() {
      rest();
      line.hidden = true;
    },
    close() {
      rest();
      line.remove();
    },
  };
}
