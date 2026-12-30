import { hwp5RadialCellFill } from './table-radial-fill.mjs';
import { hwp5DiagonalDirections } from '../../js/table-diagonal-directions.mjs';
import { tableDiagonalPaintPlan } from './table-diagonal-paint.mjs';
import { colorrefCss } from './colorref-css.mjs';
import { gradientStepStops, supportsCone, coneGradient } from './gradient-step-stops.mjs';
import { hwp5HatchStyle } from '../../js/hwp5-hatch-style.mjs';
import { HWP5_BORDER_LINES } from '../../js/border-fill-values.mjs';
import { rectangleImageId, readRectangleImage } from './rectangle-image.mjs';
import { bulletPictureId } from '../../js/bullet-picture.mjs';
import { PAGE_BACKGROUND_NODE } from '../../js/page-border.mjs';
import { tableBorderStroke } from './table-border-stroke.mjs';
import { OPAQUE_TOTAL_JPEG, TABLE_IMAGE_MODES } from './table-image-fill.mjs';
import { tableImageToneOf } from './table-image-tone.mjs';

// HWP5 width codes are source enums. The common painter consumes pixel strokes.
const widths = [0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 1, 1.5, 2, 3, 4, 5];
const borderStroke = (border, edge) =>
  tableBorderStroke({
    edge,
    line: HWP5_BORDER_LINES[border?.kind],
    widthMm: widths[border?.width],
    color: colorrefCss(border?.color),
  });
export function hwp5TableBorderPaintPlan(style, { cellImage = false } = {}) {
  let fill, diagonal;
  const fail = (error) => ({
    state: 'unavailable',
    error,
    ...(fill ? { fill } : {}),
    ...(diagonal?.diagonals?.length ? { diagonals: diagonal.diagonals } : {}),
  });
  if (!style?.fill_known || style.unknown_fill_bytes !== null || style.extra_bytes !== 0)
    return fail('UnsupportedHwp5TableFill');
  const hasImage = [2, 3, 6].includes(style.fill_flags);
  const picture = style.image?.picture;
  // Table 31 labels 15 as NONE. Viewer prints embedded, image-only
  // cell fills with that value at their original aspect ratio.
  const code = style.image?.mode;
  const mode =
    Number.isInteger(code) && (code < 15 || (code === 15 && cellImage))
      ? TABLE_IMAGE_MODES[code]
      : undefined;
  // A fill under the picture is not painted, so the picture has to cover it.
  const alone = style.fill_flags === 2;
  const tone =
    picture && [0, 1].includes(picture.effect)
      ? tableImageToneOf({ ...picture, gray: picture.effect === 1 })
      : undefined;
  if (
    hasImage &&
    (!mode ||
      (!alone && mode !== 'TOTAL') ||
      tone === undefined ||
      !Number.isInteger(picture.bin_data_id) ||
      picture.bin_data_id < 1 ||
      picture.bin_data_id > 0xffff ||
      (style.alpha !== null && style.alpha?.image !== 0))
  )
    return fail('UnsupportedHwp5TableFill');
  const baseFlags = hasImage ? style.fill_flags - 2 : style.fill_flags;
  if (baseFlags === 1) {
    const p = style.pattern;
    if (
      !p ||
      style.additional_bytes !== 0 ||
      style.gradient !== null ||
      (!hasImage && style.image !== null) ||
      (style.alpha !== null &&
        (style.alpha?.pattern !== 0 ||
          style.alpha.gradient !== null ||
          (!hasImage && style.alpha.image !== null)))
    )
      return fail('UnsupportedHwp5TableFill');
    // A set high byte is the reserved "no color" of a COLORREF.
    if (p.kind !== -1 || p.background >>> 24 !== 0xff) {
      const color = colorrefCss(p.background);
      if (!color) return fail('UnsupportedHwp5TableFillColor');
      if (p.kind === -1) fill = { state: 'solid', color };
      else {
        const kind = hwp5HatchStyle(p.kind),
          foreground = colorrefCss(p.foreground);
        if (!kind) return fail('UnsupportedHwp5TableFill');
        if (!foreground) return fail('UnsupportedHwp5TableFillColor');
        fill = {
          state: 'pattern',
          background: color,
          color: foreground,
          kind,
          rasterParity: 'unverified',
        };
      }
    }
  } else if (hwp5RadialCellFill(style)) {
    // This gray ramp is known band by band. Other radial fills follow the common rule.
    fill = hwp5RadialCellFill(style);
  } else if (baseFlags === 4) {
    const g = style.gradient;
    if (
      !g ||
      style.pattern !== null ||
      (!hasImage && style.image !== null) ||
      style.additional_bytes !== 1 ||
      !(
        [1, 2, 4].includes(g.kind) ||
        (g.kind === 3 && supportsCone(g.angle, g.center_x, g.center_y))
      ) ||
      !Array.isArray(g.positions) ||
      g.positions.length !== 0 ||
      !Array.isArray(g.colors) ||
      !Number.isSafeInteger(g.angle) ||
      g.angle < 0 ||
      g.angle > 0xffffffff ||
      ![g.center_x, g.center_y].every(
        (value) => Number.isInteger(value) && value >= 0 && value <= 100,
      ) ||
      (style.alpha !== null &&
        (style.alpha?.gradient !== 0 ||
          style.alpha.pattern !== null ||
          (!hasImage && style.alpha.image !== null)))
    )
      return fail('UnsupportedHwp5TableFill');
    try {
      const stops = gradientStepStops(g.colors.map(colorrefCss), g.blur, g.blur_center);
      if (stops.length)
        fill =
          g.kind === 3
            ? coneGradient(stops, g.angle, g.center_x, g.center_y)
            : g.kind !== 1
              ? {
                  state: g.kind === 4 ? 'square_gradient' : 'center_gradient',
                  ...(g.kind === 4 && { angle: g.angle }),
                  center: [g.center_x / 100, g.center_y / 100],
                  stops,
                  rasterParity: 'unverified',
                }
              : { state: 'linear_gradient', angle: g.angle, stops, rasterParity: 'unverified' };
    } catch {
      return fail('UnsupportedHwp5TableFill');
    }
  } else if (
    baseFlags !== 0 ||
    style.additional_bytes !== 0 ||
    style.pattern !== null ||
    style.gradient !== null ||
    (!hasImage && style.image !== null)
  )
    return fail('UnsupportedHwp5TableFill');
  if (hasImage) {
    if (
      (baseFlags === 1 && fill?.state !== 'solid') ||
      (baseFlags === 4 && fill?.state !== 'linear_gradient') ||
      (baseFlags === 0 &&
        style.alpha !== null &&
        (style.alpha.pattern !== null || style.alpha.gradient !== null))
    )
      return fail('UnsupportedHwp5TableFill');
    fill = {
      state: 'image',
      mode,
      resourceId: String(picture.bin_data_id),
      ...(!alone && { decodeProfile: OPAQUE_TOTAL_JPEG }),
      ...(tone && { tone }),
      rasterParity: 'unverified',
    };
  }
  if (
    !Number.isInteger(style.attributes) ||
    style.attributes < 0 ||
    style.attributes > 0xffff ||
    (style.attributes & 3) !== 0 ||
    !Array.isArray(style.borders) ||
    style.borders.length !== 5
  )
    return fail('UnsupportedHwp5TableBorder');
  const border = style.borders[4];
  diagonal = tableDiagonalPaintPlan(
    hwp5DiagonalDirections(style.attributes),
    border?.kind === 0 ? { none: true } : borderStroke(border),
  );
  const strokes = [];
  for (const [edge, border] of style.borders.slice(0, 4).entries()) {
    if (border?.kind === 0) continue;
    const stroke = borderStroke(border, edge);
    if (!stroke) return fail('UnsupportedHwp5TableBorder');
    strokes.push(stroke);
  }
  return {
    ...diagonal,
    state: strokes.length ? 'strokes' : 'none',
    ...(strokes.length ? { strokes } : {}),
    ...(fill ? { fill } : {}),
  };
}

// A zone with no paint cannot cover the cell image or change its strokes.
function permitsCellImage(table, styles) {
  if (table?.table_extra_bytes !== 0) return false;
  // What the zones paint is known when they are listed.
  if (table.zone_count === 0 || Array.isArray(table.zones)) return true;
  if (table.zone_count !== 1 || table.single_zone_border_fill_id == null) return false;
  const style = styles.get(table.single_zone_border_fill_id);
  if (style?.fill_flags !== 0) return false;
  const plan = hwp5TableBorderPaintPlan(style);
  return plan.state === 'none' && !plan.diagonals && !plan.diagonalDiagnostic;
}

export function hwp5TableBorderPaintIndex(content) {
  const index = { available: true, cells: new Map() },
    styles = new Map(content.hwp5BorderFillSources.map((style) => [style.id, style]));
  const duplicateStyles = styles.size !== content.hwp5BorderFillSources.length;
  for (const table of content.tables ?? [])
    for (const cell of table.cells ?? []) {
      const key = `${table.section}:${table.tableNode}:${cell.listNode}`,
        source = cell.layoutSource;
      const style = source && styles.get(source.border_fill_id);
      const bound =
        source &&
        source.table_record_node === table.tableNode &&
        source.list_node === cell.listNode;
      const noStyle =
        bound &&
        content.hwp5BorderFillSourceError == null &&
        source.border_fill_id === 0 &&
        !styles.has(0) &&
        table.layoutSource?.table_record_node === table.tableNode &&
        table.layoutSource.border_fill_id === 0 &&
        table.layoutSource.zone_count === 0;
      const plan =
        index.cells.has(key) || duplicateStyles
          ? { state: 'unavailable', error: 'AmbiguousHwp5TableBorderSource' }
          : noStyle
            ? { state: 'none' }
            : !bound || !style
              ? { state: 'unavailable', error: 'MissingHwp5TableBorderSource' }
              : hwp5TableBorderPaintPlan(style, { cellImage: true });
      index.cells.set(
        key,
        plan.fill?.state === 'image' &&
          (table.layoutSource?.table_record_node !== table.tableNode ||
            !permitsCellImage(table.layoutSource, styles))
          ? { state: 'unavailable', error: 'UnsupportedHwp5TableImageOwner' }
          : plan,
      );
    }
  return index;
}

// Resolve the current table cell before reading its embedded BinData ordinal.
export function readHwp5TableBackgroundBytes(editor, section, listNode) {
  const rectangle = rectangleImageId(listNode);
  if (rectangle !== null) return readRectangleImage(editor, section, rectangle);
  const bullet = bulletPictureId(listNode);
  if (bullet !== null && listNode !== PAGE_BACKGROUND_NODE)
    return editor.binaryResource(bullet, { maxBytes: 32 * 1024 * 1024 });
  if (listNode === PAGE_BACKGROUND_NODE) {
    const image = editor.pageBorder(section)?.image;
    if (!image) throw new Error('MissingBackgroundImage');
    return editor.binaryResource(image.data, { maxBytes: 32 * 1024 * 1024 });
  }
  const cells = editor.cellLayoutSources(section).filter((cell) => cell.list_node === listNode);
  if (cells.length !== 1) throw new Error('MissingHwp5TableImageOwner');
  const [cell] = cells;
  const tables = editor
    .tableLayoutSources(section)
    .filter((table) => table.table_record_node === cell.table_record_node);
  const rows = editor.borderFillSources();
  const styles = new Map(rows.map((style) => [style.id, style]));
  if (tables.length !== 1 || styles.size !== rows.length || !permitsCellImage(tables[0], styles))
    throw new Error('UnsupportedHwp5TableImageOwner');
  const plan = hwp5TableBorderPaintPlan(styles.get(cell.border_fill_id), { cellImage: true });
  if (plan?.fill?.state !== 'image') throw new Error('MissingHwp5TableImageFill');
  return editor.binaryResource(Number(plan.fill.resourceId), { maxBytes: 32 * 1024 * 1024 });
}
