// HWP5 CharShape bits 26–29 use table 25, the same zero-based lines as underlines.
import { underlineStyle } from './underline-style.mjs';
export function strikeStyle(enabled, row) {
  return enabled === true ? underlineStyle('center', row) : null;
}
