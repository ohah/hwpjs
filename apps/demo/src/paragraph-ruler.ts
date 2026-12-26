import type { CanvasParagraphRuler } from '@hwpjs/vanilla';
import type { DemoPageStatusHost } from './page-status.ts';
import {
  draggedMargins,
  handlePlaces,
  UNITS,
  type ChangedMargins,
  type RulerHandle,
} from './paragraph-ruler-model.ts';
import './paragraph-ruler.css';

const names: Readonly<Record<RulerHandle, string>> = {
  first: '첫 줄 시작',
  rest: '나머지 줄 시작',
  both: '왼쪽 여백',
  right: '오른쪽 여백',
};

/** 커서가 있는 문단의 여백을 눈금자에 보이고, 끌어서 바꾼다. */
export function mountParagraphRuler(options: {
  readonly ruler: HTMLElement;
  readonly surface: HTMLElement;
  getHost(): DemoPageStatusHost | undefined;
  apply(margins: ChangedMargins): Promise<boolean>;
  onStatus(text: string): void;
}) {
  const { ruler, surface } = options,
    doc = ruler.ownerDocument,
    realm = doc.defaultView!,
    events = new AbortController();
  const layer = doc.createElement('div'),
    guide = doc.createElement('div');
  layer.className = 'hwp-demo-ruler-margins';
  guide.className = 'hwp-demo-ruler-guide';
  guide.hidden = true;
  let shown: { value: CanvasParagraphRuler; scale: number } | null = null,
    drag: { id: number; handle: RulerHandle; x: number; delta: number } | null = null,
    pending: number | undefined;
  const handles = (Object.keys(names) as RulerHandle[]).map((name) => {
    const element = doc.createElement('span');
    element.dataset.handle = name;
    element.title = names[name];
    layer.append(element);
    return [name, element] as const;
  });
  ruler.querySelector('.hwp-demo-ruler-clip')?.append(layer);
  ruler.append(guide);

  const place = (value: CanvasParagraphRuler) => {
    const places = handlePlaces(value);
    for (const [name, element] of handles)
      element.style.left = `${(value.left + places[name] / UNITS) * shown!.scale}px`;
  };
  function update() {
    pending = undefined;
    if (drag || events.signal.aborted) return;
    const host = options.getHost(),
      page = host?.getPageGeometry?.(),
      value = page && host?.getParagraphRuler?.();
    shown = value ? { value, scale: page.scale } : null;
    layer.hidden = !value;
    if (!value) return;
    layer.style.left = `${page.paperLeft - page.viewportLeft}px`;
    place(value);
  }
  const refresh = () => {
    pending ??= realm.requestAnimationFrame(update);
  };
  const changed = () => {
    const { handle, delta } = drag!;
    return draggedMargins(handle, shown!.value, delta);
  };
  const end = () => {
    drag = null;
    guide.hidden = true;
    refresh();
  };
  const signal = { signal: events.signal };
  for (const [name, element] of handles) {
    element.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button || !shown || drag) return;
        // 문서에 있는 커서와 선택을 그대로 둔다.
        event.preventDefault();
        element.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, handle: name, x: event.clientX, delta: 0 };
      },
      signal,
    );
    element.addEventListener(
      'pointermove',
      (event) => {
        if (drag?.id !== event.pointerId || !shown) return;
        drag.delta = ((event.clientX - drag.x) / shown.scale) * UNITS;
        const { value } = shown;
        place({ ...value, margins: { ...value.margins, ...changed() } });
        const box = element.getBoundingClientRect(),
          page = surface.getBoundingClientRect();
        guide.hidden = false;
        guide.style.left = `${box.left + box.width / 2}px`;
        guide.style.top = `${page.top}px`;
        guide.style.height = `${page.height}px`;
      },
      signal,
    );
    element.addEventListener(
      'pointerup',
      (event) => {
        if (drag?.id !== event.pointerId || !shown) return;
        const margins = changed(),
          before = shown.value.margins;
        const same = (Object.keys(margins) as (keyof typeof before)[]).every(
          (key) => Math.abs(margins[key]! - before[key]) < 1,
        );
        const moved = drag.delta !== 0 && !same;
        end();
        if (!moved) return;
        options.apply(margins).then(
          (done) => {
            options.onStatus(done ? '문단 여백을 바꿨습니다.' : '문단 여백을 바꾸지 못했습니다.');
            refresh();
          },
          () => options.onStatus('이 문단의 여백은 눈금자로 바꿀 수 없습니다.'),
        );
      },
      signal,
    );
    for (const type of ['pointercancel', 'lostpointercapture'] as const)
      element.addEventListener(type, () => drag && end(), signal);
  }
  realm.addEventListener(
    'keydown',
    (event) => {
      if (!drag || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      end();
    },
    { capture: true, signal: events.signal },
  );
  surface.addEventListener('scroll', refresh, { capture: true, signal: events.signal });
  realm.addEventListener('resize', refresh, signal);
  const unsubscribe = options.getHost()?.subscribePageStatus?.(refresh);
  refresh();
  return {
    refresh,
    dispose() {
      events.abort();
      if (pending !== undefined) realm.cancelAnimationFrame(pending);
      unsubscribe?.();
      layer.remove();
      guide.remove();
    },
  };
}
