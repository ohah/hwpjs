import { rowItemBox, rowLeft, rowTop } from './row-geometry.mjs';
import { canvasGlyphGeometry, paintCanvasGlyph } from './canvas-glyph-geometry.mjs';
import { pageTextLayer } from './page-text-layer.mjs';

const targets = new WeakMap();

/** The pictures that the bullets of a layout show. Every section shares them. */
export function bulletPictureTargets({ rows, hostNumberPrefixes = [] }) {
  if (!rows) return [];
  const known = targets.get(rows);
  if (known?.length === rows.length) return known.list;
  const nodes = new Set();
  for (const { numberPrefix } of [...rows, ...hostNumberPrefixes])
    if (numberPrefix?.picture !== undefined) nodes.add(numberPrefix.picture);
  const list = [...nodes].map((listNode) => ({ section: 0, listNode }));
  targets.set(rows, { length: rows.length, list });
  return list;
}

// Stored prefix display uses its native owner's style, not a text code unit.
export function paintNumberPrefix(ctx, row, index, paragraph, fontAt, scrollTop, picture) {
  if (!row.numberPrefix) return false;
  const marker = row.numberPrefix;
  if (marker.picture !== undefined) {
    const bitmap = picture?.(marker.picture);
    if (!bitmap) return true;
    // 글자 하나의 자리에 비율을 지켜 놓는다.
    const side = marker.glyphWidth,
      scale = Math.min(side / bitmap.width, side / bitmap.height),
      width = bitmap.width * scale,
      height = bitmap.height * scale;
    ctx.drawImage(
      bitmap,
      rowLeft(row) + marker.offset + (side - width) / 2,
      rowTop(row, index) - scrollTop + rowItemBox(row, 'prefix').top + (marker.height - height) / 2,
      width,
      height,
    );
    return true;
  }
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
      pageTextLayer(ctx)?.word(marker.text, 0, 0, natural, marker.height, row);
    } finally {
      ctx.restore();
    }
    return true;
  }
  ctx.font = fontAt(paragraph, 0, 'number-prefix');
  const top =
    rowTop(row, index) -
    scrollTop +
    rowItemBox(row, 'prefix').top +
    (fontAt.script(paragraph, 0, 'number-prefix')?.offset ?? 0);
  const previous = ctx.fillStyle;
  ctx.fillStyle = fontAt.color?.(paragraph, 0, 'number-prefix') ?? previous;
  try {
    if (paragraph?.automaticNumberPrefixes?.length === 1 && fontAt.measuredWidth) {
      const geometry = canvasGlyphGeometry(ctx, fontAt, paragraph, 0, 'number-prefix', marker.text);
      paintCanvasGlyph(ctx, geometry, rowLeft(row), top, (x, y, text) =>
        ctx.fillText(text ?? marker.text, x, y),
      );
    } else ctx.fillText(marker.text, rowLeft(row), top);
  } finally {
    ctx.fillStyle = previous;
  }
  pageTextLayer(ctx)?.word(
    row.numberPrefix.text,
    rowLeft(row),
    top,
    row.numberPrefix.width,
    row.numberPrefix.height,
    row,
  );
  return true;
}
