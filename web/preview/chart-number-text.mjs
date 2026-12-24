/** Axis numbers in the simple number formats that charts carry. */
const PATTERN = /^([^#0?.,%]*)([#0?,]*)(?:\.([#0?]+))?(%?)([^#0?.,%]*)$/;
const LITERAL = /"([^"]*)"|\\(.)|_.|\*./g;

const general = (value) => String(Number(value.toPrecision(10)));

export function chartNumberText(value, format, percent = false) {
  if (!Number.isFinite(value)) return '';
  if (!format || /^general$/i.test(format))
    return percent ? `${general(value * 100)}%` : general(value);
  const sections = format.split(';');
  const own = value < 0 && sections.length > 1;
  const parts = (own ? sections[1] : sections[0])
    .replace(/\[[^\]]*\]/g, '')
    .replace(LITERAL, (_, quoted, escaped) => quoted ?? escaped ?? '')
    .match(PATTERN);
  // Dates, fractions and exponents are left as plain numbers.
  if (!parts || (!parts[2] && !parts[3])) return general(value);
  const [, before, whole, decimals = '', sign, after] = parts;
  const shown = (own ? -value : value) * (sign ? 100 : 1);
  if (Math.abs(shown) >= 1e21) return general(value);
  let text = shown.toFixed(Math.min(20, decimals.length));
  const optional = decimals.length - decimals.replace(/[#?]+$/, '').length;
  if (optional) text = text.replace(new RegExp(`\\.?0{1,${optional}}$`), '');
  if (whole.includes(',')) text = text.replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, ',');
  return before + text + sign + after;
}
