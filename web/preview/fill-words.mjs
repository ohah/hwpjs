import { CELL_HATCH_STYLES } from '../../js/cell-fill-command.mjs';

/**
 * A fill in one word, so that windows can compare the fills of several objects: `none`, a color,
 * `pattern:kind:face:lines`, `gradient:kind:angle:x:y:from:to`, or `other` for what they do not know.
 */
export const HATCHES = CELL_HATCH_STYLES;
export const GRADIENTS = ['LINEAR', 'RADIAL', 'CONICAL', 'SQUARE'];
const states = {
  linear_gradient: 'LINEAR',
  center_gradient: 'RADIAL',
  square_gradient: 'SQUARE',
  conical_gradient: 'CONICAL',
};
const plain = (color) => /^#[0-9a-f]{6}$/i.test(color ?? '');
const rgb = (color) => Number.parseInt(color.slice(1), 16);

/** The word for what a shape is painted with. */
export function fillWord(plan) {
  if (plan?.state === 'none') return 'none';
  if (plan?.state === 'solid') return plan.color;
  if (plan?.state === 'pattern' && plain(plan.background) && plain(plan.color))
    return `pattern:${plan.kind}:${lower(plan.background)}:${lower(plan.color)}`;
  const kind = states[plan?.state],
    from = plan?.stops?.[0]?.color,
    to = plan?.stops?.at(-1)?.color;
  if (!kind || !plain(from) || !plain(to)) return 'other';
  const [x, y] = (plan.center ?? [0.5, 0.5]).map((value) => Math.round(value * 100));
  return `gradient:${kind}:${(((plan.angle ?? 0) % 360) + 360) % 360}:${x}:${y}:${lower(from)}:${lower(to)}`;
}
const lower = (color) => color.toLowerCase();

/** The parts of a word. Null for one that says nothing about colors. */
export function readFillWord(word) {
  if (plain(word)) return { kind: 'solid', color: word };
  const [kind, ...rest] = (word ?? '').split(':');
  if (kind === 'pattern') return { kind, style: rest[0], color: rest[1], second: rest[2] };
  if (kind !== 'gradient') return null;
  const [style, angle, x, y, color, second] = rest;
  return { kind, style, angle: Number(angle), x: Number(x), y: Number(y), color, second };
}

/** The values of the edit `fill` for a word. */
export function fillEdit(word) {
  const fill = readFillWord(word);
  if (!fill) return { value: 0 };
  const color = rgb(fill.color);
  if (fill.kind === 'solid') return { value: 1, color };
  const second = rgb(fill.second);
  return fill.kind === 'pattern'
    ? { value: 2 + HATCHES.indexOf(fill.style), color, second }
    : {
        value: 8 + GRADIENTS.indexOf(fill.style),
        color,
        second,
        width: fill.angle,
        x: fill.x,
        y: fill.y,
      };
}
