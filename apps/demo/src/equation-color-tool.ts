import type { Hwp5EquationColorTarget } from '@hwpjs/core';
import {
  createObjectColorTool,
  type ObjectColorSelection,
  type ObjectColorToolOptions,
} from './object-color-tool.ts';

export type EquationColorSelection = ObjectColorSelection<Hwp5EquationColorTarget> &
  Readonly<{ format: 'hwp5' | 'hwpx' }>;

export function createEquationColorTool<Capture extends { readonly colorRgb: number }>(
  options: Omit<
    ObjectColorToolOptions<Hwp5EquationColorTarget, Capture, EquationColorSelection>,
    'role' | 'title' | 'subject' | 'fieldLabel' | 'fieldPrefix'
  >,
) {
  return createObjectColorTool<Hwp5EquationColorTarget, Capture, EquationColorSelection>({
    ...options,
    role: (selection) =>
      selection.format === 'hwp5' ? 'hwp5-equation-color' : 'hwpx-equation-color',
    title: '수식 색상',
    subject: '수식',
    fieldLabel: '글자 색',
    fieldPrefix: 'equation-foreground',
  });
}
