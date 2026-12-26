/**
 * Two fingers on the page, or on a trackpad, change the zoom of the document and not of the screen
 * around it. The zoom has steps, so the page goes to the step that is nearest to the fingers.
 */
export function zoomWithFingers(
  root: HTMLElement,
  options: {
    readonly levels: readonly number[];
    current(): number;
    /** False when the page keeps its zoom. */
    zoom(percent: number): boolean;
    signal: AbortSignal;
  },
) {
  type Finger = Pick<Touch, 'clientX' | 'clientY'>;
  let pinch: { distance: number; percent: number } | undefined;
  let turned = 0;
  const distance = (fingers: ArrayLike<Finger>) =>
    Math.hypot(
      fingers[0]!.clientX - fingers[1]!.clientX,
      fingers[0]!.clientY - fingers[1]!.clientY,
    );
  const nearest = (percent: number) =>
    options.levels.reduce((best, level) =>
      Math.abs(Math.log(level / percent)) < Math.abs(Math.log(best / percent)) ? level : best,
    );
  /** The place between the fingers stays there. */
  const zoomAt = (percent: number, x: number, y: number) => {
    const before = options.current();
    const viewport = root.querySelector('[data-hwpjs-surface]')?.firstElementChild;
    if (!viewport || percent === before) return;
    const box = viewport.getBoundingClientRect(),
      dx = x - box.left,
      dy = y - box.top,
      { scrollLeft, scrollTop } = viewport;
    if (!options.zoom(percent)) return;
    const ratio = percent / before;
    viewport.scrollLeft = (scrollLeft + dx) * ratio - dx;
    viewport.scrollTop = (scrollTop + dy) * ratio - dy;
  };
  const listen = <T extends Event>(type: string, handler: (event: T) => void) =>
    root.addEventListener(type, handler as unknown as EventListener, {
      capture: true,
      passive: false,
      signal: options.signal,
    });
  listen<TouchEvent>('touchstart', ({ touches }) => {
    pinch =
      touches.length === 2
        ? { distance: distance(touches), percent: options.current() }
        : undefined;
  });
  listen<TouchEvent>('touchmove', (event) => {
    const { touches } = event;
    if (!pinch || touches.length !== 2 || !pinch.distance) return;
    if (event.cancelable) event.preventDefault();
    zoomAt(
      nearest((pinch.percent * distance(touches)) / pinch.distance),
      (touches[0]!.clientX + touches[1]!.clientX) / 2,
      (touches[0]!.clientY + touches[1]!.clientY) / 2,
    );
  });
  for (const type of ['touchend', 'touchcancel']) listen(type, () => (pinch = undefined));
  // A trackpad sends its two fingers as a wheel with this key, and so does a mouse with the key.
  listen<WheelEvent>('wheel', (event) => {
    if (!event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode ? 40 : 1);
    if (turned * delta < 0) turned = 0;
    turned += delta;
    if (Math.abs(turned) < 40) return;
    const step = options.levels.indexOf(nearest(options.current())) + (turned < 0 ? 1 : -1);
    turned = 0;
    const percent = options.levels[step];
    if (percent !== undefined) zoomAt(percent, event.clientX, event.clientY);
  });
}
