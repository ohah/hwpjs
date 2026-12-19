import { HFT_HANGUL_METRICS } from './hft-hangul-metrics.mjs';
import { createCharacterFontSource } from './character-font-display.mjs';
import { HFT_ASCII_METRICS } from './hft-ascii-metrics.mjs';
import { canvasFontSize } from './canvas-font-size.mjs';

export function createMeasuredFontWidth(content) {
  const sourceAt = createCharacterFontSource(content);
  const choiceShapes = choiceLabelShapes(content, sourceAt);
  return (shape, paragraph, unit, kind, text, cssFont) => {
    if (
      !['hwp5', 'hwpx'].includes(content.format) ||
      kind !== 'text' ||
      typeof text !== 'string' ||
      text.length !== 1 ||
      text !== paragraph?.text?.[unit] ||
      !Number.isInteger(shape?.height) ||
      shape.height <= 0 ||
      typeof shape.bold !== 'boolean' ||
      shape.italic !== false
    )
      return null;
    // In the observed 11pt Malgun Gothic cell, the embedded preview places
    // successive literal squares 7.5em and 4em apart. Keep the full label on
    // one metric policy so a paper-relative mark stays over the selected box.
    if (
      choiceShapes.has(shape.id) &&
      shape.height === 1100 &&
      !shape.bold &&
      paragraph.tableCell &&
      !paragraph.clipped &&
      paragraph.characterRanges?.length === 1 &&
      paragraph.characterRanges[0].charShapeId === shape.id &&
      paragraph.characterRanges[0].start === 0 &&
      paragraph.characterRanges[0].end === paragraph.text.length &&
      paragraph.text.length <= 256 &&
      /^[ □가-힣]+$/u.test(paragraph.text) &&
      paragraph.text.indexOf('□') !== paragraph.text.lastIndexOf('□') &&
      /[가-힣]/u.test(paragraph.text)
    ) {
      const size = canvasFontSize(typeof cssFont === 'function' ? cssFont() : cssFont);
      return size ? size.pixels * (text === ' ' ? 0.5 : 1) : null;
    }
    const code = text.charCodeAt(0);
    const hangul = content.format === 'hwp5' && code >= 0xac00 && code <= 0xd7a3;
    if (!hangul && (code < 0x20 || code > 0x7e)) return null;
    // 굵은체의 직접 advance 근거는 숫자/소수점 범위입니다. 공백/라틴 전체로 확대하지 않습니다.
    if (shape.bold && !((code >= 0x30 && code <= 0x39) || code === 0x2e)) return null;
    const source = sourceAt(shape.id, paragraph.text, unit),
      metadata = source?.metadata;
    const selected =
      content.format === 'hwpx'
        ? metadata?.format === 'hwpx' &&
          metadata.font?.type === 'HFT' &&
          metadata.font.face === source.name &&
          ['0', 'false'].includes(metadata.font.isEmbedded) &&
          metadata.substitute == null
        : Number.isInteger(metadata?.attributes) &&
          metadata.attributes >= 0 &&
          metadata.attributes <= 255 &&
          (metadata.attributes & 0x9f) === 2 &&
          metadata.substitute === null &&
          Array.isArray(metadata.typeInfo) &&
          metadata.typeInfo.length === 10;
    const metrics = hangul ? HFT_HANGUL_METRICS : HFT_ASCII_METRICS;
    if (!selected || !Object.hasOwn(metrics, source.name)) return null;
    // 적용 대상이 아닌 글꼴에는 CSS 스타일을 다시 계산하지 않습니다.
    const table = metrics[source.name],
      size = canvasFontSize(typeof cssFont === 'function' ? cssFont() : cssFont);
    if (!table || !size || !(size.pixels > 0)) return null;
    return hangul
      ? (table.width * size.pixels) / table.em
      : (table.widths[code - table.first] * size.pixels) / table.em;
  };
}

function choiceLabelShapes(content, sourceAt) {
  const shapes = new Set();
  if (content.format !== 'hwp5') return shapes;
  const neutral = (values, n) => values?.length === 7 && values.every((value) => value === n);
  for (const { id, values } of content.characterFontMetrics ?? []) {
    if (
      !neutral(values?.ratio, 100) ||
      !neutral(values.relativeSize, 100) ||
      !neutral(values.offset, 0) ||
      !neutral(values.spacing, 0)
    )
      continue;
    if (
      ['가', '□'].every((text) => {
        const source = sourceAt(id, text, 0);
        return (
          source?.name === '맑은 고딕' &&
          source.metadata?.attributes === 0x61 &&
          source.metadata.defaultName === 'Malgun Gothic' &&
          source.metadata.substitute === null
        );
      })
    )
      shapes.add(id);
  }
  return shapes;
}
