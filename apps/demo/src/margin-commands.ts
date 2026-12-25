// 저장값은 거리의 두 배이므로 한 번에 10pt, 기본 크기의 한 글자다.
export const MARGIN_STEP = 2000;
const step = (fields: readonly string[], by: number, minimum = 0) => ({ fields, by, minimum });
export const marginSteps = {
  'widen-left-margin': step(['left'], 1),
  'narrow-left-margin': step(['left'], -1),
  'widen-right-margin': step(['right'], 1),
  'narrow-right-margin': step(['right'], -1),
  'widen-side-margins': step(['left', 'right'], 1),
  'narrow-side-margins': step(['left', 'right'], -1),
  'indent-first-line': step(['indent'], 1, -Infinity),
  'outdent-first-line': step(['indent'], -1, -Infinity),
};
export type MarginCommand = keyof typeof marginSteps;
export const marginCommands = Object.freeze(Object.keys(marginSteps) as MarginCommand[]);
export const isMarginCommand = (command: string): command is MarginCommand =>
  Object.hasOwn(marginSteps, command);
