// @ts-ignore Canonical Canvas projection.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';
// @ts-ignore Pure rules shared with their tests.
import * as borders from '../../../web/preview/table-border-hit.mjs';

type Line = {
  axis: 'width' | 'height';
  position: number;
  table: unknown;
  cell: unknown;
  box: unknown;
};
type Request = Record<string, unknown>;
const HWPUNIT_PER_PIXEL = 75;

/** The lines of a table follow the pointer, and the cells change once it lets go. */
export function createTableBorderDrag(options: {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  readonly container: HTMLElement;
  readonly window: Window;
  scale(): number;
  layout(): unknown;
  /** The tables that can change now. */
  tables(): readonly unknown[] | null;
  /** How far the line can go of what the pointer asks for, in HWPUNIT. */
  plan(table: unknown, request: Request): { delta: number } | null;
  resize(table: unknown, request: Request): void;
  /** A press that moves no line places the caret like any other. */
  press(event: PointerEvent): void;
  status(message: string): void;
}) {
  const { canvas, viewport } = options;
  const events = new AbortController();
  type Drag = { id: number; line: Line; start: number; request: Request | null };
  let drag: Drag | undefined,
    hovered = false,
    dragged = false;
  const guide = canvas.ownerDocument.createElement('div');
  guide.dataset.role = 'table-border-guide';
  guide.setAttribute('aria-hidden', 'true');
  guide.style.cssText = 'position:absolute;z-index:20;pointer-events:none;border:0 dashed #1a5fb4;';
  guide.hidden = true;

  const point = (event: Pick<PointerEvent, 'clientX' | 'clientY'>): { x: number; y: number } =>
    canvasDocumentPoint(
      event,
      canvas.getBoundingClientRect(),
      viewport.scrollTop,
      options.scale(),
      viewport.scrollLeft,
    );
  function lineAt(event: PointerEvent): Line | null {
    const tables = event.pointerType === 'touch' ? null : options.tables();
    if (!tables?.length) return null;
    const { x, y } = point(event);
    return borders.tableBorderAt(options.layout(), tables, x, y, 3 / options.scale());
  }
  const cursor = (line: Line) => (line.axis === 'width' ? 'col-resize' : 'row-resize');
  function paint(line: Line, moved: number) {
    const { from, to } = borders.tableBorderExtent(options.layout(), line);
    if (!guide.isConnected) options.container.append(guide);
    const origin = (guide.offsetParent ?? options.container).getBoundingClientRect(),
      base = canvas.getBoundingClientRect(),
      scale = options.scale();
    const at = (line.position + moved) * scale,
      wide = line.axis === 'width';
    const x = base.left - origin.left - viewport.scrollLeft + (wide ? at : from * scale),
      y = base.top - origin.top - viewport.scrollTop + (wide ? from * scale : at);
    Object.assign(guide.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: wide ? '0' : `${(to - from) * scale}px`,
      height: wide ? `${(to - from) * scale}px` : '0',
      borderWidth: wide ? '0 0 0 1px' : '1px 0 0 0',
    });
    guide.hidden = false;
  }
  function reset() {
    const id = drag?.id;
    drag = undefined;
    guide.hidden = true;
    if (id === undefined) return;
    canvas.style.cursor = '';
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function follow(event: PointerEvent) {
    const { line, start } = drag!;
    const at = point(event);
    const pixels = (line.axis === 'width' ? at.x : at.y) - start;
    const request: Request = borders.tableBorderRequest(
      line,
      Math.round(pixels * HWPUNIT_PER_PIXEL),
      event.ctrlKey || event.metaKey,
    );
    let moved = 0;
    try {
      moved = options.plan(line.table, request)?.delta ?? 0;
    } catch {
      // The edit says why when the pointer lets go.
      moved = request.delta as number;
    }
    dragged ||= Math.abs(pixels) * options.scale() >= 2;
    drag!.request = dragged && moved ? request : null;
    paint(line, moved / HWPUNIT_PER_PIXEL);
  }
  const listen = (type: string, handler: (event: any) => void, on: EventTarget = canvas) =>
    on.addEventListener(type, handler, { capture: true, signal: events.signal });
  const take = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  listen('pointermove', (event: PointerEvent) => {
    if (drag) {
      if (drag.id !== event.pointerId) return;
      take(event);
      return follow(event);
    }
    const line = event.buttons ? null : lineAt(event);
    if (line) {
      hovered = true;
      canvas.style.cursor = cursor(line);
      event.stopImmediatePropagation();
    } else if (hovered) {
      hovered = false;
      canvas.style.cursor = '';
    }
  });
  listen('pointerdown', (event: PointerEvent) => {
    dragged = false;
    const line = event.button === 0 && !drag && event.isTrusted ? lineAt(event) : null;
    if (!line) return;
    take(event);
    const { x, y } = point(event);
    drag = { id: event.pointerId, line, start: line.axis === 'width' ? x : y, request: null };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = cursor(line);
  });
  listen('pointerup', (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    take(event);
    follow(event);
    const { line, request } = drag;
    reset();
    if (request) options.resize(line.table, request);
    else if (!dragged) options.press(event);
  });
  for (const type of ['pointercancel', 'lostpointercapture'])
    listen(type, (event: PointerEvent) => drag?.id === event.pointerId && reset());
  // The press would take the focus and the caret away from the text.
  listen('mousedown', (event: MouseEvent) => drag && event.isTrusted && take(event));
  for (const type of ['click', 'dblclick'])
    listen(type, (event: MouseEvent) => dragged && event.isTrusted && take(event));
  options.window.addEventListener('blur', reset, { signal: events.signal });
  listen(
    'keydown',
    (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !drag) return;
      take(event);
      reset();
      options.status('셀 크기 바꾸기를 취소했습니다.');
    },
    options.window,
  );
  return {
    close() {
      reset();
      events.abort();
      guide.remove();
    },
  };
}
