import { rowItemBox, rowLeft, rowTop } from './row-geometry.mjs';

// Stored prefix display uses its native owner's style, not a text code unit.
export function paintNumberPrefix(ctx, row, index, paragraph, fontAt, scrollTop) {
  if (!row.numberPrefix) return false;
  const marker = row.numberPrefix;
  if (marker.kind === 'paragraph-marker') {
    ctx.save();
    try {
      ctx.font = fontAt(paragraph, marker.unit, marker.kind);
      ctx.fillStyle = fontAt.color?.(paragraph, marker.unit, marker.kind) ?? ctx.fillStyle;
      ctx.translate(
        rowLeft(row) + marker.offset,
        rowTop(row, index) - scrollTop + rowItemBox(row, 'prefix').top,
      );
      // 잰 폭에는 장평과 원본 글꼴 폭이 들어 있다. 같은 폭으로 그린다.
      const natural = ctx.measureText(marker.text).width;
      if (natural > 0 && marker.glyphWidth > 0) ctx.scale(marker.glyphWidth / natural, 1);
      ctx.fillText(marker.text, 0, 0);
    } finally {
      ctx.restore();
    }
    return true;
  }
  ctx.font = fontAt(paragraph, 0, 'number-prefix');
  ctx.fillText(
    row.numberPrefix.text,
    rowLeft(row),
    rowTop(row, index) -
      scrollTop +
      rowItemBox(row, 'prefix').top +
      (fontAt.script(paragraph, 0, 'number-prefix')?.offset ?? 0),
  );
  return true;
}
