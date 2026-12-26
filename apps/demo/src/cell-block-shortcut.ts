import type { DemoCommand } from './shell-contract.ts';
import { inputMethodKey, takeInputMethodKey } from './input-method-key.ts';

/** 한글처럼 셀 블록에서는 글자 키 하나로 표를 고친다. */
const keys: Readonly<Record<string, DemoCommand>> = {
  KeyA: 'table-fill',
  KeyC: 'table-cell-appearance',
  KeyL: 'table-cell-appearance',
  KeyP: 'table-cell-properties',
  KeyH: 'table-cell-height-equal',
  KeyW: 'table-cell-width-equal',
  KeyM: 'table-cell-merge',
  KeyS: 'table-cell-split',
};

export function mountCellBlockShortcuts(options: {
  root: HTMLElement;
  hasCellBlock: () => boolean;
  available: (command: DemoCommand) => boolean;
  execute: (command: DemoCommand) => void | Promise<void>;
  onUnavailable: (command: DemoCommand) => void;
  onError: (error: unknown) => void;
}) {
  const keydown = (event: KeyboardEvent) => {
    const command = keys[event.code];
    if (
      !command ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      event.getModifierState?.('AltGraph') ||
      !(event.target as HTMLElement | null)?.matches?.('[data-hwpjs-document-input]') ||
      !options.hasCellBlock()
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    const run = () => {
      try {
        if (!options.available(command)) return options.onUnavailable(command);
        Promise.resolve(options.execute(command)).catch(options.onError);
      } catch (error) {
        options.onError(error);
      }
    };
    if (inputMethodKey(event)) takeInputMethodKey(event, run);
    else run();
  };
  options.root.addEventListener('keydown', keydown, true);
  return { dispose: () => options.root.removeEventListener('keydown', keydown, true) };
}
