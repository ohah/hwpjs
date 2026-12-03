import type {
  createHwp5TextboxInnerInsetsEditor,
  createHwpxTextboxInnerInsetsEditor,
} from '@hwpjs/core';
import type { DrawingPropertiesCapture } from './drawing-properties-port.ts';
import type { ObjectPropertiesEditGate } from './object-properties-edit-gate.ts';
import { outerMarginFields } from './object-outer-margins-input.ts';

export type TextboxInnerInsetsEditors = {
  hwp5?: ReturnType<typeof createHwp5TextboxInnerInsetsEditor>;
  hwpx?: ReturnType<typeof createHwpxTextboxInnerInsetsEditor>;
};
type HwpxEditor = NonNullable<TextboxInnerInsetsEditors['hwpx']>;
type InsetsObservation = Pick<
  Awaited<ReturnType<HwpxEditor['capture']>>,
  'margins' | 'width' | 'height'
>;
type InsetsPort<Capture> = {
  available: HwpxEditor['available'];
  capture(...args: Parameters<HwpxEditor['capture']>): Promise<Capture>;
  current(capture: Capture): boolean;
  apply(
    capture: Capture,
    change: Parameters<HwpxEditor['apply']>[1],
  ): ReturnType<HwpxEditor['apply']>;
  release(capture: Capture): Promise<unknown>;
};

export function textboxInsetUnits(raw: string, maxUnits = 0xffffffff): number {
  const text = raw.trim();
  if (text.length > 40 || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))
    throw Error('InvalidTextboxInnerInset');
  const [whole, fraction = ''] = text.split('.');
  const exact = fraction.replace(/0+$/, '');
  if (exact.length > 3) throw Error('InvalidTextboxInnerInset');
  const thousandths = BigInt(whole || '0') * 1000n + BigInt(exact.padEnd(3, '0'));
  const units = (thousandths * 36n + 63n) / 127n;
  if (units > BigInt(maxUnits)) throw Error('InvalidTextboxInnerInset');
  return Number(units);
}

export function textboxInsetMillimeters(units: number): string {
  const thousandths = (BigInt(units) * 127n + 18n) / 36n;
  const decimal = String(thousandths % 1000n)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return String(thousandths / 1000n) + (decimal ? '.' + decimal : '');
}

export function createTextboxInnerInsetsForm<Capture extends InsetsObservation>(
  root: HTMLElement,
  footer: HTMLElement,
  port: InsetsPort<Capture> | undefined,
  owner: DrawingPropertiesCapture,
  ownerCurrent: () => boolean,
  gate: ObjectPropertiesEditGate,
  onApplied: () => void,
) {
  if (!port || !owner.innerInsets || !port.available() || !ownerCurrent()) return undefined;
  const doc = root.ownerDocument,
    group = doc.createElement('fieldset'),
    legend = doc.createElement('legend'),
    status = doc.createElement('p'),
    apply = doc.createElement('button');
  legend.textContent = '글상자 안쪽 여백';
  status.setAttribute('role', 'status');
  status.textContent = '현재 글상자의 안쪽 여백을 확인하고 있습니다.';
  apply.type = 'button';
  apply.dataset.role = 'textbox-inner-insets-apply';
  apply.textContent = '안쪽 여백 적용';
  apply.disabled = true;
  group.append(legend);
  const inputs = Object.fromEntries(
    outerMarginFields.map((field, index) => {
      const label = doc.createElement('label'),
        input = doc.createElement('input');
      label.textContent = ['왼쪽', '오른쪽', '위쪽', '아래쪽'][index] + ' (mm)';
      input.type = 'text';
      input.inputMode = 'decimal';
      input.dataset.role = 'textbox-inner-insets-' + field;
      input.disabled = true;
      label.append(input);
      group.append(label);
      return [field, input] as const;
    }),
  ) as Record<(typeof outerMarginFields)[number], HTMLInputElement>;
  group.append(status);
  root.append(group);
  footer.append(apply);
  let capture: Capture | undefined,
    disposed = false,
    busy = true,
    composing = false,
    legacyIME = false;
  const current = () => !disposed && ownerCurrent();
  const maxUnits = owner.format === 'hwp5' ? 0x7fff : 0xffffffff;
  const draft = (source: Capture) => {
    const read = (field: (typeof outerMarginFields)[number]) => {
      const value = inputs[field].value.trim();
      return value === textboxInsetMillimeters(source.margins[field])
        ? source.margins[field]
        : textboxInsetUnits(value, maxUnits);
    };
    const margins = {
      left: read('left'),
      right: read('right'),
      top: read('top'),
      bottom: read('bottom'),
    };
    if (
      margins.left + margins.right >= source.width ||
      margins.top + margins.bottom >= source.height
    )
      throw Error('InvalidTextboxInnerInset');
    return margins;
  };
  function refresh() {
    const owned = capture;
    const valid = current() && owned !== undefined && port!.current(owned);
    let changed = false;
    if (valid && owned) {
      try {
        const values = draft(owned);
        changed = outerMarginFields.some((field) => values[field] !== owned.margins[field]);
      } catch {}
    }
    apply.disabled =
      !valid || !changed || busy || composing || legacyIME || !gate.allowed('innerInsets');
    for (const field of outerMarginFields) inputs[field].disabled = busy || !valid || gate.busy;
  }
  const events = new AbortController(),
    listen = { signal: events.signal },
    unsubscribe = gate.subscribe(refresh);
  group.addEventListener(
    'input',
    () => {
      const original = capture?.margins;
      gate.setDirty(
        'innerInsets',
        !!original &&
          outerMarginFields.some(
            (field) => inputs[field].value.trim() !== textboxInsetMillimeters(original[field]),
          ),
      );
      status.textContent = '';
      refresh();
    },
    listen,
  );
  group.addEventListener(
    'compositionstart',
    () => {
      composing = true;
      refresh();
    },
    listen,
  );
  group.addEventListener(
    'compositionend',
    () => {
      composing = legacyIME = false;
      refresh();
    },
    listen,
  );
  group.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) {
        legacyIME = true;
        refresh();
      }
    },
    listen,
  );
  group.addEventListener(
    'keyup',
    (event) => {
      legacyIME = event.isComposing;
      refresh();
    },
    listen,
  );
  apply.addEventListener(
    'click',
    async () => {
      const owned = capture;
      if (apply.disabled || !owned || !current() || !port.current(owned)) return;
      let margins: Capture['margins'];
      try {
        margins = draft(owned);
      } catch {
        status.textContent =
          '각 방향에 0 이상인 mm 값을 입력하세요. 양쪽 여백의 합은 글상자 크기보다 작아야 합니다.';
        refresh();
        return;
      }
      if (!gate.begin('innerInsets')) return;
      capture = undefined;
      busy = true;
      refresh();
      try {
        const reply = await port.apply(owned, { expected: owned.margins, margins });
        if (disposed) return;
        if (reply.status === 'committed-with-snapshot' || reply.status === 'known-no-op')
          onApplied();
        else status.textContent = '안쪽 여백 적용 상태를 확인하려면 개체 속성을 다시 열어주세요.';
      } catch {
        if (!disposed)
          status.textContent = '안쪽 여백을 확인하지 못했습니다. 개체 속성을 다시 열어주세요.';
      } finally {
        void port.release(owned).catch(() => {});
        busy = false;
        gate.end('innerInsets');
        if (!disposed) refresh();
      }
    },
    listen,
  );
  void (async () => {
    try {
      const owned = await port.capture({ kind: 'drawing', ...owner.target }, owner.token, current);
      if (!current() || !port.current(owned)) {
        void port.release(owned).catch(() => {});
        return;
      }
      capture = owned;
      for (const field of outerMarginFields)
        inputs[field].value = textboxInsetMillimeters(owned.margins[field]);
      status.textContent = '';
    } catch {
      if (!disposed) {
        group.hidden = true;
        apply.hidden = true;
      }
    } finally {
      busy = false;
      if (!disposed) refresh();
    }
  })();
  return {
    dispose() {
      disposed = true;
      events.abort();
      unsubscribe();
      const owned = capture;
      capture = undefined;
      if (owned) void port.release(owned).catch(() => {});
      apply.remove();
      group.remove();
    },
  };
}
