/** The desk around the sheets belongs to the page beside it: a press there acts on the canvas, which
 * then captures the pointer for a drag. Scrollbars and controls above the canvas keep their own. */
export function listenToDesk(
  viewport: HTMLElement,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): void {
  const press = (event: PointerEvent) => {
    const under = event.target as Element;
    if (under === canvas || !under.contains(canvas)) return;
    const onScrollbar =
      under === viewport &&
      (event.offsetX >= viewport.clientWidth || event.offsetY >= viewport.clientHeight);
    if (onScrollbar) return;
    const Press = event.constructor as typeof PointerEvent;
    if (!canvas.dispatchEvent(new Press(event.type, event))) event.preventDefault();
  };
  viewport.addEventListener('pointerdown', press, { signal });
}
