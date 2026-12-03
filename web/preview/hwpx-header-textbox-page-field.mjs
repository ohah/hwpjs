const plainDigits = ['DIGIT', '', '', '', '0'];

export function hwpxHeaderTextboxPageField(paragraph) {
  const numbers = paragraph.automaticNumbers;
  if (paragraph.clipped || !paragraph.drawingText || numbers?.length !== 1) return null;
  const [number] = numbers;
  const { source, unit } = number;
  const { values, format } = source ?? {};
  return Number.isSafeInteger(unit) &&
    unit >= 0 &&
    typeof paragraph.text === 'string' &&
    paragraph.text[unit] === '\ufffc' &&
    paragraph.text.indexOf('\ufffc') === unit &&
    paragraph.text.lastIndexOf('\ufffc') === unit &&
    Number.isSafeInteger(number.numberNode) &&
    number.numberNode >= 0 &&
    Number.isSafeInteger(number.anchorNode) &&
    number.anchorNode >= 0 &&
    source?.number_node === number.numberNode &&
    source.anchor_node === number.anchorNode &&
    values?.type_known === true &&
    Number.isSafeInteger(values.num) &&
    values.num > 0 &&
    values.num <= 0xffffffff &&
    Array.isArray(values.raw) &&
    values.raw.length === 2 &&
    values.raw[0] === String(values.num) &&
    values.raw[1] === 'PAGE' &&
    values.other_attributes === 0 &&
    format?.type_known === true &&
    format.supscript === false &&
    format.other_attributes === 0 &&
    Array.isArray(format.raw) &&
    format.raw.length === plainDigits.length &&
    plainDigits.every((value, index) => format.raw[index] === value)
    ? number
    : null;
}

export function resolveHwpxHeaderTextboxPageField(paragraph, pageNumber) {
  const number = hwpxHeaderTextboxPageField(paragraph);
  if (!number || !Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 0xffffffff)
    return null;
  return { unit: number.unit, text: String(pageNumber), number };
}
