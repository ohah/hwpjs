import { compileKeymap, resolveKeyboardShortcut } from '@hwpjs/core';
import { expect, test } from 'bun:test';
import { DEMO_COMMAND_REGISTRY } from '../src/command-support.ts';
import { HANCOM_KEYMAP, hancomKeymapBeside } from '../src/hancom-keymap.ts';

const key = (code: string, held: object = {}) => ({
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  ...held,
});
test('every default names a known command and answers on each platform', () => {
  for (const { command } of HANCOM_KEYMAP.bindings)
    expect(Object.hasOwn(DEMO_COMMAND_REGISTRY, command)).toBe(true);
  const windows = compileKeymap(HANCOM_KEYMAP, 'windows');
  const mac = compileKeymap(HANCOM_KEYMAP, 'mac');
  expect(resolveKeyboardShortcut(windows, key('BracketRight', { ctrlKey: true }))?.command).toBe(
    'grow-font-size',
  );
  expect(resolveKeyboardShortcut(mac, key('BracketRight', { ctrlKey: true }))).toBeFalsy();
  expect(resolveKeyboardShortcut(mac, key('KeyL', { metaKey: true }))?.command).toBe(
    'character-properties',
  );
});
test('a key that the user already gave to another command stays with it', () => {
  const mine = {
    version: 1 as const,
    bindings: [{ id: 'mine', command: 'bold', code: 'KeyP', modifiers: ['Mod' as const] }],
  };
  expect(hancomKeymapBeside(mine).bindings).toEqual([
    expect.objectContaining({ command: 'print-preview', enabled: false }),
  ]);
});
