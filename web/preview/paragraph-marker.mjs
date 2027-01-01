import { hwpUnitPixels } from './hwp-units.mjs';
import { paragraphAlignmentKey } from './paragraph-alignments.mjs';
import { paragraphLineGeometry } from './paragraph-geometry.mjs';
import { isHardLineBreak } from './hard-line-break.mjs';
import { bulletGlyph } from './symbol-bullet-glyph.mjs';
import { bulletPictureNode } from '../../js/bullet-picture.mjs';

const markerKind = 'paragraph-marker';
const alignments = ['LEFT', 'CENTER', 'RIGHT'];

export function observedMarkerPlacement(format, raw) {
  if (!raw || !Number.isInteger(raw.char_shape_id)) return null;
  const charShapeId = raw.char_shape_id === 0xffffffff ? null : raw.char_shape_id;
  if (format === 'hwp5') {
    // 배치 비트 다섯 개와 번호 모양 네 비트.
    const flags = raw.attributes;
    if (!Number.isInteger(flags) || flags < 0 || flags > 0x1ff) return null;
    raw = {
      alignment: alignments[flags & 3],
      use_instance_width: (flags & 4) !== 0,
      auto_indent: (flags & 8) !== 0,
      width_adjust: raw.width_adjustment,
      offset_type: flags & 16 ? 'HWPUNIT' : 'PERCENT',
      text_offset: raw.text_distance,
    };
  }
  const { alignment, use_instance_width, auto_indent, width_adjust, offset_type, text_offset } =
    raw;
  if (
    !alignments.includes(alignment) ||
    typeof use_instance_width !== 'boolean' ||
    typeof auto_indent !== 'boolean' ||
    !Number.isInteger(width_adjust) ||
    !Number.isInteger(text_offset) ||
    text_offset < 0 ||
    !['PERCENT', 'HWPUNIT'].includes(offset_type) ||
    (offset_type === 'PERCENT' && text_offset > 100)
  )
    return null;
  return {
    alignment,
    useInstanceWidth: use_instance_width,
    autoIndent: auto_indent,
    widthAdjust: hwpUnitPixels(width_adjust),
    offsetType: offset_type,
    textOffset: text_offset,
    charShapeId,
  };
}

/** 그림은 글자 하나의 크기로 놓이므로 이 글자로 잰다. */
const pictureGauge = '■';

function sourceMarker(paragraph) {
  const shape = paragraph.paragraphShape;
  const format = shape?.spacingFormat;
  if (paragraph.numberingLabel) {
    const { kind, text, markerPlacement, widthText } = paragraph.numberingLabel;
    if (kind === 'number' || kind === 'outline')
      return { text, widthText, placement: markerPlacement };
    return null;
  }
  const bullet =
    format === 'hwp5'
      ? shape.headingKind === 3 && {
          marker: shape.headingMarker,
          picture: shape.headingPicture,
          placement: shape.headingPlacement,
        }
      : format === 'hwpx' && shape.heading?.kind === 'bullet' && shape.heading;
  // A bullet heading can survive without a definition. Keep the default
  // mark local to layout, leaving the missing resource visible to the editor.
  if (
    bullet?.marker === null &&
    bullet.picture == null &&
    bullet.placement == null &&
    (format === 'hwpx' || shape.headingId === 0)
  ) {
    return {
      text: '●',
      widthText: null,
      placement: {
        alignment: 'LEFT',
        oneEmSlot: true,
        useInstanceWidth: false,
        autoIndent: false,
        widthAdjust: 0,
        offsetType: 'PERCENT',
        textOffset: 50,
        charShapeId: null,
      },
    };
  }
  const picture = bulletPictureNode(bullet?.picture ?? null);
  const text = picture === null ? bulletGlyph(bullet?.marker) : pictureGauge;
  if (text === null) return null;
  return {
    text,
    widthText: null,
    ...(picture === null && text !== String.fromCodePoint(bullet.marker)
      ? { symbolCode: bullet.marker }
      : {}),
    placement: observedMarkerPlacement(format, bullet.placement),
    ...(picture !== null && { picture }),
  };
}

function fixedDot(marker) {
  const p = marker?.placement;
  return (
    marker?.symbolCode === 0xf09f && p?.autoIndent && !p.useInstanceWidth && p.textOffset === 0
  );
}

export function hasFixedDotSlot(paragraph) {
  const shape = paragraph?.paragraphShape;
  if (
    !paragraph?.tableCell ||
    (shape?.headingMarker !== 0xf09f && shape?.heading?.marker !== 0xf09f)
  )
    return false;
  return fixedDot(sourceMarker(paragraph));
}

/** 머리표의 글자와 따로 정한 글자 모양. 글자 모양을 정하지 않았으면 문단 끝의 모양을 쓴다. */
export function paragraphMarkerStyle(paragraph) {
  const marker = paragraph?.paragraphShape && sourceMarker(paragraph);
  return marker ? { text: marker.text, charShapeId: marker.placement?.charShapeId ?? null } : null;
}

/** 붙임표처럼 기호 글꼴이 아니라 라틴 글꼴로 찍는 글머리표. */
const isHalfWidth = (text) => text.codePointAt(0) < 0x100;

function lastFontUnit(text) {
  if (!text.length) return 0;
  let unit = text.length - 1;
  // Skip a bounded terminal control suffix. The marker has no source offset.
  for (let i = 0; unit >= 0 && i < 8; i++, unit--) {
    if (isHardLineBreak(text[unit]) || text[unit] === '\ufffc') continue;
    const code = text.charCodeAt(unit);
    return code >= 0xdc00 && code <= 0xdfff ? unit - 1 : unit;
  }
  return null;
}

/**
 * 문단 머리표(글머리표·문단 번호·개요)의 첫 줄 자리와 다음 줄의 시작점.
 *
 * 머리표 칸의 너비는 "번호 너비를 실제 내용에 맞춤"이면 글자 폭이고, 아니면 글머리표는 글자 크기
 * 1em(반각 글자면 글자 폭), 번호는 같은 서식의 1번 폭이다. 자동 내어쓰기면 다음 줄이 첫 줄의 본문과 나란히 시작한다.
 */
export function paragraphMarkerPlan(paragraph, width, measure) {
  const whole = paragraph.wholeText ?? paragraph.text;
  if (
    paragraph.clipped ||
    // 문단 끝을 모르는 부분 본문.
    (paragraph.textStartUnit > 0 && paragraph.wholeText === undefined) ||
    whole.length > 32768 ||
    paragraph.automaticNumberPrefixes?.length
  )
    return null;
  const marker = sourceMarker(paragraph);
  if (
    !marker?.placement ||
    typeof marker.text !== 'string' ||
    marker.text.length === 0 ||
    marker.text.length > 128
  )
    return null;
  const { placement, text } = marker;
  // 글이 없는 문단은 입력할 때 쓸 글자 모양을 따른다.
  const unit = whole.length ? lastFontUnit(whole) : 0;
  if (unit === null || unit < 0) return null;
  const measured = (value) => measure(value, paragraph, unit, markerKind);
  const { width: letter, height, em: scaledEm } = measured(text);
  // The built-in outline reserves the nominal point size even with narrow digits.
  const em = placement.oneEmSlot ? height : scaledEm;
  // The small Wingdings dot has a different advance from the fallback
  // U+2022. The one-em slot is independent of this ink width.
  const ink =
    marker.picture !== undefined ? em : marker.symbolCode === 0xf09f ? 0.458 * em : letter;
  if (![ink, height, em].every((value) => Number.isFinite(value) && value > 0)) return null;
  const widthText = placement.useInstanceWidth ? text : marker.widthText;
  if (widthText !== null && (typeof widthText !== 'string' || widthText.length > 128)) return null;
  const reference = placement.oneEmSlot
    ? em
    : widthText === null
      ? isHalfWidth(text)
        ? ink
        : paragraph.tableCell && fixedDot(marker)
          ? height
          : em
      : widthText === text
        ? ink
        : measured(widthText).width;
  const slot = reference + placement.widthAdjust;
  const gap =
    placement.offsetType === 'PERCENT'
      ? (em * placement.textOffset) / 100
      : hwpUnitPixels(placement.textOffset);
  // 정렬은 줄마다 남는 자리로 정하므로 여기서는 왼쪽에서 시작하는 자리만 구한다.
  const shape = { ...paragraph.paragraphShape, alignment: 0 };
  const first = paragraphLineGeometry(shape, width, 0, true);
  const reserve = slot + gap;
  // 자동 내어쓰기 번호는 첫 줄의 들여쓰기 안에 둔다. 번호가 길어도
  // 문단 왼쪽 여백을 침범하지 않고 그만큼만 본문을 오른쪽으로 민다.
  if (
    paragraph.numberingLabel?.kind === 'number' &&
    placement.autoIndent &&
    shape.indent > 0 &&
    reserve > 0
  ) {
    const margin = paragraphLineGeometry(shape, width, 0, false).x;
    const overlap = Math.min(reserve, first.x - margin);
    first.x -= overlap;
    first.width += overlap;
  }
  const following = placement.autoIndent
    ? { x: first.x + reserve, width: first.width - reserve }
    : paragraphLineGeometry(shape, width, 0, false);
  if (
    !Number.isFinite(slot) ||
    slot <= 0 ||
    !Number.isFinite(reserve) ||
    first.width - reserve < em ||
    following.width < em
  )
    return null;
  // 저장된 너비 보정으로 칸이 글자보다 좁을 수 있다. 칸 안의 정렬 기준은 그대로 둔다.
  const slack = slot - ink;
  const offset =
    placement.alignment === 'RIGHT' ? slack : placement.alignment === 'CENTER' ? slack / 2 : 0;
  return {
    prefix: {
      kind: markerKind,
      text,
      unit,
      width: reserve,
      height,
      offset,
      glyphWidth: ink,
      ...(marker.symbolCode !== undefined && { symbolCode: marker.symbolCode }),
      ...(marker.picture !== undefined && { picture: marker.picture }),
    },
    first,
    following,
    alignment: paragraphAlignmentKey(paragraph.paragraphShape?.alignment),
  };
}

/** 줄 하나의 자리. measuredWidth는 머리표 칸을 포함한 줄의 폭이다. */
export function markerLineGeometry(plan, firstLine, measuredWidth) {
  const frame = firstLine ? plan.first : plan.following;
  const slack = Math.max(0, frame.width - Math.max(1, measuredWidth));
  const offset = plan.alignment === 'RIGHT' ? slack : plan.alignment === 'CENTER' ? slack / 2 : 0;
  return { x: frame.x + offset, width: frame.width };
}
