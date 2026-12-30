import { colorrefCss } from './colorref-css.mjs';
import { drawingShadowSupported } from './drawing-shadow-policy.mjs';

// 선택된 꼬리와 검증된 구형 부재 프로필을 구분합니다. 원값을 채우지 않습니다.
export function hwp5DrawingPaintTail(style) {
  if (!style?.fill_known) return { state: 'unavailable', error: 'UnselectedHwp5DrawingPaintTail' };
  if (style.alpha === null || style.shadow === null || style.metadata === null) {
    // Without the later fields a drawing has no shadow, and a color covers what is behind it.
    const absent =
      style.fileVersion < 0x05000300 &&
      style.tailLayout === 'fill_only' &&
      style.borderLayout === 'observed13' &&
      style.alpha === null &&
      style.shadow === null &&
      style.metadata === null &&
      style.extra_bytes === 0 &&
      [0, 1].includes(style.fill_flags) &&
      style.additional_bytes === 0;
    return absent
      ? { state: 'selected', policy: 'observed-absent', shadowType: 0 }
      : { state: 'unavailable', error: 'UnselectedHwp5DrawingPaintTail' };
  }
  const { kind, color, offset_x: x, offset_y: y } = style.shadow;
  const css = colorrefCss(color);
  const shadow = kind !== 0 && css ? { color: Number.parseInt(css.slice(1), 16), x, y } : null;
  if (
    style.extra_bytes !== 0 ||
    // In the writer's 5.1.0.1 layout this is the opacity of the outline. It cannot
    // affect the fill of a shape with no outline. Keep unknown tails and visible strokes strict.
    (style.metadata.reserved !== 0 &&
      !(
        style.fileVersion === 0x05010001 &&
        style.tailLayout === 'alpha_shadow_metadata' &&
        style.borderLayout === 'observed13' &&
        style.metadata.reserved === 255 &&
        style.border?.attributes?.raw !== undefined &&
        (style.border.attributes.raw & 63) === 0
      )) ||
    !drawingShadowSupported({ shadow_type: kind, shadow })
  )
    return { state: 'unavailable', error: 'UnsupportedHwp5DrawingPaintTail' };
  return {
    state: 'selected',
    policy: 'selected-tail',
    shadowType: kind,
    ...(shadow && { shadow }),
  };
}
