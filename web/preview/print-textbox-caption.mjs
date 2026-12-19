import { automaticNumberText } from './automatic-number-text.mjs';

const marker = '\ufffc';

function captionNumber(paragraph, h5) {
  const rows = paragraph.automaticNumbers ?? [];
  const unit = paragraph.text.indexOf(marker);
  if (unit < 0) return rows.length === 0 ? { number: null } : null;
  if (rows.length !== 1 || paragraph.text.lastIndexOf(marker) !== unit || rows[0].unit !== unit)
    return null;
  const { hwp5Source: raw, source } = rows[0];
  const text = automaticNumberText(paragraph, unit);
  if (
    !/^[1-9]\d*$/.test(text ?? '') ||
    source?.format?.supscript !== false ||
    !Number.isSafeInteger(source.values?.num) ||
    text !== String(source.values.num) ||
    (h5
      ? raw?.kind !== 3 ||
        raw.attributes !== 3 ||
        raw.shape !== 0 ||
        raw.superscript !== false ||
        raw.symbol !== 0 ||
        raw.prefix !== 0 ||
        raw.suffix !== 0 ||
        raw.extra_bytes !== 0 ||
        raw.number !== source.values.num ||
        raw.paragraph !== paragraph.paragraph ||
        source.hwp5PageNumber !== false
      : source.values.raw?.[1] !== 'PICTURE' ||
        source.values.other_attributes !== 0 ||
        source.format.raw?.[0] !== 'DIGIT' ||
        source.format.other_attributes !== 0)
  )
    return null;
  return { number: { unit, text } };
}

export function printTextboxCaptionSource(content, row, members) {
  const source = row.source.caption;
  if (source == null) return members.length === 0 ? { caption: null } : null;
  if (
    source.side !== 3 ||
    source.text_direction !== 0 ||
    source.line_wrap !== 0 ||
    !Number.isSafeInteger(source.gap) ||
    source.gap < 0 ||
    members.length !== 1 ||
    content.automaticNumberErrors?.some((error) => error.section === row.section)
  )
    return null;
  const [paragraph] = members;
  if (
    paragraph.drawingCaption.captionNode !== source.caption_node ||
    paragraph.drawingCaption.listNode !== source.list_node ||
    paragraph.drawingText ||
    paragraph.tableCaption ||
    paragraph.tableCell ||
    paragraph.clipped ||
    paragraph.automaticNumberPrefixes?.length ||
    typeof paragraph.text !== 'string' ||
    !paragraph.text.trim() ||
    Array.from(paragraph.text).some((unit) => unit.charCodeAt(0) < 32)
  )
    return null;
  const label = captionNumber(paragraph, content.format === 'hwp5');
  if (!label) return null;
  return {
    caption: { paragraph: paragraph.paragraph, text: paragraph.text, number: label.number },
  };
}

export function printTextboxGlyphText(receipt, row, start, end) {
  const number = receipt.number;
  if (number?.unit === start && end === start + 1) return number.text;
  if (receipt.columnMarker && start === 0 && end === 1) return '';
  const base = row.startUnit ?? 0;
  return row.text.slice(start - base, end - base);
}
