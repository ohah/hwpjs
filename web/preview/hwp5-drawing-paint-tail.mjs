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
  if (style.extra_bytes !== 0 || style.metadata.reserved !== 0 || style.shadow.kind !== 0)
    return { state: 'unavailable', error: 'UnsupportedHwp5DrawingPaintTail' };
  return { state: 'selected', policy: 'selected-tail', shadowType: style.shadow.kind };
}
