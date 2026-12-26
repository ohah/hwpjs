import { test, expect } from 'bun:test';
import { getSelectionFormatting } from '@hwpjs/core';
import { createFormattingDialogController } from '../src/formatting-dialog-controller.ts';
import { documentFixture, fire } from './formatting-dialog-test-dom.ts';
const tick = () => new Promise((resolve) => setImmediate(resolve));
function state(options: any = {}) {
  const token = {
    editorId: 'test',
    documentId: options.doc ?? 'doc',
    generation: 1,
    operationRevision: 0,
    viewRevision: 0,
  };
  return {
    ...token,
    token,
    status: 'ready',
    stateVersion: options.version ?? 1,
    selection: {
      ...token,
      coordinateSpace: 'display',
      format: 'hwpx',
      owner: 'section:0:body',
      section: 0,
      paragraph: 0,
      startUnit: options.start ?? 0,
      endUnit: options.end ?? 2,
      affinity: 'forward',
    },
    content: {
      format: 'hwpx',
      characterPropertiesAvailable: true,
      paragraphAlignmentAvailable: true,
      characterShapes: [{ id: 0, bold: true, italic: false, height: 1200 }],
      paragraphs: [
        {
          section: 0,
          paragraph: 0,
          text: 'AB',
          editable: !options.readonly,
          selectionOwner: 'section:0:body',
          characterRanges: [{ start: 0, end: 2, charShapeId: 0 }],
          paragraphShape: { alignment: 1 },
        },
      ],
    },
  } as any;
}
function fixture(options: any = {}) {
  const dom = documentFixture(),
    listeners = new Set<(s: any) => void>(),
    calls: any[] = [],
    statuses: string[] = [],
    notifications: boolean[] = [];
  let current = state(options),
    focus = 0,
    controller: any;
  const capture = (kind: any) => {
    const f = getSelectionFormatting(current),
      field = (value: any, reason: any) => ({ value, reason, enabled: reason === null });
    return {
      kind,
      state: current,
      formatting: f,
      fields: {
        size: field(f.size, f.characterAvailableReason),
        bold: field(f.bold, f.characterAvailableReason),
        italic: field(f.italic, f.characterAvailableReason),
        alignment: field(f.align, f.paragraphAvailableReason),
      },
    };
  };
  const port: any = {
    captureDialog: capture,
    applyDialog: async (_observation: any, patch: any) => {
      calls.push(patch);
      return options.apply ? options.apply(patch) : { kind: 'unchanged' };
    },
  };
  controller = createFormattingDialogController({
    root: dom.root as any,
    port,
    getState: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onStatus: (message) => statuses.push(message),
    onClose: () => {
      focus++;
    },
    onPresentationChange: () =>
      notifications.push(controller.presentation()['character-properties'].enabled),
  });
  return {
    ...dom,
    controller,
    calls,
    statuses,
    notifications,
    open: (kind = 'character') =>
      controller.action({
        command: kind === 'character' ? 'character-properties' : 'paragraph-properties',
      }),
    get focus() {
      return focus;
    },
    publish(options: any) {
      current = state(options);
      for (const listener of listeners) listener(current);
    },
    dispose: () => controller.dispose(),
  };
}
test('open/dirty0 close updates shell presentation separately from focus', async () => {
  const f = fixture();
  f.open();
  expect(f.notifications).toEqual([false]);
  fire(f.role('format-confirm'), 'click');
  await tick();
  expect(f.calls).toEqual([{ kind: 'character', properties: {} }]);
  expect(f.role('formatting-dialog')).toBeUndefined();
  expect(f.notifications.at(-1)).toBe(true);
  expect(f.focus).toBe(1);
  f.dispose();
});
test('changed then restored size and booleans produce sparse dirty0, never defaults', async () => {
  const f = fixture();
  f.open();
  for (const v of ['24', '12']) {
    f.role('format-size').value = v;
    fire(f.role('format-size'), 'input');
  }
  for (const v of ['false', 'true']) {
    f.role('format-bold').value = v;
    fire(f.role('format-bold'), 'change');
  }
  fire(f.role('format-confirm'), 'click');
  await tick();
  expect(f.calls[0]).toEqual({ kind: 'character', properties: {} });
  f.dispose();
});
test('one confirm forwards all three dirty fields exactly once', async () => {
  const f = fixture();
  f.open();
  f.role('format-size').value = '24';
  fire(f.role('format-size'), 'input');
  for (const [role, value] of [
    ['format-bold', 'false'],
    ['format-italic', 'true'],
  ]) {
    f.role(role).value = value;
    fire(f.role(role), 'change');
  }
  fire(f.role('format-confirm'), 'click');
  await tick();
  expect(f.calls).toEqual([
    { kind: 'character', properties: { size: 2400, bold: false, italic: true } },
  ]);
  f.dispose();
});
test('readonly and collapsed character dialogs are observation/cancel only', () => {
  for (const opts of [{ readonly: true }, { end: 0 }]) {
    const f = fixture(opts);
    f.open();
    expect(f.role('format-confirm').disabled).toBe(true);
    expect(f.role('format-cancel').disabled).toBe(false);
    fire(f.role('format-confirm'), 'click');
    expect(f.calls.length).toBe(0);
    fire(f.role('format-cancel'), 'click');
    expect(f.role('formatting-dialog')).toBeUndefined();
    f.dispose();
  }
});
test('stale document/selection blocks confirm, close notifies without focus stealing', () => {
  for (const next of [
    { doc: 'other', version: 2 },
    { start: 1, version: 2 },
  ]) {
    const f = fixture();
    f.open();
    f.publish(next);
    expect(f.role('format-confirm').disabled).toBe(true);
    fire(f.role('format-confirm'), 'click');
    expect(f.calls.length).toBe(0);
    fire(f.role('format-cancel'), 'click');
    expect(f.focus).toBe(0);
    expect(f.notifications.at(-1)).toBe(true);
    f.dispose();
  }
});
test('pending blocks duplicate confirm/Escape/native cancel; settled close re-enables menu', async () => {
  let settle: any;
  const f = fixture({
    apply: () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  });
  f.open();
  f.role('format-size').value = '24';
  fire(f.role('format-size'), 'input');
  const layer = f.role('formatting-dialog');
  fire(f.role('format-confirm'), 'click');
  fire(f.role('format-confirm'), 'click');
  fire(layer, 'keydown', { key: 'Escape', keyCode: 27 });
  expect(fire(layer, 'cancel').defaultPrevented).toBe(true);
  expect(f.calls.length).toBe(1);
  expect(layer.open).toBe(true);
  settle({ kind: 'unchanged' });
  await tick();
  expect(f.role('formatting-dialog')).toBeUndefined();
  expect(f.notifications.at(-1)).toBe(true);
  f.dispose();
});
test('dispose during pending has no late status/presentation/focus callback', async () => {
  let settle: any;
  const f = fixture({
    apply: () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  });
  f.open();
  fire(f.role('format-confirm'), 'click');
  f.dispose();
  const counts = [f.statuses.length, f.notifications.length, f.focus];
  settle({ kind: 'unchanged' });
  await tick();
  expect([f.statuses.length, f.notifications.length, f.focus]).toEqual(counts);
});
test('local composition guards flagless Escape/native cancel, Enter and 229', async () => {
  const f = fixture();
  f.open();
  const layer = f.role('formatting-dialog');
  fire(layer, 'compositionstart');
  for (const event of [
    { key: 'Escape', keyCode: 27 },
    { key: 'Enter', keyCode: 13 },
    { key: 'Enter', keyCode: 229 },
  ])
    fire(layer, 'keydown', event);
  fire(layer, 'cancel');
  expect(layer.open).toBe(true);
  expect(f.calls.length).toBe(0);
  expect(f.focus).toBe(0);
  fire(layer, 'compositionend');
  fire(layer, 'keydown', { key: 'Enter', keyCode: 13 });
  await tick();
  expect(f.calls.length).toBe(1);
  expect(f.role('formatting-dialog')).toBeUndefined();
  f.dispose();
});
test('Tab endpoints trap focus; composition arrows do not switch tabs', () => {
  const f = fixture();
  f.open();
  const layer = f.role('formatting-dialog'),
    first = f.role('dialog-dismiss'),
    tab = f.role('format-tab-basic'),
    last = f.role('format-cancel');
  last.focus();
  fire(layer, 'keydown', { key: 'Tab' });
  expect(f.doc.activeElement.dataset.role).toBe(first.dataset.role);
  fire(layer, 'keydown', { key: 'Tab', shiftKey: true });
  expect(f.doc.activeElement.dataset.role).toBe(last.dataset.role);
  fire(layer, 'compositionstart');
  fire(tab, 'keydown', { key: 'ArrowRight', keyCode: 229 });
  expect(tab.getAttribute('aria-selected')).toBe('true');
  fire(layer, 'compositionend');
  fire(tab, 'keydown', { key: 'ArrowRight' });
  expect(f.role('format-tab-extension').getAttribute('aria-selected')).toBe('true');
  f.dispose();
});
test('0.001pt is rejected without rounding or applying last valid draft', () => {
  const f = fixture();
  f.open();
  f.role('format-size').value = '0.001';
  fire(f.role('format-size'), 'input');
  fire(f.role('format-confirm'), 'click');
  expect(f.calls.length).toBe(0);
  expect(f.role('formatting-dialog').open).toBe(true);
  f.dispose();
});
test('all six alignment enum choices stay one sparse paragraph request', async () => {
  for (const value of ['JUSTIFY', 'LEFT', 'RIGHT', 'CENTER', 'DISTRIBUTE', 'DISTRIBUTE_SPACE']) {
    const f = fixture();
    f.open('paragraph');
    f.role('format-alignment').value = value;
    fire(f.role('format-alignment'), 'change');
    fire(f.role('format-confirm'), 'click');
    await tick();
    expect(f.calls.length).toBe(1);
    expect(f.calls[0]).toEqual(
      value === 'LEFT' ? { kind: 'paragraph' } : { kind: 'paragraph', alignment: value },
    );
    f.dispose();
  }
});
test('view exposes current values and remaining fields without development jargon', () => {
  const f = fixture();
  f.open();
  expect(f.text()).toContain('12pt');
  expect(f.text()).toContain('이 창에서 바꾸지 않는 항목');
  expect(f.text()).not.toMatch(/Native|공개 관측|원자.*계약|임시 연속|1차 연결/);
  f.dispose();
});
